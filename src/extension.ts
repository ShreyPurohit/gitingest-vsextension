import * as path from 'path';
import * as vscode from 'vscode';
import {
    COMMANDS,
    ERROR_MESSAGES,
    LAST_INGEST_OPTIONS_KEY,
    LAST_INGESTED_PATH_KEY,
} from './config';
import { AnalysisRunner } from './services/analysisRunner';
import { AnalysisService } from './services/analysisService';
import { WorkspaceService } from './services/workspaceService';
import { resolveFolderTarget } from './utils/folderTarget';
import { withoutNestedPaths } from './utils/ingestPaths';
import { OsUtils } from './utils/osUtils';
import { readReIngestUnavailableReason } from './utils/reIngestAvailability';
import {
    changeScopeChoices,
    filterUrisUnderRelativeFolder,
    resolveScmSelection,
} from './utils/scmGroupResources';
import { toGlobPattern } from './utils/treeParser';

/**
 * For editors that pass an un-revived SCM handle (seen in Kiro, not in 1.5.11:
 * https://github.com/kirodotdev/Kiro/issues/11835): we know every change but not which
 * one was clicked, so ask. Returns [] only when the user dismisses the picker.
 */
async function promptForScmScope(groupUris: vscode.Uri[]): Promise<vscode.Uri[]> {
    if (groupUris.length <= 1) {
        return groupUris;
    }

    const ALL = 'All changes';
    const picked = await vscode.window.showQuickPick([ALL, ...changeScopeChoices(groupUris)], {
        title: 'GitIngest: which changes to ingest?',
        placeHolder:
            'This editor did not report what you clicked. Choose a folder, a file or All changes.',
    });

    if (picked === undefined) {
        return []; // dismissed
    }
    if (picked === ALL) {
        return groupUris;
    }
    return filterUrisUnderRelativeFolder(groupUris, picked);
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
    AnalysisService.setScriptPath(context);
    AnalysisService.setContext(context);
    WorkspaceService.setContext(context);

    context.subscriptions.push(...registerCommands(context));
}

function registerCommands(context: vscode.ExtensionContext): vscode.Disposable[] {
    return [
        vscode.commands.registerCommand(COMMANDS.analyze, handleAnalyze),
        // Explorer / palette: VS Code passes a resource Uri.
        vscode.commands.registerCommand(COMMANDS.analyzeFolder, runAnalyzeFolder),
        vscode.commands.registerCommand(COMMANDS.addToIngest, runAddToIngest),
        // SCM resource / folder / group menus share these entry points.
        vscode.commands.registerCommand(COMMANDS.analyzeFolderFromScm, handleAnalyzeFolderFromScm),
        vscode.commands.registerCommand(COMMANDS.addToIngestFromScm, handleAddToIngestFromScm),
        vscode.commands.registerCommand(COMMANDS.reIngest, () => handleReIngest(context)),
    ];
}

async function handleAnalyze(): Promise<void> {
    const folders = vscode.workspace.workspaceFolders ?? [];
    if (folders.length === 0) {
        vscode.window.showErrorMessage(ERROR_MESSAGES.NO_WORKSPACE);
        return;
    }

    const folder =
        folders.length === 1
            ? folders[0]
            : await vscode.window.showWorkspaceFolderPick({
                  placeHolder: 'Which folder should GitIngest analyze?',
              });
    if (!folder) {
        return; // user dismissed the picker
    }

    await AnalysisRunner.open('GitIngest Analysis', {
        targetPath: folder.uri.fsPath,
        statusMessage: 'Analyzing repository...',
    });
}

async function handleAnalyzeFolderFromScm(
    ...args: Array<vscode.SourceControlResourceState | vscode.SourceControlResourceGroup>
): Promise<void> {
    const { uris: resolved, scopeResolved } = await resolveScmSelection(...args);
    if (resolved.length === 0) {
        vscode.window.showErrorMessage(ERROR_MESSAGES.SCM_UNRESOLVED);
        return;
    }

    // scopeResolved: clicked file/folder URI, or an intentional group header.
    // Otherwise (un-revived marshalled handle, see promptForScmScope) offer a picker.
    const uris = scopeResolved ? resolved : await promptForScmScope(resolved);
    if (uris.length === 0) {
        return; // user dismissed the picker
    }

    const workspaceFolder = vscode.workspace.getWorkspaceFolder(uris[0]);
    if (!workspaceFolder) {
        vscode.window.showErrorMessage(ERROR_MESSAGES.INVALID_FOLDER);
        return;
    }

    for (const uri of uris) {
        const folder = vscode.workspace.getWorkspaceFolder(uri);
        if (!folder || folder.uri.toString() !== workspaceFolder.uri.toString()) {
            vscode.window.showErrorMessage(ERROR_MESSAGES.INVALID_FOLDER);
            return;
        }
    }

    // Digest only the selected changes: exact paths, anchored at the workspace folder.
    const includePatterns: string[] = [];
    const seen = new Set<string>();
    for (const uri of uris) {
        const relative = OsUtils.toPosixPath(vscode.workspace.asRelativePath(uri, false));
        if (!relative || relative.startsWith('..') || OsUtils.isAbsolutePosixPath(relative)) {
            continue;
        }

        const folderTarget = await resolveFolderTarget(uri);
        const pattern = toGlobPattern(relative, folderTarget?.toString() === uri.toString());
        if (!pattern || seen.has(pattern)) {
            continue;
        }
        seen.add(pattern);
        includePatterns.push(pattern);
    }

    if (includePatterns.length === 0) {
        vscode.window.showErrorMessage(ERROR_MESSAGES.INVALID_FOLDER);
        return;
    }

    const baseOptions = AnalysisService.resolveIngestOptions(workspaceFolder.uri.fsPath);
    await analyzeResolvedFolder(workspaceFolder.uri, {
        ...baseOptions,
        includePatterns,
    });
}

async function handleAddToIngestFromScm(
    ...args: Array<vscode.SourceControlResourceState | vscode.SourceControlResourceGroup>
): Promise<void> {
    const { uris: resolved, scopeResolved } = await resolveScmSelection(...args);
    if (resolved.length === 0) {
        vscode.window.showErrorMessage(ERROR_MESSAGES.SCM_UNRESOLVED);
        return;
    }
    const uris = scopeResolved ? resolved : await promptForScmScope(resolved);
    if (uris.length === 0) {
        return; // user dismissed the picker
    }
    await runAddManyToIngest(uris);
}

async function runAnalyzeFolder(resourceUri?: vscode.Uri): Promise<void> {
    const targetUri = resourceUri ? await resolveFolderTarget(resourceUri) : undefined;
    await analyzeResolvedFolder(targetUri);
}

async function analyzeResolvedFolder(targetUri?: vscode.Uri, options?: unknown): Promise<void> {
    if (!targetUri) {
        vscode.window.showErrorMessage(ERROR_MESSAGES.INVALID_FOLDER);
        return;
    }

    const folderName = path.basename(targetUri.fsPath);
    await AnalysisRunner.open(`GitIngest: ${folderName}`, {
        targetPath: targetUri.fsPath,
        statusMessage: `Analyzing folder: ${folderName}...`,
        options,
    });
}

/** Explorer passes the clicked resource, then the full multi-selection. */
async function runAddToIngest(
    resourceUri?: vscode.Uri,
    selectedUris?: vscode.Uri[],
): Promise<void> {
    const selection =
        Array.isArray(selectedUris) && selectedUris.length > 0
            ? selectedUris
            : resourceUri
              ? [resourceUri]
              : [];
    const paths = new Set(withoutNestedPaths(selection.map((uri) => uri.fsPath)));
    await runAddManyToIngest(selection.filter((uri) => paths.has(uri.fsPath)));
}

async function runAddManyToIngest(resourceUris: vscode.Uri[]): Promise<void> {
    if (resourceUris.length === 0) {
        vscode.window.showErrorMessage('No file or folder selected.');
        return;
    }

    try {
        if (resourceUris.length === 1) {
            await WorkspaceService.addToIngest(resourceUris[0]);
            return;
        }
        await WorkspaceService.addManyToIngest(resourceUris);
    } catch (error) {
        const message =
            error instanceof Error ? error.message : 'Failed to add the selected items to ingest.';
        vscode.window.showErrorMessage(message);
    }
}

async function handleReIngest(context: vscode.ExtensionContext): Promise<void> {
    const unavailableReason = readReIngestUnavailableReason(context);
    if (unavailableReason) {
        vscode.window.showWarningMessage(unavailableReason);
        return;
    }

    const lastPath = context.workspaceState.get<string>(LAST_INGESTED_PATH_KEY);
    if (!lastPath || typeof lastPath !== 'string' || lastPath.trim() === '') {
        vscode.window.showInformationMessage(
            "No previous folder to re-ingest. Use 'Analyze' or 'Analyze This Folder' first.",
        );
        return;
    }
    const pathTrimmed = lastPath.trim();
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(pathTrimmed));
    if (!workspaceFolder) {
        context.workspaceState.update(LAST_INGESTED_PATH_KEY, undefined);
        vscode.window.showWarningMessage(
            'Last ingested folder is no longer in the workspace or no longer exists.',
        );
        return;
    }
    await AnalysisRunner.open('GitIngest: Re-Ingest', {
        targetPath: pathTrimmed,
        statusMessage: 'Re-analyzing folder...',
        options: context.workspaceState.get<unknown>(LAST_INGEST_OPTIONS_KEY),
    });
}
