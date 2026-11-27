// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import type { BrowserTab } from "@/lib/chrome/tabs";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, installAppModules, readableCopy, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeWorkspace } from "./helpers/library-fixtures";
import { installQuietTabsStore } from "./helpers/virtualizer";

const replacer = createModuleReplacer();
let app: AppModules;
let UngroupedSection: typeof import("@/components/dashboard/tabs-panel/ungrouped-section").UngroupedSection;
let view: RenderResult | null = null;

function makeTab(id: number): BrowserTab {
  return { id, title: `Tab ${id}`, url: `https://example.com/${id}`, favIconUrl: "", windowId: 1, active: false, index: id, groupId: -1 };
}

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  await installQuietTabsStore(replacer);
  ({ UngroupedSection } = await importFresh<typeof import("@/components/dashboard/tabs-panel/ungrouped-section")>(
    "components/dashboard/tabs-panel/ungrouped-section.tsx",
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
  app.useWorkspaceStore.setState({ activeWorkspaceId: "home", workspaces: [makeWorkspace("home")], collections: [] });
});

function renderSection(): HTMLElement {
  view = render(app, createElement(UngroupedSection, { tabs: [makeTab(1), makeTab(2)], onJoinRequest: () => {} }));
  return view.container;
}

/** The checkbox of the nth tab row. */
function tabCheckbox(section: HTMLElement, index: number): Element {
  const box = section.querySelectorAll('[class*="-ml-2"]').item(index);
  if (!box) {
    throw new Error(`The section has no tab row ${index}`);
  }
  return box;
}

describe("UngroupedSection copy", () => {
  test("offers no group form while no tab is selected", () => {
    const section = renderSection();
    expect(readableCopy(section)).not.toContain("groupsPanel_create");
    expect(section.querySelector("input")).toBeNull();
  });

  describe("the form for a new group", () => {
    test("one selected tab: the placeholder, the singular count, the compact label and the button are translated", () => {
      const section = renderSection();
      click(tabCheckbox(section, 0));
      expect(getBySelector("input", section).getAttribute("placeholder")).toBe("groupsPanel_groupName");
      const copy = readableCopy(section);
      expect(copy).toContain("trashContent_tabCount_one[1]");
      expect(copy).toContain("tabsPanel_compact");
      expect(copy).toContain("groupsPanel_create");
      expect(copy).not.toContain("Group name...");
      expect(copy).not.toContain("1 tab");
      expect(copy).not.toContain("Compact");
      expect(copy).not.toContain("Create");
    });

    test("two selected tabs use the plural count", () => {
      const section = renderSection();
      click(tabCheckbox(section, 0));
      click(tabCheckbox(section, 1));
      const copy = readableCopy(section);
      expect(copy).toContain("trashContent_tabCount_other[2]");
      expect(copy).not.toContain("2 tabs");
    });
  });
});
