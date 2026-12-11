<script lang="ts">
  import {
    filterAutocompleteItems,
    findExactAutocompleteItem,
  } from "$lib/client/util/autocomplete";
  import { focusOnMount } from "$lib/client/util/use";

  let {
    items,
    placeholder = "Search…",
    limit,
    disabled = false,
    value = $bindable(""),
    clearOnSelect = true,
    focus = false,
    onSelect,
    onCommit,
  }: {
    items: string[];
    placeholder?: string;
    limit?: number;
    disabled?: boolean;
    value?: string;
    clearOnSelect?: boolean;
    focus?: boolean;
    onSelect: (item: string) => void;
    onCommit?: (value: string) => void;
  } = $props();

  const datalistId = $props.id();
  let filteredItems = $state<string[]>([]);

  /**
   * Selects an item and optionally clears or keeps the input value.
   *
   * @param item - Item to select
   */
  function selectItem(item: string) {
    onSelect(item);
    value = clearOnSelect ? "" : item;
  }

  $effect(() => {
    filteredItems = filterAutocompleteItems(items, value, limit);
  });

  let suggestionText = $derived.by(() => {
    const first = filteredItems[0];
    if (!first || value.length === 0) return null;
    return first.toLowerCase().startsWith(value.toLowerCase())
      ? first.substring(value.length)
      : null;
  });

  /**
   * Selects an item when the typed value exactly matches one, then clears input.
   *
   * @param event - change event whose target holds the typed value
   */
  function handleChange(event: Event & { currentTarget: HTMLInputElement }) {
    const item = findExactAutocompleteItem(items, event.currentTarget.value);
    if (!item) return;

    selectItem(item);
  }

  /**
   * Commits the current value on blur.
   */
  function handleBlur() {
    onCommit?.(value);
  }
</script>

<div class="relative">
  <div class="flex items-center gap-1">
    <input
      class="focus-visible:input not-focus-visible:bg-inherit not-focus-visible:border-none h-7 min-w-0 flex-1 py-1 px-3 placeholder:opacity-50 hover:outline-1 hover:outline-surface-400-600 rounded-base"
      type="search"
      bind:value
      list={datalistId}
      {placeholder}
      {disabled}
      use:focusOnMount={focus}
      onblur={handleBlur}
      onchange={handleChange}
      onkeydown={(ev) => {
        if (ev.key === "Enter") {
          const v = findExactAutocompleteItem(items, filteredItems[0]);
          if (!v) {
            onCommit?.(value);
            return;
          }
          selectItem(v);
        }
      }}
    />
    {#if suggestionText}
      <span class="absolute text-base px-1 py-0.5 opacity-50">
        <span class="invisible">{value}</span>
        {suggestionText}
      </span>
    {/if}
  </div>

  <datalist id={datalistId}>
    {#each filteredItems as item (item)}
      <option value={item}></option>
    {/each}
  </datalist>
</div>

<style>
  /* Target only inputs connected to a datalist to remove arrow */
  input[list]::-webkit-calendar-picker-indicator {
    display: none !important;
  }
</style>
