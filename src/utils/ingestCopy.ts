import * as path from 'path';
import { NEVER_INGESTED } from '../config';
import { IngestFileSystem } from '../types';

/**
 * First free name for `name` under `parent`, adding " (1)", " (2)", … before the
 * extension of a file. Used so staging a changed file twice keeps both copies.
 */
export async function findFreeName(
    fs: IngestFileSystem,
    parent: string,
    name: string,
    kind: 'file' | 'directory',
): Promise<string> {
    const parsed = path.parse(name);
    const baseName = parsed.name || parsed.base; // parsed.base covers names like '..'
    const extension = kind === 'file' ? parsed.ext : '';
    let attempt = 0;

    while (true) {
        const candidateName =
            attempt === 0
                ? name
                : extension && kind === 'file'
                  ? `${baseName} (${attempt})${extension}`
                  : `${baseName} (${attempt})`;
        const candidate = path.join(parent, candidateName);
        if (!(await fs.exists(candidate))) {
            return candidate;
        }
        attempt += 1;
    }
}

/** Folders under `source`, itself included, with a `NEVER_INGESTED` entry somewhere below. */
async function foldersToFilter(fs: IngestFileSystem, source: string): Promise<Set<string>> {
    const found = new Set<string>();
    for (const entry of await fs.readDirectory(source)) {
        if (NEVER_INGESTED.includes(entry.name)) {
            found.add(source);
        } else if (entry.isDirectory && !entry.isSymbolicLink) {
            const below = await foldersToFilter(fs, path.join(source, entry.name));
            if (below.size > 0) {
                found.add(source);
                below.forEach((folder) => found.add(folder));
            }
        }
    }
    return found;
}

/**
 * Copy a resource into the ingest folder, returning where it landed.
 *
 * Directories are merged into an existing folder of the same name - staging
 * `src/a.ts` and then `src/` should fill one mirrored tree, not leave a second
 * `src (1)` beside it - while a file that would overwrite an existing one keeps
 * the " (1)" suffix, since overwriting would silently drop its contents.
 *
 * `node_modules` and `.git` inside a directory are left behind.
 */
export async function copyIntoIngest(
    fs: IngestFileSystem,
    source: string,
    destinationParent: string,
    name: string,
    isDirectory: boolean,
): Promise<string> {
    if (!isDirectory) {
        const destination = await findFreeName(fs, destinationParent, name, 'file');
        await fs.copy(source, destination);
        return destination;
    }

    const destination = path.join(destinationParent, name);
    await copyDirectory(fs, source, destination, await foldersToFilter(fs, source));
    return destination;
}

async function copyDirectory(
    fs: IngestFileSystem,
    source: string,
    destination: string,
    toFilter: ReadonlySet<string>,
): Promise<void> {
    if (!toFilter.has(source) && !(await fs.exists(destination))) {
        await fs.copy(source, destination);
        return;
    }

    await fs.createDirectory(destination);
    for (const entry of await fs.readDirectory(source)) {
        if (NEVER_INGESTED.includes(entry.name)) {
            continue;
        }
        const from = path.join(source, entry.name);
        if (entry.isDirectory) {
            await copyDirectory(fs, from, path.join(destination, entry.name), toFilter);
        } else {
            await fs.copy(from, await findFreeName(fs, destination, entry.name, 'file'));
        }
    }
}
