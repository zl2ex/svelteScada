<script lang="ts">
  import type { Snippet } from "svelte";
  import { Unlink2Icon } from "@lucide/svelte";
  import { Popover, Portal } from "@skeletonlabs/skeleton-svelte";
  import type { ScriptScope } from "$lib/client/editor/script/scriptScopes";
  import type { ScriptPropertyKeyInfo } from "$lib/client/editor/propertyKeys";
  import ScriptEditor from "./ScriptEditor.svelte";

  let {
    title,
    value,
    scope,
    propertyKeys,
    contextDescription,
    savedError = null,
    errorTitle = "Script error",
    trigger,
    triggerClass = "btn btn-sm preset-tonal",
    triggerTitle,
    triggerAriaInvalid = false,
    onSave,
    onRemove,
  }: {
    title: string;
    value: string;
    scope: ScriptScope;
    propertyKeys?: Iterable<ScriptPropertyKeyInfo>;
    contextDescription?: string;
    savedError?: string | null;
    errorTitle?: string;
    trigger: Snippet;
    triggerClass?: string;
    triggerTitle?: string | null;
    triggerAriaInvalid?: boolean;
    onSave: (value: string) => void;
    onRemove?: () => void;
  } = $props();

  let draft = $state("");
  let lastValue: string | null = null;

  $effect(() => {
    if (value === lastValue) return;
    lastValue = value;
    draft = value;
  });

  /**
   * Resets the draft when the popover opens.
   *
   * @param details - Popover open-state details
   */
  function handleOpenChange(details: { open: boolean }) {
    if (details.open) draft = value;
  }

  /**
   * Saves the current draft.
   */
  function save() {
    onSave(draft);
  }

  /**
   * Reverts the draft to the last saved value.
   */
  function cancel() {
    draft = value;
  }
</script>

<Popover positioning={{ placement: "left-end" }} onOpenChange={handleOpenChange}>
  <Popover.Trigger
    type="button"
    class={triggerClass}
    title={triggerTitle ?? title}
    aria-invalid={triggerAriaInvalid}
  >
    {@render trigger()}
  </Popover.Trigger>

  <Portal>
    <Popover.Positioner>
      <Popover.Content
        class="bg-surface-100-900 dark:border-1 border-surface-200-800 card shadow p-2"
      >
        <div class="flex flex-col gap-2 p-1">
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold truncate">{title}</span>
            {#if onRemove}
              <Popover.CloseTrigger class="btn btn-sm preset-tonal" onclick={onRemove}>
                <Unlink2Icon class="size-3.5" />
                Remove
              </Popover.CloseTrigger>
            {/if}
          </div>

          {#if contextDescription}
            <p class="opacity-50">
              Expressions receive
              <code>{contextDescription}</code>
              .
            </p>
          {/if}

          <ScriptEditor
            value={draft}
            height="300px"
            ariaLabel={title}
            {scope}
            {propertyKeys}
            onchange={(next) => (draft = next)}
          />

          {#if savedError}
            <div
              class="rounded-base border border-error-500/50 bg-error-300-700/20 p-2 text-error-600-400"
              role="alert"
            >
              <p class="font-semibold">{errorTitle}</p>
              <p class="whitespace-pre-wrap break-words text-xs">{savedError}</p>
            </div>
          {/if}

          <div class="flex justify-end gap-2">
            <Popover.CloseTrigger class="btn btn-sm preset-tonal" onclick={cancel}>
              Cancel
            </Popover.CloseTrigger>
            <Popover.CloseTrigger class="btn btn-sm preset-filled" onclick={save}>
              Save
            </Popover.CloseTrigger>
          </div>
        </div>
      </Popover.Content>
    </Popover.Positioner>
  </Portal>
</Popover>
