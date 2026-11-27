// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { UseDroppableArguments } from "@dnd-kit/core";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import type { DragData } from "@/lib/drag-data";
import { savedGroupDropId } from "@/lib/drop-ids";
import type { GroupTab, SavedGroup } from "@/store/groups-store";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, getByText, installAppModules, openDropdown, queryByText, readableCopy, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeCollection, makeWorkspace } from "./helpers/library-fixtures";

type DndState = ReturnType<typeof import("@/components/dashboard/tabs-dnd-provider").useTabsDndContext>;

const replacer = createModuleReplacer();
let app: AppModules;
let useGroupsStore: typeof import("@/store/groups-store").useGroupsStore;
let GroupDetail: typeof import("@/components/dashboard/group-detail").GroupDetail;
let realAddBookmarks: ReturnType<AppModules["useBookmarksStore"]["getState"]>["addBookmarks"];
let realCreateCollection: ReturnType<AppModules["useWorkspaceStore"]["getState"]>["createCollection"];
let view: RenderResult | null = null;
let dnd: DndState = { activeData: null, overCollectionId: null, highlightedDropId: null };
/** What dnd-kit's useDroppable reports as isOver: the pointer is over the droppable, whatever the drop policy says. */
let pointerOver = false;
/** The ids the page registered as drop targets. */
const droppableIds = new Set<string>();

const GROUP: SavedGroup = {
  id: "reading",
  name: "Reading list",
  color: "blue",
  isCompact: false,
  createdAt: "2026-01-01T00:00:00.000Z",
  seq: 0,
  workspaceId: "home",
};

const TAB: GroupTab = { id: "tab-1", groupId: GROUP.id, title: "First tab", url: "https://example.com/1", favicon: "", position: 0 };
const SECOND_TAB: GroupTab = { id: "tab-2", groupId: GROUP.id, title: "Second tab", url: "https://example.com/2", favicon: "", position: 1 };

const tabDrag: DragData = { type: "tab", tabId: 21, fromGroupId: -1, title: "Dragged", url: "https://example.com/dragged", favIconUrl: "" };
/** A browser tab group with no tabs: the policy refuses to drop it anywhere. */
const emptyTabGroupDrag: DragData = { type: "tab-group", groupId: 8, groupName: "Empty", groupColor: "red", tabs: [] };

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  const groups = await importFresh<typeof import("@/store/groups-store")>("store/groups-store.ts");
  await replacer.replace("@/store/groups-store", groups);
  useGroupsStore = groups.useGroupsStore;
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
  ({ GroupDetail } = await importFresh<typeof import("@/components/dashboard/group-detail")>(
    "components/dashboard/group-detail/index.tsx",
  ));
  realAddBookmarks = app.useBookmarksStore.getState().addBookmarks;
  realCreateCollection = app.useWorkspaceStore.getState().createCollection;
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
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [],
    createCollection: realCreateCollection,
  });
  app.useBookmarksStore.setState({ addBookmarks: realAddBookmarks });
  useGroupsStore.setState({ groups: [GROUP], groupTabs: [] });
});

function renderPage(groupId: string = GROUP.id): void {
  view = render(app, createElement(
    MemoryRouter,
    { initialEntries: [`/groups/${groupId}`] },
    createElement(Routes, null, createElement(Route, { path: "/groups/:groupId", element: createElement(GroupDetail) })),
  ));
}

function pageRoot(): HTMLElement {
  if (!view) {
    throw new Error("The page is not rendered");
  }
  return view.container;
}

function cardRoot(): Element {
  return getBySelector('[class~="rounded-lg"][class~="overflow-hidden"]', view?.container);
}

/** The card border and tint GroupCardBase gives a highlighted drop target. */
const isHighlighted = () => cardRoot().className.includes("border-primary/50");
/** The dashed box that says a drop adds the tabs to the group. */
const hasDropBox = () => cardRoot().querySelector('[class~="border-dashed"]') !== null;
/** The text an empty group shows while nothing is about to be dropped on it. */
const hasEmptyState = () => queryByText("groupDetail_emptyTitle", cardRoot()) !== null;

describe("GroupDetail drop highlight", () => {
  test("is plain, and shows its empty state, while nothing is dragged", () => {
    renderPage();
    expect(isHighlighted()).toBe(false);
    expect(hasDropBox()).toBe(false);
    expect(hasEmptyState()).toBe(true);
  });

  test("registers its saved group as a drop target", () => {
    renderPage();
    expect(droppableIds.has(savedGroupDropId(GROUP.id))).toBe(true);
  });

  test("a tab group the policy refuses is not highlighted when dragged over it", () => {
    pointerOver = true;
    dnd = { activeData: emptyTabGroupDrag, overCollectionId: null, highlightedDropId: null };
    renderPage();
    expect(isHighlighted()).toBe(false);
    expect(hasDropBox()).toBe(false);
    expect(hasEmptyState()).toBe(true);
  });

  test("is not highlighted while the policy highlights another target, although the pointer is over it", () => {
    pointerOver = true;
    dnd = { activeData: tabDrag, overCollectionId: null, highlightedDropId: savedGroupDropId("other") };
    renderPage();
    expect(isHighlighted()).toBe(false);
    expect(hasDropBox()).toBe(false);
    expect(hasEmptyState()).toBe(true);
  });

  test("is highlighted, with the drop box in place of the empty state, while the policy highlights its drop id", () => {
    pointerOver = true;
    dnd = { activeData: tabDrag, overCollectionId: null, highlightedDropId: savedGroupDropId(GROUP.id) };
    renderPage();
    expect(isHighlighted()).toBe(true);
    expect(hasDropBox()).toBe(true);
    expect(hasEmptyState()).toBe(false);
  });

  test("the highlight comes from the policy alone, not from where the pointer is", () => {
    pointerOver = false;
    dnd = { activeData: tabDrag, overCollectionId: null, highlightedDropId: savedGroupDropId(GROUP.id) };
    renderPage();
    expect(isHighlighted()).toBe(true);
    expect(hasDropBox()).toBe(true);
    expect(hasEmptyState()).toBe(false);
  });

  test("the drop box takes its text from the locale", () => {
    pointerOver = true;
    dnd = { activeData: tabDrag, overCollectionId: null, highlightedDropId: savedGroupDropId(GROUP.id) };
    renderPage();
    expect(queryByText("groupDetail_dropToAdd", cardRoot())).not.toBeNull();
  });

  test("the drop box text exists in both locales", () => {
    expect(en.groupDetail_dropToAdd.message).toBe("Drop to add to group");
    expect(zhCN.groupDetail_dropToAdd.message).toBe("松开即可添加到此标签页组");
  });
});

/** The checkbox of the nth tab row on the page. */
function tabCheckbox(index: number): Element {
  const box = cardRoot().querySelectorAll('[class*="-ml-2"]').item(index);
  if (!box) {
    throw new Error(`The page has no tab row ${index}`);
  }
  return box;
}

/** The items of the dropdown menu that is open. */
const menuItems = () => Array.from(document.querySelectorAll<HTMLElement>('[data-slot="dropdown-menu-item"]'));

async function openMenu(trigger: Element): Promise<void> {
  // The menu positions itself in a microtask, which has to settle inside act.
  await act(async () => {
    openDropdown(trigger);
  });
}

describe("GroupDetail copy", () => {
  test("a group that does not exist says so, and offers the way back, in the locale's words", () => {
    renderPage("missing");
    const copy = readableCopy(pageRoot());
    expect(copy).toContain("groupDetail_notFound");
    expect(copy).toContain("groupDetail_backToTabs");
    expect(copy).not.toContain("Group not found");
    expect(copy).not.toContain("Back to Tabs");
  });

  test("an empty group explains how to fill it in the locale's words", () => {
    renderPage();
    const copy = readableCopy(cardRoot());
    expect(copy).toContain("groupDetail_emptyTitle");
    expect(copy).toContain("groupDetail_emptyDesc");
    expect(copy).not.toContain("No tabs in this group");
    expect(copy).not.toContain("Drag tabs from your workspace to add them");
  });

  test("the header's tooltips, the compact label and the tab count are translated", () => {
    renderPage();
    const copy = readableCopy(cardRoot());
    expect(copy).toContain("tabsPanel_toggleCompact");
    expect(copy).toContain("tabsPanel_compact");
    expect(copy).toContain("groupDetail_openGroup");
    expect(copy).toContain("trashContent_tabCount_other[0]");
    expect(copy).not.toContain("Toggle Compact");
    expect(copy).not.toContain("Compact");
    expect(copy).not.toContain("Open group in Chrome");
    expect(copy).not.toContain("0 tabs");
  });

  test("the ⋯ menu is translated", async () => {
    renderPage();
    await openMenu(getBySelector('[aria-haspopup="menu"]', cardRoot()));
    expect(menuItems().map((item) => item.textContent?.trim())).toEqual([
      "groupsPanel_renameGroup",
      "tabsPanel_saveAsCollection",
      "groupsPanel_deleteGroup",
    ]);
  });

  describe("with tabs in the group", () => {
    beforeEach(() => {
      useGroupsStore.setState({ groupTabs: [TAB, SECOND_TAB] });
    });

    test("the tab count is the plural message", () => {
      renderPage();
      expect(readableCopy(cardRoot())).toContain("trashContent_tabCount_other[2]");
      expect(readableCopy(cardRoot())).not.toContain("2 tabs");
    });

    test("every row's tooltips are translated", () => {
      renderPage();
      const copy = readableCopy(cardRoot());
      for (const key of ["groupsPanel_saveToCollection", "bookmarkCard_openNewTab", "groupDetail_deleteFromList"]) {
        expect(copy.filter((entry) => entry === key), key).toHaveLength(2);
      }
      expect(copy).not.toContain("Save to collection");
      expect(copy).not.toContain("Open in new tab");
      expect(copy).not.toContain("Delete from list");
    });

    test("one selected tab uses the singular messages", () => {
      renderPage();
      click(tabCheckbox(0));
      const copy = readableCopy(cardRoot());
      expect(copy).toContain("groupDetail_removeSelected_one[1]");
      expect(copy).toContain("tabsPanel_closeSelected_one[1]");
      expect(copy).not.toContain("Remove 1 selected tabs");
      expect(copy).not.toContain("Close 1 selected tabs");
    });

    test("two selected tabs use the plural messages", () => {
      renderPage();
      click(tabCheckbox(0));
      click(tabCheckbox(1));
      const copy = readableCopy(cardRoot());
      expect(copy).toContain("groupDetail_removeSelected_other[2]");
      expect(copy).toContain("tabsPanel_closeSelected_other[2]");
      expect(copy).not.toContain("Remove 2 selected tabs");
      expect(copy).not.toContain("Close 2 selected tabs");
    });

    test("a tab saved to a collection says so in the locale's words", async () => {
      app.useWorkspaceStore.setState({ collections: [makeCollection("inbox", "home", { name: "Inbox" })] });
      app.useBookmarksStore.setState({ addBookmarks: () => {} });
      renderPage();
      expect(readableCopy(cardRoot())).toContain("groupsPanel_saveToCollection");
      await openMenu(getBySelector('button[title="groupsPanel_saveToCollection"]', cardRoot()));
      expect(menuItems().map((item) => item.textContent?.trim())).toEqual(["Inbox", "groupsPanel_newCollection"]);
      click(menuItems()[0]);
      const copy = readableCopy(cardRoot());
      expect(copy).toContain("groupsPanel_saved");
      expect(copy).not.toContain("Saved!");
    });

    test("saving the group as a collection reports how many tabs were saved in the locale's words", async () => {
      app.useWorkspaceStore.setState({
        createCollection: (workspaceId, name, icon) => makeCollection("created", workspaceId, { name, icon }),
      });
      app.useBookmarksStore.setState({ addBookmarks: () => {} });
      renderPage();
      await openMenu(getBySelector('[aria-haspopup="menu"]', cardRoot()));
      // The menu's items are rename, save as collection and delete.
      click(menuItems()[1]);
      click(getByText("tabsPanel_save"));
      const copy = readableCopy(cardRoot());
      expect(copy).toContain("tabsPanel_saved[2]");
      expect(copy).not.toContain("Saved 2");
    });
  });
});
