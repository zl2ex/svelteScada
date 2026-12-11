<script lang="ts">
  import { Trash2Icon } from "@lucide/svelte";
  import { Portal, Popover } from "@skeletonlabs/skeleton-svelte";
  import {
    AlphaSlider,
    ColorPreview,
    HexInput,
    HueSlider,
    HueyRoot,
    SaturationArea,
    hueyColor,
  } from "@hueycolor/svelte";
  import BindingEditor from "./BindingEditor.svelte";
  import Autocomplete from "../Autocomplete.svelte";
  import { commitOrRevert, focusOnMount } from "$lib/client/util/use";
  import { boundStyle, boundTooltip } from "$lib/client/util/bindingStyle";
  import type { InputExtension } from "$lib/client/editor/elementBindingRows";
  import type { ScriptPropertyKeyInfo } from "$lib/client/editor/propertyKeys";
  import { attempt } from "$lib/util/attempt";
  import { onMount } from "svelte";
  import { browser } from "$app/env";

  let {
    label,
    value,
    binding = "",
    result = "",
    savedError = null,
    placeholder = "",
    description,
    required = true,
    disabled = false,
    multiline = false,
    focus = false /** focus and select text when row is mounted*/,
    layout = "column",
    input = { kind: "text" },
    suffix,
    showOverrideIndicator = false,
    overridden = false,
    onOverrideClear,
    bindingScope = "element",
    bindingContextDescription = "tag(), tagValue(), tagStatus(), element, and getElementById()",
    onValueCommit,
    onBindingSave,
    onBindingRemove,
    onRemove,
    onMounted,
    propertyKeys,
  }: {
    label: string;
    value: string;
    binding?: string;
    result?: string;
    savedError?: string | null;
    placeholder?: string;
    description?: string;
    required?: boolean;
    disabled?: boolean;
    multiline?: boolean;
    focus?: boolean;
    layout?: "column" | "row";
    input?: InputExtension;
    suffix?: string;
    showOverrideIndicator?: boolean;
    overridden?: boolean;
    onOverrideClear?: () => void;
    bindingScope?: "element" | "tag";
    bindingContextDescription?: string;
    onValueCommit: (value: string) => void | boolean;
    onBindingSave?: (expression: string) => void;
    onBindingRemove?: () => void;
    onRemove?: () => void;
    onMounted?: () => void;
    propertyKeys?: Iterable<ScriptPropertyKeyInfo>;
  } = $props();

  const datalistId = $props.id();

  let isBound = $derived(binding.trim().length > 0);
  let removable = $derived(!required);
  let showBinding = $derived(Boolean(onBindingSave && onBindingRemove));
  let displayedValue = $derived(isBound ? result : value);
  let autocompleteValue = $state("");
  let lastAutocompleteCommit: string | null = null;
  let pickerColor = $state("#000000");
  let pickerOpen = $state(false);

  let datalistSuggestions = $derived.by(() => {
    if (input.kind === "color") return input.suggestions ?? [];
    return [];
  });

  let swatchColor = $derived(colorPickerFor(displayedValue));

  $effect(() => {
    autocompleteValue = displayedValue;
    lastAutocompleteCommit = displayedValue;
  });

  onMount(() => onMounted?.());

  /**
   * Parses a string as a css varible
   *
   * @param value - css varible string to parse
   * @returns A color string or null if no varible exists
   */
  function parseCssVar(value: string) {
    if (!browser) return null;

    // extract --property from a string var(--property)
    const regex = /var\s*\(\s*(--[^,\s)]+)/;
    const match = value.match(regex);
    if (!match) return null;
    const propertyName = match[1];
    /*

    const rootElement = document.documentElement;
    // 2. Get the computed styles for the root element
    const rootStyles = window.getComputedStyle(rootElement);

  */
    const style = propertyName;

    console.log(style);
    return style;
  }

  /**
   * Parses a color into a hex string, falling back to black.
   *
   * @param value - Color string to parse
   * @returns A hex color string
   */
  function colorPickerFor(value: string) {
    const prop = parseCssVar(value) ?? value;
  }

  /**
   * Seeds the picker from the current displayed value.
   *
   * @param value - Current displayed color value
   */
  function syncPicker(value: string) {
    const prop = colorPickerFor(value) ?? value;
    const parsed = attempt(() => hueyColor(prop));
    pickerColor = parsed.isOk ? parsed.data.toString() : "#000000";

    console.debug(pickerColor);
  }

  /**
   * Handles the color popover opening and closing.
   *
   * @param details - Popover open-state details
   */
  function handlePickerOpenChange(details: { open: boolean }) {
    if (details.open) {
      pickerOpen = true;
      syncPicker(displayedValue);
      return;
    }

    pickerOpen = false;
    if (pickerColor !== displayedValue) onValueCommit(pickerColor);
  }

  /**
   * Commits an autocomplete value once per distinct value.
   *
   * @param next - Value to commit
   */
  function commitAutocomplete(next: string) {
    if (next === lastAutocompleteCommit) return;
    lastAutocompleteCommit = next;
    onValueCommit(next);
  }

  /**
   * Sets the native checkbox indeterminate state.
   *
   * @param node - Checkbox input to update.
   * @param value - Whether the checkbox is indeterminate.
   * @returns Action with an update method for reactive changes.
   */
  function indeterminate(node: HTMLInputElement, value: boolean) {
    node.indeterminate = value;
    return {
      /**
       * Updates the native indeterminate state.
       *
       * @param next - Whether the checkbox is indeterminate.
       */
      update(next: boolean) {
        node.indeterminate = next;
      },
    };
  }
</script>

{#snippet overrideIndicator()}
  {#if overridden && onOverrideClear}
    <button
      type="button"
      class="size-4 shrink-0 self-center rounded-full bg-primary-500"
      title="Instance override - click to remove"
      onclick={onOverrideClear}
    ></button>
  {:else}
    <div
      class="size-4 shrink-0 self-center rounded-full bg-surface-200-800 border-1 border-surface-400-600"
      title="Value inherited"
    ></div>
  {/if}
{/snippet}

{#if input.kind === "checkbox"}
  <div class="flex items-center justify-between gap-2">
    <span class="min-w-0 truncate opacity-60" title={description}>{label}</span>
    <div class="flex items-center gap-2">
      <input
        type="checkbox"
        class="checkbox"
        title={isBound ? boundTooltip : ""}
        style={boundStyle(isBound)}
        use:indeterminate={Boolean(input.indeterminate) && !isBound}
        checked={isBound ? displayedValue === "true" : value === "true"}
        disabled={disabled || isBound}
        onchange={(event) => onValueCommit(event.currentTarget.checked ? "true" : "false")}
      />
      {#if showOverrideIndicator}
        {@render overrideIndicator()}
      {/if}
      {#if showBinding}
        <BindingEditor
          {label}
          {binding}
          {savedError}
          scope={bindingScope}
          contextDescription={bindingContextDescription}
          {propertyKeys}
          onBindingSave={onBindingSave!}
          onBindingRemove={onBindingRemove!}
        />
      {/if}
    </div>
  </div>
{:else}
  <div class={layout === "row" ? "flex items-center gap-2" : "flex flex-col gap-1"}>
    <div class={layout === "row" ? "w-28 shrink-0" : "flex items-center justify-between gap-2"}>
      <span class="block truncate opacity-60" title={description}>{label}</span>
    </div>

    <div class="flex min-w-0 items-stretch gap-1 {layout === 'row' ? 'flex-1' : ''}">
      {#if input.kind === "select"}
        <select
          class="focus-visible:select not-focus-visible:bg-inherit not-focus-visible:border-none h-8 min-w-0 flex-1 py-0.75 hover:outline-1 hover:outline-surface-400-600 invalid:opacity-50 rounded-base"
          value={displayedValue}
          disabled={disabled || isBound}
          // for setting :invalid selector when value = ""
          required
          title={isBound ? boundTooltip : ""}
          style={boundStyle(isBound)}
          onchange={(event) => onValueCommit(event.currentTarget.value)}
        >
          {#each input.options as option (option.value)}
            <option value={option.value} disabled={option.value === ""}>{option.label}</option>
          {/each}
        </select>
      {:else if multiline}
        <textarea
          class="focus-visible:textarea not-focus-visible:bg-inherit not-focus-visible:border-none not-focus-visible:h-10 min-w-0 flex-1 py-1 px-3 hover:outline-1 hover:outline-surface-400-600 rounded-container"
          rows="5"
          value={displayedValue}
          disabled={disabled || isBound}
          title={isBound ? boundTooltip : ""}
          style={boundStyle(isBound)}
          use:focusOnMount={focus}
          placeholder={isBound ? "No result" : placeholder}
          onkeydown={(ev) => {
            if (ev.key === "Escape") {
              ev.currentTarget.value = displayedValue;
              ev.currentTarget.blur();
            }
            if (ev.key === "Enter" && ev.ctrlKey) ev.currentTarget.blur();
          }}
          onblur={async (ev) => {
            if (isBound) return;
            if (ev.currentTarget.value === displayedValue) return;
            const result = await onValueCommit(ev.currentTarget.value);
            if (result === false) ev.currentTarget.value = displayedValue;
          }}></textarea>
      {:else if input.kind === "autocomplete" && !isBound}
        <div class="min-w-0 flex-1">
          <Autocomplete
            items={input.suggestions}
            bind:value={autocompleteValue}
            {placeholder}
            disabled={disabled || isBound}
            clearOnSelect={false}
            {focus}
            onSelect={(item) => commitAutocomplete(item)}
            onCommit={(next) => commitAutocomplete(next)}
          />
        </div>
      {:else}
        <div class="flex min-w-0 flex-1 items-center gap-1">
          <input
            class="focus-visible:input not-focus-visible:bg-inherit not-focus-visible:border-none h-7 min-w-0 flex-1 py-1 px-3 placeholder:opacity-50 hover:outline-1 hover:outline-surface-400-600 rounded-base"
            type={input.kind === "number" ? "number" : "text"}
            value={displayedValue}
            list={datalistSuggestions.length > 0 ? datalistId : undefined}
            min={input.kind === "number" ? input.min : undefined}
            max={input.kind === "number" ? input.max : undefined}
            step={input.kind === "number" ? input.step : undefined}
            disabled={disabled || isBound}
            placeholder={isBound ? "No result" : placeholder}
            title={isBound ? boundTooltip : ""}
            style={boundStyle(isBound)}
            use:focusOnMount={focus}
            {@attach commitOrRevert((next) => onValueCommit(next))}
          />

          {#if input.kind === "color"}
            <Popover
              positioning={{ placement: "bottom-end" }}
              onOpenChange={handlePickerOpenChange}
            >
              <Popover.Trigger
                type="button"
                class="h-full w-8 shrink-0 cursor-pointer rounded border border-surface-300-700 bg-transparent p-0"
                style={`background-color: ${swatchColor}`}
                disabled={disabled || isBound}
                title="Pick color"
                aria-label="Pick color"
              />

              <Portal>
                <Popover.Positioner>
                  <Popover.Content
                    class="bg-surface-100-900 card border-surface-200-800 z-10 w-64 border p-3 shadow"
                  >
                    {#if pickerOpen}
                      <div class="huey-picker flex flex-col gap-3">
                        <HueyRoot bind:color={pickerColor}>
                          <SaturationArea class="w-full" />
                          <HueSlider />
                          <AlphaSlider />
                          <div class="flex items-center gap-2">
                            <ColorPreview />
                            <HexInput class="min-w-0 flex-1" alpha />
                          </div>
                        </HueyRoot>
                      </div>
                    {/if}
                  </Popover.Content>
                </Popover.Positioner>
              </Portal>
            </Popover>
          {/if}

          {#if datalistSuggestions.length > 0}
            <datalist id={datalistId}>
              {#each datalistSuggestions as suggestion (suggestion)}
                <option value={suggestion}></option>
              {/each}
            </datalist>
          {/if}
        </div>
      {/if}

      {#if suffix}
        <span class="shrink-0 self-center text-xs opacity-60">{suffix}</span>
      {/if}

      {#if showOverrideIndicator}
        {@render overrideIndicator()}
      {/if}

      {#if showBinding}
        <BindingEditor
          {label}
          {binding}
          {savedError}
          scope={bindingScope}
          contextDescription={bindingContextDescription}
          {propertyKeys}
          onBindingSave={onBindingSave!}
          onBindingRemove={onBindingRemove!}
        />
      {/if}

      {#if removable && onRemove}
        <button
          type="button"
          class="btn px-2 hover:bg-surface-400-600"
          {disabled}
          title={description ? `${description} — remove ${label}` : `Remove ${label}`}
          onclick={onRemove}
        >
          <Trash2Icon class="size-3.5 opacity-60" />
        </button>
      {/if}
    </div>
  </div>
{/if}

<style>
  input,
  select,
  textarea,
  datalist {
    font-family: "FontWithASyntaxHighlighter";
    font-palette: --myCustomPalette;
  }

  .huey-picker :global([huey-area]) {
    --huey-area-width: 100%;
    --huey-area-height: 160px;
    --huey-area-radius: var(--radius-base);
  }

  .huey-picker :global([huey-slider-track]) {
    --huey-slider-track-width: 100%;
    --huey-slider-track-height: 12px;
    margin-top: 8px;
    border-radius: 9999px;
  }

  .huey-picker :global([huey-preview]) {
    width: 1.75rem;
    height: 1.75rem;
    border-radius: var(--radius-base);
  }

  .huey-picker :global([huey-input="hex"]) {
    width: 100%;
    min-width: 0;
    padding: 0.25rem 0.5rem;
    border: 1px solid var(--color-surface-300-700);
    border-radius: var(--radius-base);
    background: var(--color-surface-100-900);
    color: var(--color-surface-950-50);
    font-family: "FontWithASyntaxHighlighter";
    font-palette: --myCustomPalette;
  }
</style>
