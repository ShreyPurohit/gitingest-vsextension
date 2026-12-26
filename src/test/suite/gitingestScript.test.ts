import * as assert from 'assert';
import { spawn, spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { IngestOptions, StagingInfo } from '../../types';
import { extractGitingestJsonPayload } from '../../utils/gitingestPayload';
import { normalizeIngestOptions, serializeIngestOptions } from '../../utils/ingestOptions';
import { PythonHandler } from '../../utils/pythonHandler';
import { toGlobPattern } from '../../utils/treeParser';

const SCRIPT = path.resolve(__dirname, '../../../src/gitingest-script.py');
const MANY = Array.from({ length: 1500 }, (_, i) => `many/some-longer-file-name-${i}.ts`);

const FILES: Record<string, string> = {
    '.gitignore': '*.local\n/src/private.txt\n/logs/*\n!/logs/keep.txt\n/generated/*\n',
    'README.md': 'root',
    'docs/README.md': 'docs',
    'package-lock.json': '{}',
    'logo.svg': '<svg/>',
    'build/gen.ts': 'gen',
    'build/other.ts': 'other',
    'app/[slug]/page.tsx': 'page',
    'app/s/page.tsx': 'decoy',
    'with space/a, b.ts': 'comma',
    'ünï/ø.ts': 'unicode',
    'secret.local': 'secret',
    'src/index.ts': 'index',
    'src/private.txt': 'private',
    'src/db.local': 'secret',
    'my notes.txt': 'notes',
    'my file.ts': 'kept',
    'notes.txt': 'kept',
    'logs/drop.txt': 'drop',
    'logs/keep.txt': 'keep',
    'generated/api.ts': 'api',
    'digest (1).txt': 'old digest',
    'gitingest-ingest/src/index.ts': 'staged copy',
    'gitingest-ingest/src/private.txt': 'ignored where it came from',
    'gitingest-ingest/src/db.local': 'ignored',
    'gitingest-ingest/.env.local': 'staged on purpose',
    'gitingest-ingest/package-lock.json': 'staged on purpose',
};

type Run = { status: number | null; stderr: string; summary: string; files: string[] };

/** Runs the real script against the real engine, the way the extension does. */
describe('gitingest-script.py', function () {
    this.timeout(120000);

    let root: string;
    let repo: string;
    let python: string;
    const runs: Record<string, Run> = {};

    function run(folder: string, options: Partial<IngestOptions>, staging?: StagingInfo) {
        return new Promise<Run>((resolve, reject) => {
            const child = spawn(python, [SCRIPT, folder], {
                cwd: os.homedir(),
                env: { ...process.env, PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1' },
            });
            let stdout = '';
            let stderr = '';
            child.stdout.setEncoding('utf8').on('data', (chunk) => (stdout += chunk));
            child.stderr.setEncoding('utf8').on('data', (chunk) => (stderr += chunk));
            child.on('error', reject);
            child.on('close', (status) => {
                const data =
                    status === 0
                        ? JSON.parse(extractGitingestJsonPayload(stdout))
                        : { summary: '', content: '' };
                const files = [...data.content.matchAll(/^FILE: (.+)$/gm)].map((m) => m[1]);
                resolve({ status, stderr, summary: data.summary, files: files.sort() });
            });
            child.stdin.on('error', () => undefined);
            child.stdin.end(serializeIngestOptions(normalizeIngestOptions(options), staging) ?? '');
        });
    }

    const select = (...files: string[]) => files.map((file) => toGlobPattern(file, false));

    before(async function () {
        const handler = PythonHandler.getInstance();
        await handler.verifyPythonInstallation();
        python = (handler as unknown as { pythonCmd: string }).pythonCmd;
        if (spawnSync(python, ['-c', 'import gitingest']).status !== 0) {
            // CI installs the engine, so there a missing one is a failure, not a skip.
            assert.ok(!process.env.CI, 'gitingest is not installed');
            this.skip();
        }

        root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'gitingest-test-')));
        // A folder named after a Git host must not be mistaken for a remote URL.
        repo = path.join(root, 'github.com', 'acme', 'tool');
        fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
        for (const [name, text] of [
            ...Object.entries(FILES),
            ...MANY.map((file) => [file, 'x'] as const),
        ]) {
            fs.mkdirSync(path.dirname(path.join(repo, name)), { recursive: true });
            fs.writeFileSync(path.join(repo, name), text);
        }

        // gitingest does not look below 20 folder levels.
        const deep = path.join(root, 'deep');
        fs.mkdirSync(path.join(deep, ...'abcdefghijklmnopqrstu'), { recursive: true });
        fs.writeFileSync(path.join(deep, 'top.ts'), 'x');

        const folder = path.join(repo, 'gitingest-ingest');
        const staging = { folder, files: ['.env.local', 'package-lock.json'] };
        const picked = Object.keys(FILES).filter((name) => /^(README|package|logo)/.test(name));
        // The first run may download gitingest's tokenizer; the rest share its cache.
        runs.whole = await run(repo, { excludePatterns: ['my notes.txt', 'many/'] }, staging);
        const started = {
            selected: run(repo, {
                includePatterns: select(
                    ...picked,
                    'build/gen.ts',
                    'app/[slug]/page.tsx',
                    'with space/a, b.ts',
                    'ünï/ø.ts',
                    'secret.local',
                    'deleted.ts',
                ),
            }),
            filtered: run(repo, {
                includePatterns: select('README.md', 'logo.svg'),
                excludePatterns: ['*.svg'],
            }),
            folder: run(repo, { includePatterns: [toGlobPattern('src', true)] }),
            subfolder: run(path.join(repo, 'src'), {}),
            ignoredFolder: run(path.join(repo, 'generated'), {}),
            staged: run(folder, {}, staging),
            many: run(repo, { includePatterns: select(...MANY) }),
            gone: run(path.join(root, 'gone'), {}),
            deep: run(deep, {}),
        };
        for (const [name, pending] of Object.entries(started)) {
            runs[name] = await pending;
        }
    });

    after(() => root && fs.rmSync(root, { recursive: true, force: true }));

    it('digests every selected file, and nothing else', () => {
        assert.deepStrictEqual(
            runs.selected.files,
            [
                'README.md',
                'app/[slug]/page.tsx',
                'build/gen.ts',
                'logo.svg',
                'package-lock.json',
                'secret.local',
                'with space/a, b.ts',
                'ünï/ø.ts',
            ].sort(),
            runs.selected.stderr,
        );
    });

    it('names selected files it could not include', () => {
        assert.match(runs.selected.summary, /not in this digest[^]*- deleted\.ts\n$/);
        assert.deepStrictEqual(runs.filtered.files, ['README.md']);
        assert.match(runs.filtered.summary, /- logo\.svg\n$/);
        assert.doesNotMatch(runs.whole.summary, /not in this digest/);
    });

    it('applies ignore rules, exclusions and `!` exceptions to a whole repository', () => {
        assert.deepStrictEqual(
            runs.whole.files,
            [
                'README.md',
                'app/[slug]/page.tsx',
                'app/s/page.tsx',
                'docs/README.md',
                'logs/keep.txt',
                'my file.ts',
                'notes.txt',
                'src/index.ts',
                'with space/a, b.ts',
                'ünï/ø.ts',
            ].sort(),
            runs.whole.stderr,
        );
    });

    it('keeps applying ignore rules inside a selected folder', () => {
        assert.deepStrictEqual(runs.folder.files, ['src/index.ts']);
    });

    it('applies the parent .gitignore when a subfolder is analyzed', () => {
        assert.deepStrictEqual(runs.subfolder.files, ['index.ts']);
    });

    it('still digests a folder the parent ignores when it is analyzed directly', () => {
        assert.deepStrictEqual(runs.ignoredFolder.files, ['api.ts']);
    });

    it('judges staged copies by their origin but keeps files staged one by one', () => {
        assert.deepStrictEqual(
            runs.staged.files,
            ['.env.local', 'package-lock.json', 'src/index.ts'],
            runs.staged.stderr,
        );
    });

    it('accepts a selection too long for a Windows command line', () => {
        assert.strictEqual(runs.many.files.length, MANY.length, runs.many.stderr);
    });

    it('says so when the engine stops at one of its limits', () => {
        assert.match(runs.deep.summary, /may be incomplete.*20 folder levels/);
        assert.doesNotMatch(runs.whole.summary, /incomplete/);
    });

    it('explains a folder that cannot be opened', () => {
        assert.strictEqual(runs.gone.status, 1);
        assert.match(runs.gone.stderr, /cannot open folder to analyze/);
    });

    it('resolves Python to an absolute path so it is never searched for in a repository', () => {
        assert.ok(path.isAbsolute(python) && fs.existsSync(python), python);
    });
});
