// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import type { BulkWriteOp } from "@/lib/idb";
import type { Bookmark } from "@/lib/types";
import { createModuleReplacer } from "./helpers/module-replacer";
import { setupDom, teardownDom } from "./helpers/dom-environment";
import { installBookmarksStoreHarness, type BookmarksStoreHarness } from "./helpers/bookmarks-store-harness";
import { bookmarkMap, countsByCollection, makeBookmark } from "./helpers/library-fixtures";

const NOW = 60_000;
const replacer = createModuleReplacer();
let harness: BookmarksStoreHarness;

beforeAll(async () => {
  setupDom();
  harness = await installBookmarksStoreHarness(replacer);
});
afterAll(async () => {
  replacer.restore();
  await teardownDom();
});
beforeEach(() => {
  harness.reset();
  setSystemTime(new Date(NOW));
});
afterEach(() => {
  setSystemTime();
});

function store() {
  return harness.useBookmarksStore.getState();
}

function seedActive(bookmarks: Bookmark[]): void {
  harness.useBookmarksStore.setState({ bookmarks: bookmarkMap(bookmarks), countsByCollection: countsByCollection(bookmarks) });
}

async function countNotifications(action: () => Promise<unknown>): Promise<number> {
  let notifications = 0;
  const unsubscribe = harness.useBookmarksStore.subscribe(() => { notifications += 1; });
  try {
    await action();
  } finally {
    unsubscribe();
  }
  return notifications;
}

function describeOps(ops: BulkWriteOp[]): string[] {
  return ops.map((op) => (op.type === "put" ? `put ${op.store} ${String(Reflect.get(op.value, "id"))}` : `delete ${op.store} ${String(op.key)}`));
}

/** What the fake IndexedDB holds in a bucket, for a store whose bucket is not loaded. */
function seedStored(store: "archived-bookmarks" | "trashed-bookmarks", bookmarks: Bookmark[]): void {
  harness.records.set(store, new Map(bookmarks.map((bookmark) => [bookmark.id, bookmark])));
}

/** Plan usage in which 3 of 9 bookmarks are in the trash, so a restore from the trash shows in it. */
function seedTrashUsage(): void {
  const total = { workspaces: 0, collections: 0, bookmarks: 9, tags: 0, saved_groups: 0 };
  harness.usePlanStore.setState({
    usage: total,
    trashUsage: { ...total, bookmarks: 3 },
    inUseUsage: { ...total, bookmarks: 6 },
  });
}

function trashedUsage(): number | undefined {
  return harness.usePlanStore.getState().trashUsage?.bookmarks;
}

const reading = { collectionId: "reading", updatedAt: 1 };
const trashed = { collectionId: "reading", updatedAt: 1, deletedAt: 5 };

describe("restoreBookmarksFromArchive", () => {
  test("brings archived bookmarks back in one state update, one transaction and one enqueue", async () => {
    harness.useBookmarksStore.setState({
      archivedBookmarks: [makeBookmark("a", reading), makeBookmark("b", reading), makeBookmark("c", reading)],
    });

    let restored = 0;
    const notifications = await countNotifications(async () => {
      restored = await store().restoreBookmarksFromArchive(["a", "b", "a", "missing"]);
    });

    expect(restored).toBe(2);
    expect(notifications).toBe(1);
    expect(harness.writes).toEqual([]);
    const state = store();
    expect([...state.bookmarks.values()].map((bookmark) => [bookmark.id, bookmark.updatedAt])).toEqual([["a", NOW], ["b", NOW]]);
    expect(state.countsByCollection).toEqual({ reading: 2 });
    expect(state.archivedBookmarks.map((bookmark) => bookmark.id)).toEqual(["c"]);
    expect(harness.bulkWrites.map(describeOps)).toEqual([[
      "delete archived-bookmarks a", "put bookmarks a",
      "delete archived-bookmarks b", "put bookmarks b",
    ]]);
    expect(harness.enqueued).toHaveLength(1);
    expect(harness.enqueued[0]?.bookmarks?.map((entity) => [entity.id, entity.is_archived, entity.is_trashed])).toEqual([
      ["a", false, 0],
      ["b", false, 0],
    ]);
  });

  test("an archive that is not loaded is read from IndexedDB and its state array is left alone", async () => {
    const unloaded: Bookmark[] = [];
    harness.useBookmarksStore.setState({ _archivedLoaded: false, archivedBookmarks: unloaded });
    harness.records.set("archived-bookmarks", new Map([["a", makeBookmark("a", reading)]]));

    expect(await store().restoreBookmarksFromArchive(["a", "missing"])).toBe(1);

    expect(store().archivedBookmarks).toBe(unloaded);
    expect(store().bookmarks.get("a")?.updatedAt).toBe(NOW);
    expect(harness.bulkWrites.map(describeOps)).toEqual([["delete archived-bookmarks a", "put bookmarks a"]]);
  });

  test("does nothing when none of the ids are archived or one is already active", async () => {
    seedActive([makeBookmark("a", reading)]);
    harness.useBookmarksStore.setState({ archivedBookmarks: [makeBookmark("a", reading)] });

    expect(await store().restoreBookmarksFromArchive(["a", "missing"])).toBe(0);
    expect(await store().restoreBookmarksFromArchive([])).toBe(0);

    expect(harness.bulkWrites).toEqual([]);
    expect(harness.enqueued).toEqual([]);
    expect(store().countsByCollection).toEqual({ reading: 1 });
  });

  test.each([
    ["loaded", true],
    ["not loaded", false],
  ])("a write that fails rejects and leaves a %s archive and the sync queue as they were", async (_label: string, loaded: boolean) => {
    const archived = [makeBookmark("a", reading), makeBookmark("b", reading), makeBookmark("c", reading)];
    seedActive([makeBookmark("x", { collectionId: "projects", updatedAt: 1 })]);
    harness.useBookmarksStore.setState({ _archivedLoaded: loaded, archivedBookmarks: loaded ? archived : [] });
    seedStored("archived-bookmarks", archived);
    harness.onBulkWrite = () => {
      throw new Error("disk full");
    };
    const before = store();

    const notifications = await countNotifications(async () => {
      await expect(store().restoreBookmarksFromArchive(["a", "b", "missing"])).rejects.toThrow("disk full");
    });

    expect(notifications).toBe(0);
    const state = store();
    expect(state.bookmarks).toBe(before.bookmarks);
    expect(state.archivedBookmarks).toBe(before.archivedBookmarks);
    expect(state.countsByCollection).toBe(before.countsByCollection);
    expect(harness.bulkWrites.map(describeOps)).toEqual([[
      "delete archived-bookmarks a", "put bookmarks a",
      "delete archived-bookmarks b", "put bookmarks b",
    ]]);
    expect(harness.enqueued).toEqual([]);
  });

  test("once the write is done, only the bookmarks still absent from the active list come back", async () => {
    harness.useBookmarksStore.setState({
      archivedBookmarks: [makeBookmark("a", reading), makeBookmark("b", reading), makeBookmark("c", reading)],
    });
    // While the write runs, "a" turns up in the active list, in another collection, by some other route.
    const other = makeBookmark("a", { collectionId: "projects", updatedAt: 99 });
    harness.onBulkWrite = () => {
      harness.useBookmarksStore.setState({ bookmarks: bookmarkMap([other]), countsByCollection: { projects: 1 } });
    };

    expect(await store().restoreBookmarksFromArchive(["a", "b"])).toBe(1);

    const state = store();
    expect(state.bookmarks.get("a")).toBe(other);
    expect(state.bookmarks.get("b")?.updatedAt).toBe(NOW);
    expect(state.countsByCollection).toEqual({ projects: 1, reading: 1 });
    // The write took "a" out of the archive in IndexedDB too, so it leaves the loaded array although it was not applied.
    expect(state.archivedBookmarks.map((bookmark) => bookmark.id)).toEqual(["c"]);
    expect(harness.enqueued).toHaveLength(1);
    expect(harness.enqueued[0]?.bookmarks?.map((entity) => entity.id)).toEqual(["b"]);
  });

  test("returns 0 and leaves the store and the sync queue alone when every bookmark became active during the write", async () => {
    harness.useBookmarksStore.setState({ archivedBookmarks: [makeBookmark("a", reading)] });
    let settled: ReturnType<typeof store> | undefined;
    harness.onBulkWrite = () => {
      harness.useBookmarksStore.setState({
        bookmarks: bookmarkMap([makeBookmark("a", reading)]),
        countsByCollection: { reading: 1 },
        archivedBookmarks: [],
      });
      settled = store();
    };

    expect(await store().restoreBookmarksFromArchive(["a"])).toBe(0);

    expect(harness.bulkWrites).toHaveLength(1);
    expect(store()).toBe(settled);
    expect(harness.enqueued).toEqual([]);
  });

  test("an archive that finished loading during the write is cleaned of the bookmarks the write moved", async () => {
    harness.useBookmarksStore.setState({ _archivedLoaded: false, archivedBookmarks: [] });
    seedStored("archived-bookmarks", [makeBookmark("a", reading)]);
    // The Archive page finishes loading mid-write, from a read that still saw "a".
    harness.onBulkWrite = () => {
      harness.useBookmarksStore.setState({
        _archivedLoaded: true,
        archivedBookmarks: [makeBookmark("a", reading), makeBookmark("c", reading)],
      });
    };

    expect(await store().restoreBookmarksFromArchive(["a"])).toBe(1);

    expect(store().archivedBookmarks.map((bookmark) => bookmark.id)).toEqual(["c"]);
    expect([...store().bookmarks.keys()]).toEqual(["a"]);
  });
});

describe("restoreBookmarksFromTrash", () => {
  test("brings trashed bookmarks back, each into its own or the given collection, and restores usage once", async () => {
    harness.useBookmarksStore.setState({
      trashedBookmarks: [makeBookmark("a", trashed), makeBookmark("b", trashed), makeBookmark("c", trashed)],
    });
    const restores: Array<[string, number | undefined]> = [];
    const originalRestore = harness.usePlanStore.getState().restoreUsageFromTrash;
    harness.usePlanStore.setState({ restoreUsageFromTrash: (resource, by) => { restores.push([resource, by]); } });
    let notifications = 0;
    try {
      notifications = await countNotifications(() => store().restoreBookmarksFromTrash([{ id: "a" }, { id: "b", collectionId: "projects" }, { id: "missing" }]));
    } finally {
      harness.usePlanStore.setState({ restoreUsageFromTrash: originalRestore });
    }

    expect(notifications).toBe(1);
    const state = store();
    expect([...state.bookmarks.values()].map((bookmark) => [bookmark.id, bookmark.collectionId, bookmark.deletedAt, bookmark.updatedAt])).toEqual([
      ["a", "reading", undefined, NOW],
      ["b", "projects", undefined, NOW],
    ]);
    expect(state.countsByCollection).toEqual({ reading: 1, projects: 1 });
    expect(state.trashedBookmarks.map((bookmark) => bookmark.id)).toEqual(["c"]);
    expect(harness.bulkWrites.map(describeOps)).toEqual([[
      "delete trashed-bookmarks a", "put bookmarks a",
      "delete trashed-bookmarks b", "put bookmarks b",
    ]]);
    expect(harness.enqueued).toHaveLength(1);
    expect(harness.enqueued[0]?.bookmarks?.map((entity) => [entity.id, entity.collection_id, entity.is_trashed, entity.deleted_at])).toEqual([
      ["a", "reading", 0, null],
      ["b", "projects", 0, null],
    ]);
    expect(restores).toEqual([["bookmark", 2]]);
  });

  test("a trash that is not loaded is read from IndexedDB, skipping pending permanent deletions", async () => {
    const unloaded: Bookmark[] = [];
    harness.useBookmarksStore.setState({ _trashedLoaded: false, trashedBookmarks: unloaded });
    harness.records.set("trashed-bookmarks", new Map<string, object>([
      ["a", makeBookmark("a", trashed)],
      ["purged", { ...makeBookmark("purged", trashed), isTrashed: 2 }],
    ]));

    expect(await store().restoreBookmarksFromTrash([{ id: "a" }, { id: "purged" }])).toBe(1);

    expect(store().trashedBookmarks).toBe(unloaded);
    expect([...store().bookmarks.keys()]).toEqual(["a"]);
    expect(harness.bulkWrites.map(describeOps)).toEqual([["delete trashed-bookmarks a", "put bookmarks a"]]);
  });

  test("does nothing when there is nothing to restore", async () => {
    expect(await store().restoreBookmarksFromTrash([{ id: "missing" }])).toBe(0);
    expect(await store().restoreBookmarksFromTrash([])).toBe(0);
    expect(harness.bulkWrites).toEqual([]);
    expect(harness.enqueued).toEqual([]);
  });

  test.each([
    ["loaded", true],
    ["not loaded", false],
  ])("a write that fails rejects and leaves a %s trash, the sync queue and the plan usage as they were", async (_label: string, loaded: boolean) => {
    const inTrash = [makeBookmark("a", trashed), makeBookmark("b", trashed), makeBookmark("c", trashed)];
    seedActive([makeBookmark("x", { collectionId: "projects", updatedAt: 1 })]);
    harness.useBookmarksStore.setState({ _trashedLoaded: loaded, trashedBookmarks: loaded ? inTrash : [] });
    seedStored("trashed-bookmarks", inTrash);
    seedTrashUsage();
    harness.onBulkWrite = () => {
      throw new Error("disk full");
    };
    const before = store();
    const planBefore = harness.usePlanStore.getState();

    const notifications = await countNotifications(async () => {
      await expect(store().restoreBookmarksFromTrash([{ id: "a" }, { id: "b", collectionId: "projects" }, { id: "missing" }])).rejects.toThrow("disk full");
    });

    expect(notifications).toBe(0);
    const state = store();
    expect(state.bookmarks).toBe(before.bookmarks);
    expect(state.trashedBookmarks).toBe(before.trashedBookmarks);
    expect(state.countsByCollection).toBe(before.countsByCollection);
    expect(harness.bulkWrites.map(describeOps)).toEqual([[
      "delete trashed-bookmarks a", "put bookmarks a",
      "delete trashed-bookmarks b", "put bookmarks b",
    ]]);
    expect(harness.enqueued).toEqual([]);
    expect(harness.usePlanStore.getState()).toBe(planBefore);
    expect(trashedUsage()).toBe(3);
  });

  test("once the write is done, only the bookmarks still absent from the active list come back, and usage is restored for those", async () => {
    harness.useBookmarksStore.setState({
      trashedBookmarks: [makeBookmark("a", trashed), makeBookmark("b", trashed), makeBookmark("c", trashed)],
    });
    seedTrashUsage();
    // While the write runs, "a" turns up in the active list, in another collection, by some other route.
    const other = makeBookmark("a", { collectionId: "projects", updatedAt: 99 });
    harness.onBulkWrite = () => {
      harness.useBookmarksStore.setState({ bookmarks: bookmarkMap([other]), countsByCollection: { projects: 1 } });
    };

    expect(await store().restoreBookmarksFromTrash([{ id: "a" }, { id: "b" }])).toBe(1);

    const state = store();
    expect(state.bookmarks.get("a")).toBe(other);
    expect(state.bookmarks.get("b")?.updatedAt).toBe(NOW);
    expect(state.bookmarks.get("b")?.deletedAt).toBeUndefined();
    expect(state.countsByCollection).toEqual({ projects: 1, reading: 1 });
    // The write took "a" out of the trash in IndexedDB too, so it leaves the loaded array although it was not applied.
    expect(state.trashedBookmarks.map((bookmark) => bookmark.id)).toEqual(["c"]);
    expect(harness.enqueued).toHaveLength(1);
    expect(harness.enqueued[0]?.bookmarks?.map((entity) => entity.id)).toEqual(["b"]);
    expect(trashedUsage()).toBe(2);
  });

  test("returns 0 and leaves the store, the sync queue and the plan usage alone when every bookmark became active during the write", async () => {
    harness.useBookmarksStore.setState({ trashedBookmarks: [makeBookmark("a", trashed)] });
    seedTrashUsage();
    const planBefore = harness.usePlanStore.getState();
    let settled: ReturnType<typeof store> | undefined;
    harness.onBulkWrite = () => {
      harness.useBookmarksStore.setState({
        bookmarks: bookmarkMap([makeBookmark("a", reading)]),
        countsByCollection: { reading: 1 },
        trashedBookmarks: [],
      });
      settled = store();
    };

    expect(await store().restoreBookmarksFromTrash([{ id: "a" }])).toBe(0);

    expect(harness.bulkWrites).toHaveLength(1);
    expect(store()).toBe(settled);
    expect(harness.enqueued).toEqual([]);
    expect(harness.usePlanStore.getState()).toBe(planBefore);
  });

  test("a trash that finished loading during the write is cleaned of the bookmarks the write moved", async () => {
    harness.useBookmarksStore.setState({ _trashedLoaded: false, trashedBookmarks: [] });
    seedStored("trashed-bookmarks", [makeBookmark("a", trashed)]);
    // The Trash page finishes loading mid-write, from a read that still saw "a".
    harness.onBulkWrite = () => {
      harness.useBookmarksStore.setState({
        _trashedLoaded: true,
        trashedBookmarks: [makeBookmark("a", trashed), makeBookmark("c", trashed)],
      });
    };

    expect(await store().restoreBookmarksFromTrash([{ id: "a" }])).toBe(1);

    expect(store().trashedBookmarks.map((bookmark) => bookmark.id)).toEqual(["c"]);
    expect([...store().bookmarks.keys()]).toEqual(["a"]);
  });
});
