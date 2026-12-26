<div align="center">

  <img src="./assets/Gitingest_Banner.png" alt="GitIngest Extension Banner" style="border: 4px solid rgba(255, 255, 255, 0.9); border-radius: 8px; box-shadow: 0 4px 8px rgba(0, 0, 0, 0.1);">

_Deep insights, modern UI, and effortless integration into your workflow._

[![Open VSX Version](https://img.shields.io/open-vsx/v/iamshreydxv/gitingest?label=Open%20VSX)](https://open-vsx.org/extension/iamshreydxv/gitingest)
[![Open VSX Downloads](https://img.shields.io/open-vsx/dt/iamshreydxv/gitingest?label=Downloads)](https://open-vsx.org/extension/iamshreydxv/gitingest)
[![CI](https://github.com/ShreyPurohit/gitingest-vsextension/actions/workflows/ci.yml/badge.svg)](https://github.com/ShreyPurohit/gitingest-vsextension/actions/workflows/ci.yml)
[![Star Me](https://img.shields.io/github/stars/ShreyPurohit/gitingest-vsextension?style=social&label=Star%20Me)](https://github.com/ShreyPurohit/gitingest-vsextension)

</div>

---

## 📋 Table of Contents

- [🎯 What is GitIngest?](#what-is-gitingest)
- [✨ Key Features](#key-features)
- [🚀 Quick Start](#quick-start)
- [📖 Usage Guide](#usage-guide)
- [📊 Understanding Your Analysis](#understanding-your-analysis)
- [⚙️ Configuration & Settings](#configuration--settings)
- [❓ Troubleshooting](#troubleshooting)
- [🛡️ Privacy & Security](#privacy--security)
- [🤝 Contributing](#contributing)

---

## What is GitIngest?

GitIngest is a code editor extension that analyzes your entire codebase—Git repos or local folders—so you can explore structure, detect patterns, and export insights without leaving your editor.

### 🌟 Why Choose GitIngest?

<table>
<tr>
<td>

**🔧 Little Setup**

- Needs Python 3.8 or newer
- Offers to install the `gitingest` Python package the first time
- Your code is analyzed on your machine

</td>
<td>

**🌍 Universal Compatibility**

- Supports any codebase (Git or non-Git)
- Cross-platform (Windows, macOS, Linux)
- Smart filtering of unnecessary files

</td>
</tr>
</table>

---

## Key Features

<table>
<tr>
<td>

### 🎨 **Modern Interface**

- Beautiful three-panel webview layout
- Interactive directory tree visualization
- Real-time progress indicators
- Responsive design for all screen sizes
- One-click copy functionality

</td>
<td>

### 🔍 **Smart Analysis**

- Comprehensive codebase scanning
- Intelligent file filtering
- Summary insights and metrics
- Searchable and exportable results
- Custom folder selection

</td>
</tr>
<tr>
<td>

### ⚡ **Seamless Integration**

- Right-click menus in Explorer and Source Control
- Command palette integration
- Open the digest in an editor tab
- Instant results in webview

</td>
<td>

### 🛠 **Flexible Workflow**

- Analyze entire repositories
- Target specific folders
- Include / exclude patterns and size limits
- Staged files keep their original paths
- Optional cleanup after analysis

</td>
</tr>
</table>

---

## Quick Start

### Prerequisites

Before getting started, ensure you have:

1. **VS Code 1.74 or higher**, or an editor based on it
2. **Python 3.8 or higher** installed and added to your system PATH
3. **An internet connection for the first analysis**, see [Privacy & Security](#privacy--security)

> 💡 **Quick Check**: Open a terminal and run `python --version` or `python3 --version` to verify installation

### Installation & First Analysis

1. **📦 Install the Extension**
    - Open Editor Extensions (Ctrl/Cmd + Shift + X)
    - Search for "GitIngest"
    - Click Install

2. **🎯 Analyze Your First Repository**
    - Open any project folder in your editor
    - Right-click a folder in Explorer, or changed files/folders in Source Control
    - Select **"GitIngest: Analyze This Folder"**
    - If the `gitingest` Python package is missing, choose **Install** when asked
    - View results in the webview panel!

---

## Usage Guide

### Method 1: Quick Analysis (Recommended)

<details>
<summary><strong>🖱️ Right-Click Analysis</strong></summary>

**Perfect for immediate analysis of any folder**

1. Right-click a folder in Explorer, or changed files/folders in Source Control
2. Choose **"GitIngest: Analyze This Folder"** — Explorer digests the full folder; Source Control digests only the selected changes
3. View results in the automatically opened webview panel

> **Cross-editor note:** VS Code, Cursor and Kiro hand the extension the exact file or folder you clicked in Source Control. Some editors, such as earlier Kiro versions, do not ([Kiro issue 11835](https://github.com/kirodotdev/Kiro/issues/11835)). There, GitIngest asks which of your changed folders or files to use.

</details>

<div align="center">
  <img src="./assets/Context-Menu.gif" alt="GitIngest Extension Demo" style="border: 4px solid rgba(255, 255, 255, 0.9); border-radius: 8px; box-shadow: 0 4px 8px rgba(0, 0, 0, 0.1);">
</div>

### Method 2: Selective Analysis (Advanced)

<details>
<summary><strong>🎯 Cherry-Pick Your Files</strong></summary>

**Ideal for large codebases where you only need specific parts analyzed**

1. Right-click files/folders in Explorer or Source Control (Ctrl/Cmd for multi-select in Explorer), or right-click a Source Control group such as **Changes** and choose **Add to Ingest** (or **Analyze This Folder** on Changes to digest those changes directly)
2. Select **"GitIngest: Add To Ingest"** for each item (groups stage every change in that group)
3. Once you've selected all desired items, run **"GitIngest: Analyze This Folder"** on the ingest folder (or analyze another folder as needed)
4. Optionally enable auto-cleanup in settings

Staged items keep their location: `src/utils/helpers/example.ts` is staged as
`gitingest-ingest/src/utils/helpers/example.ts`, so the digest still shows where each file lives.
Adding a folder you have already staged files from fills the same mirrored folder rather than
creating a second one. Files that would overwrite an existing staged copy get a ` (1)` /
` (2)` suffix instead — so staging a nested file and then its parent folder can leave both
`example.ts` and `example (1).ts` when the folder copy would collide. Set
`gitingest.preserveStructureOnAdd` to `false` to stage everything flatly by name instead.

</details>

<div align="center">
  <img src="./assets/Add_To_Ingest.gif" alt="GitIngest Add To Ingest" style="border: 4px solid rgba(255, 255, 255, 0.9); border-radius: 8px; box-shadow: 0 4px 8px rgba(0, 0, 0, 0.1);">
</div>

### Method 3: Command Palette

<details>
<summary><strong>⌨️ Keyboard-First Approach</strong></summary>

1. Press `Ctrl/Cmd + Shift + P` to open Command Palette
2. Select **"GitIngest: Analyze Current Folder"** to analyze the open workspace folder, or **"GitIngest: Re-Ingest Last Folder"** to repeat the last analysis
3. If several folders are open, choose one

</details>

---

## Understanding Your Analysis

Your analysis results are presented in **three comprehensive panels**:

### 📋 Summary Panel

```
📈 Repository Overview
├── 📁 Files Analyzed: 156
├── 📊 Estimated Tokens: 12,450
├── 🗂️ Directory Structure
└── 📝 File Content Analysis
```

<div align="center">
  <strong>Export Options Available:</strong><br>
  <img src="./assets/MultipleOptions.webp" alt="Export Options" style="border: 4px solid rgba(255, 255, 255, 0.9); border-radius: 8px; box-shadow: 0 4px 8px rgba(0, 0, 0, 0.1);">
</div>

### 🌳 Directory Structure

Interactive tree view with smart filtering:

- ✅ Source code files included
- ❌ Build artifacts excluded
- ❌ Node_modules filtered out
- ❌ IDE-specific files hidden

Click any entry in the tree to filter it: it is struck through when excluded, highlighted when
included, and clicking again undoes it. Which list you are editing follows the **Exclude / Include**
selector above, and folders are added as `<folder>/**`. An entry is never in both lists. The digest
only re-runs when you press **Re-Ingest**, so you can mark several entries in one pass.

### 🎚️ Filters & Re-Ingest

Above the results, the same controls gitingest.com gives you:

- an **Exclude / Include** selector and one pattern field (`*.md, src/`; separate patterns with commas)
- an **Include files under** slider for the size limit

Press **Re-Ingest** to re-run with the new filters, or **Reset to Settings** to go back to your
configured defaults. The row edits one list at a time: switching **Exclude / Include** keeps the
other list in the background, so configured exclusions stay available while you narrow with an
include pattern. When both lists have values after a run, the field opens on **Exclude** so those
patterns stay visible; switch to **Include** to see or edit that list. **GitIngest: Re-Ingest Last
Folder** (Command Palette) reuses the last filters applied from the panel, not a fresh read of
settings.

### 📄 File Content Analysis

Detailed breakdown including:

- Code snippets and key functions
- Documentation and README files
- Configuration files
- Dependencies and imports

**Available Export Formats:**

- 📋 **Copy to Clipboard** - Quick sharing
- 💾 **Save as Text** - Local backup
- 📝 **Open in Editor** - Review the digest in an unsaved tab, no file written

---

## Configuration & Settings

<div align="center">
  <img src="./assets/Settings.png" alt="Settings Configuration" style="border: 4px solid rgba(255, 255, 255, 0.9); border-radius: 8px; box-shadow: 0 4px 8px rgba(0, 0, 0, 0.1);">
</div>

### Automatic Management

GitIngest handles these automatically:

- ✅ Python environment detection
- ✅ GitIngest package verification, with your permission before anything is installed
- ✅ Platform-specific command execution
- ✅ Intelligent process management

### Customizable Options

Access via **File > Preferences > Settings > Extensions > GitIngest**:

| Setting                            | Default                      | What it does                                                                                                                                                               |
| ---------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gitingest.ingestFolderName`       | `gitingest-ingest`           | Folder used to stage files when using Add to Ingest.                                                                                                                       |
| `gitingest.preserveStructureOnAdd` | `true`                       | Keep the workspace-relative path of staged files and folders.                                                                                                              |
| `gitingest.deleteAfterIngest`      | `false`                      | Delete the Add to Ingest staging folder after you successfully analyze that staging folder (not after analyzing other folders). Folders GitIngest did not create are kept. |
| `gitingest.fileExclusions`         | `**/node_modules`, `**/.git` | Glob patterns to exclude, in addition to `.gitignore` and `.gitingestignore`.                                                                                              |
| `gitingest.includePatterns`        | _(empty)_                    | Glob patterns to include; when empty, everything that is not excluded is included.                                                                                         |
| `gitingest.maxFileSize`            | `10485760` (10 MB)           | Maximum size in bytes of a single file in the digest.                                                                                                                      |

These pattern and size settings seed the filter bar in the results panel, which can override them
for a single run. Panel overrides are what **Re-Ingest Last Folder** replays.

### .gitingestignore

You can add a **`.gitingestignore`** file in the root of the folder you are analyzing. It uses the same format as `.gitignore`. Files and folders listed there are excluded from ingestion but remain in version control, so you don't need to add them to `.gitignore` just to keep them out of the digest.

Both files are applied the way Git applies `.gitignore`, including `!` exceptions and the files in parent folders up to the repository root. A few rules apply on top:

- A file you select in Source Control or stage on its own is included even if an ignore file lists it. For files inside a selected folder, the ignore files still apply.
- `gitingest.fileExclusions` and exclusions set in the results panel always apply, also to files you select.
- `node_modules` and `.git` are never included.
- To include one ignored file through `gitingest.includePatterns`, write its path from the folder you analyze with a leading slash, such as `/dist/schema.json`.

---

## Troubleshooting

If an analysis fails, press **Show Log** on the error screen, or open **View → Output** and choose **GitIngest**. The log contains the full error; it also lists local file paths, so check it before you share it.

### Common Issues & Quick Fixes

<details>
<summary><strong>🐍 Python Not Found Error</strong></summary>

**Problem:** Extension can't locate Python installation

**Quick Solutions:**

1. Install Python 3.8 or newer from [python.org](https://python.org)
2. Ensure "Add Python to PATH" is checked during installation
3. Restart your editor after installation
4. Test with `python --version` in terminal

**Platform-Specific Help:**

- **Windows:** Use "Add Python to PATH" option during installation
- **macOS:** Install via Homebrew: `brew install python3`
- **Linux:** Install via package manager: `sudo apt install python3`

</details>

<details>
<summary><strong>⚠️ Analysis Failing or Hanging</strong></summary>

**Problem:** Analysis starts but doesn't complete

**Solutions:**

1. Check file permissions - Ensure your editor can read project files
2. Close other Python processes - Free up system resources
3. Restart your editor - Clear any stuck processes
4. Try a smaller folder first - Test with a simple project

**For Large Repositories:**

- Use selective analysis instead of full repository scan
- Exclude large directories (node_modules, .git, build folders)
- Consider analyzing in smaller chunks

</details>

<details>
<summary><strong>🔧 Extension Not Loading</strong></summary>

**Problem:** GitIngest commands not appearing in Editor

**Solutions:**

1. Reload your editor - Use `Ctrl/Cmd + Shift + P > "Reload Window"`
2. Check extension status - Ensure it's enabled in your Extensions panel
3. Update your editor - Ensure you're using a compatible version
4. Reinstall extension - Remove and reinstall from marketplace

</details>

### Need More Help?

- 📝 Check the log: **View → Output**, then choose **GitIngest**
- 🐛 Report bugs on [GitHub Issues](https://github.com/ShreyPurohit/gitingest-vsextension/issues)
- 💬 Join discussions in our GitHub repository

---

## Privacy & Security

Your privacy and security are our top priorities:

<details>
<summary>🔒 100% Local Execution</summary>

- All analysis happens on your machine
- No code sent to external servers

The internet is used for two downloads, neither of which contains your code:

- **The `gitingest` Python package**, if you do not have it. The extension asks first, then installs it for your user account with pip or, if your Python does not allow that, in `~/.gitingest-venv`.
- **A tokenizer file** of about 4 MB, which `gitingest` fetches to estimate the token count. It is kept in your temporary folder. With current `gitingest` versions, an offline analysis still works and only leaves out the estimate.

</details>

<details>
<summary>🔐 Zero Data Collection</summary>

- We don't collect or store any of your code
- No telemetry or usage tracking
- Your intellectual property stays private

</details>

<details>
<summary>🛡️ Safe Operation</summary>

- Analysis only reads your files
- **Add to Ingest** copies files into a staging folder in your workspace, and **Save to File** writes the digest there
- Cleanup of the staging folder is off by default

</details>

---

## Contributing

GitIngest is open source and we welcome contributions.

- 🌟 **Star the repository** – Help others discover GitIngest
- 🐛 **Report bugs** – [Open an issue](https://github.com/ShreyPurohit/gitingest-vsextension/issues)
- 💡 **Suggest features** – Share ideas via [GitHub Discussions](https://github.com/ShreyPurohit/gitingest-vsextension/discussions) or issues
- 🔧 **Contribute code** – See **[CONTRIBUTING.md](CONTRIBUTING.md)** for development setup, code style, and how to submit pull requests

---

## 📜 License

This project is licensed under the **MIT License**. See the [LICENSE](LICENSE) file for complete details.

---

## 🙌 Acknowledgments

💙 [GitIngest](https://gitingest.org/) – Core engine.  
💙 **VS Code API** – Enabling smooth integration.

<p align="center">
  <strong>Made with ❤️ for developers worldwide.</strong>
</p>

> ⭐ If this extension helped you, please consider giving it a star on the [GitHub](https://github.com/ShreyPurohit/gitingest-vsextension/) and marketplace!
