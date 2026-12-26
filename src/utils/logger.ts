import * as vscode from 'vscode';

let channel: vscode.LogOutputChannel | undefined;

/** The "GitIngest" log in the Output panel, created on first use. */
export function logger(): vscode.LogOutputChannel {
    channel ??= vscode.window.createOutputChannel('GitIngest', { log: true });
    return channel;
}
