import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from '@vscode/test-cli';

// Tests run in a workspace of their own. It is a Git repository, so the Source Control
// tests do not pick up this project's changes.
const workspaceFolder = '.vscode-test/workspace';
mkdirSync(workspaceFolder, { recursive: true });
execFileSync('git', ['init', '--quiet', workspaceFolder]);

export default defineConfig({
    tests: [
        {
            files: 'out/test/**/*.test.js',
            mocha: {
                ui: 'bdd',
                timeout: 10000,
            },
            // Pin to a cached Electron build so local/CI runs don't re-download latest.
            version: '1.140.0',
            workspaceFolder,
            // Reduce D-Bus/GPU noise and improve stability in headless CI (e.g. GitHub Actions)
            launchArgs: [
                '--disable-gpu',
                '--no-sandbox',
                '--disable-dev-shm-usage',
                // A window restored from an older profile would replace `workspaceFolder`.
                `--user-data-dir=${resolve('.vscode-test/profile')}`,
            ],
            srcDir: 'src',
        },
    ],
    coverage: {
        // JSON only here: the CLI cannot exclude the esbuild bundle after remap.
        // scripts/report-src-coverage.mjs filters to production src and prints the summary.
        reporter: ['json'],
        output: './coverage',
    },
});
