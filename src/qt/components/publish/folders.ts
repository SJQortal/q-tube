// Whole folders in the publish window, picked or dropped: an artist's folder has all the albums in
// it. A file remembers the folder it was in, which names its album when its tags do not.

const folders = new WeakMap<File, string>();
const DISC = /^(cd|dis[ck])[\s_-]*\d+$/i;

/** The name of the folder in "Harbor Lane/Night Boats/CD1/01.mp3": that of the album. */
export function albumFolder(path: string): string | null {
  const parts = path.split('/').filter(Boolean).slice(0, -1);
  while (parts.length > 1 && DISC.test(parts[parts.length - 1])) parts.pop();
  return parts[parts.length - 1] ?? null;
}

/** The folder this file was picked or dropped with; null for a file on its own. */
export const folderOf = (file: File): string | null =>
  folders.get(file) ??
  (file.webkitRelativePath ? albumFolder(file.webkitRelativePath) : null);

const byPath = (a: { path: string }, b: { path: string }) =>
  a.path.localeCompare(b.path, undefined, { numeric: true });

/** The files of a picked folder, one album after the other. */
export const inOrder = (list: FileList | File[] | null | undefined): File[] =>
  Array.from(list ?? [])
    .map((file) => ({ file, path: file.webkitRelativePath || file.name }))
    .sort(byPath)
    .map((x) => x.file);

const fileOf = (entry: FileSystemFileEntry) =>
  new Promise<File>((resolve, reject) => entry.file(resolve, reject));

async function childrenOf(
  folder: FileSystemDirectoryEntry
): Promise<FileSystemEntry[]> {
  const reader = folder.createReader();
  const all: FileSystemEntry[] = [];
  for (;;) {
    // It hands them over a hundred at a time.
    const some = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject)
    );
    if (!some.length) return all;
    all.push(...some);
  }
}

async function filesIn(
  entry: FileSystemEntry
): Promise<{ file: File; path: string }[]> {
  if (entry.isFile) {
    const file = await fileOf(entry as FileSystemFileEntry).catch(() => null);
    return file ? [{ file, path: entry.fullPath }] : [];
  }
  const inside = await childrenOf(entry as FileSystemDirectoryEntry).catch(
    () => []
  );
  return (await Promise.all(inside.map(filesIn))).flat();
}

/**
 * The files in what was dropped, when there is a folder among it; null when there is none. To be
 * called at once: the browser forgets a drop as soon as its event is over.
 */
export function droppedFolders(data: DataTransfer): Promise<File[]> | null {
  const entries = Array.from(data.items ?? []).flatMap((item) => {
    const entry = item.kind === 'file' ? item.webkitGetAsEntry?.() : null;
    return entry ? [entry] : [];
  });
  if (!entries.some((e) => e.isDirectory)) return null;
  return Promise.all(entries.map(filesIn)).then((found) =>
    found
      .flat()
      .sort(byPath)
      .map(({ file, path }) => {
        const folder = albumFolder(path);
        if (folder) folders.set(file, folder);
        return file;
      })
  );
}
