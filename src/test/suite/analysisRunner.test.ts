import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { AnalysisRunner } from '../../services/analysisRunner';
import { AnalysisService } from '../../services/analysisService';
import { handleWebviewMessage } from '../../services/messageHandler';
import { WebviewService } from '../../services/webviewService';
import { PythonHandler } from '../../utils/pythonHandler';

/** Stands in for gitingest-script.py; marker files in the folder steer it. */
const FAKE_SCRIPT = `
import json, os, sys, time
folder = sys.argv[1]
has = lambda name: os.path.exists(os.path.join(folder, name))
with open(os.path.join(folder, "pid"), "w") as f:
    f.write(str(os.getpid()))
while has("wait"):
    time.sleep(0.05)
if has("fail"):
    print("2026 | INFO | noise", file=sys.stderr)
    sys.exit("Error: it broke")
data = {"summary": folder, "tree": "", "content": sys.stdin.read()}
print("__GITINGEST_JSON_START__")
print(json.dumps(data))
print("__GITINGEST_JSON_END__")
`;

describe('AnalysisRunner', function () {
    this.timeout(30000);

    let root: string;
    let script: string;
    const handler = PythonHandler.getInstance();
    const createPanel = WebviewService.createAnalysisPanel;
    const panels: vscode.WebviewPanel[] = [];

    const folder = (name: string, ...markers: string[]) => {
        const target = path.join(root, name);
        fs.mkdirSync(target, { recursive: true });
        markers.forEach((marker) => fs.writeFileSync(path.join(target, marker), ''));
        return target;
    };

    /** Start an analysis; the panel is there as soon as `open` returns its promise. */
    const open = (targetPath: string) => {
        const done = AnalysisRunner.open('test', { targetPath, statusMessage: 'Working' });
        return { panel: panels[panels.length - 1], done };
    };

    const startedPid = async (target: string) => {
        const file = path.join(target, 'pid');
        while (!fs.existsSync(file) || !fs.readFileSync(file, 'utf8')) {
            await new Promise((resolve) => setTimeout(resolve, 20));
        }
        return Number(fs.readFileSync(file, 'utf8'));
    };

    const waitForExit = async (pid: number) => {
        for (;;) {
            try {
                process.kill(pid, 0);
            } catch {
                return;
            }
            await new Promise((resolve) => setTimeout(resolve, 20));
        }
    };

    before(async () => {
        const workspace = vscode.workspace.workspaceFolders?.[0];
        assert.ok(workspace, 'the test host must open a workspace, see .vscode-test.mjs');
        root = path.join(workspace.uri.fsPath, 'runner');
        script = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitingest-runner-')), 'fake.py');
        fs.writeFileSync(script, FAKE_SCRIPT);
        AnalysisService.setScriptPath({
            asAbsolutePath: () => script,
        } as unknown as vscode.ExtensionContext);

        // These tests need Python, but neither gitingest nor its installation.
        await handler.verifyPythonInstallation();
        Object.assign(handler, { userSitePackages: true, gitIngestVerified: true });

        WebviewService.createAnalysisPanel = (title) => {
            const panel = createPanel.call(WebviewService, title);
            panels.push(panel);
            return panel;
        };
    });

    after(() => {
        WebviewService.createAnalysisPanel = createPanel;
        Object.assign(handler, { userSitePackages: false, gitIngestVerified: false });
        panels.forEach((panel) => panel.dispose());
        fs.rmSync(root, { recursive: true, force: true });
        fs.rmSync(path.dirname(script), { recursive: true, force: true });
    });

    it('closing one panel stops its own process and leaves the other running', async () => {
        const [one, two] = [folder('one', 'wait'), folder('two', 'wait')];
        const first = open(one);
        const second = open(two);
        const [firstPid] = await Promise.all([startedPid(one), startedPid(two)]);

        await handleWebviewMessage({ command: 'cancel' }, first.panel);
        await first.done; // settles quietly: no error, no write to the closed panel
        await waitForExit(firstPid);

        fs.rmSync(path.join(two, 'wait'));
        await second.done;
        assert.strictEqual(WebviewService.getPanelState(second.panel)?.data.summary, two);
    });

    it('shows a short reason, and Retry repeats the same folder and filters', async () => {
        const target = folder('broken', 'fail');
        const { panel, done } = open(target);
        await done;
        assert.ok(panel.webview.html.includes('>it broke<'), panel.webview.html.slice(-600));
        assert.ok(!panel.webview.html.includes('INFO'));

        fs.rmSync(path.join(target, 'fail'));
        await handleWebviewMessage({ command: 'retry' }, panel);
        assert.strictEqual(WebviewService.getPanelState(panel)?.ingestedPath, target);

        const options = { includePatterns: ['*.md'] };
        await handleWebviewMessage({ command: 'reIngest', options }, panel);
        await handleWebviewMessage({ command: 'retry' }, panel);
        assert.match(WebviewService.getPanelState(panel)?.data.content ?? '', /\*\.md/);
    });

    it('a newer run in the same panel replaces the older one', async () => {
        const target = folder('twice', 'wait');
        const { panel, done } = open(target);
        const pid = await startedPid(target);
        const again = AnalysisRunner.rerun(panel, { options: { includePatterns: ['new'] } });
        await done;
        await waitForExit(pid);
        fs.rmSync(path.join(target, 'wait'));
        await again;
        assert.match(WebviewService.getPanelState(panel)?.data.content ?? '', /new/);
    });

    it('panels that start together look for Python once', async () => {
        const fresh = Object.create(PythonHandler.prototype) as PythonHandler;
        let lookups = 0;
        Object.assign(fresh, {
            pythonCmd: '',
            findPythonCommand: async () => `python-${(lookups += 1)}`,
        });
        await Promise.all([fresh.verifyPythonInstallation(), fresh.verifyPythonInstallation()]);
        await fresh.verifyPythonInstallation();
        assert.strictEqual(lookups, 1);
        assert.strictEqual((fresh as unknown as { pythonCmd: string }).pythonCmd, 'python-1');
    });
});
