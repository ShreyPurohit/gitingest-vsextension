import * as assert from 'assert';
import * as vscode from 'vscode';
import {
    changeScopeChoices,
    filterUrisUnderRelativeFolder,
    resolveScmSelection,
    urisFromScmResourceGroups,
} from '../../utils/scmGroupResources';

function testWorkspace(): vscode.WorkspaceFolder {
    const workspace = vscode.workspace.workspaceFolders?.[0];
    assert.ok(workspace, 'the test host must open a workspace, see .vscode-test.mjs');
    return workspace;
}

describe('scmGroupResources', () => {
    it('collects resourceStates from SCM groups when present', async () => {
        const first = vscode.Uri.file('/workspace/a.ts');
        const second = vscode.Uri.file('/workspace/b.ts');
        const uris = await urisFromScmResourceGroups([
            {
                id: 'workingTree',
                label: 'Changes',
                resourceStates: [{ resourceUri: first }, { resourceUri: second }],
                dispose: () => undefined,
            },
        ]);

        assert.deepStrictEqual(
            uris.map((uri) => uri.fsPath),
            [first.fsPath, second.fsPath],
        );
    });

    it('dedupes URIs across resource states and groups', async () => {
        const shared = vscode.Uri.file('/workspace/shared.ts');
        const other = vscode.Uri.file('/workspace/other.ts');

        const { uris: fromStates } = await resolveScmSelection(
            { resourceUri: shared },
            { resourceUri: shared },
            { resourceUri: other },
        );
        assert.strictEqual(fromStates.length, 2);

        const fromGroups = await urisFromScmResourceGroups([
            {
                id: 'workingTree',
                label: 'Changes',
                resourceStates: [{ resourceUri: shared }],
                dispose: () => undefined,
            },
            {
                id: 'index',
                label: 'Staged Changes',
                resourceStates: [{ resourceUri: shared }, { resourceUri: other }],
                dispose: () => undefined,
            },
        ]);
        assert.strictEqual(fromGroups.length, 2);
    });

    it('returns an empty list for empty args and unknown empty groups', async () => {
        assert.deepStrictEqual((await resolveScmSelection()).uris, []);
        assert.deepStrictEqual(
            await urisFromScmResourceGroups([
                {
                    id: '',
                    label: 'Empty',
                    resourceStates: [],
                    dispose: () => undefined,
                },
            ]),
            [],
        );
    });

    it('resolveScmSelection marks resource states as scoped', async () => {
        const file = vscode.Uri.file('/workspace/src/a.ts');
        const result = await resolveScmSelection({ resourceUri: file });
        assert.strictEqual(result.scopeResolved, true);
        assert.strictEqual(result.uris.length, 1);
        assert.strictEqual(result.uris[0].fsPath, file.fsPath);
    });

    it('resolveScmSelection marks intentional group headers as scoped', async () => {
        const first = vscode.Uri.file('/workspace/src/a.ts');
        const second = vscode.Uri.file('/workspace/lib/b.ts');
        const result = await resolveScmSelection({
            id: 'workingTree',
            label: 'Changes',
            resourceStates: [{ resourceUri: first }, { resourceUri: second }],
            dispose: () => undefined,
        });
        assert.strictEqual(result.scopeResolved, true);
        assert.strictEqual(result.uris.length, 2);
    });

    it('resolveScmSelection leaves marshalled handles unscoped', async () => {
        // Kiro-style un-revived ScmResource: no resourceUri / group fields.
        const handle = {
            $mid: 3,
            groupHandle: 2,
            handle: 1,
            sourceControlHandle: 0,
        } as unknown as vscode.SourceControlResourceGroup;

        const result = await resolveScmSelection(handle);
        assert.strictEqual(result.scopeResolved, false);
    });

    it('changeScopeChoices lists ancestor folders', () => {
        const workspace = testWorkspace();

        const left = vscode.Uri.joinPath(workspace.uri, 'src', 'services', 'a.ts');
        const right = vscode.Uri.joinPath(workspace.uri, 'src', 'utils', 'b.ts');
        const folders = changeScopeChoices([left, right]);
        assert.ok(folders.includes('src'));
        assert.ok(folders.includes('src/services'));
        assert.ok(folders.includes('src/utils'));
    });

    it('changeScopeChoices offers each file, also when all sit in the workspace root', () => {
        const { uri: root } = testWorkspace();
        const uris = ['b.ts', 'a.ts'].map((name) => vscode.Uri.joinPath(root, name));
        assert.deepStrictEqual(changeScopeChoices(uris), ['a.ts', 'b.ts']);
        assert.deepStrictEqual(filterUrisUnderRelativeFolder(uris, 'a.ts'), [uris[1]]);
    });

    it('filterUrisUnderRelativeFolder keeps only the chosen subtree', () => {
        const workspace = testWorkspace();

        const left = vscode.Uri.joinPath(workspace.uri, 'src', 'services', 'a.ts');
        const right = vscode.Uri.joinPath(workspace.uri, 'src', 'utils', 'b.ts');
        const filtered = filterUrisUnderRelativeFolder([left, right], 'src/services');
        assert.strictEqual(filtered.length, 1);
        assert.strictEqual(filtered[0].toString(), left.toString());
    });

    it('changeScopeChoices skips un-relativizable URIs but keeps in-workspace folders (Linux QuickPick regression)', () => {
        const workspace = testWorkspace();

        // A file OUTSIDE every workspace folder: asRelativePath returns its
        // absolute path unchanged. On Linux that path is forward-slashed, so the
        // old `rel === uri.fsPath` guard silently collapsed the whole set and the
        // QuickPick never appeared. The outside file must be skipped WITHOUT
        // discarding the in-workspace folders.
        const outside = vscode.Uri.file('/etc/some-other-repo/store/x.ts');
        const inside = vscode.Uri.joinPath(workspace.uri, 'web-next-app', 'src', 'store', 'x.ts');

        const folders = changeScopeChoices([outside, inside]);
        assert.ok(
            folders.includes('web-next-app/src/store'),
            'in-workspace folder must survive alongside an un-relativizable URI',
        );
        assert.ok(
            !folders.some((f) => f.startsWith('/') || /^[a-zA-Z]:\//.test(f)),
            'no absolute path should leak into the folder choices',
        );
    });

    it('finds changed files with non-ASCII names through the git fallback', async () => {
        const file = vscode.Uri.joinPath(testWorkspace().uri, 'dossier é', 'ünï.ts');
        await vscode.workspace.fs.writeFile(file, Buffer.from('x'));
        try {
            const handle = { $mid: 3 } as unknown as vscode.SourceControlResourceGroup;
            const { uris } = await resolveScmSelection(handle);
            const names = uris.map((uri) => vscode.workspace.asRelativePath(uri, false));
            assert.ok(names.includes('dossier é/ünï.ts'), names.join());
        } finally {
            await vscode.workspace.fs.delete(vscode.Uri.joinPath(file, '..'), { recursive: true });
        }
    });

    it('combines the files one group supplies with those git finds for another', async () => {
        const workspace = testWorkspace().uri;
        const file = vscode.Uri.joinPath(workspace, 'untracked.ts');
        await vscode.workspace.fs.writeFile(file, Buffer.from('x'));
        try {
            const supplied = vscode.Uri.joinPath(workspace, 'supplied.ts');
            const group = { label: '', dispose: () => undefined };
            const uris = await urisFromScmResourceGroups([
                { ...group, id: 'index', resourceStates: [{ resourceUri: supplied }] },
                { ...group, id: 'untracked', resourceStates: [] },
            ]);
            const names = uris.map((uri) => vscode.workspace.asRelativePath(uri, false));
            assert.ok(names.includes('supplied.ts') && names.includes('untracked.ts'), `${names}`);
        } finally {
            await vscode.workspace.fs.delete(file);
        }
    });
});
