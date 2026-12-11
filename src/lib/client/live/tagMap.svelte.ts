import { browser } from "$app/environment";
import { getTagValue, tagPatches, writeTagValue } from "$live/tags";
import { SvelteMap } from "svelte/reactivity";
import { RpcError, type StreamStore } from "svelte-realtime/client";
import {
  type ConnectionStatus,
  type Payload,
  type UseStreamResult,
} from "$lib/client/live/streamResult.svelte";
import type { ClientTagValue, TagValue } from "$lib/server/tag/tag";
import type { TagPathMap } from "$lib/client/live/tagPathMap.svelte";
import { attempt } from "$lib/util/attempt";
import {
  errorToString,
  neverThrowErrorToString,
  wireErr,
  type NeverThrowError,
  type WireResult,
} from "$lib/util/neverThrow";
import { toast } from "../toast.svelte";

type TagStream = ReturnType<typeof getTagValue>;
type TagStreamPayload = TagStream extends StreamStore<infer S> ? S : never;
type TagEntryValue = Payload<TagStreamPayload>;

export type TagMapEntry = UseStreamResult<TagStreamPayload>;
export type TagMapStatus = TagMapEntry["status"] | "missing";

export type ClientTagValueWithPath = ClientTagValue & { path: string };

/**
 * Returns whether a value is an `{ error: RpcError }` payload.
 *
 * @param value - value to test
 * @returns true when the value carries an RpcError
 */
function isRpcErrorPayload(value: unknown): value is { error: RpcError } {
  return (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    (value as { error: unknown }).error instanceof RpcError
  );
}

/**
 * Creates a stream entry representing a loading tag.
 *
 * @returns a loading tag map entry
 */
function loadingEntry(): TagMapEntry {
  return { status: "loading", value: null, error: null };
}

/**
 * Creates a tag value map for the given tags.
 *
 * @param options - tag records and the tag path collection
 * @returns a new tag value map
 */
export function createTagValueMap(options: {
  tags: Record<string, unknown>;
  tagPaths: TagPathMap;
}) {
  return new TagValueMap({
    tagIds: Object.keys(options.tags),
    tagPaths: options.tagPaths,
  });
}

export class TagValueMap {
  readonly entries = new SvelteMap<string, TagMapEntry>();

  #tagPathMap: TagPathMap;
  #subscriptions = new Map<string, () => void>();
  #childIds = new Map<string, Set<string>>();
  #parentId = new Map<string, string>();
  #tagPatchesUnsubscribe?: () => void;
  #disposed = false;

  /**
   * Returns every known tag path.
   *
   * @returns the current tag paths
   */
  get tagPaths(): ReadonlySet<string> {
    return this.#tagPathMap.paths;
  }

  /**
   * Returns the client tag path map.
   *
   * @returns the tag path map
   */
  get pathMap() {
    return this.#tagPathMap;
  }

  /**
   * Creates a tag value map, subscribing to patches and initial tag streams.
   *
   * @param options - tag ids and the tag path collection
   */
  constructor(options: { tagIds: string[]; tagPaths: TagPathMap }) {
    this.#tagPathMap = options.tagPaths;
    const tagIds = new Set(options.tagIds);

    if (!browser) return;

    this.#tagPatchesUnsubscribe = tagPatches.subscribe((payload) => {
      if (!payload || isRpcErrorPayload(payload)) return;
      for (const op of payload.patches) {
        if (!Array.isArray(op.path) || op.path.length !== 1) continue;
        const id = String(op.path[0]);
        if (op.op === "add") this.#subscribe(id);
        if (op.op === "replace") {
          if (this.#subscriptions.has(id)) {
            this.#unsubscribeSelf(id);
            console.debug(op.value);
          }
          this.#subscribe(id);
        }
        if (op.op === "remove") this.#unsubscribeTree(id);
      }
    });

    for (const id of tagIds) this.#subscribe(id);
  }

  /**
   * Looks up a tag entry by id or path.
   *
   * @param lookup - tag id or path
   * @returns the matching entry, or undefined when unknown
   */
  get(lookup: string): TagMapEntry | undefined {
    const id = this.entries.has(lookup) ? lookup : this.#tagPathMap.idForPath(lookup);
    if (!id) return undefined;
    const entry = this.entries.get(id);
    if (!entry || !entry.value?.isOk) return entry;

    const path = this.#tagPathMap.pathForId(id);
    if (!path) return entry;
    return {
      ...entry,
      value: { ...entry.value, value: { ...entry.value.value, path } as ClientTagValue },
    };
  }

  /**
   * Looks up a tag entry by id or path; alias of `get`.
   *
   * @param lookup - tag id or path
   * @returns the matching entry, or undefined when unknown
   */
  tag(lookup: string) {
    const entry = this.get(lookup);
    return entry;
  }

  /**
   * Returns the status of a tag by id or path.
   *
   * @param lookup - tag id or path
   * @returns the tag status, or `"missing"` when unknown
   */
  tagStatus(lookup: string): TagMapStatus {
    return this.get(lookup)?.status ?? "missing";
  }

  /**
   * Returns the current value of a connected tag.
   *
   * @param lookup - tag id or path
   * @returns the tag value, or undefined when missing or not loaded
   */
  tagValue(lookup: string): ClientTagValueWithPath | undefined {
    const entry = this.get(lookup);
    if (!entry) return undefined;
    if (entry.status !== "connected" && entry.status !== "reconnecting") return undefined;
    if (!entry.value.isOk) return undefined;
    const id = entry.value.value.id;
    const path = this.#tagPathMap.pathForId(id) ?? "";
    return { ...entry.value.value, path };
  }

  /**
   * Writes a tag value and reports failures as toasts.
   *
   * @param lookup - tag id or path
   * @param value - value to write
   * @returns Ok with success, or Err when the RPC or write fails
   */
  async writeTag(
    lookup: string,
    value: TagValue,
  ): Promise<WireResult<{ success: true }, NeverThrowError>> {
    const id = this.entries.has(lookup) ? lookup : this.#tagPathMap.idForPath(lookup);
    if (!id) {
      return wireErr({
        reason: "TAG_NOT_FOUND",
        cause: `no tag for lookup ${lookup}`,
      } as const satisfies NeverThrowError);
    }
    const written = await attempt(() => writeTagValue({ id, value }));
    if (written.isErr) {
      toast({
        kind: "error",
        title: "TAG_WRITE_RPC_ERROR",
        description: errorToString(written.error),
        duration: 3000,
      });

      return wireErr({
        reason: "TAG_WRITE_RPC_ERROR",
        cause: errorToString(written.error),
      } as const satisfies NeverThrowError);
    }

    if (written.data.isErr) {
      toast({
        kind: "error",
        title: "TAG_WRITE_ERROR",
        description: neverThrowErrorToString(written.data.error),
        duration: 3000,
      });
    }
    return written.data;
  }

  /**
   * Unsubscribes from all tag streams and clears the map.
   */
  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#tagPatchesUnsubscribe?.();
    for (const unsubscribe of this.#subscriptions.values()) unsubscribe();
    this.#subscriptions.clear();
    this.entries.clear();
    this.#childIds.clear();
    this.#parentId.clear();
  }

  /**
   * Subscribes to a tag's value, error, and status streams.
   *
   * @param id - tag id to subscribe to
   */
  #subscribe(id: string) {
    if (this.#disposed || this.#subscriptions.has(id)) return;

    this.entries.set(id, loadingEntry());

    const stream = getTagValue(id);
    let value: TagEntryValue | null = null;
    let error: RpcError | null = null;
    let connection: ConnectionStatus = "loading";

    /**
     * Rebuilds the tag entry from the latest value, error, and connection state.
     */
    const publish = () => {
      let entry: TagMapEntry;
      if (error) {
        entry = { status: "error", value: null, error };
      } else if (value === null) {
        entry = loadingEntry();
      } else if (connection === "reconnecting") {
        entry = { status: "reconnecting", value, error: null };
      } else {
        entry = { status: "connected", value, error: null };
      }

      if ((entry.status === "connected" || entry.status === "reconnecting") && entry.value.isOk) {
        this.#syncChildren(id, entry.value.value.children ?? []);
      }
      this.entries.set(id, entry);
    };

    const unsubscribers = [
      stream.subscribe((incoming) => {
        if (isRpcErrorPayload(incoming)) {
          error = incoming.error;
          publish();
          return;
        }
        value = incoming === undefined ? null : (incoming as TagEntryValue);
        publish();
      }),
      stream.error?.subscribe((incoming) => {
        error = incoming;
        publish();
      }),
      stream.status?.subscribe((incoming) => {
        connection = incoming;
        publish();
      }),
    ];

    this.#subscriptions.set(id, () => {
      for (const unsubscribe of unsubscribers) unsubscribe?.();
    });
    publish();
  }

  /**
   * Subscribes to child tags and drops those no longer present.
   *
   * @param parentId - id of the parent tag
   * @param children - current child tag values
   */
  #syncChildren(parentId: string, children: ClientTagValue[]) {
    const nextIds = new Set(children.map((child) => child.id));
    const previousIds = this.#childIds.get(parentId) ?? new Set<string>();

    for (const previousId of previousIds) {
      if (!nextIds.has(previousId)) this.#unsubscribeTree(previousId);
    }

    this.#childIds.set(parentId, nextIds);

    for (const child of children) {
      this.#parentId.set(child.id, parentId);
      if (!this.#subscriptions.has(child.id)) this.#subscribe(child.id);
      this.#syncChildren(child.id, child.children ?? []);
    }
  }

  /**
   * Recursively unsubscribes a tag and all of its descendants.
   *
   * @param id - tag id to unsubscribe
   * @param [seen] - ids already visited to avoid cycles (defaults to a new set)
   */
  #unsubscribeTree(id: string, seen = new Set<string>()) {
    if (seen.has(id)) return;
    seen.add(id);

    const path = this.#tagPathMap.pathForId(id);
    const childIds = new Set(this.#childIds.get(id) ?? []);

    // The parent value may not have loaded yet, so also catch descendants by path.
    if (path) {
      for (const childPath of this.#tagPathMap.paths) {
        if (!childPath.startsWith(`${path}.`)) continue;
        const childId = this.#tagPathMap.idForPath(childPath);
        if (childId) childIds.add(childId);
      }
    }

    for (const childId of childIds) {
      this.#unsubscribeTree(childId, seen);
    }

    this.#unsubscribeSelf(id);
  }

  /**
   * Unsubscribes a single tag and removes its bookkeeping entries.
   *
   * @param id - tag id to unsubscribe
   */
  #unsubscribeSelf(id: string) {
    this.#subscriptions.get(id)?.();
    this.#subscriptions.delete(id);
    this.entries.delete(id);

    const parentId = this.#parentId.get(id);
    if (parentId) this.#childIds.get(parentId)?.delete(id);
    this.#parentId.delete(id);
    this.#childIds.delete(id);
  }
}
