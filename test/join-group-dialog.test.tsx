// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import type { BrowserTabGroup } from "@/lib/chrome/tab-groups";
import type { SavedGroup } from "@/store/groups-store";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { installAppModules, readableCopy, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";

const replacer = createModuleReplacer();
let app: AppModules;
let useTabsStore: typeof import("@/store/tabs-store").useTabsStore;
let useGroupsStore: typeof import("@/store/groups-store").useGroupsStore;
let JoinGroupDialog: typeof import("@/components/dashboard/tabs-panel/join-group-dialog").JoinGroupDialog;
let view: RenderResult | null = null;

/** A browser tab group the user never named. */
const UNNAMED_BROWSER_GROUP: BrowserTabGroup = { id: 1, title: "", color: "blue", collapsed: false, windowId: 1 };
/** A browser tab group that a saved group below has the name of. */
const RESEARCH_BROWSER_GROUP: BrowserTabGroup = { id: 2, title: "Research", color: "red", collapsed: false, windowId: 1 };

function makeSavedGroup(id: string, name: string): SavedGroup {
  return { id, name, color: "green", isCompact: false, createdAt: "2026-01-01T00:00:00.000Z", seq: 0, workspaceId: "home" };
}

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  const tabs = await importFresh<typeof import("@/store/tabs-store")>("store/tabs-store.ts");
  await replacer.replace("@/store/tabs-store", tabs);
  useTabsStore = tabs.useTabsStore;
  const groups = await importFresh<typeof import("@/store/groups-store")>("store/groups-store.ts");
  await replacer.replace("@/store/groups-store", groups);
  useGroupsStore = groups.useGroupsStore;
  ({ JoinGroupDialog } = await importFresh<typeof import("@/components/dashboard/tabs-panel/join-group-dialog")>(
    "components/dashboard/tabs-panel/join-group-dialog.tsx",
  ));
});

afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  useTabsStore.setState({ tabGroups: [UNNAMED_BROWSER_GROUP, RESEARCH_BROWSER_GROUP], fullTitles: {} });
  useGroupsStore.setState({ groups: [makeSavedGroup("research", "Research"), makeSavedGroup("reading", "Reading")], groupTabs: [] });
});

function renderDialog(): void {
  view = render(app, createElement(JoinGroupDialog, { tabIds: [5], isOpen: true, onClose: () => {} }));
}

interface DialogRow {
  copy: string[];
}

/** What each group row of the open dialog shows: its name and the tooltips of its markers. The dialog is portaled out of the view. */
function rows(): DialogRow[] {
  return Array.from(document.querySelectorAll('[role="dialog"] button[class~="w-full"]')).map((row) => ({
    copy: readableCopy(row),
  }));
}

describe("JoinGroupDialog copy", () => {
  test("a browser group without a name is called by the locale's unnamed-group message", () => {
    renderDialog();
    const [unnamed] = rows();
    expect(unnamed.copy).toContain("tabsPanel_unnamedGroup");
    expect(unnamed.copy).not.toContain("Unnamed Group");
  });

  test("a browser group with a stored full title uses it, not the unnamed-group message", () => {
    useTabsStore.setState({ fullTitles: { [UNNAMED_BROWSER_GROUP.id]: "Inbox" } });
    renderDialog();
    const [named] = rows();
    expect(named.copy).toContain("Inbox");
    expect(named.copy).not.toContain("tabsPanel_unnamedGroup");
  });

  test("a group open in the browser carries the translated marker tooltip, a saved one its own", () => {
    renderDialog();
    expect(rows().map((row) => row.copy)).toEqual([
      ["tabsPanel_unnamedGroup", "tabsPanel_joinOpenInBrowser"],
      ["Research", "tabsPanel_joinOpenInBrowser", "tabsPanel_joinSavedGroup"],
      ["Reading", "tabsPanel_joinSavedGroup"],
    ]);
  });
});
