// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createModuleReplacer } from "./helpers/module-replacer";
import { installAppModules, setupDom, teardownDom, translateKey, type AppModules } from "./helpers/dom-environment";
import { bookmarkMap, countsByCollection, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import type { Bookmark } from "@/lib/types";

const replacer = createModuleReplacer();
let app: AppModules;
let undo: typeof import("@/lib/undo-actions");

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  undo = await import("@/lib/undo-actions");
});
afterAll(async () => {
  replacer.restore();
  await teardownDom();
});

function seed(active: Bookmark[], buckets: { archived?: Bookmark[]; trashed?: Bookmark[] } = {}): void {
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap(active),
    countsByCollection: countsByCollection(active),
    archivedBookmarks: buckets.archived ?? [],
    trashedBookmarks: buckets.trashed ?? [],
    _archivedLoaded: true,
    _trashedLoaded: true,
  });
}

beforeEach(() => {
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [
      makeCollection("reading", "home", { name: "Reading", isDefault: true }),
      makeCollection("projects", "home", { name: "Projects", position: 1 }),
      makeCollection("retired", "home", { name: "Retired", position: 2, deletedAt: 1 }),
    ],
  });
});

const bookmark = (id: string) => app.useBookmarksStore.getState().bookmarks.get(id);

describe("undoMove", () => {
  test("puts bookmarks back where they came from, including uncategorized", () => {
    seed([makeBookmark("a", { collectionId: "projects" }), makeBookmark("u", { collectionId: "projects" })]);
    expect(undo.undoMove([{ id: "a", fromCollectionId: "reading" }, { id: "u", fromCollectionId: "" }], "projects")).toEqual({ undone: 2, skipped: 0 });
    expect([bookmark("a")?.collectionId, bookmark("u")?.collectionId]).toEqual(["reading", ""]);
  });

  test("leaves alone a bookmark that moved again, is gone, or came from a collection that is no longer usable", () => {
    seed([
      makeBookmark("a", { collectionId: "projects" }),
      makeBookmark("b", { collectionId: "reading" }),
      makeBookmark("c", { collectionId: "projects" }),
    ]);
    const outcome = undo.undoMove(
      [
        { id: "a", fromCollectionId: "reading" },
        { id: "b", fromCollectionId: "" },
        { id: "c", fromCollectionId: "retired" },
        { id: "gone", fromCollectionId: "reading" },
      ],
      "projects",
    );
    expect(outcome).toEqual({ undone: 1, skipped: 3 });
    expect([bookmark("a")?.collectionId, bookmark("b")?.collectionId, bookmark("c")?.collectionId]).toEqual(["reading", "reading", "projects"]);
  });
});

describe("undoFavorite", () => {
  test("clears the favorite mark only where it is still set", () => {
    seed([makeBookmark("a", { isFavorite: true }), makeBookmark("b", { isFavorite: false })]);
    expect(undo.undoFavorite(["a", "b", "gone"])).toEqual({ undone: 1, skipped: 2 });
    expect(bookmark("a")?.isFavorite).toBe(false);
  });
});

describe("undoArchive and undoTrash", () => {
  test("bring back what is still in the bucket", async () => {
    seed([], {
      archived: [makeBookmark("a", { collectionId: "reading" })],
      trashed: [makeBookmark("t", { collectionId: "projects", deletedAt: 5 })],
    });
    expect(await undo.undoArchive(["a", "gone"])).toEqual({ undone: 1, skipped: 1 });
    expect(await undo.undoTrash([{ id: "t", collectionId: "projects" }, { id: "gone", collectionId: "reading" }])).toEqual({ undone: 1, skipped: 1 });
    expect([bookmark("a")?.collectionId, bookmark("t")?.collectionId, bookmark("t")?.deletedAt]).toEqual(["reading", "projects", undefined]);
  });

  test("a trashed bookmark whose collection is gone returns to the default collection, an uncategorized one stays uncategorized", async () => {
    seed([], {
      trashed: [
        makeBookmark("r", { collectionId: "retired", deletedAt: 5 }),
        makeBookmark("u", { collectionId: "", deletedAt: 5 }),
      ],
    });
    expect(await undo.undoTrash([{ id: "r", collectionId: "retired" }, { id: "u", collectionId: "" }])).toEqual({ undone: 2, skipped: 0 });
    expect([bookmark("r")?.collectionId, bookmark("u")?.collectionId]).toEqual(["reading", ""]);
  });

  test("an archive undo whose IndexedDB write fails rejects, so the notice can report it, and brings nothing back", async () => {
    seed([], { archived: [makeBookmark("a", { collectionId: "reading" })] });
    // installAppModules fakes the write as a no-op. Fail it for this test only, with its own replacer so that
    // restoring it puts back just this one module and leaves the app modules in place for the later tests.
    const failingWrite = createModuleReplacer();
    await failingWrite.replace("@/lib/idb", {
      ...(await import("@/lib/idb")),
      idbBulkWrite: async () => {
        throw new Error("disk full");
      },
    });
    try {
      // ActionNotice shows actionNotice_undoFailed when the undo it is handed rejects.
      await expect(undo.reportingUndo(translateKey, () => undo.undoArchive(["a"]))()).rejects.toThrow("disk full");
    } finally {
      failingWrite.restore();
    }

    const state = app.useBookmarksStore.getState();
    expect([...state.bookmarks.keys()]).toEqual([]);
    expect(state.archivedBookmarks.map((archived) => archived.id)).toEqual(["a"]);
  });
});

describe("undoSaveTabs", () => {
  test("moves the bookmarks the save created to the trash", () => {
    seed([makeBookmark("new1", { collectionId: "reading" }), makeBookmark("keep", { collectionId: "reading" })]);
    expect(undo.undoSaveTabs(["new1", "gone"])).toEqual({ undone: 1, skipped: 1 });
    const state = app.useBookmarksStore.getState();
    expect([...state.bookmarks.keys()]).toEqual(["keep"]);
    expect(state.trashedBookmarks.map((trashed) => trashed.id)).toEqual(["new1"]);
  });
});

describe("reporting an undo", () => {
  test("names the outcome", () => {
    expect(undo.describeUndoOutcome({ undone: 2, skipped: 0 })).toEqual({ key: "actionNotice_undone", args: [] });
    expect(undo.describeUndoOutcome({ undone: 0, skipped: 2 })).toEqual({ key: "actionNotice_undoNothing", args: [] });
    expect(undo.describeUndoOutcome({ undone: 2, skipped: 1 })).toEqual({ key: "actionNotice_undonePartial", args: ["2", "1"] });
  });

  test("a reporting undo answers with a notice, and keeps the link only when something was undone", async () => {
    const link = { label: "Open Trash", to: "/trash" };
    expect(await undo.reportingUndo(translateKey, () => ({ undone: 1, skipped: 0 }), link)()).toEqual({
      tone: "success",
      message: "actionNotice_undone",
      link,
    });
    expect(await undo.reportingUndo(translateKey, async () => ({ undone: 0, skipped: 1 }), link)()).toEqual({
      tone: "info",
      message: "actionNotice_undoNothing",
      link: undefined,
    });
  });
});
