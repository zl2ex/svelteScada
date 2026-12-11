export type TagFolderPathSource = {
  id: string;
  name: string;
  parentId: string | null;
};

export type TagPathSource = {
  id: string;
  name: string;
  folderId?: string | null;
  parentTagId?: string | null;
};

/**
 * Builds folder paths from parent ids and names.
 *
 * @param folders - folders keyed by id
 * @returns folder id to slash-separated path
 */
export function buildFolderPaths(
  folders: Readonly<Record<string, TagFolderPathSource>>,
): Map<string, string> {
  const paths = new Map<string, string>();

  /**
   * Builds one folder path while guarding against cycles.
   *
   * @param id - folder id
   * @param seen - folders already visited in this branch
   * @returns the folder path
   */
  const visit = (id: string, seen = new Set<string>()): string => {
    const cached = paths.get(id);
    if (cached !== undefined) return cached;
    const folder = folders[id];
    if (!folder) return "";
    if (seen.has(id)) return `/${folder.name}`;
    seen.add(id);
    const parentPath = folder.parentId ? visit(folder.parentId, seen) : "";
    const path = `${parentPath}/${folder.name}`;
    paths.set(id, path);
    return path;
  };

  for (const id of Object.keys(folders)) visit(id);
  return paths;
}

/**
 * Builds tag paths from folder hierarchy and parent-tag hierarchy.
 *
 * @param tags - tags keyed by id
 * @param folders - folders keyed by id
 * @returns tag id to runtime path
 */
export function buildTagPaths(
  tags: Readonly<Record<string, TagPathSource>>,
  folders: Readonly<Record<string, TagFolderPathSource>>,
): Map<string, string> {
  const folderPaths = buildFolderPaths(folders);
  const paths = new Map<string, string>();

  /**
   * Builds one tag path while guarding against parent cycles.
   *
   * @param id - tag id
   * @param seen - tags already visited in this branch
   * @returns the tag path
   */
  const visit = (id: string, seen = new Set<string>()): string => {
    const cached = paths.get(id);
    if (cached !== undefined) return cached;
    const tag = tags[id];
    if (!tag) return "";
    if (seen.has(id)) return tag.name;
    seen.add(id);

    const path = tag.parentTagId
      ? `${visit(tag.parentTagId, seen)}.${tag.name}`
      : `${folderPaths.get(tag.folderId ?? "") ?? ""}/${tag.name}`;
    paths.set(id, path);
    return path;
  };

  for (const id of Object.keys(tags)) visit(id);
  return paths;
}

/**
 * Builds id-to-path and path-to-id lookups for tags.
 *
 * @param tags - tags keyed by id
 * @param folders - folders keyed by id
 * @returns both path lookup directions
 */
export function buildTagPathLookups(
  tags: Readonly<Record<string, TagPathSource>>,
  folders: Readonly<Record<string, TagFolderPathSource>>,
) {
  const idToPath = buildTagPaths(tags, folders);
  const pathToId = new Map<string, string>();
  for (const [id, path] of idToPath) pathToId.set(path, id);
  return { idToPath, pathToId };
}
