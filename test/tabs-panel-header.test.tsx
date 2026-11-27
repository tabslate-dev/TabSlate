// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import type { BrowserTabGroup } from "@/lib/chrome/tab-groups";
import type { BrowserTab } from "@/lib/chrome/tabs";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeWorkspace } from "./helpers/library-fixtures";
import { installQuietTabsStore } from "./helpers/virtualizer";

/**
 * The open tabs page header counts the tabs and the browser tab groups. Both counts are joined by one message,
 * and each count picks its own singular or plural form, so a suffix meant for one language must never end up in
 * the other. A test translator that returns keys cannot show that, so this renders through the real
 * translation hook and the real message files.
 */
const replacer = createModuleReplacer();
let app: AppModules;
let useTabsStore: typeof import("@/store/tabs-store").useTabsStore;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let TabsPanel: typeof import("@/components/dashboard/tabs-panel").TabsPanel;
let view: RenderResult | null = null;

const FIRST_GROUP_ID = 7;

function makeGroup(id: number): BrowserTabGroup {
  return { id, title: `Group ${id}`, color: "blue", collapsed: false, windowId: 1 };
}

function makeTab(id: number, groupId: number): BrowserTab {
  return { id, title: `Tab ${id}`, url: `https://example.com/${id}`, favIconUrl: "", windowId: 1, active: false, index: id, groupId };
}

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  // installAppModules registers a stand-in translator that answers with the key. Swap in the real hook, which links to
  // the i18n store copy imported here and turns the message files into the text on screen.
  ({ useI18nStore } = await import("@/store/i18n-store"));
  await replacer.replace(
    "@/hooks/use-translation",
    await importFresh<typeof import("@/hooks/use-translation")>("hooks/use-translation.ts"),
  );
  await replacer.replace("@/store/groups-store", await importFresh<typeof import("@/store/groups-store")>("store/groups-store.ts"));
  await installQuietTabsStore(replacer);
  ({ useTabsStore } = await import("@/store/tabs-store"));
  ({ TabsPanel } = await importFresh<typeof import("@/components/dashboard/tabs-panel")>(
    "components/dashboard/tabs-panel/index.tsx",
  ));
});

afterAll(async () => {
  view?.unmount();
  useI18nStore.setState({ language: "auto", messages: null });
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  app.useWorkspaceStore.setState({ activeWorkspaceId: "home", workspaces: [makeWorkspace("home")], collections: [] });
});

/**
 * Shows the page with this many open tabs and browser tab groups, one group per tab unless told otherwise, and
 * returns the count line under its title. The tabs are dealt into the groups in turn, so every tab is grouped and
 * none is left over; with fewer groups than tabs, a group holds several tabs.
 */
function headerCount(locale: "en" | "zh_CN", tabCount: number, groupCount = tabCount): string {
  const groups = Array.from({ length: groupCount }, (_, index) => makeGroup(FIRST_GROUP_ID + index));
  const openTabs = Array.from({ length: tabCount }, (_, index) => makeTab(index + 1, groups[index % groups.length].id));
  useTabsStore.setState({ openTabs, tabGroups: groups, isLoading: false });
  useI18nStore.setState({ language: locale, messages: locale === "en" ? en : zhCN });
  const rendered = render(app, createElement(TabsPanel));
  view = rendered;
  return getBySelector("h2 + p", rendered.container).textContent ?? "";
}

describe("TabsPanel header count", () => {
  test("zh_CN: two tabs and two groups carry no English plural suffix", () => {
    expect(headerCount("zh_CN", 2)).toBe("2 个标签页 · 2 个分组");
  });

  test("en: one tab and one group are both singular", () => {
    expect(headerCount("en", 1)).toBe("1 tab · 1 group");
  });

  test("en: two tabs and two groups are both plural", () => {
    expect(headerCount("en", 2)).toBe("2 tabs · 2 groups");
  });

  test("en: two tabs in one group, so each phrase takes its own count", () => {
    expect(headerCount("en", 2, 1)).toBe("2 tabs · 1 group");
  });
});
