import type { PatchCollection } from "$lib/client/live/patchCollection.svelte";
import type { ElementOwner, ElementRecord, WorkspaceElement } from "$lib/elements/elementTypes";
import type { NeverThrowError } from "$lib/util/neverThrow";

type WorkspaceElementCollection = PatchCollection<WorkspaceElement, NeverThrowError>;

/**
 * Presents the global workspace element collection as the active page's element collection.
 *
 * Reads are filtered by page owner; writes add the active page owner and delegate
 * to the global collection so live sync and undo remain unified.
 */
export class ElementCollectionView {
  #collection: WorkspaceElementCollection;
  #pageId: () => string | null;

  /**
   * Creates an active-page view over the workspace element collection.
   *
   * @param collection - global workspace element collection
   * @param pageId - callback returning the active page id
   */
  constructor(collection: WorkspaceElementCollection, pageId: () => string | null) {
    this.#collection = collection;
    this.#pageId = pageId;
  }

  /**
   * Returns the active page's elements keyed by element id.
   *
   * @returns active page element records
   */
  get state(): Record<string, ElementRecord> {
    const pageId = this.#pageId();
    if (!pageId) return {};

    const elements: Record<string, ElementRecord> = {};
    for (const [id, element] of Object.entries(this.#collection.state)) {
      if (element.owner.type === "page" && element.owner.pageId === pageId) {
        elements[id] = element;
      }
    }
    return elements;
  }

  /**
   * Returns the active page owner.
   *
   * @returns the active page owner
   * @throws {Error} when no page is active
   */
  #owner(): ElementOwner {
    const pageId = this.#pageId();
    if (!pageId) throw Error("ElementCollectionView used without an active page");
    return { type: "page", pageId };
  }

  /**
   * Adds an element to the active page.
   *
   * @param element - element record to add
   */
  add(element: ElementRecord) {
    this.#collection.add({ ...element, owner: this.#owner() });
  }

  /**
   * Adds multiple elements to the active page.
   *
   * @param elements - element records to add
   */
  addMany(elements: ElementRecord[]) {
    const owner = this.#owner();
    this.#collection.addMany(elements.map((element) => ({ ...element, owner })));
  }

  /**
   * Updates an element in the global workspace collection.
   *
   * @param id - element id to update
   * @param changes - fields to merge into the element
   */
  update(id: string, changes: Partial<Omit<ElementRecord, "id">>) {
    this.#collection.update(id, changes);
  }

  /**
   * Updates multiple elements in the global workspace collection.
   *
   * @param items - element id and change pairs
   */
  updateMany(items: { id: string; changes: Partial<Omit<ElementRecord, "id">> }[]) {
    this.#collection.updateMany(items);
  }

  /**
   * Removes an element from the global workspace collection.
   *
   * @param id - element id to remove
   */
  remove(id: string) {
    this.#collection.remove(id);
  }

  /**
   * Removes multiple elements from the global workspace collection.
   *
   * @param ids - element ids to remove
   */
  removeMany(ids: string[]) {
    this.#collection.removeMany(ids);
  }

  /**
   * Applies an untracked mutation to the global workspace collection.
   *
   * @param fn - callback receiving the global element record map
   */
  mutateStateWithoutHistory(fn: (state: Record<string, WorkspaceElement>) => void) {
    this.#collection.mutateStateWithoutHistory(fn);
  }

  /**
   * Applies a tracked mutation to the global workspace collection.
   *
   * @param fn - callback receiving the global element draft
   * @param [label] - optional history label
   */
  mutateState(fn: (draft: Record<string, WorkspaceElement>) => void, label?: string) {
    this.#collection.mutateState(fn, label);
  }
}
