// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import type { UseDroppableArguments } from "@dnd-kit/core";
import type { BrowserTabGroup } from "@/lib/chrome/tab-groups";
import type { BrowserTab } from "@/lib/chrome/tabs";
import type { DragData } from "@/lib/drag-data";
import { chromeGroupDropId } from "@/lib/drop-ids";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, installAppModules, openDropdown, readableCopy, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeWorkspace } from "./helpers/library-fixtures";
import { installQuietTabsStore } from "./helpers/virtualizer";

type DndState = ReturnType<typeof import("@/components/dashboard/tabs-dnd-provider").useTabsDndContext>;

const replacer = createModuleReplacer();
let app: AppModules;
let useGroupsStore: typeof import("@/store/groups-store").useGroupsStore;
let GroupCard: typeof import("@/components/dashboard/tabs-panel/group-card").GroupCard;
let view: RenderResult | null = null;
let dnd: DndState = { activeData: null, overCollectionId: null, highlightedDropId: null };
/** What dnd-kit's useDroppable reports as isOver: the pointer is over the droppable, whatever the drop policy says. */
let pointerOver = false;
/** The ids the card registered as drop targets. */
const droppableIds = new Set<string>();

const GROUP: BrowserTabGroup = { id: 7, title: "Research", color: "blue", collapsed: false, windowId: 1 };
const OTHER_GROUP_ID = 8;

function makeTab(id: number): BrowserTab {
  return { id, title: `Tab ${id}`, url: `https://example.com/${id}`, favIconUrl: "", windowId: 1, active: false, index: id, groupId: GROUP.id };
}

const tabDrag: DragData = { type: "tab", tabId: 21, fromGroupId: -1, title: "Dragged", url: "https://example.com/dragged", favIconUrl: "" };
const tabGroupDrag: DragData = {
  type: "tab-group",
  groupId: OTHER_GROUP_ID,
  groupName: "Other",
  groupColor: "red",
  tabs: [makeTab(31)],
};

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  // The card reads the groups store inside its save handler, so the test must look at the copy the card imports.
  const groups = await importFresh<typeof import("@/store/groups-store")>("store/groups-store.ts");
  await replacer.replace("@/store/groups-store", groups);
  useGroupsStore = groups.useGroupsStore;
  await installQuietTabsStore(replacer);
  const realDnd = await import("@/components/dashboard/tabs-dnd-provider");
  await replacer.replace("@/components/dashboard/tabs-dnd-provider", { ...realDnd, useTabsDndContext: () => dnd });
  // happy-dom has no layout, so dnd-kit never finds the pointer over anything; the test says where the pointer is.
  const realCore = await import("@dnd-kit/core");
  // Bun patches loaded modules in place, so the real hook must be taken before the module is replaced.
  const useRealDroppable = realCore.useDroppable;
  await replacer.replace("@dnd-kit/core", {
    ...realCore,
    useDroppable: (args: UseDroppableArguments) => {
      droppableIds.add(String(args.id));
      return { ...useRealDroppable(args), isOver: pointerOver };
    },
  });
  ({ GroupCard } = await importFresh<typeof import("@/components/dashboard/tabs-panel/group-card")>(
    "components/dashboard/tabs-panel/group-card.tsx",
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
  dnd = { activeData: null, overCollectionId: null, highlightedDropId: null };
  pointerOver = false;
  droppableIds.clear();
  app.useWorkspaceStore.setState({ activeWorkspaceId: "home", workspaces: [makeWorkspace("home")], collections: [] });
  useGroupsStore.setState({ groups: [], groupTabs: [] });
});

function renderCard(tabs: BrowserTab[] = [makeTab(1)]): void {
  view = render(app, createElement(GroupCard, { group: GROUP, tabs, onJoinRequest: () => {} }));
}

function cardRoot(): Element {
  const root = view?.container.firstElementChild;
  if (!root) {
    throw new Error("The card is not rendered");
  }
  return root;
}

/** The card border and tint GroupCardBase gives a highlighted drop target. */
const isHighlighted = () => cardRoot().className.includes("border-primary/50");
/** The line above the tab rows that shows where a dropped tab goes. */
const hasDropLine = () => cardRoot().querySelector('[class~="h-0.5"][class~="bg-primary/60"]') !== null;

describe("GroupCard drop highlight", () => {
  test("is plain while nothing is dragged", () => {
    renderCard();
    expect(isHighlighted()).toBe(false);
    expect(hasDropLine()).toBe(false);
  });

  test("registers its browser tab group as a drop target", () => {
    renderCard();
    expect(droppableIds.has(chromeGroupDropId(GROUP.id))).toBe(true);
  });

  test("a tab group dragged over it is not highlighted, because the policy cancels that drop", () => {
    pointerOver = true;
    dnd = { activeData: tabGroupDrag, overCollectionId: null, highlightedDropId: null };
    renderCard();
    expect(isHighlighted()).toBe(false);
    expect(hasDropLine()).toBe(false);
  });

  test("is not highlighted while the policy highlights another target, although the pointer is over it", () => {
    pointerOver = true;
    dnd = { activeData: tabDrag, overCollectionId: null, highlightedDropId: chromeGroupDropId(OTHER_GROUP_ID) };
    renderCard();
    expect(isHighlighted()).toBe(false);
    expect(hasDropLine()).toBe(false);
  });

  test("is highlighted, with the drop line, while the policy highlights its drop id", () => {
    pointerOver = true;
    dnd = { activeData: tabDrag, overCollectionId: null, highlightedDropId: chromeGroupDropId(GROUP.id) };
    renderCard();
    expect(isHighlighted()).toBe(true);
    expect(hasDropLine()).toBe(true);
  });

  test("the highlight comes from the policy alone, not from where the pointer is", () => {
    pointerOver = false;
    dnd = { activeData: tabDrag, overCollectionId: null, highlightedDropId: chromeGroupDropId(GROUP.id) };
    renderCard();
    expect(isHighlighted()).toBe(true);
    expect(hasDropLine()).toBe(true);
  });
});

const SAVE_AS_GROUP = "tabsPanel_saveAsGroup";

/** The save button in the card header. */
const headerSaveButton = () => getBySelector<HTMLButtonElement>(`button[title="${SAVE_AS_GROUP}"]`, cardRoot());

/** Opens the card's ⋯ menu and returns its "save as group" item. */
async function openSaveAsGroupItem(): Promise<HTMLElement> {
  // The menu positions itself in a microtask, which has to settle inside act.
  await act(async () => {
    openDropdown(getBySelector('[aria-haspopup="menu"]', cardRoot()));
  });
  const item = Array.from(document.querySelectorAll<HTMLElement>('[data-slot="dropdown-menu-item"]'))
    .find((candidate) => candidate.textContent?.trim() === SAVE_AS_GROUP);
  if (!item) {
    throw new Error("The ⋯ menu has no save as group item");
  }
  return item;
}

/** The "saved N" chip a save leaves in the card header. */
const showsSavedResult = () => (cardRoot().textContent ?? "").includes("tabsPanel_saved");

describe("GroupCard save as saved group", () => {
  // getCurrentWindowTabs drops non-user tabs, so a browser group holding only chrome:// pages or the
  // new tab page reaches the card with no tabs. Dragging such a group is already refused.
  describe("with no tabs", () => {
    test("the header button is disabled", () => {
      renderCard([]);
      expect(headerSaveButton().disabled).toBe(true);
    });

    test("the header button creates no saved group", () => {
      renderCard([]);
      click(headerSaveButton());
      expect(useGroupsStore.getState().groups).toEqual([]);
      expect(showsSavedResult()).toBe(false);
    });

    test("the ⋯ menu item is disabled", async () => {
      renderCard([]);
      expect((await openSaveAsGroupItem()).getAttribute("aria-disabled")).toBe("true");
    });

    test("the ⋯ menu item creates no saved group, even when a click reaches it", async () => {
      // Radix still runs a disabled item's onClick when a click is dispatched on it, so the handler must refuse by itself.
      renderCard([]);
      click(await openSaveAsGroupItem());
      expect(useGroupsStore.getState().groups).toEqual([]);
      expect(showsSavedResult()).toBe(false);
    });
  });

  describe("with one tab", () => {
    const expectOneSavedGroupHoldingTheTab = () => {
      const { groups, groupTabs } = useGroupsStore.getState();
      expect(groups).toHaveLength(1);
      expect(groups[0]).toMatchObject({ name: GROUP.title, color: GROUP.color, isCompact: false, workspaceId: "home" });
      expect(groupTabs.map(({ groupId, title, url }) => ({ groupId, title, url }))).toEqual([
        { groupId: groups[0].id, title: "Tab 1", url: "https://example.com/1" },
      ]);
      expect(cardRoot().textContent).toContain("tabsPanel_saved[1]");
    };

    test("the header button is enabled and saves a group holding that tab", () => {
      renderCard([makeTab(1)]);
      expect(headerSaveButton().disabled).toBe(false);
      click(headerSaveButton());
      expectOneSavedGroupHoldingTheTab();
    });

    test("the ⋯ menu item is enabled and saves a group holding that tab", async () => {
      renderCard([makeTab(1)]);
      const item = await openSaveAsGroupItem();
      expect(item.getAttribute("aria-disabled")).toBeNull();
      click(item);
      expectOneSavedGroupHoldingTheTab();
    });
  });
});

/** The checkbox of the nth tab row in the card. */
function tabCheckbox(index: number): Element {
  const box = cardRoot().querySelectorAll('[class*="-ml-2"]').item(index);
  if (!box) {
    throw new Error(`The card has no tab row ${index}`);
  }
  return box;
}

describe("GroupCard copy", () => {
  test("the drag handle, the compact switch and its label come from the locale", () => {
    renderCard();
    const copy = readableCopy(cardRoot());
    expect(copy).toContain("groupCardBase_dragToSave");
    expect(copy).toContain("tabsPanel_toggleCompact");
    expect(copy).toContain("tabsPanel_compact");
    expect(copy).not.toContain("Drag to save as group");
    expect(copy).not.toContain("Toggle Compact");
    expect(copy).not.toContain("Compact");
  });

  test("the tab count is the singular message for one tab", () => {
    renderCard([makeTab(1)]);
    expect(readableCopy(cardRoot())).toContain("trashContent_tabCount_one[1]");
    expect(readableCopy(cardRoot())).not.toContain("1 tab");
  });

  test("the tab count is the plural message for two tabs", () => {
    renderCard([makeTab(1), makeTab(2)]);
    expect(readableCopy(cardRoot())).toContain("trashContent_tabCount_other[2]");
    expect(readableCopy(cardRoot())).not.toContain("2 tabs");
  });

  describe("with tabs selected", () => {
    test("one tab uses the singular messages", () => {
      renderCard([makeTab(1), makeTab(2)]);
      click(tabCheckbox(0));
      const copy = readableCopy(cardRoot());
      expect(copy).toContain("tabsPanel_ungroupSelected_one[1]");
      expect(copy).toContain("tabsPanel_closeSelected_one[1]");
      expect(copy).not.toContain("Ungroup 1 selected tabs");
      expect(copy).not.toContain("Close 1 selected tabs");
    });

    test("two tabs use the plural messages", () => {
      renderCard([makeTab(1), makeTab(2)]);
      click(tabCheckbox(0));
      click(tabCheckbox(1));
      const copy = readableCopy(cardRoot());
      expect(copy).toContain("tabsPanel_ungroupSelected_other[2]");
      expect(copy).toContain("tabsPanel_closeSelected_other[2]");
      expect(copy).not.toContain("Ungroup 2 selected tabs");
      expect(copy).not.toContain("Close 2 selected tabs");
    });
  });
});
