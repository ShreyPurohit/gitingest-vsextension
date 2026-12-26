import * as assert from 'assert';
import * as path from 'path';
import * as vscode from 'vscode';
import { ERROR_MESSAGES } from '../../config';
import { OsUtils } from '../../utils/osUtils';
import { PythonHandler } from '../../utils/pythonHandler';

/** The parts of PythonHandler these tests replace or read. */
interface Internals {
    pythonCmd: string;
    isGitIngestInstalled(cmd: string): Promise<boolean>;
    findPythonCommand(): Promise<string>;
    verifyGitIngest(): Promise<boolean>;
}

describe('PythonHandler setup', function () {
    this.timeout(30000);

    const getPythonCommands = OsUtils.getPythonCommands;
    const showInformationMessage = vscode.window.showInformationMessage;

    /** A handler of its own: the shared one keeps the interpreter it found. */
    const createHandler = (overrides: Partial<Internals> = {}) =>
        Object.assign(Object.create(PythonHandler.prototype), overrides) as Internals;

    const answerInstallPrompt = (answer: string | undefined) => {
        const prompts: string[] = [];
        Object.assign(vscode.window, {
            showInformationMessage: async (message: string, options: vscode.MessageOptions) => {
                prompts.push(`${message} ${options.detail}`);
                return answer;
            },
        });
        return prompts;
    };

    afterEach(() => {
        OsUtils.getPythonCommands = getPythonCommands;
        Object.assign(vscode.window, { showInformationMessage });
    });

    it('asks once for panels that start together, and installs nothing when declined', async () => {
        const prompts = answerInstallPrompt(undefined);
        // An interpreter that does not exist: an attempt to install would fail differently.
        const missing = path.resolve('no-such-python');
        const handler = createHandler({
            pythonCmd: missing,
            isGitIngestInstalled: async () => false,
        });
        const results = await Promise.allSettled([
            handler.verifyGitIngest(),
            handler.verifyGitIngest(),
        ]);
        for (const result of results) {
            assert.ok(result.status === 'rejected');
            assert.strictEqual(result.reason.message, ERROR_MESSAGES.INSTALL_DECLINED);
        }
        assert.strictEqual(prompts.length, 1);
        assert.ok(prompts[0].includes(missing), 'names the Python it would install into');

        // Declining is not remembered.
        await assert.rejects(handler.verifyGitIngest());
        assert.strictEqual(prompts.length, 2);
    });

    it('does not ask when gitingest is there', async () => {
        const prompts = answerInstallPrompt('Install');
        await createHandler({ isGitIngestInstalled: async () => true }).verifyGitIngest();
        assert.deepStrictEqual(prompts, []);
    });

    it('prefers a Python that has gitingest, then the first one, not the fastest', async () => {
        const real = await createHandler().findPythonCommand();
        /** Answers like the probe does, `delay` seconds later. */
        const fake = (name: string, delay: number, hasGitIngest: boolean, supported = true) => ({
            cmd: real,
            args: [
                '-c',
                `import time; time.sleep(${delay}); print(${supported ? 'True' : 'False'}); ` +
                    `print(r"${path.resolve(name)}"); print(${hasGitIngest ? 'True' : 'False'})`,
            ],
        });
        const choose = (...candidates: { cmd: string; args: string[] }[]) => {
            OsUtils.getPythonCommands = () => candidates;
            return createHandler()
                .findPythonCommand()
                .then((found) => path.basename(found));
        };
        const broken = { cmd: path.resolve('no-such-python'), args: [] };

        assert.strictEqual(
            await choose(
                broken,
                fake('old', 0, true, false),
                fake('a', 0.5, false),
                fake('b', 0, false),
            ),
            'a',
        );
        assert.strictEqual(await choose(fake('a', 0, false), fake('b', 0.5, true)), 'b');
        await assert.rejects(choose(broken, fake('old', 0, true, false)), {
            message: ERROR_MESSAGES.PYTHON_NOT_INSTALLED,
        });
    });
});
