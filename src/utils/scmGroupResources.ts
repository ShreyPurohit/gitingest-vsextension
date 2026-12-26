import { spawn } from 'child_process';
import * as path from 'path';
import * as vscode from 'vscode';
import { OsUtils } from './osUtils';

/**
 * Porcelain commands equivalent to each built-in SCM group, run in the repo root.
 * `-z` is required: without it git quotes and escapes non-ASCII file names.
 * This is the universal escape hatch: it depends on git-the-binary (present on any
 * machine with a git repo), not git-the-extension, so it works on every editor.
 */
const GIT_CLI_FOR_GROUP: Record<string, readonly (readonly string[])[]> = {
    workingTree: [['diff', '--name-only', '-z']],
    index: [['diff', '--cached', '--name-only', '-z']],
    untracked: [['ls-files', '--others', '--exclude-standard', '-z']],
    merge: [['diff', '--name-only', '--diff-filter=U', '-z']],
};

/**
 * Editor-agnostic superset: every changed path git knows about (staged, unstaged,
 * merge-conflict, untracked). Used when a group's `id` is NOT one of the known
 * VS Code ids — e.g. a Code-OSS fork (Kiro, VSCodium) that names its SCM groups
 * differently. Resolving "all changes" is a safe superset for a group-level ingest
 * and keeps the CLI tier free of any editor-specific group identifier.
 */
const GIT_CLI_ALL_CHANGES: readonly (readonly string[])[] = [
    ...GIT_CLI_FOR_GROUP.workingTree,
    ...GIT_CLI_FOR_GROUP.index,
    ...GIT_CLI_FOR_GROUP.merge,
    ...GIT_CLI_FOR_GROUP.untracked,
];

const GIT_CLI_TIMEOUT_MS = 10_000;

function dedupeUris(uris: readonly vscode.Uri[]): vscode.Uri[] {
    const seen = new Set<string>();
    const result: vscode.Uri[] = [];
    for (const uri of uris) {
        const key = uri.toString();
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        result.push(uri);
    }
    return result;
}

function urisFromResourceStates(
    states: readonly vscode.SourceControlResourceState[] | undefined,
): vscode.Uri[] {
    if (!states?.length) {
        return [];
    }
    return states.map((state) => state.resourceUri).filter((uri): uri is vscode.Uri => !!uri);
}

function fsPathKey(fsPath: string): string {
    return OsUtils.toPosixPath(fsPath).toLowerCase();
}

/**
 * Choices for the picker shown when the editor did not say what was clicked: the
 * folders of the changed files, then the files, as workspace-relative POSIX paths.
 * Pass one back to `filterUrisUnderRelativeFolder` to narrow the set to it.
 */
export function changeScopeChoices(uris: readonly vscode.Uri[]): string[] {
    const folders = new Set<string>();
    const files = new Set<string>();
    for (const uri of uris) {
        const rel = OsUtils.toPosixPath(vscode.workspace.asRelativePath(uri, false));
        // Skip anything asRelativePath could not relativize (still absolute) or that
        // escapes the workspace. Use OsUtils.isAbsolutePosixPath — not `rel === uri.fsPath`,
        // which is slash-fragile across OSes after toPosixPath.
        if (!rel || rel.startsWith('..') || OsUtils.isAbsolutePosixPath(rel)) {
            continue;
        }
        files.add(rel);
        const segments = rel.split('/');
        // Every ancestor directory of the file (drop the filename), accumulating.
        for (let i = 1; i < segments.length; i += 1) {
            folders.add(segments.slice(0, i).join('/'));
        }
    }
    const byName = (a: string, b: string) => a.localeCompare(b);
    return [...[...folders].sort(byName), ...[...files].sort(byName)];
}

/** Narrow a URI set to a workspace-relative POSIX path: a folder's files, or one file. */
export function filterUrisUnderRelativeFolder(
    uris: readonly vscode.Uri[],
    relativeFolder: string,
): vscode.Uri[] {
    const folder = OsUtils.toPosixPath(relativeFolder).replace(/\/+$/, '');
    const prefix = `${folder}/`;
    return uris.filter((uri) => {
        const rel = OsUtils.toPosixPath(vscode.workspace.asRelativePath(uri, false));
        return rel === folder || rel.startsWith(prefix);
    });
}

/**
 * Run `git -C repoPath` with the given args, returning stdout.
 * Resolves to an empty string on any failure (git missing, not a repo, non-zero exit).
 * No shell: args are passed directly, so paths with spaces are safe.
 */
function runGit(args: readonly string[], repoPath: string): Promise<string> {
    return new Promise<string>((resolve) => {
        let settled = false;
        const done = (output: string): void => {
            if (!settled) {
                settled = true;
                resolve(output);
            }
        };

        let stdout = '';
        const child = spawn('git', ['-C', repoPath, ...args], {
            // Not the repository itself: see OsUtils.getSafeSpawnCwd.
            cwd: OsUtils.getSafeSpawnCwd(),
            shell: false,
        });
        const timer = setTimeout(() => {
            child.kill();
            done('');
        }, GIT_CLI_TIMEOUT_MS);

        child.stdout?.setEncoding('utf8');
        child.stdout?.on('data', (chunk: string) => {
            stdout += chunk;
        });
        child.on('error', () => {
            clearTimeout(timer);
            done('');
        });
        child.on('close', (code) => {
            clearTimeout(timer);
            done(code === 0 ? stdout : '');
        });
    });
}

/**
 * Candidate repository roots to probe with the CLI, derived from the SCM groups'
 * own source-control root when available, else the workspace folders.
 * Deduped by fs path.
 */
function candidateRepoRoots(groups: readonly vscode.SourceControlResourceGroup[]): string[] {
    const roots: string[] = [];
    const seen = new Set<string>();
    const add = (uri: vscode.Uri | undefined): void => {
        if (!uri) {
            return;
        }
        const key = fsPathKey(uri.fsPath);
        if (!seen.has(key)) {
            seen.add(key);
            roots.push(uri.fsPath);
        }
    };

    for (const group of groups) {
        // `rootUri` is exposed by the SourceControl that owns the group on most providers.
        const owner = (group as { sourceControl?: { rootUri?: vscode.Uri } }).sourceControl;
        add(owner?.rootUri);
    }
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
        add(folder.uri);
    }

    return roots;
}

/**
 * Ask the `git` CLI for the files of groups the editor passed without any. Refuses
 * when the workspace holds more than one repository rather than mixing them.
 * The Git extension's API would not help: an editor that cannot pass the files runs
 * that extension in another process, where it is not visible to this one.
 */
async function urisFromGitCliGroups(
    groups: readonly vscode.SourceControlResourceGroup[],
): Promise<vscode.Uri[]> {
    // Groups with no marshalled states need the CLI. Each maps to its known
    // query set, or to the all-changes superset when the id is unrecognised
    // (a non-VS Code SCM provider). Dedupe the query sets so we don't run the
    // same `git` command twice when several unknown groups all fall through.
    const querySets: (readonly (readonly string[])[])[] = [];
    for (const group of groups) {
        if (urisFromResourceStates(group.resourceStates).length > 0) {
            continue;
        }
        querySets.push(GIT_CLI_FOR_GROUP[group.id] ?? GIT_CLI_ALL_CHANGES);
    }
    if (querySets.length === 0) {
        return [];
    }

    const commands = dedupeCommands(querySets.flat());

    const tops: string[] = [];
    const seenTops = new Set<string>();
    for (const candidate of candidateRepoRoots(groups)) {
        const output = await runGit(['rev-parse', '--show-toplevel'], candidate);
        const top = output.replace(/\r?\n$/, '');
        if (!top) {
            continue;
        }
        const key = fsPathKey(top);
        if (!seenTops.has(key)) {
            seenTops.add(key);
            tops.push(top);
        }
    }

    // Ambiguous multi-root: refuse to combine unrelated repos.
    if (tops.length !== 1) {
        return [];
    }

    const top = tops[0];
    const uris: vscode.Uri[] = [];
    for (const command of commands) {
        const output = await runGit(command, top);
        for (const rel of output.split('\0').filter(Boolean)) {
            const uri = vscode.Uri.file(path.join(top, rel));
            // The workspace may be a subfolder of the repository.
            if (vscode.workspace.getWorkspaceFolder(uri)) {
                uris.push(uri);
            }
        }
    }
    return uris;
}

/** Dedupe git argument vectors by their joined form, preserving order. */
function dedupeCommands(commands: readonly (readonly string[])[]): (readonly string[])[] {
    const seen = new Set<string>();
    const result: (readonly string[])[] = [];
    for (const command of commands) {
        const key = command.join('\u0000');
        if (!seen.has(key)) {
            seen.add(key);
            result.push(command);
        }
    }
    return result;
}

/** Files of SCM resource groups: the ones the editor supplies, else what git reports. */
export async function urisFromScmResourceGroups(
    groups: readonly vscode.SourceControlResourceGroup[],
): Promise<vscode.Uri[]> {
    return dedupeUris([
        ...groups.flatMap((group) => urisFromResourceStates(group.resourceStates)),
        ...(await urisFromGitCliGroups(groups)),
    ]);
}

function isResourceState(
    value: vscode.SourceControlResourceState | vscode.SourceControlResourceGroup,
): value is vscode.SourceControlResourceState {
    return 'resourceUri' in value;
}

/**
 * A real SCM group (Changes / Staged / …) exposes id + label + resourceStates.
 * Un-revived marshalled handles (`$mid: 3`, groupHandle/handle only — older Kiro) do not.
 */
function isResourceGroup(
    value: vscode.SourceControlResourceState | vscode.SourceControlResourceGroup,
): value is vscode.SourceControlResourceGroup {
    return 'id' in value && 'label' in value && 'resourceStates' in value;
}

/**
 * Resolve an SCM menu selection AND report whether a precise item scope was applied.
 *
 * `scopeResolved` is true when:
 * - the clicked file/folder carried its own URI(s) (resource-state path), or
 * - the user intentionally clicked a resource **group** header (whole group is the scope).
 *
 * It is false when the editor passed only an un-revived marshalled handle (seen in Kiro,
 * but not in 1.5.11: https://github.com/kirodotdev/Kiro/issues/11835). `uris` is then
 * every change git reports, and the caller offers a picker instead of guessing.
 */
export async function resolveScmSelection(
    ...args: Array<vscode.SourceControlResourceState | vscode.SourceControlResourceGroup>
): Promise<{ uris: vscode.Uri[]; scopeResolved: boolean }> {
    if (args.length === 0) {
        return { uris: [], scopeResolved: false };
    }

    if (isResourceState(args[0])) {
        const fromStates = dedupeUris(
            args
                .filter(isResourceState)
                .map((state) => state.resourceUri)
                .filter(Boolean),
        );
        if (fromStates.length > 0) {
            return { uris: fromStates, scopeResolved: true };
        }
    }

    // Intentional group-header click (Changes / Staged / …): whole group is the scope.
    if (args.every(isResourceGroup)) {
        return {
            uris: await urisFromScmResourceGroups(args),
            scopeResolved: true,
        };
    }

    // Opaque / un-revived handle — resolve best-effort; caller may QuickPick.
    const uris = await urisFromScmResourceGroups(args as vscode.SourceControlResourceGroup[]);
    return { uris, scopeResolved: false };
}
