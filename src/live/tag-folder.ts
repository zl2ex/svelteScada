import { type ClosureTableNode } from "$lib/server/sqlite/util/tagClosureTable";
import { guard, live, LiveError } from "svelte-realtime/server";
import { folderManager, tagManager } from "../hooks.server";
import { tagFoldersClosureTable } from "$lib/server/sqlite/util/tagClosureTable";
import { logger } from "$lib/server/pino/logger";
import type { PatchOp, PatchPayload } from "$lib/client/live/patchCollection.svelte";
import { wireErr, wireOk, type NeverThrowError, type WireResult } from "$lib/util/neverThrow";
import { assertLiveCan } from "$lib/server/auth/authorize";

/**
 * Guard that requires an authenticated user who can read tag folders.
 *
 * @param ctx - The live request context.
 * @throws {LiveError} when no user is authenticated.
 */
export const _guard = guard((ctx) => {
  if (!ctx.user) throw new LiveError("UNAUTHENTICATED", "Must be logged in");
  assertLiveCan(ctx.user, "read", "TagFolder");
});

/**
 * Live stream of tag folder patch batches.
 *
 * Replays prior patches on subscribe so late clients converge.
 *
 * @returns an empty initial patch payload.
 */
// TD WIP TYPE return
// TravelPatches["patches"][number]
export const tagFolderPatches = live.stream(
  "tag-folder-patches",
  async (): Promise<PatchPayload> => ({ patches: [] }),
  {
    merge: "set",
    replay: true,
  },
);

/**
 * Applies a single tag folder patch (add, replace, or remove).
 *
 * Moving or renaming a folder rebuilds tag paths and rewrites persisted tag
 * references.
 *
 * @param ctx - The live request context.
 * @param patch - The patch operation to apply.
 * @returns Ok with `{ ok: true }` on success, or Err from the folder manager.
 * @throws {LiveError} when the patch does not target a whole folder object.
 */
// One op per call: the client batches ops by calling this once per op, so a
// failed op is rolled back individually instead of leaving the server
// mid-way through an array.
//

export const applyTagFolderPatches = live(
  async (ctx, patch: PatchOp): Promise<WireResult<{ ok: true }, NeverThrowError>> => {
    logger.trace(patch);
    if (patch.path.length !== 1) {
      throw new LiveError(
        "INVALID_PATCH",
        `applyTagFolderPatches() must update the entire object from the front end not single properties ${patch}`,
      );
    }
    const id = patch.path[0].toString();
    const value = patch.value as ClosureTableNode;
    const action = patch.op === "add" ? "create" : patch.op === "remove" ? "delete" : "update";
    assertLiveCan(ctx.user, action, "TagFolder");
    if (patch.op == "add") {
      const result = folderManager.createFolder(value);
      if (result.isErr()) {
        console.error(result.error);
        return wireErr(result.error);
      }
    }
    if (patch.op == "remove") {
      const subtree = tagFoldersClosureTable.getSubtree(id);
      const folderIds = subtree.isErr() ? [id] : subtree.value.map((node) => node.id);

      const result = folderManager.deleteFolder(id);
      if (result.isErr()) {
        console.error(result.error);
        return wireErr(result.error);
      }

      const removedTagIds = tagManager.removeTagsInFolders(folderIds);
      if (removedTagIds.length > 0) {
        ctx.publish("tag-patches", "set", {
          patches: removedTagIds.map((tagId) => ({ op: "remove", path: [tagId] })),
        });
      }
    }
    if (patch.op == "replace") {
      const opcuaFolder = folderManager.get(id);
      if (!opcuaFolder) {
        console.error("FOLDER_NOT_FOUND", `cannot find folder with id ${id}`);
        return wireErr({
          reason: "FOLDER_NOT_FOUND",
          cause: `cannot find folder with id ${id}`,
        } as const satisfies NeverThrowError);
      }

      //only move if it has actually moved
      if (opcuaFolder.node.parentId !== value.parentId) {
        const result = folderManager.moveFolder(id, value.parentId ?? undefined);
        if (result.isErr()) {
          console.error(result.error);
          return wireErr(result.error);
        }
      }

      if (opcuaFolder.node.name !== value.name) {
        const result = folderManager.renameFolder(id, value.name);
        if (result.isErr()) {
          console.error(result.error);
          return wireErr(result.error);
        }
      }
    }

    ctx.publish("tag-folder-patches", "set", { patches: [patch] });
    return wireOk({ ok: true });
  },
);
