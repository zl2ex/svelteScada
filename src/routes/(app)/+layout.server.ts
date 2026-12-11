import { tagManager } from "../../hooks.server";
import { tagFoldersClosureTable, type ClosureTableNode } from "$lib/server/sqlite/util/tagClosureTable";
import type { TagOptionsInput } from "$lib/server/tag/tag";
import { assertCan } from "$lib/server/auth/authorize";

/**
 * Load the current user, tag options and tag paths for the app shell.
 *
 * @param locals - the request locals containing the user's ability
 * @returns the user, tag options keyed by id, and tag folders keyed by id
 */
export async function load({ locals }) {
  assertCan(locals.ability, "read", "Tag");
  const allTags = tagManager.getAllTags();
  const tagRows = allTags.map((tag) => {
    if (tag.isErr()) return tag.error.options;
    return tag.value.options;
  });

  const folderResult = tagFoldersClosureTable.getAll();
  if (folderResult.isErr()) throw folderResult.error;
  const tagFolders = folderResult.value.reduce(
    (map, folder) => {
      map[folder.id] = folder;
      return map;
    },
    {} as Record<string, ClosureTableNode>,
  );

  return {
    user: locals.user,
    tags: tagRows.reduce(
      (map, tag) => {
        map[tag.id] = tag;
        return map;
      },
      {} as Record<string, TagOptionsInput>,
    ),
    tagFolders,
  };
}
