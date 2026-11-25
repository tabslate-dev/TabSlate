// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";

const kv = new Map<string, unknown>();
const replacer = createModuleReplacer();
let prefs: typeof import("@/lib/display-preferences");

beforeAll(async () => {
  const realIdb = await importFresh<typeof import("@/lib/idb")>("lib/idb.ts");
  await replacer.replace("@/lib/idb", {
    ...realIdb,
    idbGet: async (_store: string, key: string) => (kv.has(key) ? { key, value: kv.get(key) } : undefined),
    idbPut: async (_store: string, record: { key: string; value: unknown }) => {
      kv.set(record.key, record.value);
    },
  });
  prefs = await importFresh<typeof import("@/lib/display-preferences")>("lib/display-preferences.ts");
});

afterAll(() => {
  replacer.restore();
});

beforeEach(() => {
  kv.clear();
});

describe("parseContentDisplayPrefs", () => {
  test("returns the defaults for anything that is not an object", () => {
    expect(prefs.parseContentDisplayPrefs(undefined)).toEqual({ previewRows: 2, showCardMeta: true, showQuickAccess: true });
    expect(prefs.parseContentDisplayPrefs("4")).toEqual(prefs.DEFAULT_CONTENT_DISPLAY_PREFS);
    expect(prefs.parseContentDisplayPrefs([4])).toEqual(prefs.DEFAULT_CONTENT_DISPLAY_PREFS);
  });

  test("keeps valid values", () => {
    expect(prefs.parseContentDisplayPrefs({ previewRows: 0, showCardMeta: false, showQuickAccess: false })).toEqual({
      previewRows: 0,
      showCardMeta: false,
      showQuickAccess: false,
    });
    expect(prefs.parseContentDisplayPrefs({ previewRows: 4, showCardMeta: true, showQuickAccess: true }).previewRows).toBe(4);
  });

  test("falls back field by field", () => {
    expect(prefs.parseContentDisplayPrefs({ previewRows: 3, showCardMeta: "no", showQuickAccess: false })).toEqual({
      previewRows: 2,
      showCardMeta: true,
      showQuickAccess: false,
    });
  });
});

describe("parseCollapsedCollections", () => {
  test("keeps strings once and drops everything else", () => {
    expect(prefs.parseCollapsedCollections(["a", 7, "b", "a", null])).toEqual(["a", "b"]);
    expect(prefs.parseCollapsedCollections("a")).toEqual([]);
    expect(prefs.parseCollapsedCollections(undefined)).toEqual([]);
  });
});

describe("parseTabsRailOpen", () => {
  test("is open unless a boolean says otherwise", () => {
    expect(prefs.parseTabsRailOpen(undefined)).toBe(true);
    expect(prefs.parseTabsRailOpen("false")).toBe(true);
    expect(prefs.parseTabsRailOpen(false)).toBe(false);
  });
});

describe("local storage", () => {
  test("an empty kv store reads as the defaults", async () => {
    expect(await prefs.readLocalDisplayState()).toEqual({
      display: prefs.DEFAULT_CONTENT_DISPLAY_PREFS,
      collapsedCollectionIds: [],
      tabsRailOpen: true,
    });
  });

  test("each value is written under its own key and read back", async () => {
    await prefs.writeContentDisplayPrefs({ previewRows: 4, showCardMeta: false, showQuickAccess: true });
    await prefs.writeCollapsedCollections(["reading", "uncategorized"]);
    await prefs.writeTabsRailOpen(false);

    expect(kv.get("content-display-prefs")).toEqual({ previewRows: 4, showCardMeta: false, showQuickAccess: true });
    expect(kv.get("collapsed-collections")).toEqual(["reading", "uncategorized"]);
    expect(kv.get("tabs-rail-open")).toBe(false);
    expect(await prefs.readLocalDisplayState()).toEqual({
      display: { previewRows: 4, showCardMeta: false, showQuickAccess: true },
      collapsedCollectionIds: ["reading", "uncategorized"],
      tabsRailOpen: false,
    });
  });
});
