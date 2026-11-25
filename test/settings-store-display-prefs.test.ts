// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { setupDom, teardownDom } from "./helpers/dom-environment";

const kv = new Map<string, unknown>();
const replacer = createModuleReplacer();
let useSettingsStore: typeof import("@/store/settings-store").useSettingsStore;

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeAll(async () => {
  setupDom();
  const realIdb = await importFresh<typeof import("@/lib/idb")>("lib/idb.ts");
  await replacer.replace("@/lib/idb", {
    ...realIdb,
    idbGet: async (_store: string, key: string) => (kv.has(key) ? { key, value: kv.get(key) } : undefined),
    idbPut: async (_store: string, record: { key: string; value: unknown }) => {
      kv.set(record.key, record.value);
    },
  });
  const bookmarksStore = await importFresh<typeof import("@/store/bookmarks-store")>("store/bookmarks-store.ts");
  await replacer.replace("@/store/bookmarks-store", bookmarksStore);
  await replacer.replace(
    "@/lib/display-preferences",
    await importFresh<typeof import("@/lib/display-preferences")>("lib/display-preferences.ts"),
  );
  ({ useSettingsStore } = await importFresh<typeof import("@/store/settings-store")>("store/settings-store.ts"));
});

afterAll(async () => {
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  kv.clear();
  useSettingsStore.getState().reset();
});

describe("display preferences in the settings store", () => {
  test("starts with the defaults", () => {
    const state = useSettingsStore.getState();
    expect(state.display).toEqual({ previewRows: 2, showCardMeta: true, showQuickAccess: true });
    expect(state.collapsedCollectionIds).toEqual([]);
    expect(state.tabsRailOpen).toBe(true);
  });

  test("hydrate loads what the device stored", async () => {
    kv.set("content-display-prefs", { previewRows: 4, showCardMeta: false, showQuickAccess: false });
    kv.set("collapsed-collections", ["reading"]);
    kv.set("tabs-rail-open", false);

    await useSettingsStore.getState().hydrate();

    const state = useSettingsStore.getState();
    expect(state._hydrated).toBe(true);
    expect(state.display).toEqual({ previewRows: 4, showCardMeta: false, showQuickAccess: false });
    expect(state.collapsedCollectionIds).toEqual(["reading"]);
    expect(state.tabsRailOpen).toBe(false);
  });

  test("setDisplayPrefs merges the change and stores the whole value", async () => {
    useSettingsStore.getState().setDisplayPrefs({ previewRows: 0 });
    await flush();
    expect(useSettingsStore.getState().display).toEqual({ previewRows: 0, showCardMeta: true, showQuickAccess: true });
    expect(kv.get("content-display-prefs")).toEqual({ previewRows: 0, showCardMeta: true, showQuickAccess: true });
  });

  test("toggleCollectionCollapsed adds and removes a collection", async () => {
    useSettingsStore.getState().toggleCollectionCollapsed("reading");
    useSettingsStore.getState().toggleCollectionCollapsed("projects");
    await flush();
    expect(useSettingsStore.getState().collapsedCollectionIds).toEqual(["reading", "projects"]);
    expect(kv.get("collapsed-collections")).toEqual(["reading", "projects"]);

    useSettingsStore.getState().toggleCollectionCollapsed("reading");
    await flush();
    expect(useSettingsStore.getState().collapsedCollectionIds).toEqual(["projects"]);
    expect(kv.get("collapsed-collections")).toEqual(["projects"]);
  });

  test("pruneCollapsedCollections drops unknown collections and writes only when something changed", async () => {
    useSettingsStore.getState().toggleCollectionCollapsed("reading");
    useSettingsStore.getState().toggleCollectionCollapsed("gone");
    await flush();
    kv.delete("collapsed-collections");

    useSettingsStore.getState().pruneCollapsedCollections(new Set(["reading", "gone"]));
    await flush();
    expect(kv.has("collapsed-collections")).toBe(false);

    useSettingsStore.getState().pruneCollapsedCollections(new Set(["reading"]));
    await flush();
    expect(useSettingsStore.getState().collapsedCollectionIds).toEqual(["reading"]);
    expect(kv.get("collapsed-collections")).toEqual(["reading"]);
  });

  test("setTabsRailOpen stores the flag", async () => {
    useSettingsStore.getState().setTabsRailOpen(false);
    await flush();
    expect(useSettingsStore.getState().tabsRailOpen).toBe(false);
    expect(kv.get("tabs-rail-open")).toBe(false);
  });

  test("reset returns to the defaults", async () => {
    useSettingsStore.getState().setDisplayPrefs({ showQuickAccess: false });
    useSettingsStore.getState().toggleCollectionCollapsed("reading");
    useSettingsStore.getState().setTabsRailOpen(false);
    await flush();

    useSettingsStore.getState().reset();

    const state = useSettingsStore.getState();
    expect(state.display).toEqual({ previewRows: 2, showCardMeta: true, showQuickAccess: true });
    expect(state.collapsedCollectionIds).toEqual([]);
    expect(state.tabsRailOpen).toBe(true);
  });
});
