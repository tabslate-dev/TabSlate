// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import type { DropAction } from "@/lib/drop-policy";
import type { Bookmark } from "@/lib/types";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { installAppModules, setupDom, teardownDom, translateKey, type AppModules } from "./helpers/dom-environment";
import { bookmarkMap, countsByCollection, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
let app: AppModules;
let execution: typeof import("@/lib/drop-execution");
let usePlanStore: typeof import("@/store/plan-store").usePlanStore;

const tabsCalls = {
  moveTabsToGroup: mock(async (_tabIds: number[], _groupId: number) => {}),
  ungroupSpecificTabs: mock(async (_tabIds: number[]) => {}),
  setHighlightedTabs: mock((_tabIds: number[]) => {}),
};
const groupsCalls = {
  createGroup: mock((_name: string, _color: string, _compact: boolean, _workspaceId: string) => "saved-1"),
  addTabToGroup: mock((_groupId: string, _tab: { title: string; url: string; favicon: string }) => {}),
};

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  const tabs = await importFresh<typeof import("@/store/tabs-store")>("store/tabs-store.ts");
  tabs.useTabsStore.setState(tabsCalls);
  await replacer.replace("@/store/tabs-store", tabs);
  const groups = await importFresh<typeof import("@/store/groups-store")>("store/groups-store.ts");
  groups.useGroupsStore.setState(groupsCalls);
  await replacer.replace("@/store/groups-store", groups);
  ({ usePlanStore } = await import("@/store/plan-store"));
  execution = await importFresh<typeof import("@/lib/drop-execution")>("lib/drop-execution.ts");
});

afterAll(async () => {
  replacer.restore();
  await teardownDom();
});

function seed(active: Bookmark[]): void {
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap(active),
    countsByCollection: countsByCollection(active),
    archivedBookmarks: [],
    trashedBookmarks: [],
    _archivedLoaded: true,
    _trashedLoaded: true,
    highlightedBookmarkId: null,
  });
}

beforeEach(() => {
  for (const call of [...Object.values(tabsCalls), ...Object.values(groupsCalls)]) {
    call.mockClear();
  }
  usePlanStore.setState({ limits: null, usage: null, quotaAlert: null });
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [
      makeCollection("reading", "home", { name: "Reading", isDefault: true }),
      makeCollection("projects", "home", { name: "Projects", position: 1 }),
    ],
    highlightedCollectionIds: [],
  });
  seed([
    makeBookmark("a", { collectionId: "reading" }),
    makeBookmark("b", { collectionId: "reading" }),
    makeBookmark("c", { collectionId: "projects", isFavorite: true }),
  ]);
});

const bookmark = (id: string) => app.useBookmarksStore.getState().bookmarks.get(id);
const run = (action: DropAction) => execution.executeDrop(action, translateKey);

describe("bookmark drops", () => {
  test("moving reports the move, marks the bookmarks as landed and can be undone", async () => {
    const result = run({ type: "move-bookmarks", ids: ["a", "b"], collectionId: "projects", collectionName: "Projects" });
    expect([bookmark("a")?.collectionId, bookmark("b")?.collectionId]).toEqual(["projects", "projects"]);
    expect(result.changed).toBe(true);
    expect(result.landedIds).toEqual(["a", "b"]);
    expect(result.landedCollectionId).toBe("projects");
    expect(result.notice?.message).toBe("bulkActions_movedOther[2,Projects]");

    const undone = await result.notice?.undo?.();
    expect(undone?.message).toBe("actionNotice_undone");
    expect([bookmark("a")?.collectionId, bookmark("b")?.collectionId]).toEqual(["reading", "reading"]);
  });

  test("favoriting marks only the bookmarks that were not favorites, and undo clears only those", async () => {
    const result = run({ type: "favorite-bookmarks", ids: ["a", "c"] });
    expect(bookmark("a")?.isFavorite).toBe(true);
    expect(result.notice?.message).toBe("dragNotice_favorited_one");
    expect(result.landedIds).toEqual([]);

    await result.notice?.undo?.();
    expect([bookmark("a")?.isFavorite, bookmark("c")?.isFavorite]).toEqual([false, true]);
  });

  test("archiving links to the Archive and can be undone", async () => {
    const result = run({ type: "archive-bookmarks", ids: ["a", "b"] });
    expect(bookmark("a")).toBeUndefined();
    expect(result.notice?.message).toBe("bulkActions_archivedOther[2]");
    expect(result.notice?.link).toEqual({ label: "bulkActions_viewArchive", to: "/archive" });

    await result.notice?.undo?.();
    expect([bookmark("a")?.collectionId, bookmark("b")?.collectionId]).toEqual(["reading", "reading"]);
  });

  test("trashing links to the Trash and undo puts each bookmark back in its own collection", async () => {
    const result = run({ type: "trash-bookmarks", ids: ["a", "c"] });
    expect(bookmark("c")).toBeUndefined();
    expect(result.notice?.message).toBe("bulkActions_trashedOther[2]");
    expect(result.notice?.link?.to).toBe("/trash");

    await result.notice?.undo?.();
    expect([bookmark("a")?.collectionId, bookmark("c")?.collectionId]).toEqual(["reading", "projects"]);
  });

  test("bookmarks that are gone by the time of the drop do nothing", () => {
    expect(run({ type: "move-bookmarks", ids: ["gone"], collectionId: "projects", collectionName: "Projects" })).toEqual({
      changed: false,
      notice: null,
      landedIds: [],
      landedCollectionId: null,
    });
  });
});

describe("tab drops", () => {
  const newTab = { id: 1, title: "New", url: "https://example.com/new", favIconUrl: "" };
  const noDuplicates = { tabIds: [], collectionIds: [], firstBookmarkId: null };
  // A tab group with one new tab (`newTab`) and one tab that bookmark "c" already covers.
  const oneSaved = { tabIds: [3], collectionIds: ["projects"], firstBookmarkId: "c" };

  /** The plan allows 3 bookmarks and `used` of them are taken; the library holds 3, so 3 leaves no room. */
  function setBookmarkUsage(used: number): void {
    usePlanStore.setState({
      limits: { max_bookmarks: 3, max_collections: -1, max_tags: -1, max_workspaces: -1, max_saved_groups: -1, trash_grace_days: 0 },
      usage: { bookmarks: used, collections: 0, tags: 0, workspaces: 0, saved_groups: 0 },
    });
  }

  test("saving a tab creates a bookmark, keeps the tab and can be undone into the trash", async () => {
    const result = run({ type: "save-tabs", tabs: [newTab], collectionId: "projects", collectionName: "Projects", duplicates: noDuplicates });
    const [savedId] = result.landedIds;
    expect(bookmark(savedId)?.url).toBe("https://example.com/new");
    expect(bookmark(savedId)?.collectionId).toBe("projects");
    expect(result.landedCollectionId).toBe("projects");
    expect(result.notice?.message).toBe("dragNotice_savedTab[Projects]");
    expect(tabsCalls.setHighlightedTabs).not.toHaveBeenCalled();

    await result.notice?.undo?.();
    expect(bookmark(savedId)).toBeUndefined();
    expect(app.useBookmarksStore.getState().trashedBookmarks.map((trashed) => trashed.id)).toEqual([savedId]);
  });

  test("saving a group with tabs already saved reports both and points at the existing bookmark", () => {
    const result = run({
      type: "save-tabs",
      tabs: [newTab, { ...newTab, id: 2, url: "https://example.com/two" }],
      collectionId: "reading",
      collectionName: "Reading",
      duplicates: { tabIds: [3], collectionIds: ["projects"], firstBookmarkId: "c" },
    });
    expect(result.landedIds.length).toBe(2);
    expect(result.notice?.message).toBe("dragNotice_savedTabsWithDuplicates[2,Reading,1]");
    expect(tabsCalls.setHighlightedTabs).toHaveBeenCalledWith([3]);
    expect(app.useBookmarksStore.getState().highlightedBookmarkId).toBe("c");
  });

  test("over the bookmark quota nothing is saved and no notice is shown", () => {
    usePlanStore.setState({
      limits: { max_bookmarks: 3, max_collections: -1, max_tags: -1, max_workspaces: -1, max_saved_groups: -1, trash_grace_days: 0 },
      usage: { bookmarks: 3, collections: 0, tags: 0, workspaces: 0, saved_groups: 0 },
    });
    const result = run({ type: "save-tabs", tabs: [newTab], collectionId: "reading", collectionName: "Reading", duplicates: noDuplicates });
    expect(result).toEqual({ changed: false, notice: null, landedIds: [], landedCollectionId: null });
    expect(app.useBookmarksStore.getState().bookmarks.size).toBe(3);
  });

  test("over the bookmark quota the tabs that are already bookmarks are not pointed at either", () => {
    setBookmarkUsage(3);
    const result = run({ type: "save-tabs", tabs: [newTab], collectionId: "reading", collectionName: "Reading", duplicates: oneSaved });
    expect(result).toEqual({ changed: false, notice: null, landedIds: [], landedCollectionId: null });
    // The save was attempted and refused: the quota alert is the only feedback.
    expect(usePlanStore.getState().quotaAlert).toEqual({ resource: "bookmark", limit: 3 });
    expect(tabsCalls.setHighlightedTabs).not.toHaveBeenCalled();
    expect(app.useWorkspaceStore.getState().highlightedCollectionIds).toEqual([]);
    expect(app.useBookmarksStore.getState().highlightedBookmarkId).toBeNull();
  });

  test("under the bookmark quota the tabs that are already bookmarks are pointed at", () => {
    setBookmarkUsage(2);
    const result = run({ type: "save-tabs", tabs: [newTab], collectionId: "reading", collectionName: "Reading", duplicates: oneSaved });
    expect(result.changed).toBe(true);
    expect(result.notice?.message).toBe("dragNotice_savedTabsWithDuplicates[1,Reading,1]");
    expect(usePlanStore.getState().quotaAlert).toBeNull();
    expect(tabsCalls.setHighlightedTabs).toHaveBeenCalledWith([3]);
    expect(app.useWorkspaceStore.getState().highlightedCollectionIds).toEqual(["projects"]);
    expect(app.useBookmarksStore.getState().highlightedBookmarkId).toBe("c");
  });

  test("a tab that is already a bookmark is pointed at, not saved", () => {
    const result = run({ type: "show-duplicates", duplicates: { tabIds: [1], collectionIds: ["reading"], firstBookmarkId: "a" } });
    expect(result.changed).toBe(false);
    expect(result.notice).toEqual({ tone: "info", message: "workspaceVisibility_duplicateTab_one[1]" });
    expect(app.useBookmarksStore.getState().highlightedBookmarkId).toBe("a");
  });

  test("the Tabs page drops call the tabs and saved-groups stores as before", () => {
    run({ type: "move-tab-to-group", tabId: 4, groupId: 9 });
    expect(tabsCalls.moveTabsToGroup).toHaveBeenCalledWith([4], 9);
    run({ type: "ungroup-tab", tabId: 4 });
    expect(tabsCalls.ungroupSpecificTabs).toHaveBeenCalledWith([4]);
    run({ type: "add-tabs-to-saved-group", savedGroupId: "later", tabs: [newTab] });
    expect(groupsCalls.addTabToGroup).toHaveBeenCalledWith("later", { title: "New", url: "https://example.com/new", favicon: "" });
    run({ type: "save-tab-group", name: "Sprint", color: "blue", tabs: [newTab] });
    expect(groupsCalls.createGroup).toHaveBeenCalledWith("Sprint", "blue", true, "home");
    expect(groupsCalls.addTabToGroup).toHaveBeenLastCalledWith("saved-1", { title: "New", url: "https://example.com/new", favicon: "" });
  });

  test("an unavailable target reports it, and no action does nothing", () => {
    expect(run({ type: "target-unavailable" }).notice).toEqual({ tone: "error", message: "workspaceVisibility_targetUnavailable" });
    expect(run({ type: "none" })).toEqual({ changed: false, notice: null, landedIds: [], landedCollectionId: null });
  });
});
