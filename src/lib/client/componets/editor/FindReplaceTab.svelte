<script lang="ts">
  import {
    SearchIcon,
    ReplaceIcon,
    TagIcon,
    FolderIcon,
    TimelineIcon,
    FileTextIcon,
    BlocksIcon,
    PaletteIcon,
    KeyboardMusicIcon,
    CodeXmlIcon,
  } from "@lucide/svelte";
  import { getFindReplaceContext } from "$lib/client/editor/findReplaceContext";
  import type {
    FindReplaceHit,
    FindReplaceSourceLabel,
  } from "$lib/client/editor/findReplace.svelte";
  import { neverThrowErrorToString } from "$lib/util/neverThrow";
  import { browser } from "$app/env";
  import { focusOnMount } from "$lib/client/util/use";
  import InputWithBinding from "./InputWithBinding.svelte";

  const findReplace = getFindReplaceContext();

  /**
   * Icon shown next to each find/replace result for a source.
   */
  const sourceIcons: Record<FindReplaceSourceLabel, typeof TagIcon> = {
    Tags: TagIcon,
    "Tag folders": FolderIcon,
    UDTs: TimelineIcon,
    Pages: FileTextIcon,
    Projects: BlocksIcon,
    Themes: PaletteIcon,
    Devices: KeyboardMusicIcon,
    Elements: CodeXmlIcon,
  };

  let query = $state("");
  let replacement = $state("");
  let caseSensitive = $state(false);
  let results = $state<FindReplaceHit[]>([]);
  let searchInput: HTMLInputElement;
  let status = $state("");
  let activeQuery = $state("");

  $effect(() => {
    if (!findReplace.focusToken) return;
    queueMicrotask(() => searchInput?.focus());
  });

  let grouped = $derived.by(() => {
    const groups = new Map<FindReplaceSourceLabel, FindReplaceHit[]>();
    for (const hit of results) {
      const group = groups.get(hit.sourceLabel) ?? [];
      group.push(hit);
      groups.set(hit.sourceLabel, group);
    }
    return [...groups];
  });

  /**
   * Runs a workspace search.
   */
  function runSearch() {
    activeQuery = query;
    results = findReplace.search(query, caseSensitive);
    status = `${results.length} result${results.length === 1 ? "" : "s"}`;
  }

  /**
   * Replaces every match and refreshes the result list.
   */
  function replaceAll() {
    const changed = findReplace.replaceAll(query, replacement, caseSensitive);
    status = `Updated ${changed} record${changed === 1 ? "" : "s"}`;
    runSearch();
  }

  /**
   * Saves an inline edit back to the matching record and refreshes results.
   *
   * @param hit - result being edited
   * @param value - new value
   * @returns false when the update fails so the input can revert
   */
  function saveHitValue(hit: FindReplaceHit, value: string) {
    const updated = findReplace.updateField(hit.sourceId, hit.recordId, hit.fieldPathParts, value);
    if (updated.isErr()) {
      status = neverThrowErrorToString(updated.error);
      return false;
    }
    runSearch();
    return true;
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

  type ValueRangeTextArea = HTMLTextAreaElement & {
    createValueRange?: (start: number, end: number) => AbstractRange;
  };

  /**
   * Rebuilds the query highlight inside every rendered result textarea.
   */
  function updateResultHighlights() {
    if (!browser || typeof Highlight === "undefined") return;

    CSS.highlights.delete("search-highlight");
    if (!activeQuery) return;

    const pattern = new RegExp(escapeRegExp(activeQuery), caseSensitive ? "g" : "gi");
    const highlight = new Highlight();

    for (const field of document.querySelectorAll<HTMLElement>("[data-search-result]")) {
      const textarea = field.querySelector<ValueRangeTextArea>("textarea");
      if (!textarea || typeof textarea.createValueRange !== "function") continue;

      pattern.lastIndex = 0;
      for (const match of textarea.value.matchAll(pattern)) {
        const start = match.index ?? 0;
        highlight.add(textarea.createValueRange(start, start + match[0].length));
      }
    }

    if (highlight.size > 0) {
      CSS.highlights.set("search-highlight", highlight);
    }
  }

  $effect(() => {
    void results;
    void activeQuery;
    void caseSensitive;
    updateResultHighlights();
    return () => CSS.highlights.delete("search-highlight");
  });
</script>

<div class="flex h-full min-h-0 flex-col gap-2 p-3">
  <div class="flex items-center gap-1">
    <SearchIcon class="size-4 opacity-60" />
    <span class="font-semibold opacity-80">Find & Replace</span>
  </div>

  <input
    bind:this={searchInput}
    class="input h-7 py-0 px-2"
    placeholder="Find…"
    bind:value={query}
    use:focusOnMount
    oninput={() => runSearch()}
  />
  <input
    class="input h-7 py-0 px-2"
    placeholder="Replace with…"
    bind:value={replacement}
    onkeydown={(event) => {
      if (event.key === "Enter") replaceAll();
    }}
  />

  <label class="flex items-center gap-2 opacity-70">
    <input type="checkbox" class="checkbox checkbox-sm" bind:checked={caseSensitive} />
    Match case
  </label>

  <div class="flex items-center gap-1">
    <button class="btn btn-sm preset-tonal flex-1" onclick={runSearch} disabled={!query}>
      Search
    </button>
    <button
      class="btn btn-sm preset-filled flex-1"
      onclick={replaceAll}
      disabled={!query || results.length === 0}
    >
      <ReplaceIcon class="size-3.5" />
      Replace all
    </button>
  </div>

  {#if status}
    <p class="text-xs opacity-60">{status}</p>
  {/if}

  <div
    class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto"
    oninput={() => updateResultHighlights()}
    onfocusout={() => updateResultHighlights()}
  >
    {#each grouped as [sourceLabel, hits] (sourceLabel)}
      {@const SourceIcon = sourceIcons[sourceLabel]}
      <section class="rounded border border-surface-200-800">
        <header class="flex items-center justify-between gap-2 border-b border-surface-200-800 p-2">
          <span class="opacity-40">{sourceLabel}</span>
          <span class="text-xs opacity-50">{hits.length}</span>
        </header>
        <div class="flex flex-col">
          {#each hits as hit (hit.sourceId + hit.recordId + hit.fieldPath)}
            <div
              data-search-result
              class="flex flex-col gap-0.5 border-b border-surface-200-800/50 p-2 last:border-0"
            >
              <div class="flex items-center gap-2">
                <SourceIcon class="size-3.5 opacity-60" />
                <span class="truncate font-semibold opacity-70" title={hit.recordId}>
                  {hit.recordName}
                </span>
              </div>

              <InputWithBinding
                label={hit.fieldPath}
                description={hit.fieldPath}
                value={hit.value}
                multiline
                onValueCommit={(value) => saveHitValue(hit, value)}
              />
            </div>
          {/each}
        </div>
      </section>
    {:else}
      <p class="opacity-50">No results yet.</p>
    {/each}
  </div>
</div>
