import * as vscode from 'vscode';
import { ERROR_MESSAGES } from '../config';
import { AnalysisResultData, WebviewMessage } from '../types';
import { normalizeIngestOptions } from '../utils/ingestOptions';
import { togglePattern } from '../utils/patternToggle';
import { logger } from '../utils/logger';
import { AnalysisRunner } from './analysisRunner';
import { WebviewService } from './webviewService';
import { WorkspaceService } from './workspaceService';

export async function handleWebviewMessage(
    message: WebviewMessage,
    panel: vscode.WebviewPanel,
): Promise<void> {
    try {
        switch (message.command) {
            case 'cancel':
                // Closing the panel stops its analysis, see AnalysisRunner.
                panel.dispose();
                vscode.window.showInformationMessage('Analysis cancelled');
                break;
            case 'copy':
                await handleCopyCommand(panel, message);
                break;
            case 'saveToFile':
                await handleSaveToFile(panel);
                break;
            case 'openInEditor':
                await handleOpenInEditor(panel);
                break;
            case 'toggleFilter':
                handleToggleFilter(panel, message);
                break;
            case 'retry':
                await AnalysisRunner.rerun(panel);
                break;
            case 'reIngest':
                await handleReIngestCommand(panel, message);
                break;
            case 'showLog':
                logger().show();
                break;
        }
    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : ERROR_MESSAGES.UNKNOWN_ERROR;
        vscode.window.showErrorMessage(`Command failed: ${errorMessage}`);
    }
}

async function handleCopyCommand(
    panel: vscode.WebviewPanel,
    message: WebviewMessage,
): Promise<void> {
    const text = message.section && sectionText(panel, message.section);
    if (text) {
        await vscode.env.clipboard.writeText(text);
        vscode.window.showInformationMessage('Analysis output copied to clipboard!');
    }
}

/**
 * Read a part of the digest from the panel's state. The webview holds only the
 * rendered markup, so copy, save and open never ship the text back and forth.
 */
function sectionText(
    panel: vscode.WebviewPanel,
    section: NonNullable<WebviewMessage['section']>,
): string | undefined {
    const data = WebviewService.getPanelState(panel)?.data;
    if (!data) {
        return undefined;
    }

    switch (section) {
        case 'summary':
            return data.summary;
        case 'tree':
            return data.tree;
        case 'content':
            return data.content;
        case 'all':
            return [data.summary, data.tree, data.content].join('\n\n');
    }
}

/** Toggle a clicked tree entry in whichever list the panel is editing. */
function handleToggleFilter(panel: vscode.WebviewPanel, message: WebviewMessage): void {
    const pattern = typeof message.pattern === 'string' ? message.pattern : '';
    const mode = message.mode === 'include' ? 'include' : 'exclude';
    if (!pattern) {
        return;
    }

    const current = normalizeIngestOptions(message.options);
    WebviewService.updatePanelFilters(panel, togglePattern(current, pattern, mode));
}

function digest(panel: vscode.WebviewPanel): AnalysisResultData {
    const data = WebviewService.getPanelState(panel)?.data;
    if (!data) {
        throw new Error('No analysis result is available in this panel.');
    }
    return data;
}

async function handleReIngestCommand(
    panel: vscode.WebviewPanel,
    message: WebviewMessage,
): Promise<void> {
    const unavailableReason =
        WebviewService.getPanelState(panel)?.filters.reIngestUnavailableReason;
    if (unavailableReason) {
        vscode.window.showWarningMessage(unavailableReason);
        return;
    }

    await AnalysisRunner.rerun(panel, {
        statusMessage: 'Re-analyzing folder...',
        options: message.options,
    });
}

async function handleOpenInEditor(panel: vscode.WebviewPanel): Promise<void> {
    await WorkspaceService.openResultsInEditor(digest(panel));
}

async function handleSaveToFile(panel: vscode.WebviewPanel): Promise<void> {
    await WorkspaceService.saveResultsToFile(
        digest(panel),
        WebviewService.getPanelState(panel)?.ingestedPath,
    );
}
