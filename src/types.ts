// Message types
export interface WebviewMessage {
    command:
        | 'cancel'
        | 'copy'
        | 'saveToFile'
        | 'openInEditor'
        | 'retry'
        | 'reIngest'
        | 'toggleFilter'
        | 'showLog';
    /** Which part of the digest a copy applies to; the extension holds the text. */
    section?: 'summary' | 'tree' | 'content' | 'all';
    /** Tree entry clicked, and which list the panel is editing. */
    pattern?: string;
    mode?: 'include' | 'exclude';
    /** Filters edited in the results panel; untrusted, normalized before use. */
    options?: unknown;
}

/** What a panel was asked to analyze; kept so it can be run again. */
export interface AnalysisRequest {
    targetPath: string;
    statusMessage: string;
    /** Filters replacing the workspace settings; untrusted, normalized before use. */
    options?: unknown;
}

/** Filter options passed through to the gitingest engine. */
export interface IngestOptions {
    includePatterns: string[];
    excludePatterns: string[];
    /** Maximum size, in bytes, of a single file included in the digest. */
    maxFileSize: number;
}

/** The Add to Ingest folder, as the wrapper script needs to know it. */
export interface StagingInfo {
    /** Absolute path of the staging folder. */
    folder: string;
    /** Files staged one by one, relative to `folder`; kept even when an ignore rule matches. */
    files: string[];
}

/** Filter state shown in the results panel: what the run used, and what the settings say. */
export interface ResultFilters {
    applied: IngestOptions;
    defaults: IngestOptions;
    /**
     * When set, Re-Ingest is shown disabled with this text as the hover title.
     * Used when the staging folder was removed by Delete After Ingest.
     */
    reIngestUnavailableReason?: string;
}

export interface StatusMessage {
    text: string;
    type: 'info' | 'success' | 'error' | 'warning';
}

/** Shape of the data payload shown in the results webview and saved to file. */
export interface AnalysisResultData {
    summary: string;
    tree: string;
    content: string;
}

export interface ButtonProps {
    /** Entry of the panel script's `actions`, or the command sent to the extension. */
    action: string;
    variant?: 'primary' | 'danger';
    icon?: string;
    children: string;
    attrs?: Record<string, string>;
    /** Native disabled + hover title for unavailable actions. */
    disabled?: boolean;
    title?: string;
}

export interface SectionProps {
    title: string;
    /** Escaped text rendered in the default <pre> body. */
    content: string;
    /** Part of the digest its Copy button copies. */
    name: NonNullable<WebviewMessage['section']>;
    /** Custom body markup, replacing the default <pre>. */
    body?: string;
}

/** Which filter list a tree-entry toggle targets. */
export type FilterMode = 'include' | 'exclude';

/** One entry of a directory listing used by the ingest staging helpers. */
export interface IngestDirectoryEntry {
    name: string;
    isDirectory: boolean;
    isSymbolicLink?: boolean;
}

/**
 * The filesystem operations staging needs. `WorkspaceService` backs this with
 * `vscode.workspace.fs`; tests back it with an in-memory fake.
 */
export interface IngestFileSystem {
    exists(targetPath: string): Promise<boolean>;
    readDirectory(directoryPath: string): Promise<IngestDirectoryEntry[]>;
    createDirectory(directoryPath: string): Promise<void>;
    copy(sourcePath: string, destinationPath: string): Promise<void>;
}

/** Where a resource should be copied inside the ingest folder. */
export interface IngestDestination {
    /** Path segments, relative to the ingest root, that lead to the copied resource. */
    segments: string[];
    /** Workspace-relative path of the source, shown in user-facing messages. */
    relativePath: string;
}

/** Tally of a multi-resource Add to Ingest run. */
export type IngestBatchCounts = {
    added: number;
    skipped: number;
    failed: number;
};

/** User-facing outcome of a multi-resource Add to Ingest run. */
export type IngestBatchOutcome =
    | { type: 'all-skipped'; message: string }
    | { type: 'all-failed'; message: string }
    | { type: 'summary'; message: string };

/** One rendered line of the gitingest directory tree. */
export interface TreeRow {
    /** The original line, so the rendered tree still looks like the raw output. */
    text: string;
    /**
     * Path relative to the ingested root, or undefined when the line is not an
     * actionable entry (headers, blank lines, the root itself).
     */
    path?: string;
    isDirectory: boolean;
}
