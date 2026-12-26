const ANSI_CODES = /\x1b\[[0-9;]*m/g;

/** Remove the colour codes gitingest adds to its log lines. */
export function stripAnsi(text: string): string {
    return text.replace(ANSI_CODES, '');
}

/**
 * The one line of a Python process's output that says what went wrong: the
 * wrapper script's own `Error: …`, else the last line of the traceback.
 * gitingest also logs its progress to stderr, which would bury it.
 */
export function summarizePythonError(output: string): string {
    const lines = stripAnsi(output)
        .split(/\r?\n/)
        .filter((line) => line.trim() !== '');
    const own = lines.filter((line) => line.startsWith('Error: ')).pop();
    if (own) {
        return own.slice('Error: '.length);
    }
    const raised = lines.filter((line) => /^[\w.]*(Error|Exception|Interrupt)\b/.test(line)).pop();
    return (raised ?? lines.pop() ?? '').trim();
}
