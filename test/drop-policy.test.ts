// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import type { BookmarkDragData, TabDragData, TabGroupDragData } from "@/lib/drag-data";
import { SIDEBAR_GROUPS_DROP_ID, contentCollectionDropId, savedGroupDropId, sidebarNavDropId } from "@/lib/drop-ids";
import { decideDrop, type DropSnapshot } from "@/lib/drop-policy";
import { bookmarkMap, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";

const library = [
  makeBookmark("a", { collectionId: "reading" }),
  makeBookmark("b", { collectionId: "projects", isFavorite: true }),
  makeBookmark("c", { collectionId: "reading" }),
  makeBookmark("u", { collectionId: "" }),
  makeBookmark("dup", { collectionId: "reading", url: "https://example.com/dup" }),
  makeBookmark("far", { collectionId: "away", url: "https://example.com/far" }),
];

function snapshot(overrides: Partial<DropSnapshot> = {}): DropSnapshot {
  return {
    bookmarks: bookmarkMap(library),
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home"), makeWorkspace("other")],
    collections: [
      makeCollection("reading", "home", { name: "Reading", isDefault: true }),
      makeCollection("projects", "home", { name: "Projects", position: 1 }),
      makeCollection("shelved", "home", { name: "Shelved", position: 2, archivedAt: 1 }),
      makeCollection("away", "other", { name: "Away" }),
    ],
    savedGroups: [
      { id: "later", name: "Later", workspaceId: "home" },
      { id: "gone", name: "Gone", workspaceId: "home", deletedAt: 1 },
      { id: "elsewhere", name: "Elsewhere", workspaceId: "other" },
    ],
    tabGroupTitles: new Map([[7, "Research"], [8, ""]]),
    ...overrides,
  };
}

const bookmarkDrag: BookmarkDragData = { type: "bookmark", bookmarkId: "a", title: "a", url: "https://example.com/a", favicon: "" };

function tabDrag(overrides: Partial<TabDragData> = {}): TabDragData {
  return { type: "tab", tabId: 1, fromGroupId: -1, title: "New", url: "https://example.com/new", favIconUrl: "", ...overrides };
}

function tabGroupDrag(urls: readonly string[], groupName = "Sprint"): TabGroupDragData {
  return {
    type: "tab-group",
    groupId: 7,
    groupName,
    groupColor: "blue",
    tabs: urls.map((url, index) => ({
      id: index + 1,
      title: `Tab ${index + 1}`,
      url,
      favIconUrl: "",
      windowId: 1,
      active: false,
      index,
      groupId: 7,
    })),
  };
}

const shelf = (collectionId: string) => contentCollectionDropId(collectionId, "row-0");
const sidebarRow = (collectionId: string) => `sidebar-collection-${collectionId}`;
const CANCEL = { executable: false, label: { key: "dragLabel_cancel", args: [] }, action: { type: "none" } };
const UNAVAILABLE = { executable: false, label: { key: "dragLabel_cancel", args: [] }, action: { type: "target-unavailable" } };

describe("bookmarks onto a collection", () => {
  test("one bookmark moves to the shelf or the sidebar row under the pointer", () => {
    const expected = {
      executable: true,
      label: { key: "dragLabel_move_one", args: ["Projects"] },
      action: { type: "move-bookmarks", ids: ["a"], collectionId: "projects", collectionName: "Projects" },
    };
    expect(decideDrop(bookmarkDrag, ["a"], shelf("projects"), snapshot())).toEqual(expected);
    expect(decideDrop(bookmarkDrag, ["a"], sidebarRow("projects"), snapshot())).toEqual(expected);
  });

  test("a selection moves only the bookmarks that live elsewhere, and the label counts those", () => {
    expect(decideDrop(bookmarkDrag, ["a", "b", "c"], shelf("projects"), snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_move_other", args: ["2", "Projects"] },
      action: { type: "move-bookmarks", ids: ["a", "c"], collectionId: "projects", collectionName: "Projects" },
    });
  });

  test("bookmarks that are all in the collection already cannot be dropped there", () => {
    expect(decideDrop(bookmarkDrag, ["a", "c"], shelf("reading"), snapshot())).toEqual({
      executable: false,
      label: { key: "dragLabel_alreadyIn", args: ["Reading"] },
      action: { type: "none" },
    });
  });

  test("the All bookmarks row and the Uncategorized shelf stand for the default collection", () => {
    const expected = {
      executable: true,
      label: { key: "dragLabel_move_one", args: ["Reading"] },
      action: { type: "move-bookmarks", ids: ["b"], collectionId: "reading", collectionName: "Reading" },
    };
    expect(decideDrop(bookmarkDrag, ["b"], sidebarRow("all"), snapshot())).toEqual(expected);
    expect(decideDrop(bookmarkDrag, ["b"], shelf("all"), snapshot())).toEqual(expected);
    expect(decideDrop(bookmarkDrag, ["u"], shelf("all"), snapshot()).action).toEqual({
      type: "move-bookmarks",
      ids: ["u"],
      collectionId: "reading",
      collectionName: "Reading",
    });
  });

  test("a collection that is archived, or a retired workspace, is not available", () => {
    expect(decideDrop(bookmarkDrag, ["a"], sidebarRow("shelved"), snapshot())).toEqual(UNAVAILABLE);
    const retired = snapshot({ workspaces: [makeWorkspace("home", { deletedAt: 1 }), makeWorkspace("other")] });
    expect(decideDrop(bookmarkDrag, ["a"], shelf("projects"), retired)).toEqual(UNAVAILABLE);
  });

  test("ids that are no longer active are ignored and repeated ids count once", () => {
    expect(decideDrop(bookmarkDrag, ["a", "missing", "a"], shelf("projects"), snapshot()).action).toEqual({
      type: "move-bookmarks",
      ids: ["a"],
      collectionId: "projects",
      collectionName: "Projects",
    });
    expect(decideDrop(bookmarkDrag, ["missing"], shelf("projects"), snapshot())).toEqual(CANCEL);
  });
});

describe("bookmarks onto the sidebar navigation", () => {
  test("Favorites favorites the bookmarks that are not favorites yet", () => {
    expect(decideDrop(bookmarkDrag, ["a", "b"], sidebarNavDropId("favorites"), snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_favorite_one", args: [] },
      action: { type: "favorite-bookmarks", ids: ["a"] },
    });
    expect(decideDrop(bookmarkDrag, ["a", "c"], sidebarNavDropId("favorites"), snapshot()).label).toEqual({
      key: "dragLabel_favorite_other",
      args: ["2"],
    });
  });

  test("bookmarks that are all favorites already cannot be dropped on Favorites", () => {
    expect(decideDrop(bookmarkDrag, ["b"], sidebarNavDropId("favorites"), snapshot())).toEqual({
      executable: false,
      label: { key: "dragLabel_alreadyFavorite", args: [] },
      action: { type: "none" },
    });
  });

  test("Archive archives every dragged bookmark", () => {
    expect(decideDrop(bookmarkDrag, ["a"], sidebarNavDropId("archive"), snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_archive_one", args: [] },
      action: { type: "archive-bookmarks", ids: ["a"] },
    });
    expect(decideDrop(bookmarkDrag, ["a", "b"], sidebarNavDropId("archive"), snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_archive_other", args: ["2"] },
      action: { type: "archive-bookmarks", ids: ["a", "b"] },
    });
  });

  test("Trash trashes every dragged bookmark", () => {
    expect(decideDrop(bookmarkDrag, ["a"], sidebarNavDropId("trash"), snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_trash_one", args: [] },
      action: { type: "trash-bookmarks", ids: ["a"] },
    });
    expect(decideDrop(bookmarkDrag, ["a", "b", "c"], sidebarNavDropId("trash"), snapshot()).label).toEqual({
      key: "dragLabel_trash_other",
      args: ["3"],
    });
  });
});

describe("tabs onto a collection", () => {
  test("a tab is saved to the collection under the pointer", () => {
    expect(decideDrop(tabDrag(), [], shelf("projects"), snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_saveTab", args: ["Projects"] },
      action: {
        type: "save-tabs",
        tabs: [{ id: 1, title: "New", url: "https://example.com/new", favIconUrl: "" }],
        collectionId: "projects",
        collectionName: "Projects",
        duplicates: { tabIds: [], collectionIds: [], firstBookmarkId: null },
      },
    });
  });

  test("a tab that is already a bookmark under the strict rule is not saved again", () => {
    expect(decideDrop(tabDrag({ url: "https://example.com/dup/" }), [], sidebarRow("projects"), snapshot())).toEqual({
      executable: false,
      label: { key: "dragLabel_alreadySaved", args: [] },
      action: { type: "show-duplicates", duplicates: { tabIds: [1], collectionIds: ["reading"], firstBookmarkId: "dup" } },
    });
  });

  test("a bookmark in another workspace does not make a tab a duplicate", () => {
    expect(decideDrop(tabDrag({ url: "https://example.com/far" }), [], shelf("projects"), snapshot()).executable).toBe(true);
  });

  test("a tab group saves the tabs that are not bookmarks yet and counts them", () => {
    const drag = tabGroupDrag(["https://example.com/dup", "https://example.com/one", "https://example.com/two"]);
    const decision = decideDrop(drag, [], shelf("projects"), snapshot());
    expect(decision.executable).toBe(true);
    expect(decision.label).toEqual({ key: "dragLabel_saveTabs_other", args: ["2", "Projects"] });
    expect(decision.action).toEqual({
      type: "save-tabs",
      tabs: [
        { id: 2, title: "Tab 2", url: "https://example.com/one", favIconUrl: "" },
        { id: 3, title: "Tab 3", url: "https://example.com/two", favIconUrl: "" },
      ],
      collectionId: "projects",
      collectionName: "Projects",
      duplicates: { tabIds: [1], collectionIds: ["reading"], firstBookmarkId: "dup" },
    });
  });

  test("a tab group with one new tab uses the singular label, and one with none cannot be dropped", () => {
    const oneNew = tabGroupDrag(["https://example.com/dup", "https://example.com/one"]);
    expect(decideDrop(oneNew, [], shelf("projects"), snapshot()).label).toEqual({
      key: "dragLabel_saveTabs_one",
      args: ["Projects"],
    });
    const allSaved = tabGroupDrag(["https://example.com/dup"]);
    expect(decideDrop(allSaved, [], shelf("projects"), snapshot())).toEqual({
      executable: false,
      label: { key: "dragLabel_alreadySaved", args: [] },
      action: { type: "show-duplicates", duplicates: { tabIds: [1], collectionIds: ["reading"], firstBookmarkId: "dup" } },
    });
    expect(decideDrop(tabGroupDrag([]), [], shelf("projects"), snapshot())).toEqual(CANCEL);
  });

  test("a collection that is not available takes no tabs", () => {
    expect(decideDrop(tabDrag(), [], sidebarRow("shelved"), snapshot())).toEqual(UNAVAILABLE);
    expect(decideDrop(tabGroupDrag(["https://example.com/one"]), [], sidebarRow("away"), snapshot())).toEqual(UNAVAILABLE);
  });
});

describe("tabs onto groups", () => {
  test("a tab moves into the browser tab group under the pointer", () => {
    expect(decideDrop(tabDrag(), [], "group-drop-7", snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_moveToGroup", args: ["Research"] },
      action: { type: "move-tab-to-group", tabId: 1, groupId: 7 },
    });
    expect(decideDrop(tabDrag(), [], "group-drop-8", snapshot()).label).toEqual({
      key: "dragLabel_moveToUnnamedGroup",
      args: [],
    });
  });

  test("a tab or a tab group is added to a saved tab group of the active workspace", () => {
    expect(decideDrop(tabDrag(), [], savedGroupDropId("later"), snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_addToSavedGroup", args: ["Later"] },
      action: {
        type: "add-tabs-to-saved-group",
        savedGroupId: "later",
        tabs: [{ id: 1, title: "New", url: "https://example.com/new", favIconUrl: "" }],
      },
    });
    const group = decideDrop(tabGroupDrag(["https://example.com/one", "https://example.com/two"]), [], savedGroupDropId("later"), snapshot());
    expect(group.label).toEqual({ key: "dragLabel_addToSavedGroup", args: ["Later"] });
    expect(group.action.type === "add-tabs-to-saved-group" && group.action.tabs.length).toBe(2);
  });

  test("a deleted saved group, or one of another workspace, is not available", () => {
    expect(decideDrop(tabDrag(), [], savedGroupDropId("gone"), snapshot())).toEqual(UNAVAILABLE);
    expect(decideDrop(tabDrag(), [], savedGroupDropId("elsewhere"), snapshot())).toEqual(UNAVAILABLE);
  });

  test("a tab group dropped on the sidebar's saved groups becomes a new saved group", () => {
    const decision = decideDrop(tabGroupDrag(["https://example.com/one"]), [], SIDEBAR_GROUPS_DROP_ID, snapshot());
    expect(decision.executable).toBe(true);
    expect(decision.label).toEqual({ key: "dragLabel_saveGroup", args: [] });
    expect(decision.action).toEqual({
      type: "save-tab-group",
      name: "Sprint",
      color: "blue",
      tabs: [{ id: 1, title: "Tab 1", url: "https://example.com/one", favIconUrl: "" }],
    });
    const unnamed = decideDrop(tabGroupDrag(["https://example.com/one"], ""), [], SIDEBAR_GROUPS_DROP_ID, snapshot());
    expect(unnamed.action.type === "save-tab-group" && unnamed.action.name).toBe("Unnamed");
  });

  test("a tab group with no tabs cannot be added to a saved tab group", () => {
    expect(decideDrop(tabGroupDrag([]), [], savedGroupDropId("later"), snapshot())).toEqual(CANCEL);
  });

  test("a tab group with no tabs does not become an empty saved group", () => {
    expect(decideDrop(tabGroupDrag([]), [], SIDEBAR_GROUPS_DROP_ID, snapshot())).toEqual(CANCEL);
  });

  test("a grouped tab released on empty space leaves its group; an ungrouped one cancels", () => {
    expect(decideDrop(tabDrag({ fromGroupId: 7 }), [], null, snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_ungroup", args: [] },
      action: { type: "ungroup-tab", tabId: 1 },
    });
    expect(decideDrop(tabDrag(), [], null, snapshot())).toEqual(CANCEL);
  });
});

describe("everything else cancels", () => {
  test("a bookmark on empty space, a saved group, a browser group or the saved groups area", () => {
    for (const dropId of [null, savedGroupDropId("later"), "group-drop-7", SIDEBAR_GROUPS_DROP_ID]) {
      expect(decideDrop(bookmarkDrag, ["a"], dropId, snapshot())).toEqual(CANCEL);
    }
  });

  test("a tab on the sidebar navigation or the saved groups area", () => {
    for (const dropId of [sidebarNavDropId("favorites"), sidebarNavDropId("trash"), SIDEBAR_GROUPS_DROP_ID]) {
      expect(decideDrop(tabDrag(), [], dropId, snapshot())).toEqual(CANCEL);
    }
  });

  test("a tab group on empty space, a browser group or the sidebar navigation", () => {
    const drag = tabGroupDrag(["https://example.com/one"]);
    for (const dropId of [null, "group-drop-7", sidebarNavDropId("archive")]) {
      expect(decideDrop(drag, [], dropId, snapshot())).toEqual(CANCEL);
    }
  });
});
