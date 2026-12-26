# Contributing to GitIngest Extension

Thank you for your interest in contributing to GitIngest Extension. This document will help you get started.

## How to Contribute

- **Report bugs** – Open an [issue](https://github.com/ShreyPurohit/gitingest-vsextension/issues) with steps to reproduce and your environment (OS, VS Code version, Python version).
- **Suggest features** – Use [GitHub Discussions](https://github.com/ShreyPurohit/gitingest-vsextension/discussions) or open an issue with the "enhancement" label.
- **Submit code** – Follow the development setup below, then open a pull request.

## Development Setup

You need Node.js 22 or newer and Python 3.8 or newer. The script tests run the real engine, so install it once with `python -m pip install gitingest==0.3.1`.

1. **Clone the repository**

    ```bash
    git clone https://github.com/ShreyPurohit/gitingest-vsextension.git
    cd gitingest-vsextension
    ```

2. **Install dependencies**

    ```bash
    npm install
    ```

3. **Build the extension**

    ```bash
    npm run compile
    ```

    This runs type-check, lint, and esbuild. Output is in `dist/extension.js`.

4. **Run the extension**
    - Open the repo folder in VS Code.
    - Press `F5` or use **Run > Start Debugging** to launch the Extension Development Host with the extension loaded.

5. **Run tests**

    ```bash
    npm run test
    ```

    Runs the test suite in the VS Code test environment. Ensure the extension is built first (`npm run compile` or `node esbuild.js`) so `dist/extension.js` is up to date.

6. **Coverage (optional)**

    ```bash
    npm run coverage
    ```

    Writes an HTML report under `coverage/` for production sources in `src/` only.

7. **Package a VSIX (optional)**
    ```bash
    npm run vsix
    ```
    Typechecks, lints, builds for production, and produces `gitingest-<version>.vsix`.

## Continuous integration

Every push to `main` and every pull request into `main` runs the **CI** workflow:

| Job          | What it checks                                       |
| ------------ | ---------------------------------------------------- |
| Lint & build | Prettier, ESLint, TypeScript, production esbuild     |
| Test         | Extension tests on Ubuntu and Windows                |
| Coverage     | Source coverage report (uploaded as an artifact)     |
| Package VSIX | Builds a `.vsix` artifact after quality + tests pass |

Tagged releases (`v*`) and manual **Release** workflow runs only:

1. Run all CI jobs above
2. Optionally attach the `.vsix` they built and tested to a **GitHub Release**

The release notes come from that version's section in `CHANGELOG.md`, so write it before tagging. The run fails if the section is missing or empty. Running it again for an existing release replaces any notes you edited on GitHub.

That step does **not** need marketplace credentials. Publishing to stores is separate because each store has its own account:

| Target                    | Authentication                                                                                        |
| ------------------------- | ----------------------------------------------------------------------------------------------------- |
| Visual Studio Marketplace | Trusted Publishing: GitHub Actions gets a short-lived credential, so no token is stored               |
| Open VSX                  | `OVSX_PAT` repository secret, from [open-vsx.org → tokens](https://open-vsx.org/user-settings/tokens) |

One-time Marketplace setup, by the publisher owner on the [publisher management page](https://marketplace.visualstudio.com/manage) under **Trusted Publishing → Create**:

| Field            | Value                   |
| ---------------- | ----------------------- |
| Repository owner | `ShreyPurohit`          |
| Repository       | `gitingest-vsextension` |
| Workflow         | `publish.yml`           |
| Environment      | _(leave empty)_         |

The **Publish** workflow also runs all CI jobs first. Start it from the Actions tab and choose Marketplace, Open VSX, or both.

Marketplace personal access tokens (`vsce publish --pat`) stop working when Azure DevOps [retires global tokens on January 27, 2027](https://code.visualstudio.com/api/working-with-extensions/publishing-extension). If the workflow is unavailable, upload the `.vsix` by hand on the publisher management page.

## Code Style

- **TypeScript** – Use the project’s `tsconfig.json` and avoid `any` where possible.
- **Linting** – Run `npm run lint` (ESLint). Fix any reported issues before submitting.
- **Formatting** – Run `npm run format` (Prettier) to keep style consistent.

## Pull Request Process

1. Fork the repo and create a branch from `main` (e.g. `fix/issue-123` or `feat/reingest-docs`).
2. Make your changes, add or update tests if applicable.
3. Run `npm run compile` and `npm run test` and fix any failures.
4. Run `npm run format` and commit the result.
5. Open a PR against `main` with a clear description and, if relevant, a link to the issue.
6. Address review feedback. Once approved, maintainers will merge.

By contributing, you agree that your contributions will be licensed under the same [MIT License](LICENSE) that covers this project.

## Questions

- **Bugs or features:** [GitHub Issues](https://github.com/ShreyPurohit/gitingest-vsextension/issues)
- **General contact:** You can reach out via the email in the [bugs](https://github.com/ShreyPurohit/gitingest-vsextension/blob/main/package.json) field in `package.json`.

Thanks for helping make GitIngest Extension better.
