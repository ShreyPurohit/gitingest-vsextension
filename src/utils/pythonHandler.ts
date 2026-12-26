import { spawn, ChildProcess } from 'child_process';
import * as os from 'os';
import * as path from 'path';
import { StringDecoder } from 'string_decoder';
import * as vscode from 'vscode';
import { ERROR_MESSAGES } from '../config';
import { throwIfAborted } from './abort';
import { logger } from './logger';
import { OsUtils } from './osUtils';
import { stripAnsi, summarizePythonError } from './pythonError';

type RunResult = { stdout: string; stderr: string; code: number };

interface RunOptions {
    /** Text for the child's stdin. */
    input?: string;
    /** Aborting kills the child and rejects at once. */
    signal?: AbortSignal;
}

async function killProcess(child: ChildProcess): Promise<void> {
    if (!child.pid) {
        return;
    }
    try {
        if (OsUtils.isWindows()) {
            // child.kill() leaves grandchildren behind on Windows.
            await OsUtils.killProcessTree(child.pid);
        } else {
            child.kill('SIGKILL');
        }
    } catch (error) {
        logger().warn(`${ERROR_MESSAGES.PROCESS_KILL_FAILED}: ${error}`);
    }
}

function runCommand(
    cmd: string,
    args: string[],
    { input = '', signal }: RunOptions = {},
): Promise<RunResult> {
    return new Promise((resolve, reject) => {
        throwIfAborted(signal);
        const child = spawn(cmd, args, {
            // Never the analyzed folder: see OsUtils.getSafeSpawnCwd.
            cwd: OsUtils.getSafeSpawnCwd(),
            shell: false,
            env: {
                ...process.env,
                PYTHONUTF8: '1',
                PYTHONIOENCODING: 'utf-8',
                // Without any Python, Windows' `py` would download and install one.
                PYTHON_MANAGER_AUTOMATIC_INSTALL: 'false',
            },
        });
        const onAbort = () => {
            reject(signal?.reason);
            void killProcess(child);
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        // A child that exits early closes the pipe; its exit code tells the story.
        child.stdin.on('error', () => undefined);
        child.stdin.end(input);
        let stdout = '';
        let stderr = '';
        const stdoutDecoder = new StringDecoder('utf8');
        const stderrDecoder = new StringDecoder('utf8');

        child.stdout.on('data', (data) => {
            stdout += stdoutDecoder.write(data);
        });
        child.stderr.on('data', (data) => {
            stderr += stderrDecoder.write(data);
        });
        child.on('error', (err) => {
            signal?.removeEventListener('abort', onAbort);
            reject(err);
        });
        child.on('close', (code) => {
            signal?.removeEventListener('abort', onAbort);
            if (signal?.aborted) {
                return;
            }
            stdout += stdoutDecoder.end();
            stderr += stderrDecoder.end();
            if (code === 0) {
                resolve({ stdout, stderr, code: code ?? 0 });
            } else {
                // Probes are expected to fail; AnalysisRunner reports real failures as errors.
                logger().info(`${cmd} exited with code ${code}\n${stripAnsi(stderr || stdout)}`);
                reject(
                    new Error(
                        summarizePythonError(stderr || stdout) ||
                            `Command failed: ${cmd} ${args.join(' ')}`,
                    ),
                );
            }
        });
    });
}

/**
 * Fixed path for the gitingest virtual environment.
 * Located in the user's home directory so it is shared across all projects
 * and never pollutes any workspace. Works on all OS via os.homedir().
 */
const GITINGEST_VENV_PATH = path.join(os.homedir(), '.gitingest-venv');

/**
 * What a new installation gets. A later minor version could change the engine
 * internals the script hooks into. Versions already installed are left alone.
 */
const GITINGEST_SPEC = 'gitingest>=0.3.1,<0.4';

/** Prints whether gitingest supports this Python, its absolute path, and whether gitingest is there. */
const PYTHON_PROBE =
    'import sys, importlib.util as u; print(sys.version_info >= (3, 8)); print(sys.executable); print(u.find_spec("gitingest") is not None)';

/** A launcher that hangs must not block the others. */
const PROBE_TIMEOUT_MS = 20_000;

export class PythonHandler {
    private static instance: PythonHandler;
    private pythonCmd: string = '';
    private venvPython: string = '';
    private userSitePackages: boolean = false;
    private gitIngestVerified: boolean = false;
    /** Shared by panels that start together: one interpreter, one installation. */
    private pendingLookup: Promise<string> | undefined;
    private pendingSetup: Promise<void> | undefined;

    private constructor() {}

    public static getInstance(): PythonHandler {
        if (!PythonHandler.instance) {
            PythonHandler.instance = new PythonHandler();
        }
        return PythonHandler.instance;
    }

    /**
     * Resolve the absolute path of a Python interpreter, so later runs never search for it.
     * The first candidate that has gitingest wins, else the first that works, whichever
     * answers sooner: the choice must not vary between sessions.
     */
    private async findPythonCommand(): Promise<string> {
        const candidates = OsUtils.getPythonCommands();
        const attempts = candidates.map(async ({ cmd, args }) => {
            const res = await runCommand(cmd, [...args, '-c', PYTHON_PROBE], {
                signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
            });
            const [supported, executable = '', hasGitIngest] = res.stdout.split(/\r?\n/);
            return {
                usable: supported === 'True' && path.isAbsolute(executable),
                executable,
                hasGitIngest: hasGitIngest === 'True',
            };
        });
        const found = (await Promise.allSettled(attempts))
            .flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
            .filter((python) => python.usable);
        const python = found.find((candidate) => candidate.hasGitIngest) ?? found[0];
        if (!python) {
            throw new Error(ERROR_MESSAGES.PYTHON_NOT_INSTALLED);
        }
        return python.executable;
    }

    private async isGitIngestInstalled(cmd: string): Promise<boolean> {
        try {
            await runCommand(cmd, ['-c', 'import gitingest']);
            return true;
        } catch {
            return false;
        }
    }

    private async createVenvAtPath(targetPath: string): Promise<void> {
        // Try built-in venv module first
        try {
            await runCommand(this.pythonCmd, ['-c', 'import venv']);
            await runCommand(this.pythonCmd, ['-m', 'venv', targetPath]);
            return;
        } catch {
            // venv module unavailable; try virtualenv
        }

        // Install and use virtualenv as fallback
        await runCommand(this.pythonCmd, ['-m', 'pip', 'install', '--user', 'virtualenv']);
        await runCommand(this.pythonCmd, ['-m', 'virtualenv', targetPath]);
    }

    private async confirmInstall(): Promise<boolean> {
        const install = 'Install';
        const answer = await vscode.window.showInformationMessage(
            'GitIngest needs the Python package "gitingest". Install it now?',
            {
                modal: true,
                detail: `This downloads gitingest and the packages it needs from the Python package index, for your user account only.\n\nPython: ${this.pythonCmd}\nIf that Python does not allow it, a separate environment is created in ${GITINGEST_VENV_PATH}.`,
            },
            install,
        );
        return answer === install;
    }

    /**
     * Ensures gitingest is available. Strategy (in order):
     * 1. Check if gitingest is already importable from system/user Python
     * 2. Check if ~/.gitingest-venv already has gitingest
     * 3. Ask before installing anything
     * 4. Try pip install --user (works on some systems)
     * 5. Create ~/.gitingest-venv and install gitingest there
     */
    private async ensureGitIngest(): Promise<void> {
        // 1. Already available in system/user Python?
        if (await this.isGitIngestInstalled(this.pythonCmd)) {
            this.userSitePackages = true;
            return;
        }

        // 2. Already available in the shared venv?
        const venvPython = OsUtils.getVenvPythonPath(GITINGEST_VENV_PATH);
        if (await this.isGitIngestInstalled(venvPython)) {
            this.venvPython = venvPython;
            return;
        }

        // 3. Not remembered when declined, so Retry asks again
        if (!(await this.confirmInstall())) {
            throw new Error(ERROR_MESSAGES.INSTALL_DECLINED);
        }

        // 4. Try user site-packages installation (may fail on externally-managed Python)
        try {
            await runCommand(this.pythonCmd, ['-m', 'pip', 'install', '--user', GITINGEST_SPEC]);
            this.userSitePackages = true;
            return;
        } catch {
            // Expected on PEP 668 externally-managed Python; fall through
        }

        // 5. Create shared venv in home directory and install gitingest
        try {
            await this.createVenvAtPath(GITINGEST_VENV_PATH);
            this.venvPython = OsUtils.getVenvPythonPath(GITINGEST_VENV_PATH);
            await runCommand(this.venvPython, ['-m', 'pip', 'install', '--upgrade', 'pip']);
            await runCommand(this.venvPython, ['-m', 'pip', 'install', GITINGEST_SPEC]);
        } catch {
            throw new Error(
                'Failed to install GitIngest. Please ensure you have internet connectivity and Python 3 with venv support, then try again.',
            );
        }
    }

    public async verifyPythonInstallation(): Promise<boolean> {
        if (!this.pythonCmd) {
            this.pendingLookup ??= this.findPythonCommand().finally(() => {
                this.pendingLookup = undefined;
            });
            this.pythonCmd = await this.pendingLookup;
        }
        return true;
    }

    public async verifyGitIngest(): Promise<boolean> {
        if (this.gitIngestVerified) {
            return true;
        }
        this.pendingSetup ??= this.ensureGitIngest().finally(() => {
            this.pendingSetup = undefined;
        });
        try {
            await this.pendingSetup;
        } catch (error) {
            this.resetState(); // Retry looks for Python again; it may be a new one.
            throw error;
        }
        this.gitIngestVerified = true;
        logger().info(`Using ${this.getScriptPython()}`);
        return true;
    }

    private getScriptPython(): string {
        return this.userSitePackages ? this.pythonCmd : this.venvPython;
    }

    /**
     * Runs the script; aborting `signal` kills it.
     * The script itself changes into args[0] (repo path); see gitingest-script.py.
     * `input` goes to the script's stdin: a large selection would not fit in Windows' command line.
     * If the Python binary has been removed (e.g. venv deleted), sets up again and retries once.
     */
    public async runScript(
        scriptPath: string,
        args: string[],
        options: RunOptions,
    ): Promise<string> {
        const run = () => runCommand(this.getScriptPython(), [scriptPath, ...args], options);
        try {
            const { stdout, stderr } = await run();
            logger().debug(stripAnsi(stderr));
            return stdout;
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
                throw error;
            }
            this.resetState();
            await this.verifyPythonInstallation();
            await this.verifyGitIngest();
            return (await run()).stdout;
        }
    }

    private resetState(): void {
        this.pythonCmd = '';
        this.venvPython = '';
        this.userSitePackages = false;
        this.gitIngestVerified = false;
    }
}
