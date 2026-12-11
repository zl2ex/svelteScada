<script lang="ts">
  import { onMount } from "svelte";
  import type * as Monaco from "monaco-editor";
  import { scriptScopes, type ScriptScope } from "$lib/client/editor/script/scriptScopes";
  import type { ScriptPropertyKeyInfo } from "$lib/client/editor/propertyKeys";

  let {
    value = "",
    height = "160px",
    readonly = false,
    ariaLabel = "Script editor",
    scope = "element",
    propertyKeys,
    onchange,
    onblur,
  }: {
    value?: string;
    height?: string;
    readonly?: boolean;
    ariaLabel?: string;
    scope?: ScriptScope;
    propertyKeys?: Iterable<ScriptPropertyKeyInfo>;
    onchange?: (value: string) => void;
    onblur?: (value: string) => void;
  } = $props();

  let container: HTMLDivElement;
  let editor = $state.raw<Monaco.editor.IStandaloneCodeEditor>();
  let model = $state.raw<Monaco.editor.ITextModel>();
  let monacoModule = $state.raw<typeof import("$lib/client/editor/script/monaco")>();
  let loading = $state(true);
  let syncing = false;

  $effect(() => {
    if (propertyKeys && editor?.hasTextFocus()) {
      monacoModule?.updateScriptPropertyKeys(scope, propertyKeys);
    }
  });

  $effect(() => {
    if (!model) return;
    if (model.getValue() === value) return;

    syncing = true;
    model.setValue(value);
    syncing = false;
  });

  $effect(() => {
    editor?.updateOptions({ readOnly: readonly });
  });

  onMount(() => {
    let cancelled = false;
    let changeListener: Monaco.IDisposable | undefined;
    let blurListener: Monaco.IDisposable | undefined;
    let focusListener: Monaco.IDisposable | undefined;

    void (async () => {
      const module = await import("$lib/client/editor/script/monaco");
      if (cancelled) return;

      const { configureMonaco, monaco, resolveMonacoTheme, updateScriptPropertyKeys } = module;
      configureMonaco();
      monacoModule = module;
      if (propertyKeys) updateScriptPropertyKeys(scope, propertyKeys);

      const extension = scope === "tag" ? "ts" : "js";
      const nextModel = monaco.editor.createModel(
        value,
        scriptScopes[scope],
        monaco.Uri.parse(`inmemory://script/${crypto.randomUUID()}.${extension}`),
      );

      const nextEditor = monaco.editor.create(container, {
        model: nextModel,
        theme: resolveMonacoTheme(),
        automaticLayout: true,
        minimap: { enabled: false },
        lineNumbers: "on",
        scrollBeyondLastLine: false,
        fontSize: 12,
        tabSize: 2,
        wordWrap: "on",
        readOnly: readonly,
        ariaLabel,
        padding: { top: 8, bottom: 8 },
        suggest: { showWords: false },
        scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
        //fixedOverflowWidgets: true, // This renders hover tooltips and context menus outside of parent containers with overflow hidden
      });

      model = nextModel;
      editor = nextEditor;

      changeListener = nextModel.onDidChangeContent(() => {
        if (syncing) return;
        onchange?.(nextModel.getValue());
      });

      blurListener = nextEditor.onDidBlurEditorText(() => {
        onblur?.(nextModel.getValue());
      });

      focusListener = nextEditor.onDidFocusEditorText(() => {
        if (propertyKeys) updateScriptPropertyKeys(scope, propertyKeys);
      });

      loading = false;
    })();

    return () => {
      cancelled = true;
      changeListener?.dispose();
      blurListener?.dispose();
      focusListener?.dispose();
      editor?.dispose();
      model?.dispose();
    };
  });
</script>

<div class="relative w-120 rounded border border-surface-300-700" style:height>
  <div class="absolute inset-0" bind:this={container}></div>
  {#if loading}
    <div class="absolute inset-0 grid place-items-center text-xs opacity-50">Loading editor...</div>
  {/if}
</div>
