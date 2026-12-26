"""GitIngest wrapper script.

argv[1]: repository path in host OS form.
stdin:   optional JSON options object, e.g.
    {
        "include_patterns": [...],
        "exclude_patterns": [...],
        "max_file_size": 10485760,
        "staging": {"folder": "<absolute path>", "files": ["src/a.ts"]}
    }

gitingest does the walking, reading and formatting; which files belong in the
digest is decided here. The engine keeps ignore rules in an unordered set, splits
patterns on spaces and never reads a parent folder's .gitignore, so it can drop
wanted files and leak ignored ones.
"""
from __future__ import annotations

import inspect
import json
import os
import re
import sys
from pathlib import Path
from typing import Any, Iterable, NamedTuple

import gitingest.ingestion as engine
from gitingest import ingest
from gitingest.config import MAX_DIRECTORY_DEPTH, MAX_FILES, MAX_TOTAL_SIZE_BYTES
from gitingest.utils.ignore_patterns import DEFAULT_IGNORE_PATTERNS
from pathspec import PathSpec

# Never part of a digest, whatever the filters say.
ALWAYS_EXCLUDED = {"node_modules", ".git"}
IGNORE_FILES = (".gitignore", ".gitingestignore")
# Digests saved by the extension. `digest.txt` itself is a gitingest default.
SAVED_DIGESTS = ["/digest ([0-9]*).txt"]
DEFAULT_MAX_FILE_SIZE = 10 * 1024 * 1024
MAX_LISTED_OMISSIONS = 20


def fail(message: str) -> None:
    print(f"Error: {message}", file=sys.stderr)
    sys.exit(1)


def strings(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [entry for entry in value if isinstance(entry, str) and entry.strip()]


def split_patterns(value: Any) -> list[str]:
    """Flatten a pattern list. A comma separates patterns unless escaped (`\\,`)."""
    patterns = []
    for entry in strings(value):
        for part in re.split(r"(?<!\\),", entry):
            pattern = part.strip()
            # `src\utils` typed on Windows. Patterns starting with `/` come from the
            # extension (toGlobPattern) and use the backslash as an escape instead.
            if pattern and not pattern.startswith("/"):
                pattern = pattern.replace("\\", "/")
            if pattern:
                patterns.append(pattern)
    return patterns


def exact_path(pattern: str) -> str | None:
    """The relative path named by an anchored pattern without wildcards, if it is one."""
    if not pattern.startswith("/") or pattern.endswith("/"):
        return None
    if re.search(r"[*?\[]", re.sub(r"\\.", "", pattern)):
        return None
    return re.sub(r"\\(.)", r"\1", pattern[1:])


class Rule(NamedTuple):
    ignores: bool  # False for a `!` rule
    folders_only: bool
    text: str
    regex: Any

    def matches(self, path: str) -> bool:
        """Whether the rule matches `path` itself (folders end in `/`).

        pathspec also matches everything below a matched folder. Git does not: after
        `*.log` and `!/src/`, `src/a.log` is still ignored.
        """
        if self.folders_only and not path.endswith("/"):
            return False
        path = path.rstrip("/")
        match = self.regex.match(path)
        return match is not None and match.groupdict().get("ps_d") is None


def compile_rules(lines: Iterable[str]) -> list[Rule]:
    rules = []
    for line in lines:
        text = line if line.endswith("\\ ") else line.rstrip()
        folders_only = text.endswith("/")
        try:
            compiled = PathSpec.from_lines("gitwildmatch", [text.rstrip("/")]).patterns
        except ValueError:
            continue  # Git skips a malformed line as well.
        rules += [
            Rule(rule.include, folders_only, text, rule.regex)
            for rule in compiled
            if rule.include is not None
        ]
    return rules


def last_match(rules: list[Rule], path: str) -> bool | None:
    """True: ignored. False: re-included by `!`. None: no rule applies."""
    for rule in reversed(rules):
        if rule.matches(path):
            return rule.ignores
    return None


def read_lines(ignore_file: Path) -> list[str]:
    try:
        return ignore_file.read_text(encoding="utf-8-sig", errors="replace").splitlines()
    except OSError:
        return []


def relative_to(path: Path, base: Path) -> str | None:
    try:
        relative = path.relative_to(base).as_posix()
    except ValueError:
        return None
    return "" if relative == "." else relative


def as_prefix(relative: str) -> str:
    return f"{relative}/" if relative else ""


def ancestors(path: str) -> list[str]:
    parts = path.split("/")[:-1]
    return ["/".join(parts[: count + 1]) for count in range(len(parts))]


class FileFilter:
    """Decides which paths under `root` belong in the digest.

    Ignore rules apply in Git's order, the last match winning: gitingest's defaults,
    then ignore files from the repository top down to the file, then the exclude
    patterns from settings or the panel. Files selected one by one skip the first
    two, because the user asked for exactly those.
    """

    def __init__(self, root: Path, options: dict[str, Any], max_file_size: int) -> None:
        self.root = root
        self.calls = 0
        self.included: set[str] = set()
        self.included_bytes = 0
        self.too_deep = False
        self.max_file_size = max_file_size
        self.ignored_folders: set[str] = set()

        includes = split_patterns(options.get("include_patterns"))
        self.selected: list[str] = []
        folder_patterns = []
        for pattern in includes:
            exact = exact_path(pattern)
            if exact is None or (root / exact).is_dir():
                folder_patterns.append(pattern)
            else:
                self.selected.append(exact)
        self.has_includes = bool(includes)
        self.include_spec = (
            PathSpec.from_lines("gitwildmatch", folder_patterns) if folder_patterns else None
        )

        self.excludes = compile_rules(split_patterns(options.get("exclude_patterns")))
        defaults = [*sorted(DEFAULT_IGNORE_PATTERNS - set(includes)), *SAVED_DIGESTS]
        self.defaults = compile_rules(defaults)

        # Staged copies mirror the workspace, so judge them by the rules of the place
        # they were copied from; an analyzed parent leaves the copies out.
        rules_root = root
        kept: list[str] = []
        self.staging: str | None = None
        staging = options.get("staging")
        folder = staging.get("folder") if isinstance(staging, dict) else None
        if isinstance(folder, str) and folder:
            staging_root = Path(folder).resolve()
            inside = relative_to(root, staging_root)
            if inside is None:
                self.staging = relative_to(staging_root, root)
            else:
                rules_root = staging_root.parent / inside
                prefix = as_prefix(inside)
                files = strings(staging.get("files"))
                kept = [name[len(prefix) :] for name in files if name.startswith(prefix)]

        self.selected_set = set(self.selected)
        self.chosen = self.selected_set | set(kept)
        self.chosen_folders = {folder for name in self.chosen for folder in ancestors(name)}
        self.selected_folders = {folder for name in self.selected for folder in ancestors(name)}

        self.top = next(
            (path for path in (rules_root, *rules_root.parents) if (path / ".git").exists()),
            rules_root,
        )
        self.prefix = as_prefix(relative_to(rules_root, self.top) or "")
        self.levels = {"": self.root_levels()}

    def root_levels(self) -> list[tuple[str, list[Rule]]]:
        """Rules from the repository top down to, and including, the analyzed folder."""
        levels = []
        for folder in ["", *ancestors(f"{self.prefix}x")]:
            base = as_prefix(folder)
            if base == self.prefix:
                break
            # `dist/*` above an analyzed `dist` would leave nothing to show.
            probe = f"{self.prefix[len(base):]}gitingest-probe"
            rules = [
                rule
                for rule in compile_rules(self.ignore_lines(self.top / folder))
                if not (rule.ignores and "/" in rule.text.strip("/") and rule.matches(probe))
            ]
            levels.append((base, rules))
        return [*levels, self.level("")]

    def level(self, folder: str) -> tuple[str, list[Rule]]:
        origin, actual = self.top / self.prefix / folder, self.root / folder
        lines = self.ignore_lines(origin)
        if origin != actual:
            lines += self.ignore_lines(actual)
        return f"{self.prefix}{as_prefix(folder)}", compile_rules(lines)

    @staticmethod
    def ignore_lines(folder: Path) -> list[str]:
        return [line for name in IGNORE_FILES for line in read_lines(folder / name)]

    def levels_for(self, folder: str) -> list[tuple[str, list[Rule]]]:
        if folder not in self.levels:
            parent = folder.rpartition("/")[0]
            self.levels[folder] = [*self.levels_for(parent), self.level(folder)]
        return self.levels[folder]

    def is_ignored(self, relative: str, probe: str) -> bool:
        parent = relative.rpartition("/")[0]
        decision = last_match(self.excludes, probe)
        if decision is None:
            if parent in self.ignored_folders:
                return True  # As in Git, nothing below an ignored folder comes back.
            for base, rules in reversed(self.levels_for(parent)):
                decision = last_match(rules, f"{self.prefix}{probe}"[len(base) :])
                if decision is not None:
                    break
        if decision is None:
            decision = last_match(self.defaults, probe)
        return bool(decision)

    def should_exclude(self, path: Path, base_path: Path, _patterns: Any = None) -> bool:
        """Replaces the engine's own check, which has the same signature."""
        self.calls += 1
        relative = relative_to(path, base_path)
        if relative is None or path.name in ALWAYS_EXCLUDED or relative == self.staging:
            return True

        if path.is_dir() and not path.is_symlink():
            skip = self.should_skip_folder(relative)
            self.too_deep |= not skip and relative.count("/") >= MAX_DIRECTORY_DEPTH
            return skip

        if relative in self.chosen:
            if last_match(self.excludes, relative):
                return True
        elif self.is_ignored(relative, relative):
            return True

        if self.has_includes and relative not in self.selected_set:
            if self.include_spec is None or not self.include_spec.match_file(relative):
                return True
        size = 0 if path.is_symlink() else path.stat().st_size
        if size > self.max_file_size:
            return True
        self.included.add(relative)
        self.included_bytes += size
        return False

    def should_skip_folder(self, relative: str) -> bool:
        probe = f"{relative}/"
        if last_match(self.excludes, probe):
            return True
        if self.is_ignored(relative, probe):
            self.ignored_folders.add(relative)
            return relative not in self.chosen_folders
        # Only selected files: skip folders that lead to none of them.
        only_files = self.has_includes and self.include_spec is None
        return only_files and relative not in self.selected_folders

    def omitted(self) -> list[str]:
        """Selected files that did not make it into the digest."""
        return [name for name in dict.fromkeys(self.selected) if name not in self.included]

    def limits_reached(self) -> list[str]:
        """Limits built into gitingest, beyond which it silently leaves files out."""
        reached = []
        if len(self.included) >= MAX_FILES:
            reached.append(f"{MAX_FILES:,} files")
        if self.included_bytes >= MAX_TOTAL_SIZE_BYTES:
            reached.append(f"{MAX_TOTAL_SIZE_BYTES // (1024 * 1024)} MB in total")
        if self.too_deep:
            reached.append(f"{MAX_DIRECTORY_DEPTH} folder levels")
        return reached


def read_options() -> dict[str, Any]:
    if sys.stdin is None or sys.stdin.isatty():
        return {}
    raw = sys.stdin.buffer.read().decode("utf-8")
    parsed = json.loads(raw) if raw.strip() else {}
    return parsed if isinstance(parsed, dict) else {}


def main() -> None:
    if len(sys.argv) < 2 or not sys.argv[1].strip():
        fail("repository path (argv[1]) is required.")

    options = read_options()
    max_file_size = options.get("max_file_size")
    if not isinstance(max_file_size, int) or isinstance(max_file_size, bool) or max_file_size <= 0:
        max_file_size = DEFAULT_MAX_FILE_SIZE

    # Ingest "." from inside the folder. gitingest treats any path that contains a known
    # host name (e.g. ~/go/src/github.com/user/repo) as a remote URL to look up online.
    try:
        os.chdir(sys.argv[1].strip())
    except OSError as e:
        fail(f"cannot open folder to analyze: {e}")

    # Without this hook the engine would apply its own rules and could leak ignored files.
    if not callable(getattr(engine, "_should_exclude", None)):
        fail(
            "this gitingest version is not supported by the extension. "
            'Install a supported one: pip install "gitingest>=0.3.1,<0.4"'
        )
    root = Path(".").resolve()
    file_filter = FileFilter(root, options, max_file_size)
    engine._should_exclude = file_filter.should_exclude

    # The engine only consults the hook when it has at least one exclude pattern.
    kwargs: dict[str, Any] = {
        "exclude_patterns": set(ALWAYS_EXCLUDED),
        "max_file_size": max_file_size,
    }
    # FileFilter reads the ignore files, so the engine need not search for them.
    if "include_gitignored" in inspect.signature(ingest).parameters:
        kwargs["include_gitignored"] = True

    summary, tree, content = ingest(".", **kwargs)

    if file_filter.calls == 0 and any(root.iterdir()):
        fail("gitingest did not apply the ignore rules, so the digest was discarded.")

    limits = file_filter.limits_reached()
    if limits:
        summary = (
            f"{summary.rstrip()}\n\n"
            f"This digest may be incomplete. gitingest stops at {' and '.join(limits)}.\n"
        )

    omitted = file_filter.omitted()
    if omitted:
        listed = "\n".join(f"- {name}" for name in omitted[:MAX_LISTED_OMISSIONS])
        more = len(omitted) - MAX_LISTED_OMISSIONS
        summary = (
            f"{summary.rstrip()}\n\n"
            "Selected files not in this digest (deleted, excluded by a filter, or over the size limit):\n"
            f"{listed}\n" + (f"- and {more} more\n" if more > 0 else "")
        )

    output = {"summary": summary, "tree": tree, "content": content}
    sys.stdout.write("__GITINGEST_JSON_START__\n")
    sys.stdout.write(json.dumps(output))
    sys.stdout.write("\n__GITINGEST_JSON_END__\n")
    sys.stdout.flush()


if __name__ == "__main__":
    main()
