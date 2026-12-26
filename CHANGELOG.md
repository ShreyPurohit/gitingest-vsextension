# Change Log

All notable changes to this project will be documented in this file.

---

## [0.8.0] — Safer & More Accurate Digests

Security

- On Windows, analyzing a repository could run a `py.exe`, `python.exe` or `git.exe` placed inside that repository. Programs are no longer looked up in the analyzed folder.
- Folder names are now escaped on the loading screen.
- The results panel only runs its own script and loads nothing from the network.

Fixed

- **Add to Ingest** now stages every item selected in the Explorer, not only the one you right-clicked.
- Repositories stored under a path containing `github.com`, `gitlab.com` or another Git host (the usual Go layout) can now be analyzed. Previously the path was mistaken for a remote URL.
- **Analyze This Folder** from Source Control now includes every file you select, such as `app/[slug]/page.tsx`, lock files, SVGs and files in `build/` or `bin/`, and only those files. Files that cannot be included, for example deleted ones, are listed in the summary.
- Analyzing a subfolder or the staging folder now respects the `.gitignore` files above it.
- `!` exceptions in `.gitignore` now work every time, in the same order Git applies them.
- Large Source Control selections no longer fail on Windows.
- Changed files with non-English names are found when the editor does not say which files you clicked.
- In editors that do not say what you clicked in Source Control, GitIngest now always asks when several files changed, and lists files as well as folders. It used to take all changes if they were in the workspace root.
- That fallback also works when the workspace is a subfolder of the repository.
- Exclusion patterns containing spaces, such as `my notes.txt`, match that name instead of each word.
- Saved digests such as `digest (1).txt` and the staging folder are left out when you analyze the workspace.
- **Add to Ingest** no longer copies `node_modules` or `.git` from inside a folder.
- **Delete After Ingest** no longer deletes a folder GitIngest did not create, for example when `gitingest.ingestFolderName` is set to an existing folder such as `src`.
- Closing or cancelling one GitIngest panel no longer stops an analysis running in another, and cancelling no longer shows an error.
- **Retry Analysis** repeats the analysis that failed, with the same folder and filters. It used to analyze the whole first workspace folder.
- In a workspace with several folders, **Analyze Current Folder** asks which one to use, and **Save to File** saves next to the folder you analyzed.
- Errors show one readable reason instead of the engine's full log.

Added

- The extension asks before it installs the `gitingest` Python package. It installs version 0.3.1 or a later 0.3 release, and leaves a version you already have alone.
- A **GitIngest** log in the Output panel, also opened by **Show Log** on the error screen.
- The summary says when a digest may be incomplete because gitingest reached one of its limits (10,000 files, 500 MB in total, or 20 folder levels).
- The results panel follows dark and high-contrast themes, and Ctrl+F / Cmd+F searches it.

Changed

- VS Code 1.74 or newer is required. Older versions could install the extension, but its commands did not start.
- Python 3.8 or newer is required, as `gitingest` already did. If you have several Pythons, one that has `gitingest` is preferred, and the choice no longer varies between sessions.
- Command titles no longer show "GitIngest" twice. **Analyze This Folder** and **Add to Ingest** are gone from the Command Palette, where they could only fail. They remain in the right-click menus.
- A file you select or stage on its own is included even if `.gitignore` lists it. Files inside a selected folder still follow the ignore rules, and your own exclusions always apply.
- Clicking an entry in the results tree now filters exactly that file or folder, not others with the same name.
- Separate patterns with commas. Spaces no longer separate them.
- The digest summary shows the analyzed folder's name instead of its full local path.
- If you use a custom `gitingest.ingestFolderName`, a staging folder created by an earlier version is kept once with a message. Delete it yourself; folders created from now on are cleaned up as before.

---

## [0.7.4] — Filename & Cross-Platform Fixes

Fixed

- Ingesting a folder of changes from Source Control now includes **every** selected file, even when a filename contains spaces or commas (e.g. `component copy.js`). Previously such files were silently skipped and only files with no spaces were analyzed.
- Fixed the Source Control folder picker not appearing on Linux in cases where the selected changes could not be identified by the editor.
- Fixed intermittent **Analysis Failed** (`Unterminated string in JSON`) when the digest itself contained the result framing marker (common when analyzing this extension’s own repo).

Known limitation

- Filenames with spaces or commas are matched via a wildcard workaround (`foo copy.js` → `foo*copy.js`) because gitingest’s public pattern API splits on commas and whitespace and provides no escape mechanism. That necessarily broadens the match slightly; it preserves the intended selected path in the common case while avoiding silent exclusion of those files.

---

## [0.7.3] — Cross-IDE Source Control Fix

Fixed

- Source Control actions now work correctly across VS Code, Cursor, Kiro, and other Open VSX editors.
- Fixed an issue where clicking a specific file or folder under Changes or Staged could accidentally ingest all changes instead of just the selected item.

Changed

- If the editor can identify the selected file or folder, actions like Analyze This Folder and Add to Ingest work as expected with no extra steps.
- In editors where the selected item cannot be identified reliably, a folder picker is now shown instead of guessing. This adds one extra click but ensures the correct files are ingested.

---

## [0.7.2] - Source Control Context Menus

Added

- **Source Control menus** ([#28](https://github.com/ShreyPurohit/gitingest-vsextension/issues/28)): right-click Git changes in the Source Control view to run **Add to Ingest** or **Analyze This Folder** — on individual files, folder nodes, and group headers such as **Changes** / **Staged**.
- **Analyze changes in place:** from Source Control, **Analyze This Folder** digests only the selected changes (not the whole project folder). Right-click **Changes** to analyze every pending change in one step.
- **Add to Ingest from groups:** stage an entire SCM group into the ingest folder when you want a selective digest mixed with Explorer picks.

Changed

- Explorer **Analyze This Folder** still digests the full folder on disk; Source Control analyze stays scoped to the changes you selected.

---

## [0.7.1] - Staging Cleanup & Re-Ingest Guarding

Changed

- **Delete After Ingest** only removes the Add to Ingest staging folder when that staging folder was the one just analyzed. Analyzing any other folder leaves staging untouched.
- **Re-Ingest** is disabled (with a hover reason) when staging was deleted after ingest; **GitIngest: Re-Ingest Last Folder** shows the same message instead of re-running a missing path.
- Setting and README wording for `gitingest.deleteAfterIngest` updated to match the narrower cleanup behavior.
- Dev tooling dependencies refreshed; TypeScript stays on 5.9.x so ESLint / typescript-eslint remain compatible (TypeScript 7 is not supported by that stack yet).

---

## [0.7.0] - Filters, Results Panel & Path Preservation

Added

- **Preserve staging paths** when using Add to Ingest ([#13](https://github.com/ShreyPurohit/gitingest-vsextension/issues/13)): workspace-relative locations are mirrored under the ingest folder (e.g. `src/utils/helpers/example.ts` → `<ingest>/src/utils/helpers/example.ts`). Setting `gitingest.preserveStructureOnAdd` (default `true`) restores the previous flat-by-name layout when disabled.
- **Folder merge on stage:** adding a folder that already exists in the ingest folder fills that folder instead of creating `<folder> (1)`. Existing files are never overwritten; collisions get a ` (1)`, ` (2)`, … suffix.
- **Ingest filters** aligned with gitingest.com: settings `gitingest.includePatterns` and `gitingest.maxFileSize`, plus the existing `gitingest.fileExclusions`, forwarded to the engine. A filter row on the results panel (Exclude/Include selector, pattern field, size slider) supports **Re-Ingest** and **Reset to Settings**. **GitIngest: Re-Ingest Last Folder** reuses the last filters applied from the panel (not a fresh read of settings).
- **Clickable directory tree:** click an entry to toggle it in the active Exclude/Include list (folders as `<folder>/**`). Struck through when excluded, highlighted when included; a second click undoes. An entry is never kept in both lists. Nothing re-runs until **Re-Ingest**.
- **Open in Editor:** open the digest as an unsaved markdown tab without writing `digest.txt`.

Changed

- The Python wrapper accepts a JSON options object as `argv[2]` (`include_patterns`, `exclude_patterns`, `max_file_size`). A bare JSON array is still accepted as exclude patterns. Fields left at their defaults are omitted from the payload; when there is nothing custom to send, `argv[2]` is omitted entirely. In typical use the default file-exclusion list means an options argument is still sent.
- Copy, save and open read the digest from extension panel state instead of shipping a second copy through the webview DOM.

---

## [0.6.1] - Encoding Fix

Fixed

- Fixed unreadable files and incorrect characters when ingesting files on Windows and other operating systems.
- Improved UTF-8 handling for analysis output.

---

## [0.6.0] - Security & Stability Fixes

Security Fix

- Fixed security vulnerability in the results panel
- Improved folder cleanup to prevent accidental deletion

Fixed

- Fixed ingesting files without extension
- Fixed webview state when panel is hidden
- Improved file handling on Windows

---

## [0.5.0] - .gitingestignore & Re-Ingest

Added

- **.gitingestignore** support: same format as `.gitignore`; the gitingest engine respects both `.gitignore` and `.gitingestignore` when building the digest. Exclude files from ingestion without adding them to `.gitignore`.
- **Settings support** for exclusions: setting `gitingest.fileExclusions` (glob patterns, defaults: `**/node_modules`, `**/.git`) to exclude more paths from ingestion; applied in addition to ignore files.
- **Re-Ingest:** Re-run ingest on the same folder without reselecting. Use the **Re-Ingest** button in the results panel after viewing a digest, or run **GitIngest: Re-Ingest Last Folder** from the Command Palette. Useful after making changes when you don't want to go through the selection process again.

Changed

- **Handler:** Cancel / closing the panel now properly stops the running ingest process; script runs with the repo root as working directory; shared command/args logic and clearer error handling in the Python handler.
- **Services:** Analysis service validates the repo path and reads workspace file-exclusion settings before running; webview and result types tightened up; removed unused config and helpers.

Fixed

- Resolved 3 high-severity npm audit issues in dev dependencies (serialize-javascript) via override; tests unchanged.
- VSIX no longer ships test-only config (`tsconfig.*.json` excluded) for a smaller package.

---

## [0.4.1] - Add to Ingest

Fixed

- Broken User Interations

## [0.4.0] - Add to Ingest

Added

- Explorer context menu adds "GitIngest: Add to Ingest" to stage selected files or folders into the staging folder.
- Added setting 'gitingest.ingestFolderName' so you can choose the staging folder name (defaults to 'gitingest-ingest').
- "Add to Ingest" only copies the selected top-level item into 'gitingest-ingest', appending numeric suffixes when names already exist.
- Added Setting 'gitingest.deleteAfterIngest' so you can choose to remove staging folder after once ingested

Removed

- Status Bar Button
- Setup Page

---

## [0.3.0] - Cross-OS save and safer Python

Added

- Save to File now writes to the workspace root on all OS. If 'digest.txt' exists, it saves as 'digest (n).txt' automatically.
- Safer Python invocation using argument-array spawn (no shell string building). Works reliably on Windows, macOS, and Linux.
- Python detection improved on Windows: supports 'py -3', 'python', and 'python3'.
- Virtual environment setup is more robust: tries built-in 'venv', falls back to 'virtualenv' if needed; installs 'gitingest' in user site or venv accordingly.

Changed

- Removed Save As dialog to ensure a predictable root-level output file for automation.

---

## [0.2.0] - Promoted experimental features to stable 🎉

- Built-in CLI execution (no global install needed)
- Support for private and non-Git folders
- Improved performance and lightweight analysis

## [0.1.0] – Experimental Preview

> ⚠️ This version includes **experimental support**. Enable it in extension settings if you’d like to try it early.

### Added

- 🧪 **Built-in GitIngest execution** – You no longer need to install the `gitingest` CLI globally.
- 🧪 Introduced a **toggle in settings** to opt into experimental features.
- 🧪 Marked this version as a **preview** so users can opt in safely.
- 🧪 Behind-the-scenes setup for **supporting private and non-Git codebases** in the future.

---

## [0.0.4] – Stable

- Initial stable release of GitIngest as a VS Code extension.
