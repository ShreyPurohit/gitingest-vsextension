import * as vscode from 'vscode';
import { ERROR_MESSAGES } from '../config';
import { AnalysisRequest } from '../types';
import { logger } from '../utils/logger';
import { AnalysisService } from './analysisService';
import { WebviewService } from './webviewService';

interface PanelRun {
    request: AnalysisRequest;
    controller: AbortController;
}

/**
 * Runs analyses in panels. Each panel owns its request and its Python process, so
 * closing, cancelling or re-running one panel never touches another.
 */
export class AnalysisRunner {
    private static readonly runs = new WeakMap<vscode.WebviewPanel, PanelRun>();

    public static async open(title: string, request: AnalysisRequest): Promise<void> {
        const panel = WebviewService.createAnalysisPanel(title);
        panel.onDidDispose(() => this.runs.get(panel)?.controller.abort());
        await this.run(panel, request);
    }

    /** Run the panel's last request again, optionally with other filters. */
    public static async rerun(
        panel: vscode.WebviewPanel,
        changes: Partial<AnalysisRequest> = {},
    ): Promise<void> {
        const last = this.runs.get(panel);
        if (last) {
            await this.run(panel, { ...last.request, ...changes });
        }
    }

    private static async run(panel: vscode.WebviewPanel, request: AnalysisRequest): Promise<void> {
        this.runs.get(panel)?.controller.abort();
        const controller = new AbortController();
        const { signal } = controller;
        this.runs.set(panel, { request, controller });

        try {
            if (!vscode.workspace.getWorkspaceFolder(vscode.Uri.file(request.targetPath))) {
                throw new Error(ERROR_MESSAGES.FOLDER_NOT_IN_WORKSPACE);
            }
            await AnalysisService.verifyDependencies(panel, signal);
            await AnalysisService.analyze(panel, request, signal);
        } catch (error) {
            // Cancelled, closed or replaced by a newer run: the panel is not ours any more.
            if (signal.aborted) {
                return;
            }
            logger().error(`${request.targetPath}:`, error instanceof Error ? error : `${error}`);
            const message = error instanceof Error ? error.message : ERROR_MESSAGES.UNKNOWN_ERROR;
            WebviewService.showError(panel, 'Analysis Failed', [message]);
        }
    }
}
