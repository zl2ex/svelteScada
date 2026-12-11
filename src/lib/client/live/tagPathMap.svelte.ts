import { browser } from "$app/environment";
import { SvelteMap } from "svelte/reactivity";
import { tagPatches } from "$live/tags";
import { tagFolderPatches } from "$live/tag-folder";
import type { TagOptionsInput } from "$lib/server/tag/tag";
import type { ClosureTableNode } from "$lib/server/sqlite/util/tagClosureTable";
import { diffTagPathMappings } from "$lib/tagReferenceRewrite";
import {
  buildTagPathLookups,
  type TagFolderPathSource,
  type TagPathSource,
} from "$lib/tagPaths";

type TagPatchPayload = {
  patches: Array<{
    op: "add" | "replace" | "remove";
    path: (string | number)[];
    value?: unknown;
  }>;
};

/**
 * Client-owned tag path lookup backed by live tag and folder patches.
 */
export class TagPathMap {
  #tags = new Map<string, TagPathSource>();
  #folders = new Map<string, TagFolderPathSource>();
  #paths = new SvelteMap<string, string>();
  #pathToId = new SvelteMap<string, string>();
  #tagPatchesUnsubscribe?: () => void;
  #folderPatchesUnsubscribe?: () => void;
  #mappingHandler?: (mappings: ReturnType<typeof diffTagPathMappings>) => void;
  #disposed = false;

  /**
   * Creates a path map from initial tags and folders, then subscribes to patches.
   *
   * @param tags - initial tag options keyed by id
   * @param folders - initial tag folders keyed by id
   */
  constructor(tags: Record<string, TagOptionsInput>, folders: Record<string, ClosureTableNode>) {
    for (const [id, tag] of Object.entries(tags)) {
      this.#tags.set(id, {
        id,
        name: tag.name,
        folderId: tag.folderId,
        parentTagId: tag.parentTagId,
      });
    }
    for (const [id, folder] of Object.entries(folders)) {
      this.#folders.set(id, { id, name: folder.name, parentId: folder.parentId });
    }
    this.#recompute();

    if (!browser) return;

    this.#tagPatchesUnsubscribe = tagPatches.subscribe((payload) => {
      if (!payload || "error" in payload) return;
      this.#applyTagPatches(payload as TagPatchPayload);
      this.#recompute();
    });
    this.#folderPatchesUnsubscribe = tagFolderPatches.subscribe((payload) => {
      if (!payload || "error" in payload) return;
      this.#applyFolderPatches(payload as TagPatchPayload);
      this.#recompute();
    });
  }

  /**
   * Returns every known tag path.
   *
   * @returns tag paths
   */
  get paths(): ReadonlySet<string> {
    return new Set(this.#paths.values());
  }

  /**
   * Returns the current path for a tag.
   *
   * @param id - tag id
   * @returns the tag path, or undefined when unknown
   */
  pathForId(id: string): string | undefined {
    return this.#paths.get(id);
  }

  /**
   * Resolves a tag path to its id.
   *
   * @param path - tag path
   * @returns the matching tag id, or undefined when unknown
   */
  idForPath(path: string): string | undefined {
    return this.#pathToId.get(path);
  }

  /**
   * Sets a handler for tag path changes caused by live patches.
   *
   * @param handler - callback receiving changed path mappings
   */
  setMappingHandler(handler?: (mappings: ReturnType<typeof diffTagPathMappings>) => void) {
    this.#mappingHandler = handler;
  }

  /**
   * Disposes patch subscriptions.
   */
  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#tagPatchesUnsubscribe?.();
    this.#folderPatchesUnsubscribe?.();
  }

  /**
   * Rebuilds path lookup maps from current tags and folders.
   */
  #recompute() {
    const tags = Object.fromEntries(this.#tags);
    const folders = Object.fromEntries(this.#folders);
    const { idToPath, pathToId } = buildTagPathLookups(tags, folders);
    const mappings = diffTagPathMappings(this.#paths, idToPath);

    this.#paths.clear();
    for (const [id, path] of idToPath) this.#paths.set(id, path);
    this.#pathToId.clear();
    for (const [path, id] of pathToId) this.#pathToId.set(path, id);

    if (mappings.length > 0) this.#mappingHandler?.(mappings);
  }

  /**
   * Applies tag patch operations to the raw tag map.
   *
   * @param payload - tag patch payload
   */
  #applyTagPatches(payload: TagPatchPayload) {
    for (const op of payload.patches) {
      if (!Array.isArray(op.path) || op.path.length !== 1) continue;
      const id = String(op.path[0]);
      if (op.op === "remove") {
        this.#tags.delete(id);
        continue;
      }
      const tag = op.value as TagOptionsInput | undefined;
      if (!tag) continue;
      this.#tags.set(id, {
        id,
        name: tag.name,
        folderId: tag.folderId,
        parentTagId: tag.parentTagId,
      });
    }
  }

  /**
   * Applies tag folder patch operations to the raw folder map.
   *
   * @param payload - tag folder patch payload
   */
  #applyFolderPatches(payload: TagPatchPayload) {
    for (const op of payload.patches) {
      if (!Array.isArray(op.path) || op.path.length !== 1) continue;
      const id = String(op.path[0]);
      if (op.op === "remove") {
        this.#folders.delete(id);
        continue;
      }
      const folder = op.value as ClosureTableNode | undefined;
      if (!folder) continue;
      this.#folders.set(id, { id, name: folder.name, parentId: folder.parentId });
    }
  }
}
