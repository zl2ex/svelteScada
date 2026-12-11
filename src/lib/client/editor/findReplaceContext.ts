import { getContext, setContext } from "svelte";
import type { FindReplaceService } from "./findReplace.svelte";

const findReplaceKey = Symbol("find-replace");

/**
 * Stores the find/replace service in the current Svelte context.
 *
 * @param service - find/replace service to expose
 */
export function setFindReplaceContext(service: FindReplaceService) {
  setContext(findReplaceKey, service);
}

/**
 * Reads the find/replace service from the current Svelte context.
 *
 * @returns the find/replace service
 * @throws {Error} when called before `setFindReplaceContext`
 */
export function getFindReplaceContext() {
  const service = getContext<FindReplaceService | undefined>(findReplaceKey);
  if (!service) throw Error("getFindReplaceContext() called before setFindReplaceContext()");
  return service;
}
