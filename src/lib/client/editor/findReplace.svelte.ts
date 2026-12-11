import { err, ok, type Result } from "neverthrow";
import { rewriteQuotedTagPaths, type TagPathMapping } from "$lib/tagReferenceRewrite";
import type { NeverThrowError } from "$lib/util/neverThrow";

type RecordMap = Record<string, Record<string, unknown>>;

/**
 * Source ids and labels for every find/replace collection.
 */
export const findReplaceSourceDefinitions = [
  { id: "tags", label: "Tags" },
  { id: "folders", label: "Tag folders" },
  { id: "udts", label: "UDTs" },
  { id: "pages", label: "Pages" },
  { id: "projects", label: "Projects" },
  { id: "themes", label: "Themes" },
  { id: "devices", label: "Devices" },
  { id: "elements", label: "Elements" },
] as const;

export type FindReplaceSourceId = (typeof findReplaceSourceDefinitions)[number]["id"];
export type FindReplaceSourceLabel = (typeof findReplaceSourceDefinitions)[number]["label"];

export type FindReplaceSource = {
  id: FindReplaceSourceId;
  label: FindReplaceSourceLabel;
  getState: () => RecordMap;
  updateMany: (items: { id: string; changes: Record<string, unknown> }[]) => void;
};

export type FindReplaceHit = {
  sourceId: FindReplaceSourceId;
  sourceLabel: FindReplaceSourceLabel;
  recordId: string;
  recordName: string;
  fieldPath: string;
  fieldPathParts: string[];
  value: string;
};

const PROTECTED_KEYS = new Set([
  "id",
  "parentId",
  "folderId",
  "parentTagId",
  "pageId",
  "userComponentId",
  "projectId",
  "referencedComponentId",
  "udtDefinitionId",
  "createdAt",
  "updatedAt",
  "sortIndex",
  "owner",
]);

/**
 * Returns whether a field name must not be searched or replaced.
 *
 * @param key - field name
 * @returns true for structural fields
 */
function isProtectedKey(key: string) {
  return PROTECTED_KEYS.has(key);
}

/**
 * Escapes a string for use in a regular expression.
 *
 * @param value - literal text
 * @returns the escaped text
 */
function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Returns a copy of a value with a nested string replaced.
 *
 * @param value - value to update
 * @param path - path segments to the target field
 * @param next - replacement string
 * @returns the updated value, or an error when the path does not resolve
 */
function setValueAtPath(
  value: unknown,
  path: string[],
  next: string,
): Result<unknown, NeverThrowError> {
  if (path.length === 0) return ok(next);

  const [head, ...rest] = path;

  if (Array.isArray(value)) {
    const index = Number(head);
    if (!Number.isInteger(index) || index < 0 || index >= value.length) {
      return err({
        reason: "FIND_REPLACE_PATH_INVALID",
        cause: `array index "${head}" is out of range`,
      } as const satisfies NeverThrowError);
    }
    const updated = setValueAtPath(value[index], rest, next);
    if (updated.isErr()) return err(updated.error);
    const copy = value.slice();
    copy[index] = updated.value;
    return ok(copy);
  }

  if (!value || typeof value !== "object") {
    return err({
      reason: "FIND_REPLACE_PATH_INVALID",
      cause: `cannot descend into "${head}"`,
    } as const satisfies NeverThrowError);
  }

  const record = value as Record<string, unknown>;
  if (!(head in record)) {
    return err({
      reason: "FIND_REPLACE_PATH_INVALID",
      cause: `field "${head}" was not found`,
    } as const satisfies NeverThrowError);
  }

  const updated = setValueAtPath(record[head], rest, next);
  if (updated.isErr()) return err(updated.error);
  return ok({ ...record, [head]: updated.value });
}

/**
 * Creates a replacement function for literal search text.
 *
 * @param query - text to find
 * @param replacement - replacement text
 * @param caseSensitive - whether matching is case-sensitive
 * @returns a string replacement function
 */
function replacementFor(query: string, replacement: string, caseSensitive: boolean) {
  const expression = new RegExp(escapeRegExp(query), caseSensitive ? "g" : "gi");
  return (value: string) => value.replace(expression, replacement);
}

/**
 * Recursively replaces strings in a record while keeping structural fields intact.
 *
 * @param value - value to transform
 * @param replace - string replacement function
 * @returns transformed value
 */
function transformStrings(value: unknown, replace: (value: string) => string): unknown {
  if (typeof value === "string") return replace(value);
  if (Array.isArray(value)) return value.map((item) => transformStrings(item, replace));
  if (!value || typeof value !== "object") return value;

  const output: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (isProtectedKey(key)) {
      output[key] = item;
      continue;
    }
    output[key] = transformStrings(item, replace);
  }
  return output;
}

/**
 * Recursively collects matching string values.
 *
 * @param value - value to scan
 * @param query - normalized search text
 * @param path - current field path
 * @param hits - output hit list
 */
function collectMatches(
  value: unknown,
  query: string,
  path: string[],
  hits: Array<{ fieldPath: string; fieldPathParts: string[]; value: string }>,
) {
  if (typeof value === "string") {
    if (value.toLowerCase().includes(query)) {
      hits.push({ fieldPath: path.join("."), fieldPathParts: path, value });
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectMatches(item, query, [...path, String(index)], hits));
    return;
  }
  if (!value || typeof value !== "object") return;

  for (const [key, item] of Object.entries(value)) {
    if (isProtectedKey(key)) continue;
    collectMatches(item, query, [...path, key], hits);
  }
}

/**
 * Client-side search and replacement across loaded workspace collections.
 */
export class FindReplaceService {
  #sources: FindReplaceSource[];
  focusToken = $state(0);

  /**
   * Creates a find/replace service.
   *
   * @param sources - workspace collections to search
   */
  constructor(sources: FindReplaceSource[]) {
    this.#sources = sources;
  }

  /**
   * Requests focus from the find/replace UI.
   */
  focus() {
    this.focusToken++;
  }

  /**
   * Searches every loaded text value.
   *
   * @param query - text to find
   * @param caseSensitive - whether matching is case-sensitive
   * @returns matching workspace fields
   */
  search(query: string, caseSensitive = false): FindReplaceHit[] {
    const normalized = caseSensitive ? query : query.toLowerCase();
    if (!normalized) return [];

    const results: FindReplaceHit[] = [];
    for (const source of this.#sources) {
      for (const [recordId, record] of Object.entries(source.getState())) {
        const found: Array<{ fieldPath: string; fieldPathParts: string[]; value: string }> = [];
        for (const [key, value] of Object.entries(record)) {
          if (isProtectedKey(key)) continue;
          collectMatches(value, normalized, [key], found);
        }
        for (const hit of found) {
          results.push({
            sourceId: source.id,
            sourceLabel: source.label,
            recordId,
            recordName: String(record.name ?? recordId),
            fieldPath: hit.fieldPath,
            fieldPathParts: hit.fieldPathParts,
            value: hit.value,
          });
        }
      }
    }
    return results;
  }

  /**
   * Replaces every matching string value.
   *
   * @param query - text to find
   * @param replacement - replacement text
   * @param caseSensitive - whether matching is case-sensitive
   * @returns number of changed records
   */
  replaceAll(query: string, replacement: string, caseSensitive = false) {
    if (!query) return 0;
    return this.#apply((value) => replacementFor(query, replacement, caseSensitive)(value));
  }

  /**
   * Updates a single matching field in a loaded source record.
   *
   * @param sourceId - source that owns the record
   * @param recordId - record id
   * @param fieldPathParts - path segments to the target field
   * @param value - replacement string
   * @returns ok when the record was updated, or an error when the target is missing
   */
  updateField(
    sourceId: FindReplaceSourceId,
    recordId: string,
    fieldPathParts: string[],
    value: string,
  ): Result<void, NeverThrowError> {
    const source = this.#sources.find((item) => item.id === sourceId);
    if (!source) {
      return err({
        reason: "FIND_REPLACE_SOURCE_MISSING",
        cause: `no find/replace source for "${sourceId}"`,
      } as const satisfies NeverThrowError);
    }

    const record = source.getState()[recordId];
    if (!record) {
      return err({
        reason: "FIND_REPLACE_RECORD_MISSING",
        cause: `record "${recordId}" was not found in "${sourceId}"`,
      } as const satisfies NeverThrowError);
    }

    const updated = setValueAtPath(record, fieldPathParts, value);
    if (updated.isErr()) return err(updated.error);

    source.updateMany([{ id: recordId, changes: updated.value as Record<string, unknown> }]);
    return ok(undefined);
  }

  /**
   * Applies tag path mappings across every loaded binding value.
   *
   * @param mappings - old/new tag path mappings
   * @returns number of changed records
   */
  replaceTagPaths(mappings: TagPathMapping[]) {
    if (mappings.length === 0) return 0;
    return this.#apply((value) => rewriteQuotedTagPaths(value, mappings));
  }

  /**
   * Applies a string transform to all workspace records.
   *
   * @param replace - string transform
   * @returns number of changed records
   */
  #apply(replace: (value: string) => string) {
    let changed = 0;
    for (const source of this.#sources) {
      const updates: Array<{ id: string; changes: Record<string, unknown> }> = [];
      for (const [id, record] of Object.entries(source.getState())) {
        const next = transformStrings(record, replace) as Record<string, unknown>;
        if (JSON.stringify(next) === JSON.stringify(record)) continue;
        updates.push({ id, changes: next });
      }
      if (updates.length === 0) continue;
      source.updateMany(updates);
      changed += updates.length;
    }
    return changed;
  }
}
