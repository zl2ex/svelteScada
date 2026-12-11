import { guard, live, LiveError } from "svelte-realtime/server";
import { logger } from "$lib/server/pino/logger";
import type { PatchOp, PatchPayload } from "$lib/client/live/patchCollection.svelte";
import { pageManager } from "$lib/server/page/pageManager";
import { pageElementManager } from "$lib/server/page/pageElementManager";
import type { ElementOwner, ElementRecord, WorkspaceElement } from "$lib/elements/elementTypes";
import type { PageRecord } from "$lib/elements/pageTypes";
import { wireErr, wireOk, type NeverThrowError, type WireResult } from "$lib/util/neverThrow";
import { assertLiveCan } from "$lib/server/auth/authorize";

/**
 * Guard that requires an authenticated user who can read pages.
 *
 * @param ctx - The live request context.
 * @throws {LiveError} when no user is authenticated.
 */
export const _guard = guard((ctx) => {
  if (!ctx.user) throw new LiveError("UNAUTHENTICATED", "Must be logged in");
  assertLiveCan(ctx.user, "read", "Page");
});

/**
 * Live stream of page patch batches.
 *
 * Replays prior patches on subscribe so late clients converge.
 *
 * @returns an empty initial patch payload.
 */
export const pagePatches = live.stream(
  "page-patches",
  async (): Promise<PatchPayload> => ({ patches: [] }),
  {
    merge: "set",
    replay: true,
  },
);

/**
 * Applies a single page patch (add, replace, or remove).
 *
 * Removing a page also publishes removal patches for its elements.
 *
 * @param ctx - The live request context.
 * @param patch - The patch operation to apply.
 * @returns Ok with `{ ok: true }` on success, or Err from the page manager.
 * @throws {LiveError} when the patch does not target a whole page object.
 */
export const applyPagePatches = live(
  async (ctx, patch: PatchOp): Promise<WireResult<{ ok: true }, NeverThrowError>> => {
    logger.trace(patch, "page-patches");
    if (patch.path.length !== 1) {
      throw new LiveError("INVALID_PATCH", "applyPagePatches() must update entire page objects");
    }

    const id = patch.path[0].toString();
    const value = patch.value as PageRecord;
    const action = patch.op === "add" ? "create" : patch.op === "remove" ? "delete" : "update";
    assertLiveCan(ctx.user, action, "Page");
    let published = patch;

    if (patch.op === "add") {
      const result = pageManager.create({
        id,
        projectId: value.projectId,
        name: value.name,
        sortIndex: value.sortIndex,
      });
      if (result.isErr()) return wireErr(result.error);
      published = {
        op: "add",
        path: [id],
        value: result.value,
      };
    } else if (patch.op === "replace") {
      const result = pageManager.replace(id, {
        name: value.name,
        sortIndex: value.sortIndex,
      });
      if (result.isErr()) return wireErr(result.error);
      published = {
        op: "replace",
        path: [id],
        value: result.value,
      };
    } else if (patch.op === "remove") {
      const elements = pageElementManager.list({ type: "page", pageId: id });
      const result = pageManager.delete(id);
      if (result.isErr()) return wireErr(result.error);
      if (elements.isOk() && Object.keys(elements.value).length > 0) {
        const patches = Object.keys(elements.value).map((elementId) => ({
          op: "remove" as const,
          path: [elementId],
          value: null,
        }));
        ctx.publish("elements", "set", { patches });
      }
    }

    ctx.publish("page-patches", "set", { patches: [published] });
    return wireOk({ ok: true });
  },
);

// NOTE: keep the init callback as the second argument with nothing but
// whitespace before it - svelte-realtime codegen parses the stream value
// type textually from its return annotation.
/**
 * Live stream of every workspace element, keyed by element id.
 *
 * The loader returns a reset snapshot with owner metadata so clients can
 * rebuild their complete workspace element collection.
 *
 * @param ctx - The live request context.
 * @returns a reset snapshot of every workspace element.
 */
export const elements = live.stream(
  "elements",
  async (ctx): Promise<PatchPayload> => {
    assertLiveCan(ctx.user, "read", "Element");
    const result = pageElementManager.listAll();
    if (result.isErr()) {
      throw new LiveError("SERVER_ERROR", result.error.cause);
    }

    return {
      reset: true,
      patches: result.value.map((value) => ({
        op: "add",
        path: [value.id],
        value,
      })),
    };
  },
  { merge: "set" },
);

/**
 * Applies one element patch for an explicit page or user-component owner.
 *
 * @param ctx - The live request context.
 * @param input - The owning page/component and element patch.
 * @returns Ok with `{ ok: true }`, or Err from the element manager.
 * @throws {LiveError} when the patch does not target a whole element object.
 */
export const applyElementPatch = live(
  async (
    ctx,
    input: { owner: ElementOwner; patch: PatchOp },
  ): Promise<WireResult<{ ok: true }, NeverThrowError>> => {
    const { owner, patch } = input;
    logger.trace(patch, "elements");

    if (patch.path.length !== 1) {
      throw new LiveError("INVALID_PATCH", "applyElementPatch() must update entire elements");
    }

    const action = patch.op === "add" ? "create" : patch.op === "remove" ? "delete" : "update";
    assertLiveCan(ctx.user, action, "Element");

    const id = patch.path[0].toString();
    let published: PatchOp[] = [patch];

    if (patch.op === "add") {
      const value = patch.value as ElementRecord;
      const result = pageElementManager.create(owner, { ...value, id });
      if (result.isErr()) return wireErr(result.error);
      published = [
        {
          op: "add",
          path: [id],
          value: { ...result.value, owner } satisfies WorkspaceElement,
        },
      ];
    } else if (patch.op === "replace") {
      const value = patch.value as ElementRecord;
      const result = pageElementManager.replace(owner, id, { ...value, id });
      if (result.isErr()) return wireErr(result.error);
      published = [
        {
          op: "replace",
          path: [id],
          value: { ...result.value, owner } satisfies WorkspaceElement,
        },
      ];
    } else if (patch.op === "remove") {
      const result = pageElementManager.remove(owner, id);
      if (result.isErr()) return wireErr(result.error);
      published = result.value.ids.map((elementId: string) => ({
        op: "remove" as const,
        path: [elementId],
        value: null,
      }));
    }

    ctx.publish("elements", "set", { patches: published });
    return wireOk({ ok: true });
  },
);
