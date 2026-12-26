import * as path from 'path';
import * as vscode from 'vscode';
import {
    DEFAULT_MAX_FILE_SIZE,
    LAST_INGEST_OPTIONS_KEY,
    LAST_INGESTED_PATH_KEY,
    VERIFIED_STATUS,
} from '../config';
import { AnalysisRequest, AnalysisResultData, IngestOptions, StatusMessage } from '../types';
import { throwIfAborted } from '../utils/abort';
import { extractGitingestJsonPayload } from '../utils/gitingestPayload';
import { normalizeIngestOptions, serializeIngestOptions } from '../utils/ingestOptions';
import { logger } from '../utils/logger';
import { PythonHandler } from '../utils/pythonHandler';
import {
    reIngestUnavailableAfterCleanup,
    writeReIngestUnavailableReason,
} from '../utils/reIngestAvailability';
import { WebviewService } from './webviewService';
import { WorkspaceService } from './workspaceService';

export class AnalysisService {
    private static pythonHandler = PythonHandler.getInstance();
    private static scriptPath: string;
    private static extensionContext: vscode.ExtensionContext | undefined;

    public static setScriptPath(context: vscode.ExtensionContext): void {
        this.scriptPath = context.asAbsolutePath(path.join('src', 'gitingest-script.py'));
    }

    public static setContext(context: vscode.ExtensionContext): void {
        this.extensionContext = context;
    }

    public static async verifyDependencies(
        panel: vscode.WebviewPanel,
        signal: AbortSignal,
    ): Promise<void> {
        const statusMessages: StatusMessage[] = [];

        await this.pythonHandler.verifyPythonInstallation();
        throwIfAborted(signal);
        statusMessages.push(VERIFIED_STATUS[0]);
        WebviewService.updateLoadingStatus(panel, statusMessages);

        await this.pythonHandler.verifyGitIngest();
        throwIfAborted(signal);
        statusMessages.push(VERIFIED_STATUS[1]);
        WebviewService.updateLoadingStatus(panel, statusMessages);
    }

    public static async analyze(
        panel: vscode.WebviewPanel,
        request: AnalysisRequest,
        signal: AbortSignal,
    ): Promise<void> {
        const { targetPath } = request;
        WebviewService.updateLoadingStatus(panel, [
            ...VERIFIED_STATUS,
            { text: request.statusMessage, type: 'info' },
        ]);

        const options = this.resolveIngestOptions(targetPath, request.options);
        const startedAt = Date.now();
        const data = await this.getOutput(targetPath, options, signal);
        logger().info(`Analyzed ${targetPath} in ${Date.now() - startedAt} ms`);

        // Capture before cleanup clears tracking.
        const analyzedTrackedIngestRoot = WorkspaceService.isTrackedIngestRoot(targetPath);

        let cleanupDeleted = false;
        try {
            const workspaceFolder = WorkspaceService.getWorkspaceFolder(targetPath);
            if (workspaceFolder) {
                cleanupDeleted = await WorkspaceService.cleanupIngestFolder(
                    workspaceFolder.uri,
                    targetPath,
                );
            }
        } catch (error) {
            logger().error(`Could not clean up the ingest folder: ${error}`);
        }

        const reIngestUnavailableReason = reIngestUnavailableAfterCleanup({
            analyzedTrackedIngestRoot,
            cleanupDeleted,
        });

        if (this.extensionContext) {
            const { workspaceState } = this.extensionContext;
            await workspaceState.update(LAST_INGESTED_PATH_KEY, targetPath);
            await workspaceState.update(LAST_INGEST_OPTIONS_KEY, options);
            await writeReIngestUnavailableReason(this.extensionContext, reIngestUnavailableReason);
        }

        throwIfAborted(signal);
        WebviewService.showResults(panel, data, targetPath, {
            applied: options,
            defaults: this.resolveIngestOptions(targetPath),
            reIngestUnavailableReason,
        });
    }

    /**
     * Resolve the filter options for a run: an explicit override (from the results panel)
     * wins over the workspace settings, which fall back to the packaged defaults.
     */
    public static resolveIngestOptions(
        targetPath: string,
        optionsOverride?: unknown,
    ): IngestOptions {
        if (optionsOverride !== undefined && optionsOverride !== null) {
            return normalizeIngestOptions(optionsOverride);
        }

        const resource = WorkspaceService.getWorkspaceFolder(targetPath)?.uri;
        if (!resource) {
            return normalizeIngestOptions(undefined);
        }

        const config = vscode.workspace.getConfiguration('gitingest', resource);
        return normalizeIngestOptions({
            includePatterns: config.get<string[]>('includePatterns', []),
            excludePatterns: config.get<string[]>('fileExclusions', []),
            maxFileSize: config.get<number>('maxFileSize', DEFAULT_MAX_FILE_SIZE),
        });
    }

    public static async getOutput(
        targetPath: string,
        options: IngestOptions = this.resolveIngestOptions(targetPath),
        signal?: AbortSignal,
    ): Promise<AnalysisResultData> {
        const output = await this.pythonHandler.runScript(this.scriptPath, [targetPath], {
            input: serializeIngestOptions(options, WorkspaceService.getStagingInfo(targetPath)),
            signal,
        });
        return JSON.parse(extractGitingestJsonPayload(output));
    }
}
