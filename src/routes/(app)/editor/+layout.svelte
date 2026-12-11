<script lang="ts">
  import {
    ArrowLeftIcon,
    ArrowRightIcon,
    ChevronRightIcon,
    HomeIcon,
    KeyboardMusicIcon,
    LogOutIcon,
    MenuIcon,
    MonitorCogIcon,
    MoonIcon,
    PaletteIcon,
    PenIcon,
    Redo2Icon,
    SunIcon,
    Undo2Icon,
    UserIcon,
    XIcon,
  } from "@lucide/svelte";
  import { AppBar, Menu, Popover, Portal, Tabs } from "@skeletonlabs/skeleton-svelte";

  import { PatchCollection } from "$lib/client/live/patchCollection.svelte";
  import { onMount } from "svelte";
  import {
    errorToString,
    neverThrowErrorToString,
    wireErr,
    type NeverThrowError,
  } from "$lib/util/neverThrow";
  import { PanelLayout } from "$lib/client/util/localStorage/panelLayout.svelte";
  import { undoManager } from "$lib/client/history/undoManager";
  import { EditorState, type EditorLeftPanelTab } from "$lib/client/editor/editorState.svelte.js";
  import { setEditorContext } from "$lib/client/editor/editorContext.js";
  import type { PageRecord } from "$lib/elements/pageTypes.js";
  import type { ElementOwner, WorkspaceElement } from "$lib/elements/elementTypes";
  import type { ProjectSelect, UserThemeSelect } from "$lib/sqlite/tables";
  import { page } from "$app/state";
  import {
    pagePatches,
    applyPagePatches,
    elements as elementPatches,
    applyElementPatch,
  } from "$live/pages";
  import { projectPatches, applyProjectPatches } from "$live/projects";
  import { userThemePatches, applyUserThemePatches } from "$live/user-theme";
  import { tagPatches, applyTagPatches } from "$live/tags";
  import { tagFolderPatches, applyTagFolderPatches } from "$live/tag-folder";
  import { devicePatches, applyDevicePatches } from "$live/devices";
  import type { DeviceConfigInput } from "$lib/server/drivers/driver";
  import type { ClosureTableNode } from "$lib/server/sqlite/util/tagClosureTable";
  import type { TagOptionsInput } from "$lib/server/tag/tag";
  import { setTagCollectionContext } from "$lib/client/editor/tagCollectionContext";
  import { rebuildUdtInstances } from "$lib/client/editor/udtInstanceRebuild";
  import { udtPatches, applyUdtPatches } from "$live/udts";
  import type { UdtDefinitionInput } from "$lib/sqlite/tables/udt_definitions";
  import { setUdtDefinitionsContext } from "$lib/client/editor/udtDefinitionContext";
  import {
    EditorScriptEvaluator,
    setScriptEvaluatorContext,
  } from "$lib/client/editor/scriptEvaluatorContext";
  import TagsTab from "$lib/client/componets/editor/TagsTab.svelte";
  import FindReplaceTab from "$lib/client/componets/editor/FindReplaceTab.svelte";
  import {
    FindReplaceService,
    findReplaceSourceDefinitions,
    type FindReplaceSource,
    type FindReplaceSourceId,
    type FindReplaceSourceLabel,
  } from "$lib/client/editor/findReplace.svelte";
  import { setFindReplaceContext } from "$lib/client/editor/findReplaceContext";
  import UdtsTab from "$lib/client/componets/editor/UdtsTab.svelte";
  import PrpojectsTab from "$lib/client/componets/editor/ProjectsTab.svelte";
  import PageProperties from "$lib/client/componets/editor/PageProperties.svelte";
  import ProjectEditor from "$lib/client/componets/editor/ProjectEditor.svelte";
  import ElementProperties from "$lib/client/componets/editor/ElementProperties.svelte";
  import ElementsInsert from "$lib/client/componets/editor/ElementsInsert.svelte";
  import GridControls from "$lib/client/componets/editor/GridControls.svelte";
  import ZoomControls from "$lib/client/componets/editor/ZoomControls.svelte";
  import { attempt } from "$lib/util/attempt.js";
  import { logout } from "$lib/remote/user.remote.js";
  import { toast } from "$lib/client/toast.svelte.js";
  import { err, ok } from "neverthrow";
  import { goto } from "$app/navigation";
  import { lightDarkManager } from "$lib/client/lightDark.svelte.js";
  import { getTagValueMapContext } from "$lib/client/live/tagMapContext";
  import type * as ScriptMonaco from "$lib/client/editor/script/monaco";
  import { getAbilityContext } from "$lib/client/permissions/abilityContext";
  import type { SelectionDetails } from "@zag-js/menu";

  let { data, children } = $props();

  const tagValueMap = getTagValueMapContext();
  const ability = getAbilityContext();
  let scriptMonaco = $state.raw<typeof ScriptMonaco>();

  $effect(() => {
    const paths = [...tagValueMap.tagPaths];
    scriptMonaco?.updateScriptTagPaths(paths);
  });

  $effect(() => {
    void lightDarkManager.current;
    scriptMonaco?.applyMonacoTheme();
  });

  const panelLayout = new PanelLayout();

  /**
   * Log the current user out and navigate to the login page.
   *
   * @returns ok(null) on success, or an error describing which step failed
   */
  async function logoutAndGotoLogin() {
    const loggedOut = await attempt(() => logout());
    if (loggedOut.isErr) {
      const cause = errorToString(loggedOut.error);
      toast({
        kind: "error",
        title: "Logout Error",
        description: cause,
        duration: 3000,
      });
      return err({
        reason: "LOGOUT_FAILED",
        cause,
      } as const satisfies NeverThrowError);
    }

    const navigated = await attempt(() => goto("/login"));
    if (navigated.isErr) {
      const cause = errorToString(navigated.error);
      toast({
        kind: "error",
        title: "Navigation Error",
        description: cause,
        duration: 3000,
      });
      return err({
        reason: "LOGOUT_NAVIGATION_FAILED",
        cause,
      } as const satisfies NeverThrowError);
    }

    return ok(null);
  }

  const leftPanelTabs: EditorLeftPanelTab[] = ["tags", "udts", "projects", "search"];

  /**
   * Narrow a tab value to a known left-panel tab.
   *
   * @param value - the candidate tab value
   * @returns true when the value is a valid `EditorLeftPanelTab`
   */
  function isLeftPanelTab(value: string | null): value is EditorLeftPanelTab {
    return value !== null && leftPanelTabs.includes(value as EditorLeftPanelTab);
  }

  let pagePatchesCollection = $state(
    new PatchCollection<PageRecord, NeverThrowError>({
      initial: data.pages,
      applyPatch: applyPagePatches,
      subscribePatches: (notify) => {
        const unsubscribe = pagePatches.subscribe((payload) => {
          if (!payload || "error" in payload) {
            notify(null);
            return;
          }
          notify(payload);
        });
        return unsubscribe;
      },
      maxHistory: 50,
      onMutation: () => undoManager.recordMutation("pages"),
      onError: (e) => console.error("Page sync error:", e),
    }),
  );

  let projectPatchesCollection = $state(
    new PatchCollection<ProjectSelect, NeverThrowError>({
      initial: Object.fromEntries(data.projects.map((project) => [project.id, project])),
      applyPatch: applyProjectPatches,
      subscribePatches: (notify) => {
        const unsubscribe = projectPatches.subscribe((payload) => {
          if (!payload || "error" in payload) {
            notify(null);
            return;
          }
          notify(payload);
        });
        return unsubscribe;
      },
      maxHistory: 50,
      onMutation: () => undoManager.recordMutation("projects"),
      onError: (error) => console.error("Project sync error:", error),
    }),
  );

  let userThemePatchesCollection = $state(
    new PatchCollection<UserThemeSelect, NeverThrowError>({
      initial: data.themes.reduce(
        (map, theme) => {
          map[theme.id] = theme;
          return map;
        },
        {} as Record<string, UserThemeSelect>,
      ),
      applyPatch: applyUserThemePatches,
      subscribePatches: (notify) => {
        const unsubscribe = userThemePatches.subscribe((payload) => {
          if (!payload || "error" in payload) {
            notify(null);
            return;
          }
          notify(payload);
        });
        return unsubscribe;
      },
      maxHistory: 50,
      onMutation: () => undoManager.recordMutation("themes"),
      onError: (error) => console.error("Theme sync error:", error),
    }),
  );

  let tagPatchesCollection = $state(
    new PatchCollection<TagOptionsInput, NeverThrowError>({
      initial: data.tags,
      applyPatch: applyTagPatches,
      subscribePatches: (notify) => {
        const unsubscribe = tagPatches.subscribe((payload) => {
          if (!payload || "error" in payload) {
            notify(null);
            return;
          }
          notify(payload);
        });
        return unsubscribe;
      },
      maxHistory: 50,
      onMutation: () => undoManager.recordMutation("tags"),
      onError: (e) => console.error("Tag sync error:", e),
    }),
  );

  setTagCollectionContext(tagPatchesCollection);

  let tagFolderPatchesCollection = $state(
    new PatchCollection<ClosureTableNode, NeverThrowError>({
      initial: data.tagFolders,
      applyPatch: applyTagFolderPatches,
      subscribePatches: (notify) => {
        const unsubscribe = tagFolderPatches.subscribe((payload) => {
          if (!payload || "error" in payload) {
            notify(null);
            return;
          }
          notify(payload);
        });
        return unsubscribe;
      },
      maxHistory: 50,
      onMutation: () => undoManager.recordMutation("folders"),
      onError: (error) => console.error("Folder sync error:", error),
    }),
  );

  let udtDefinitionPatchesCollection = $state(
    new PatchCollection<UdtDefinitionInput, NeverThrowError>({
      initial: Object.fromEntries(data.udts.map((udt) => [udt.id, udt])),
      applyPatch: applyUdtPatches,
      subscribePatches: (notify) => {
        const unsubscribe = udtPatches.subscribe((payload) => {
          if (!payload || "error" in payload) {
            notify(null);
            return;
          }
          notify(payload);
        });
        return unsubscribe;
      },
      maxHistory: 50,
      onMutation: () => undoManager.recordMutation("udts"),
      onError: (error) => console.error("UDT sync error:", error),
      onApplied: () => {
        rebuildUdtInstances(tagPatchesCollection, udtDefinitionPatchesCollection);
      },
    }),
  );

  setUdtDefinitionsContext(udtDefinitionPatchesCollection);

  let devicePatchesCollection = $state(
    new PatchCollection<DeviceConfigInput, NeverThrowError>({
      initial: data.devices,
      applyPatch: applyDevicePatches,
      subscribePatches: (notify) => {
        const unsubscribe = devicePatches.subscribe((payload) => {
          if (!payload || "error" in payload) {
            notify(null);
            return;
          }
          notify(payload);
        });
        return unsubscribe;
      },
      maxHistory: 50,
      onError: (error) => console.error("Device sync error:", error),
    }),
  );

  const elementOwners = new Map<string, ElementOwner>();
  for (const element of Object.values(data.workspaceElements)) {
    elementOwners.set(element.id, element.owner);
  }

  let workspaceElementsCollection: PatchCollection<WorkspaceElement, NeverThrowError>;
  workspaceElementsCollection = new PatchCollection<WorkspaceElement, NeverThrowError>({
    initial: data.workspaceElements,
    applyPatch: (patch) => {
      const id = String(patch.path[0]);
      if (patch.op === "add") {
        const value = patch.value as WorkspaceElement;
        if (!value.owner) {
          return Promise.resolve(
            wireErr({
              reason: "ELEMENT_OWNER_MISSING",
              cause: `element ${id} has no owner`,
            } as const satisfies NeverThrowError),
          );
        }
        elementOwners.set(id, value.owner);
        return applyElementPatch({ owner: value.owner, patch });
      }

      const owner = elementOwners.get(id);
      if (!owner) {
        return Promise.resolve(
          wireErr({
            reason: "ELEMENT_OWNER_MISSING",
            cause: `element ${id} owner is unknown`,
          } as const satisfies NeverThrowError),
        );
      }
      return applyElementPatch({ owner, patch });
    },
    subscribePatches: (notify) => {
      const unsubscribe = elementPatches.subscribe((payload) => {
        if (!payload || "error" in payload) {
          notify(null);
          return;
        }

        if (payload.reset) elementOwners.clear();
        for (const op of payload.patches) {
          const id = String(op.path[0]);
          if (op.op === "add" || op.op === "replace") {
            const value = op.value as WorkspaceElement;
            if (value?.owner) elementOwners.set(id, value.owner);
          } else if (op.op === "remove") {
            elementOwners.delete(id);
          }
        }
        notify(payload);
      });
      return unsubscribe;
    },
    maxHistory: 100,
    onMutation: () => undoManager.recordMutation("elements"),
    onError: (error) => console.error("Element sync error:", error),
  });

  const editor = new EditorState({
    pages: pagePatchesCollection,
    userThemes: userThemePatchesCollection,
    projects: projectPatchesCollection,
    userComponents: data.userComponents,
    elements: workspaceElementsCollection,
    initialPath: page.url.pathname + page.url.search,
  });

  if (!ability.can("update", "Page")) {
    editor.mode = "preview";
  }

  setEditorContext(editor);

  /**
   * Adapts a patch collection to the find/replace source interface.
   *
   * @param id - source id
   * @param label - display label
   * @param collection - collection to search and update
   * @returns find/replace source
   */
  function createFindReplaceSource<T extends { id: string }>(
    id: FindReplaceSourceId,
    label: FindReplaceSourceLabel,
    collection: PatchCollection<T, NeverThrowError>,
  ): FindReplaceSource {
    return {
      id,
      label,
      getState: () => collection.state as unknown as Record<string, Record<string, unknown>>,
      updateMany: (items) =>
        collection.updateMany(
          items as unknown as Array<{ id: string; changes: Partial<Omit<T, "id">> }>,
        ),
    };
  }

  const findReplaceCollections = {
    tags: tagPatchesCollection,
    folders: tagFolderPatchesCollection,
    udts: udtDefinitionPatchesCollection,
    pages: pagePatchesCollection,
    projects: projectPatchesCollection,
    themes: userThemePatchesCollection,
    devices: devicePatchesCollection,
    elements: workspaceElementsCollection,
  } satisfies Record<FindReplaceSourceId, unknown>;

  const sourceFor = findReplaceSourceDefinitions.map(({ id, label }) => ({
    id,
    label,
    collection: findReplaceCollections[id] as PatchCollection<{ id: string }, NeverThrowError>,
  }));

  const findReplace = new FindReplaceService(
    sourceFor.map(({ id, label, collection }) => createFindReplaceSource(id, label, collection)),
  );
  setFindReplaceContext(findReplace);
  tagValueMap.pathMap.setMappingHandler((mappings) => findReplace.replaceTagPaths(mappings));

  /**
   * Opens find/replace from the editor shortcut.
   *
   * @param event - keyboard event
   */
  function handleEditorShortcut(event: KeyboardEvent) {
    if (event.key.toLowerCase() !== "f" || !event.shiftKey) return;
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    editor.leftPanelTab = "search";
    findReplace.focus();
  }

  setScriptEvaluatorContext(
    new EditorScriptEvaluator({
      udts: udtDefinitionPatchesCollection,
      tagValueMap,
    }),
  );

  $effect(() => {
    editor.trackFocus(page.url.pathname + page.url.search);
  });

  $effect(() => {
    const selectedProjectId = editor.selectedProjectId;
    if (selectedProjectId && !editor.projects.state[selectedProjectId]) {
      editor.clearProjectSelection();
    }
  });

  /**
   * Build the current editor path from the URL.
   *
   * @returns the current pathname plus search string
   */
  function currentPath() {
    return page.url.pathname + page.url.search;
  }

  /**
   * Navigate to a focus-history target when it differs from the current path.
   *
   * @param targetPath - the destination path, or undefined to do nothing
   */
  async function navigateFocus(targetPath: string | undefined) {
    if (!targetPath || targetPath === currentPath()) return;

    const navigated = await attempt(() => goto(targetPath, { keepFocus: true }));
    if (navigated.isErr) {
      toast({
        kind: "error",
        title: "Navigation Error",
        description: errorToString(navigated.error),
        duration: 3000,
      });
    }
  }

  /**
   * Move focus history backwards and navigate to that path.
   */
  async function focusBack() {
    const result = await editor.backFocus(currentPath());
    if (result.isErr()) {
      toast({
        kind: "error",
        title: "Back Error",
        description: neverThrowErrorToString(result.error),
        duration: 3000,
      });
      return;
    }
    await navigateFocus(result.value?.path);
  }

  /**
   * Move focus history forwards and navigate to that path.
   */
  async function focusForward() {
    const result = await editor.forwardFocus(currentPath());
    if (result.isErr()) {
      toast({
        kind: "error",
        title: "Forward Error",
        description: neverThrowErrorToString(result.error),
        duration: 3000,
      });
      return;
    }
    await navigateFocus(result.value?.path);
  }

  undoManager.register("pages", pagePatchesCollection);
  undoManager.register("projects", projectPatchesCollection);
  undoManager.register("themes", userThemePatchesCollection);
  undoManager.register("tags", tagPatchesCollection);
  undoManager.register("folders", tagFolderPatchesCollection);
  undoManager.register("udts", udtDefinitionPatchesCollection);
  undoManager.register("elements", workspaceElementsCollection, "document");

  onMount(() => {
    void import("$lib/client/editor/script/monaco").then((module) => {
      module.configureMonaco();
      scriptMonaco = module;
    });

    const loaded = panelLayout.loadFromLocalStorage();
    if (loaded.isErr()) {
      console.error(neverThrowErrorToString(loaded.error));
    }
    // unmount
    return () => {
      undoManager.unregister("pages");
      undoManager.unregister("projects");
      undoManager.unregister("themes");
      undoManager.unregister("tags");
      undoManager.unregister("folders");
      undoManager.unregister("udts");
      tagFolderPatchesCollection.dispose();
      undoManager.unregister("elements");
      workspaceElementsCollection.dispose();
      devicePatchesCollection.dispose();
      pagePatchesCollection.dispose();
      projectPatchesCollection.dispose();
      userThemePatchesCollection.dispose();
      tagPatchesCollection.dispose();
      udtDefinitionPatchesCollection.dispose();
      editor.dispose();
    };
  });

  /**
   * Handle a selection from the user menu.
   *
   * @param details - the menu selection details containing the chosen action
   */
  async function handleUserMenuSelect(details: SelectionDetails) {
    const action = details.value;

    console.debug(action);
    switch (action) {
      case "logout":
        const result = await logoutAndGotoLogin();
        if (result.isErr()) {
          console.error(`logout() ${neverThrowErrorToString(result.error)}`);
        }
        break;
    }
  }

  /**
   * Handle a selection from the light/dark appearance submenu.
   *
   * @param details - the menu selection details containing the chosen mode
   */
  async function handleUserLightDarkMenuSelect(details: SelectionDetails) {
    const action = details.value;
    console.debug(action);

    switch (action) {
      case "light-dark:light":
        lightDarkManager.setLightDark("light");
        break;
      case "light-dark:dark":
        lightDarkManager.setLightDark("dark");
        break;
      case "light-dark:system":
        lightDarkManager.setLightDark("system");
        break;
    }
  }
</script>

<svelte:window onkeydown={handleEditorShortcut} />

<div id="app" class="flex flex-col h-svh">
  <header>
    <AppBar class="bg-surface-50-950 border-b-surface-200-800 border-b-1 p-2">
      <AppBar.Toolbar class="grid-cols-[auto_1fr_auto]">
        <AppBar.Lead>
          <Popover>
            <Popover.Trigger class="btn-icon btn-icon-lg">
              <MenuIcon />
            </Popover.Trigger>

            <Portal>
              <Popover.Positioner>
                <Popover.Content
                  class="flex flex-col gap-4 bg-surface-100-900 card shadow dark:border-1 border-surface-200-800 p-4 w-80"
                >
                  <header class="flex gap-2 items-center">
                    <Menu onSelect={(details) => handleUserMenuSelect(details)}>
                      <Menu.Trigger
                        class="btn rounded-full size-8 text-center text-lg bg-secondary-400-600"
                      >
                        {data.user?.name.at(0)?.toUpperCase()}
                      </Menu.Trigger>
                      <Portal>
                        <Menu.Positioner>
                          <Menu.Content class="text-sm bg-surface-100-900">
                            <Menu.ItemGroup>
                              <Menu.ItemGroupLabel>Appearance</Menu.ItemGroupLabel>
                              <Menu onSelect={(details) => handleUserLightDarkMenuSelect(details)}>
                                <Menu.TriggerItem class="justify-start gap-2" value="light-dark">
                                  {#if lightDarkManager.current == "dark"}
                                    <MoonIcon class="size-4" />
                                  {:else if lightDarkManager.current == "light"}
                                    <SunIcon class="size-4" />
                                  {:else if lightDarkManager.current == "system"}
                                    <MonitorCogIcon class="size-4" />
                                  {/if}
                                  <Menu.ItemText>{lightDarkManager.current}</Menu.ItemText>
                                  <Menu.ItemIndicator class="ml-auto">
                                    <ChevronRightIcon class=" size-4" />
                                  </Menu.ItemIndicator>
                                </Menu.TriggerItem>
                                <Portal>
                                  <Menu.Positioner>
                                    <Menu.Content class="text-sm bg-surface-100-900">
                                      <Menu.Item value="light-dark:light">
                                        <SunIcon class="size-4" />
                                        <Menu.ItemText>Light</Menu.ItemText>
                                      </Menu.Item>
                                      <Menu.Item value="light-dark:dark">
                                        <MoonIcon class="size-4" />
                                        <Menu.ItemText>Dark</Menu.ItemText>
                                      </Menu.Item>
                                      <Menu.Item value="light-dark:system">
                                        <MonitorCogIcon class="size-4" />
                                        <Menu.ItemText>System</Menu.ItemText>
                                      </Menu.Item>
                                    </Menu.Content>
                                  </Menu.Positioner>
                                </Portal>
                              </Menu>
                            </Menu.ItemGroup>
                            <Menu.Separator />
                            <Menu.Item value="logout">
                              <LogOutIcon class="size-3.5" />
                              <Menu.ItemText>Logout</Menu.ItemText>
                            </Menu.Item>
                          </Menu.Content>
                        </Menu.Positioner>
                      </Portal>
                    </Menu>
                    <Popover.Title class="text-lg font-bold">{data.user?.name}</Popover.Title>
                    <span class="opacity-70 text-xs">{data.user?.role}</span>
                    <Popover.CloseTrigger class="ml-auto btn-icon hover:preset-tonal self-start">
                      <XIcon class="size-4" />
                    </Popover.CloseTrigger>
                  </header>

                  <div class="mt-6 flex flex-col gap-2 mr-20">
                    <div
                      class="flex items-center gap-2 p-2 rounded-sm hover:bg-surface-200-800 active:bg-surface-200-800"
                    >
                      <HomeIcon class="size-4" />
                      <a href="/">Home</a>
                    </div>
                    <div
                      class="flex items-center gap-2 p-2 rounded-sm hover:bg-surface-200-800 active:bg-surface-200-800"
                    >
                      <PenIcon class="size-4" />
                      <a href="/editor">Editor</a>
                    </div>
                    <div
                      class="flex items-center gap-2 p-2 rounded-sm hover:bg-surface-200-800 active:bg-surface-200-800"
                    >
                      <PaletteIcon class="size-4" />
                      <a href="/editor/themes">Themes</a>
                    </div>
                    <div
                      class="flex items-center gap-2 p-2 rounded-sm hover:bg-surface-200-800 active:bg-surface-200-800"
                    >
                      <KeyboardMusicIcon class="size-4" />
                      <a href="/editor/devices">Devices</a>
                    </div>
                    {#if ability.can("manage", "User")}
                      <div
                        class="flex items-center gap-2 p-2 rounded-sm hover:bg-surface-200-800 active:bg-surface-200-800"
                      >
                        <UserIcon class="size-4" />
                        <a href="/editor/users">Users</a>
                      </div>
                    {/if}
                  </div>
                </Popover.Content>
              </Popover.Positioner>
            </Portal>
          </Popover>
        </AppBar.Lead>
        <AppBar.Headline></AppBar.Headline>
        <AppBar.Trail class="items-center">
          <GridControls />
          <ZoomControls />
          <div class="btn-group bg-surface-200-800">
            <button
              class="btn btn-sm {editor.mode === 'edit' ? 'preset-filled' : 'preset-tonal'}"
              title="Edit mode"
              onclick={() => (editor.mode = "edit")}
            >
              Edit
            </button>
            <button
              class="btn btn-sm {editor.mode === 'preview' ? 'preset-filled' : 'preset-tonal'}"
              title="Preview mode"
              onclick={() => (editor.mode = "preview")}
            >
              Preview
            </button>
          </div>
          <div class="btn-group">
            <button
              class="btn btn-sm preset-tonal"
              title="Undo"
              disabled={!undoManager.canUndo}
              onclick={() => undoManager.undo()}
            >
              <Undo2Icon class="size-3.5" />
            </button>
            <button
              class="btn btn-sm preset-tonal"
              title="Redo"
              disabled={!undoManager.canRedo}
              onclick={() => undoManager.redo()}
            >
              <Redo2Icon class="size-3.5" />
            </button>

            <button
              class="btn btn-sm preset-tonal"
              title="Back"
              disabled={!editor.canFocusBack}
              onclick={focusBack}
            >
              <ArrowLeftIcon class="size-3.5" />
            </button>
            <button
              class="btn btn-sm preset-tonal"
              title="Forward"
              disabled={!editor.canFocusForward}
              onclick={focusForward}
            >
              <ArrowRightIcon class="size-3.5" />
            </button>
          </div>
        </AppBar.Trail>
      </AppBar.Toolbar>
    </AppBar>
  </header>

  <main class="flex grow shrink-0 h-0">
    <aside
      id="left-panel"
      style={panelLayout.width.left ? `width: ${panelLayout.width.left}px` : ""}
      class="text-xs flex flex-col shrink-0 min-h-0 overflow-hidden"
    >
      <svelte:boundary
        onerror={(error) => {
          console.error(error);
        }}
      >
        <Tabs
          class="flex-1 min-h-0"
          value={editor.leftPanelTab}
          onValueChange={(details) => {
            if (isLeftPanelTab(details.value)) {
              editor.leftPanelTab = details.value;
            }
          }}
        >
          <Tabs.List class="shrink-0">
            {#each leftPanelTabs as tab (tab)}
              <Tabs.Trigger class="flex-1 text-xs" value={tab}>
                {tab[0].toUpperCase() + tab.slice(1)}
              </Tabs.Trigger>
            {/each}
            <Tabs.Indicator />
          </Tabs.List>
          <Tabs.Content
            value={"tags" satisfies EditorLeftPanelTab}
            class="flex-1 min-h-0 overflow-y-auto"
          >
            <TagsTab {tagFolderPatchesCollection} />
          </Tabs.Content>
          <Tabs.Content
            value={"udts" satisfies EditorLeftPanelTab}
            class="flex-1 min-h-0 overflow-y-auto"
          >
            <UdtsTab />
          </Tabs.Content>
          <Tabs.Content
            value={"projects" satisfies EditorLeftPanelTab}
            class="flex-1 min-h-0 overflow-y-auto"
          >
            <PrpojectsTab />
          </Tabs.Content>
          <Tabs.Content
            value={"search" satisfies EditorLeftPanelTab}
            class="flex-1 min-h-0 overflow-y-auto"
          >
            <FindReplaceTab />
          </Tabs.Content>
        </Tabs>

        {#snippet pending()}
          <div class="flex flex-col grow gap-2 p-2">
            {#each Array.from({ length: 20 }) as _, i}
              <div class="bg-surface-200-800 grow rounded-md animate-pulse"></div>
            {/each}
          </div>
        {/snippet}
        {#snippet failed(error, reset)}
          <p class="text-error-700-300">{error}</p>
          <button onclick={reset} class="btn preset-filled">reset</button>
        {/snippet}
      </svelte:boundary>
    </aside>
    <button
      class="w-1 shrink-0 touch-none bg-surface-200-800 cursor-col-resize hover:bg-surface-300-700 active:bg-primary-600-400"
      onpointerdown={() => {
        panelLayout.dragging.left = true;
      }}
      title="drag to resize left panel"
    ></button>

    <main id="center-panel" class="grow min-w-0 flex flex-col overflow-y-scroll">
      {@render children?.()}
    </main>
    <button
      class="w-1 shrink-0 touch-none bg-surface-200-800 cursor-col-resize hover:bg-surface-300-700 active:bg-primary-600-400"
      onpointerdown={() => {
        panelLayout.dragging.right = true;
      }}
      title="drag to resize right panel"
    ></button>

    <aside
      id="right-panel"
      class="shrink-0 overflow-y-auto"
      style={panelLayout.width.right ? `width: ${panelLayout.width.right}px` : ""}
    >
      {#if editor.selectedProjectId}
        <ProjectEditor />
      {:else if editor.activePage}
        <ElementsInsert />
        <div class="border-t border-surface-200-800">
          {#if editor.selectedElementIds.length > 0}
            <ElementProperties />
          {:else}
            <PageProperties />
          {/if}
        </div>
      {:else}
        <p class="p-3 text-xs opacity-50">Open a page to insert elements.</p>
      {/if}
    </aside>
  </main>
</div>
