<script lang="ts">
  import { Link2Icon } from "@lucide/svelte";
  import type { ScriptScope } from "$lib/client/editor/script/scriptScopes";
  import type { ScriptPropertyKeyInfo } from "$lib/client/editor/propertyKeys";
  import ScriptEditorPopover from "./ScriptEditorPopover.svelte";

  let {
    label,
    binding,
    contextDescription = "tag(), tagValue(), tagStatus(), element, and getElementById()",
    scope,
    propertyKeys,
    savedError = null,
    onBindingSave,
    onBindingRemove,
  }: {
    label: string;
    binding: string;
    contextDescription?: string;
    scope: ScriptScope;
    propertyKeys?: Iterable<ScriptPropertyKeyInfo>;
    savedError?: string | null;
    onBindingSave: (expression: string) => void;
    onBindingRemove: () => void;
  } = $props();

  let isBound = $derived(binding.trim().length > 0);
  let hasError = $derived(Boolean(savedError));
</script>

<ScriptEditorPopover
  title={`${label} binding`}
  value={binding}
  {scope}
  {propertyKeys}
  {contextDescription}
  {savedError}
  errorTitle="Binding error"
  triggerTitle={hasError ? savedError : isBound ? binding : "Add binding"}
  triggerAriaInvalid={hasError}
  triggerClass="btn p-1.5 {hasError
    ? 'preset-filled-error-500'
    : ''} {isBound ? 'text-primary-600-400' : ''} shrink-0 hover:bg-surface-400-600"
  onSave={(expression) => onBindingSave(expression.trim())}
  onRemove={isBound ? onBindingRemove : undefined}
>
  {#snippet trigger()}
    <Link2Icon class="size-4 {isBound ? '' : 'opacity-60'}" />
  {/snippet}
</ScriptEditorPopover>
