<script lang="ts">
  import { BracesIcon } from "@lucide/svelte";
  import { getEditorContext } from "$lib/client/editor/editorContext";
  import type { ElementBindings } from "$lib/elements/elementTypes";
  import { elementEventNames } from "$lib/elements/elementEvents";
  import { toast } from "$lib/client/toast.svelte";
  import Autocomplete from "../Autocomplete.svelte";
  import ScriptEditorPopover from "./ScriptEditorPopover.svelte";
  import type { ScriptPropertyKeyInfo } from "$lib/client/editor/propertyKeys";

  let { propertyKeys }: { propertyKeys?: Iterable<ScriptPropertyKeyInfo> } = $props();

  const editor = getEditorContext();
  const eventNamePattern = /^[a-z][a-z0-9:_-]*$/i;

  let events = $state<Array<{ name: string; script: string }>>([]);
  let newEventName = $state("");

  let selected = $derived(
    editor.selectedElementIds.length === 1
      ? editor.elementsCollection?.state[editor.selectedElementIds[0]]
      : null,
  );

  $effect(() => {
    const bindings = selected?.bindings;
    events = Object.entries(bindings?.events ?? {}).map(([name, script]) => ({ name, script }));
  });

  /**
   * Returns a shallow copy of the selected element's bindings.
   *
   * @returns Copy of the current bindings, or an empty object when nothing is selected.
   */
  function currentBindings(): ElementBindings {
    return { ...(selected?.bindings ?? {}) };
  }

  /**
   * Persists bindings on the selected element.
   *
   * @param next - Bindings to save; an empty object stores null.
   */
  function saveBindings(next: ElementBindings) {
    if (!selected) return;
    editor.elementsCollection?.update(selected.id, {
      bindings: Object.keys(next).length > 0 ? next : null,
      updatedAt: Date.now(),
    });
  }

  /**
   * Filters and saves the given event scripts onto the selected element.
   *
   * @param nextEvents - Event name/script pairs to persist.
   */
  function saveEvents(nextEvents: Array<{ name: string; script: string }>) {
    const record: Record<string, string> = {};
    for (const item of nextEvents) {
      if (item.name.trim() && item.script.trim()) record[item.name] = item.script;
    }
    const next = currentBindings();
    if (Object.keys(record).length > 0) next.events = record;
    else delete next.events;
    saveBindings(next);
  }

  /**
   * Validates the new event name and appends an empty event row.
   *
   * @param [rawName] - Event name to add; defaults to the current input value.
   */
  function addEvent(rawName = newEventName) {
    const name = rawName.trim().replace(/^on/i, "").toLowerCase();
    if (!name) return;
    if (!eventNamePattern.test(name)) {
      toast({ kind: "error", title: "Invalid event name", description: name });
      return;
    }
    if (events.some((item) => item.name === name)) {
      toast({ kind: "error", title: "Event already exists", description: name });
      return;
    }
    events = [...events, { name, script: "" }];
    newEventName = "";
  }

  /**
   * Updates an event script and persists the remaining events.
   *
   * @param name - Event name to update.
   * @param script - New script contents.
   */
  function saveEventScript(name: string, script: string) {
    events = events.map((item) => (item.name === name ? { ...item, script } : item));
    saveEvents(events);
  }

  /**
   * Removes an event by name and persists the remaining events.
   *
   * @param name - Event name to remove.
   */
  function removeEvent(name: string) {
    events = events.filter((item) => item.name !== name);
    saveEvents(events);
  }
</script>

<details open class="border-t border-surface-200-800">
  <summary class="cursor-pointer select-none p-3 font-semibold opacity-80">
    Events
    <span class="ml-1 opacity-40">{events.length}</span>
  </summary>
  <div class="flex flex-col gap-2 px-3 pb-3">
    <div class="flex items-center justify-between">
      <span class="opacity-60">Events</span>
      <span class="opacity-40">preview only</span>
    </div>
    <p class="opacity-50">
      Scripts run in a sandbox with no access to <code>window</code>
      ,
      <code>document</code>
      ,
      <code>fetch</code>
      , storage, or cookies. They receive a safe
      <code>event</code>
      snapshot,
      <code>writeTag()</code>
      ,
      <code>goto()</code>
      , and
      <code>toast()</code>
      .
    </p>

    <div class="flex gap-1">
      <div class="min-w-0 flex-1">
        <Autocomplete
          items={elementEventNames}
          bind:value={newEventName}
          placeholder="click"
          onSelect={(name) => addEvent(name)}
          onCommit={(name) => addEvent(name)}
        />
      </div>
      <button class="btn btn-sm preset-tonal shrink-0" onclick={() => addEvent()}>Add</button>
    </div>

    {#if events.length === 0}
      <p class="opacity-50">No events configured.</p>
    {/if}

    {#each events as item (item.name)}
      <div class="rounded border border-surface-300-700 p-2 flex flex-col gap-1">
        <div class="flex items-center justify-between gap-2">
          <code class="truncate" title={item.script}>{item.name}</code>
          <div class="flex items-center gap-1">
            <ScriptEditorPopover
              title={`${item.name} event script`}
              value={item.script}
              scope="event"
              contextDescription="event, writeTag(), goto(), and toast()"
              {propertyKeys}
              triggerClass="btn-icon btn-sm preset-tonal"
              triggerTitle={`Edit ${item.name} event script`}
              onSave={(script) => saveEventScript(item.name, script)}
            >
              {#snippet trigger()}
                <BracesIcon class="size-3.5" />
              {/snippet}
            </ScriptEditorPopover>
            <button class="btn btn-sm preset-tonal" onclick={() => removeEvent(item.name)}>
              Remove
            </button>
          </div>
        </div>
      </div>
    {/each}
  </div>
</details>
