import * as assert from 'assert';
import * as vscode from 'vscode';
import { WorkspaceService } from '../../services/workspaceService';

describe('staging folder', () => {
    let root: vscode.Uri;
    let staging: vscode.Uri;

    const write = (name: string) =>
        vscode.workspace.fs.writeFile(vscode.Uri.joinPath(root, name), Buffer.from('x'));
    const exists = (name: string) =>
        vscode.workspace.fs.stat(vscode.Uri.joinPath(staging, name)).then(
            () => true,
            () => false,
        );

    before(async () => {
        const folder = vscode.workspace.workspaceFolders?.[0];
        assert.ok(folder, 'the test host must open a workspace, see .vscode-test.mjs');
        root = folder.uri;
        staging = vscode.Uri.joinPath(root, 'gitingest-ingest');

        const state = new Map<string, unknown>();
        WorkspaceService.setContext({
            workspaceState: {
                get: (key: string) => state.get(key),
                update: async (key: string, value: unknown) => void state.set(key, value),
            },
        } as unknown as vscode.ExtensionContext);

        await write('pkg/a.ts');
        await write('pkg/node_modules/dep/index.js');
        await write('pkg/.env.local');
    });

    after(async () => {
        for (const uri of [staging, vscode.Uri.joinPath(root, 'pkg')]) {
            await vscode.workspace.fs.delete(uri, { recursive: true });
        }
    });

    it('leaves node_modules behind and remembers files staged one by one', async () => {
        await WorkspaceService.addToIngest(vscode.Uri.joinPath(root, 'pkg'), { notify: false });
        assert.strictEqual(await exists('pkg/a.ts'), true);
        assert.strictEqual(await exists('pkg/node_modules'), false);
        assert.deepStrictEqual(WorkspaceService.getStagingInfo(root.fsPath), {
            folder: staging.fsPath,
            files: [],
        });

        const single = vscode.Uri.joinPath(root, 'pkg', '.env.local');
        await WorkspaceService.addToIngest(single, { notify: false });
        assert.deepStrictEqual(WorkspaceService.getStagingInfo(staging.fsPath)?.files, [
            'pkg/.env (1).local',
        ]);
    });
});
