import { TreeRow } from '../types';

const ENTRY_PATTERN = /^([\s│|]*)(?:├──|└──|\|--|`--)\s(.*)$/;
const INDENT_WIDTH = 4;

/**
 * Parse the ASCII tree produced by gitingest into rows carrying the path each
 * line refers to, so the results panel can turn entries into include/exclude
 * filters. Lines that are not tree entries are returned untouched.
 *
 * The assumed format is the one gitingest 0.3.x emits: a `Directory structure:`
 * header, the ingested root on the next line, then one entry per line prefixed
 * by four characters of indent per level (`    ` or `│   `) and a `├── ` or
 * `└── ` connector, with directories written with a trailing slash. If a future
 * version changes that, no row comes back with a path and the caller is
 * expected to fall back to rendering the tree as plain text.
 */
export function parseTreeRows(tree: string): TreeRow[] {
    const stack: string[] = [];

    return tree.split('\n').map((line) => {
        const match = ENTRY_PATTERN.exec(line);
        if (!match) {
            return { text: line, isDirectory: false };
        }

        const depth = Math.floor(match[1].length / INDENT_WIDTH);
        const rawName = match[2].trim();
        const isDirectory = rawName.endsWith('/');
        const name = isDirectory ? rawName.slice(0, -1) : rawName;

        stack.length = depth;
        stack[depth] = name;

        // Depth 0 is the ingested root itself; paths are relative to it.
        const path = depth === 0 ? undefined : stack.slice(1, depth + 1).join('/');

        return { text: line, path: path || undefined, isDirectory };
    });
}

/**
 * Pattern for exactly one tree entry, relative to the analyzed root: a file, or
 * everything beneath a directory.
 *
 * The leading `/` anchors it, so `README.md` does not also match `docs/README.md`.
 * Wildcard characters are escaped, so Next.js routes such as `app/[slug]` match
 * literally, and so are commas, which separate patterns in the panel's text field.
 * `gitingest-script.py` recognises an anchored pattern without wildcards as a file
 * selected on purpose and keeps it even when an ignore rule matches.
 */
export function toGlobPattern(path: string, isDirectory: boolean): string {
    const trimmed = path.replace(/^\/+|\/+$/g, '');
    if (trimmed === '') {
        return '';
    }
    const escaped = `/${trimmed.replace(/[\\*?[\],]/g, '\\$&')}`;
    return isDirectory ? `${escaped}/**` : escaped;
}
