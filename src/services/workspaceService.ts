import * as path from 'path';
import * as vscode from 'vscode';
import { ERROR_MESSAGES } from '../config';
import { OsUtils } from '../utils/osUtils';
import { AnalysisResultData, IngestFileSystem, StagingInfo } from '../types';
import { resolveIngestBatchOutcome } from '../utils/ingestBatch';
import { copyIntoIngest, findFreeName } from '../utils/ingestCopy';
import { logger } from '../utils/logger';
import { isSameOrChild, normalizePath, resolveIngestDestination } from '../utils/ingestPaths';

export class WorkspaceService {
    private static readonly DEFAULT_INGEST_FOLDER_NAME = 'gitingest-ingest';
    private static readonly TRACKED_INGEST_PATH_KEY = 'gitingest.trackedIngestPath';
    /** Staging folders this extension created, and may therefore delete. */
    private static readonly CREATED_INGEST_ROOTS_KEY = 'gitingest.createdIngestRoots';
    /** Absolute paths of the copies of files that were staged one by one. */
    private static readonly STAGED_FILES_KEY = 'gitingest.stagedFiles';
    private static extensionContext: vscode.ExtensionContext | undefined;

    public static setContext(context: vscode.ExtensionContext): void {
        this.extensionContext = context;
    }

    /** The workspace folder holding `targetPath`, else the first one. */
    public static getWorkspaceFolder(targetPath?: string): vscode.WorkspaceFolder | undefined {
        const owner =
            targetPath && vscode.workspace.getWorkspaceFolder(vscode.Uri.file(targetPath));
        return owner || vscode.workspace.workspaceFolders?.[0];
    }

    private static getTrackedIngestPath(): string | undefined {
        return this.extensionContext?.workspaceState.get<string>(this.TRACKED_INGEST_PATH_KEY);
    }

    private static setTrackedIngestPath(pathValue: string): Thenable<void> {
        if (!this.extensionContext) {
            return Promise.reject(new Error('Extension context not initialized'));
        }
        return this.extensionContext.workspaceState.update(this.TRACKED_INGEST_PATH_KEY, pathValue);
    }

    private static clearTrackedIngestPath(): Thenable<void> {
        if (!this.extensionContext) {
            return Promise.reject(new Error('Extension context not initialized'));
        }
        return this.extensionContext.workspaceState.update(this.TRACKED_INGEST_PATH_KEY, undefined);
    }

    private static getCreatedIngestRoots(): string[] {
        return (
            this.extensionContext?.workspaceState.get<string[]>(this.CREATED_INGEST_ROOTS_KEY) ?? []
        );
    }

    private static async setCreatedIngestRoot(ingestPath: string, created: boolean): Promise<void> {
        const others = this.getCreatedIngestRoots().filter((entry) => entry !== ingestPath);
        await this.extensionContext?.workspaceState.update(
            this.CREATED_INGEST_ROOTS_KEY,
            created ? [...others, ingestPath] : others,
        );
    }

    /**
     * `gitingest.ingestFolderName` can name a folder that already holds the user's
     * own files (e.g. `src`), so only folders we created may be deleted. The
     * default name is ours by definition, including folders from older versions.
     */
    private static mayDeleteIngestRoot(ingestPath: string): boolean {
        return (
            path.basename(ingestPath) === this.DEFAULT_INGEST_FOLDER_NAME ||
            this.getCreatedIngestRoots().includes(ingestPath)
        );
    }

    private static getStagedFiles(): string[] {
        return this.extensionContext?.workspaceState.get<string[]>(this.STAGED_FILES_KEY) ?? [];
    }

    private static async setStagedFiles(files: string[]): Promise<void> {
        const unique = [...new Set(files)];
        await this.extensionContext?.workspaceState.update(this.STAGED_FILES_KEY, unique);
    }

    /**
     * What an analysis of `targetPath` should know about the staging folder.
     * Undefined when `gitingest.ingestFolderName` names a folder of the user's own,
     * whose files belong in a digest like any others.
     */
    public static getStagingInfo(targetPath: string): StagingInfo | undefined {
        const workspaceFolder = this.getWorkspaceFolder(targetPath);
        if (!workspaceFolder) {
            return undefined;
        }
        const folder = this.getIngestRoot(workspaceFolder.uri).fsPath;
        if (!this.mayDeleteIngestRoot(folder)) {
            return undefined;
        }
        const files = this.getStagedFiles()
            .filter((file) => isSameOrChild(folder, file))
            .map((file) => OsUtils.toPosixPath(path.relative(folder, file)));
        return { folder, files };
    }

    public static async saveResultsToFile(
        data: AnalysisResultData,
        analyzedPath?: string,
    ): Promise<void> {
        const workspaceFolder = this.getWorkspaceFolder(analyzedPath);
        if (!workspaceFolder) {
            throw new Error(ERROR_MESSAGES.NO_WORKSPACE);
        }

        const content = this.formatAnalysisContent(data);
        const targetUri = await this.getUniqueRootFileUri(workspaceFolder.uri, 'digest', '.txt');

        try {
            await vscode.workspace.fs.writeFile(targetUri, Buffer.from(content, 'utf8'));
            vscode.window.showInformationMessage(`Analysis saved to ${targetUri.fsPath}`);
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Unknown error';
            vscode.window.showErrorMessage(`Failed to write file: ${msg}`);
            throw err;
        }
    }

    public static async addToIngest(
        resourceUri: vscode.Uri,
        options?: { notify?: boolean },
    ): Promise<'added' | 'skipped'> {
        if (!resourceUri) {
            throw new Error('No resource selected.');
        }

        const notify = options?.notify !== false;

        const workspaceFolder =
            vscode.workspace.getWorkspaceFolder(resourceUri) ?? this.getWorkspaceFolder();
        if (!workspaceFolder) {
            throw new Error(ERROR_MESSAGES.NO_WORKSPACE);
        }

        const workspaceRoot = workspaceFolder.uri;
        const ingestRoot = this.getIngestRoot(workspaceRoot);
        const resourcePath = normalizePath(resourceUri.fsPath);
        const rootPath = normalizePath(workspaceRoot.fsPath);
        const ingestPath = normalizePath(ingestRoot.fsPath);
        if (isSameOrChild(ingestPath, resourcePath)) {
            if (notify) {
                vscode.window.showInformationMessage('Resource is already in the ingest folder.');
            }
            return 'skipped';
        }

        const destinationInfo = resolveIngestDestination(
            rootPath,
            resourcePath,
            this.shouldPreserveStructure(workspaceRoot),
        );

        const isNewRoot = !(await this.fileSystem.exists(ingestRoot.fsPath));
        if (isNewRoot) {
            await vscode.workspace.fs.createDirectory(ingestRoot);
            await this.setCreatedIngestRoot(ingestRoot.fsPath, true);
        }
        if (isNewRoot) {
            await this.setStagedFiles(
                this.getStagedFiles().filter((file) => !isSameOrChild(ingestRoot.fsPath, file)),
            );
        }
        await this.setTrackedIngestPath(ingestRoot.fsPath);

        const stat = await vscode.workspace.fs.stat(resourceUri);
        const isDirectory = (stat.type & vscode.FileType.Directory) !== 0;

        const parentSegments = destinationInfo.segments.slice(0, -1);
        const leafName = destinationInfo.segments[destinationInfo.segments.length - 1];
        const destinationParent =
            parentSegments.length > 0
                ? vscode.Uri.joinPath(ingestRoot, ...parentSegments)
                : ingestRoot;
        if (parentSegments.length > 0) {
            await vscode.workspace.fs.createDirectory(destinationParent);
        }

        let destination: string;
        try {
            destination = await copyIntoIngest(
                this.fileSystem,
                resourceUri.fsPath,
                destinationParent.fsPath,
                leafName,
                isDirectory,
            );
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Unknown copy error.';
            throw new Error(`Failed to add to ingest: ${message}`);
        }

        const addedPath = path.relative(ingestRoot.fsPath, destination).split(path.sep).join('/');
        if (!isDirectory) {
            await this.setStagedFiles([...this.getStagedFiles(), destination]);
        }
        if (notify) {
            vscode.window.showInformationMessage(`Added to ingest: ${addedPath}`);
        }
        return 'added';
    }

    /** Stage many resources with a single summary notification (unless `notify: false`). */
    public static async addManyToIngest(
        resourceUris: readonly vscode.Uri[],
        options?: { notify?: boolean },
    ): Promise<void> {
        const notify = options?.notify !== false;
        const unique = new Map<string, vscode.Uri>();
        for (const uri of resourceUris) {
            unique.set(uri.toString(), uri);
        }
        const uris = [...unique.values()];
        if (uris.length === 0) {
            throw new Error('No file or folder selected.');
        }

        let added = 0;
        let skipped = 0;
        let failed = 0;

        for (const uri of uris) {
            try {
                const result = await this.addToIngest(uri, { notify: false });
                if (result === 'added') {
                    added += 1;
                } else {
                    skipped += 1;
                }
            } catch {
                failed += 1;
            }
        }

        const outcome = resolveIngestBatchOutcome({ added, skipped, failed });
        if (outcome.type === 'all-failed') {
            throw new Error(outcome.message);
        }
        if (notify) {
            vscode.window.showInformationMessage(outcome.message);
        }
    }

    /** Open the digest as an unsaved editor tab instead of writing a file to the workspace. */
    public static async openResultsInEditor(data: AnalysisResultData): Promise<void> {
        const document = await vscode.workspace.openTextDocument({
            content: this.formatAnalysisContent(data),
            language: 'markdown',
        });
        await vscode.window.showTextDocument(document, { preview: false });
    }

    private static async getUniqueRootFileUri(
        root: vscode.Uri,
        baseName: string,
        ext: string,
    ): Promise<vscode.Uri> {
        const free = await findFreeName(this.fileSystem, root.fsPath, `${baseName}${ext}`, 'file');
        return vscode.Uri.file(free);
    }

    /** `vscode.workspace.fs` behind the path-based port used by the staging helpers. */
    private static readonly fileSystem: IngestFileSystem = {
        async exists(targetPath: string): Promise<boolean> {
            try {
                await vscode.workspace.fs.stat(vscode.Uri.file(targetPath));
                return true;
            } catch {
                return false;
            }
        },
        async readDirectory(directoryPath: string) {
            const entries = await vscode.workspace.fs.readDirectory(vscode.Uri.file(directoryPath));
            return entries.map(([name, type]) => ({
                name,
                isDirectory: (type & vscode.FileType.Directory) !== 0,
                isSymbolicLink: (type & vscode.FileType.SymbolicLink) !== 0,
            }));
        },
        async createDirectory(directoryPath: string): Promise<void> {
            await vscode.workspace.fs.createDirectory(vscode.Uri.file(directoryPath));
        },
        async copy(sourcePath: string, destinationPath: string): Promise<void> {
            await vscode.workspace.fs.copy(
                vscode.Uri.file(sourcePath),
                vscode.Uri.file(destinationPath),
                { overwrite: false },
            );
        },
    };

    private static formatAnalysisContent(data: AnalysisResultData): string {
        return [
            '# Repository Analysis\n',
            '## Summary\n',
            data.summary,
            '\n## Directory Structure\n',
            data.tree,
            '\n## Files Content\n',
            data.content,
        ].join('\n');
    }

    private static getIngestRoot(workspaceRoot: vscode.Uri): vscode.Uri {
        const folderName = this.getIngestFolderName(workspaceRoot);
        return vscode.Uri.joinPath(workspaceRoot, folderName);
    }

    private static shouldPreserveStructure(workspaceRoot: vscode.Uri): boolean {
        return vscode.workspace
            .getConfiguration('gitingest', workspaceRoot)
            .get<boolean>('preserveStructureOnAdd', true);
    }

    private static getIngestFolderName(workspaceRoot: vscode.Uri): string {
        const config = vscode.workspace.getConfiguration('gitingest', workspaceRoot);
        const configured = config.get<string>('ingestFolderName', this.DEFAULT_INGEST_FOLDER_NAME);

        const sanitized = configured.replace(/[\\/]/g, '').trim();
        if (!sanitized || sanitized === '.' || sanitized === '..') {
            return this.DEFAULT_INGEST_FOLDER_NAME;
        }

        // Windows ignores trailing dots and spaces, so `.git.` is `.git` too.
        if (/^\.git[. ]*$/i.test(sanitized)) {
            return this.DEFAULT_INGEST_FOLDER_NAME;
        }

        if (!/^[a-zA-Z0-9 _.-]+$/.test(sanitized)) {
            return this.DEFAULT_INGEST_FOLDER_NAME;
        }

        return sanitized;
    }

    /**
     * Whether `candidatePath` is the Add-to-Ingest staging root currently
     * tracked for optional post-ingest cleanup.
     */
    public static isTrackedIngestRoot(candidatePath: string): boolean {
        const tracked = this.getTrackedIngestPath();
        if (!tracked || typeof candidatePath !== 'string' || !candidatePath.trim()) {
            return false;
        }
        return path.resolve(tracked) === path.resolve(candidatePath.trim());
    }

    /**
     * Delete the Add-to-Ingest staging root after a successful analysis of that
     * same folder, when `gitingest.deleteAfterIngest` is enabled.
     *
     * Analyzing any other folder leaves the staging root untouched.
     *
     * @returns whether the staging root was deleted in this call
     */
    public static async cleanupIngestFolder(
        workspaceRoot: vscode.Uri,
        analyzedPath: string,
    ): Promise<boolean> {
        const config = vscode.workspace.getConfiguration('gitingest', workspaceRoot);
        const deleteAfter = config.get<boolean>('deleteAfterIngest', false);
        if (!deleteAfter) {
            return false;
        }

        // Only remove staging when this run analyzed that staging folder.
        if (!this.isTrackedIngestRoot(analyzedPath)) {
            return false;
        }

        const ingestRoot = this.getIngestRoot(workspaceRoot);
        if (!this.isTrackedIngestRoot(ingestRoot.fsPath)) {
            return false;
        }

        try {
            await vscode.workspace.fs.stat(ingestRoot);
        } catch {
            await this.clearTrackedIngestPath();
            return false;
        }

        if (!this.mayDeleteIngestRoot(ingestRoot.fsPath)) {
            vscode.window.showWarningMessage(
                `Kept "${path.basename(ingestRoot.fsPath)}": GitIngest did not create this folder, so Delete After Ingest left it in place.`,
            );
            return false;
        }

        try {
            const rel = path.relative(workspaceRoot.fsPath, ingestRoot.fsPath);
            if (rel.startsWith('..') || path.isAbsolute(rel)) {
                logger().error(`Not deleting ${ingestRoot.fsPath}: outside the workspace root`);
                return false;
            }
        } catch (error) {
            logger().error(`Not deleting ${ingestRoot.fsPath}: ${error}`);
            return false;
        }

        try {
            await vscode.workspace.fs.delete(ingestRoot, { recursive: true, useTrash: true });
            vscode.window.showInformationMessage(`Deleted ingest folder: ${ingestRoot.fsPath}`);
            await this.clearTrackedIngestPath();
            await this.setCreatedIngestRoot(ingestRoot.fsPath, false);
            return true;
        } catch (err) {
            const msg =
                err instanceof Error ? err.message : 'Unknown error while deleting ingest folder';
            vscode.window.showErrorMessage(`Failed to delete ingest folder: ${msg}`);
            return false;
        }
    }
}
