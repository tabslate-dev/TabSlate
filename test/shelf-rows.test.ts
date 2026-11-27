// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import {
  UNCATEGORIZED_SHELF_ID,
  buildShelfRows,
  cardGap,
  columnsForWidth,
  contentPaddingX,
  findBookmarkRowIndex,
  groupBookmarksByShelf,
  previewCapacity,
  type BuildShelfRowsInput,
  type ShelfGroup,
  type ShelfRow,
} from "@/lib/shelf-rows";
import { makeBookmark, makeCollection } from "./helpers/library-fixtures";

function shelf(id: string, count: number): ShelfGroup {
  return {
    collectionId: id,
    name: id,
    icon: "folder",
    isDefault: false,
    bookmarks: Array.from({ length: count }, (_, index) => makeBookmark(`${id}-${index + 1}`, { collectionId: id })),
  };
}

function input(overrides: Partial<BuildShelfRowsInput>): BuildShelfRowsInput {
  return {
    groups: null,
    bookmarks: [],
    collectionId: "all",
    viewMode: "grid",
    columns: 4,
    previewRows: 2,
    collapsedIds: new Set(),
    expandedIds: new Set(),
    filtering: false,
    showFilterChips: false,
    showQuickAccess: false,
    ...overrides,
  };
}

const types = (rows: readonly ShelfRow[]) => rows.map((row) => row.type);

function bookmarkRows(rows: readonly ShelfRow[]) {
  return rows.flatMap((row) => (row.type === "bookmarks_row" ? [row] : []));
}

describe("layout numbers", () => {
  test("the scroll area pads 24px, or 16px when it is narrower than 760px", () => {
    expect(contentPaddingX(760)).toBe(24);
    expect(contentPaddingX(759)).toBe(16);
  });

  test("cards sit 12px apart, gallery cards 16px, list rows touch", () => {
    expect(cardGap("grid")).toBe(12);
    expect(cardGap("gallery")).toBe(16);
    expect(cardGap("list")).toBe(0);
  });

  test("columns follow the minimum card width", () => {
    expect(columnsForWidth("grid", 860)).toBe(4);
    expect(columnsForWidth("grid", 1108)).toBe(5);
    expect(columnsForWidth("grid", 411)).toBe(1);
    expect(columnsForWidth("grid", 412)).toBe(2);
    expect(columnsForWidth("grid", 0)).toBe(1);
    expect(columnsForWidth("gallery", 860)).toBe(3);
    expect(columnsForWidth("gallery", 487)).toBe(1);
    expect(columnsForWidth("gallery", 488)).toBe(2);
    expect(columnsForWidth("list", 2000)).toBe(1);
  });

  test("a preview holds two or four rows of cards, six or twelve list rows, one or two gallery rows", () => {
    expect(previewCapacity("grid", 2, 4)).toBe(8);
    expect(previewCapacity("grid", 4, 4)).toBe(16);
    expect(previewCapacity("list", 2, 1)).toBe(6);
    expect(previewCapacity("list", 4, 1)).toBe(12);
    expect(previewCapacity("gallery", 2, 3)).toBe(3);
    expect(previewCapacity("gallery", 4, 3)).toBe(6);
    expect(previewCapacity("grid", 0, 4)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("groupBookmarksByShelf", () => {
  const collections = [makeCollection("reading", "home", { name: "Reading", isDefault: true }), makeCollection("projects", "home")];

  test("keeps the collection order and puts everything else in a last shelf", () => {
    const bookmarks = [
      makeBookmark("p1", { collectionId: "projects" }),
      makeBookmark("loose", { collectionId: "" }),
      makeBookmark("r1", { collectionId: "reading" }),
      makeBookmark("orphan", { collectionId: "deleted-collection" }),
    ];
    const groups = groupBookmarksByShelf(bookmarks, collections, "Uncategorized");
    expect(groups.map((group) => group.collectionId)).toEqual(["reading", "projects", UNCATEGORIZED_SHELF_ID]);
    expect(groups[0]).toMatchObject({ name: "Reading", isDefault: true });
    expect(groups[2]).toMatchObject({ name: "Uncategorized", icon: "bookmark", isDefault: false });
    expect(groups[2]?.bookmarks.map((bookmark) => bookmark.id)).toEqual(["loose", "orphan"]);
  });

  test("keeps empty collections and adds no uncategorized shelf without loose bookmarks", () => {
    const groups = groupBookmarksByShelf([makeBookmark("r1", { collectionId: "reading" })], collections, "Uncategorized");
    expect(groups.map((group) => [group.collectionId, group.bookmarks.length])).toEqual([["reading", 1], ["projects", 0]]);
  });
});

describe("buildShelfRows in the all-bookmarks view", () => {
  test("a card shelf past its preview ends with a more cell", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 9)] }));
    expect(types(result.rows)).toEqual(["shelf_header", "bookmarks_row", "bookmarks_row"]);
    const [first, second] = bookmarkRows(result.rows);
    expect(first?.bookmarks.map((bookmark) => bookmark.id)).toEqual(["a-1", "a-2", "a-3", "a-4"]);
    expect(first?.moreCount).toBe(0);
    expect(second?.bookmarks.map((bookmark) => bookmark.id)).toEqual(["a-5", "a-6", "a-7"]);
    expect(second?.moreCount).toBe(2);
    expect(result.viewOrder).toHaveLength(9);
    expect(result.onScreenOrder).toEqual(["a-1", "a-2", "a-3", "a-4", "a-5", "a-6", "a-7"]);
    expect(result.ranges.get("a")).toEqual({ first: 0, last: 2 });
    expect(result.headerIndexes).toEqual([0]);
  });

  test("a shelf that exactly fills its preview has no more cell", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 8)] }));
    expect(bookmarkRows(result.rows).map((row) => [row.bookmarks.length, row.moreCount])).toEqual([[4, 0], [4, 0]]);
    expect(result.onScreenOrder).toHaveLength(8);
  });

  test("the header reports the count, every id, and whether the shelf is collapsed or expanded", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 9)], expandedIds: new Set(["a"]) }));
    const header = result.rows[0];
    expect(header).toMatchObject({ type: "shelf_header", collectionId: "a", name: "a", count: 9, collapsed: false, expanded: true });
    expect(header?.type === "shelf_header" ? header.bookmarkIds : []).toHaveLength(9);
    expect(bookmarkRows(result.rows).map((row) => [row.bookmarks.length, row.moreCount])).toEqual([[4, 0], [4, 0], [1, 0]]);
    expect(result.onScreenOrder).toHaveLength(9);
  });

  test("a list shelf shows six rows and a separate row for the rest", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 9)], viewMode: "list", columns: 1 }));
    expect(types(result.rows)).toEqual([
      "shelf_header",
      "bookmarks_row", "bookmarks_row", "bookmarks_row", "bookmarks_row", "bookmarks_row", "bookmarks_row",
      "shelf_more",
    ]);
    expect(result.rows.at(-1)).toEqual({ type: "shelf_more", collectionId: "a", moreCount: 3 });
    expect(result.onScreenOrder).toEqual(["a-1", "a-2", "a-3", "a-4", "a-5", "a-6"]);
    expect(result.ranges.get("a")).toEqual({ first: 0, last: 7 });
  });

  test("a gallery shelf shows one full row and a separate row for the rest", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 5)], viewMode: "gallery", columns: 3 }));
    expect(types(result.rows)).toEqual(["shelf_header", "bookmarks_row", "shelf_more"]);
    expect(bookmarkRows(result.rows)[0]?.bookmarks).toHaveLength(3);
    expect(result.rows.at(-1)).toEqual({ type: "shelf_more", collectionId: "a", moreCount: 2 });
  });

  test("previewing all rows never cuts a shelf", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 21)], previewRows: 0 }));
    expect(bookmarkRows(result.rows)).toHaveLength(6);
    expect(result.onScreenOrder).toHaveLength(21);
  });

  test("a collapsed shelf keeps its header and its bookmarks in the view order only", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 3), shelf("b", 2)], collapsedIds: new Set(["a"]) }));
    expect(types(result.rows)).toEqual(["shelf_header", "shelf_header", "bookmarks_row"]);
    expect(result.rows[0]).toMatchObject({ collectionId: "a", collapsed: true });
    expect(result.viewOrder).toEqual(["a-1", "a-2", "a-3", "b-1", "b-2"]);
    expect(result.onScreenOrder).toEqual(["b-1", "b-2"]);
    expect(result.ranges.get("a")).toEqual({ first: 0, last: 0 });
    expect(result.ranges.get("b")).toEqual({ first: 1, last: 2 });
    expect(result.headerIndexes).toEqual([0, 1]);
  });

  test("an empty collection shows a drop hint, unless a filter is active", () => {
    const groups = [shelf("a", 2), shelf("b", 0)];
    expect(types(buildShelfRows(input({ groups })).rows)).toEqual(["shelf_header", "bookmarks_row", "shelf_header", "shelf_empty"]);
    expect(types(buildShelfRows(input({ groups, filtering: true })).rows)).toEqual(["shelf_header", "bookmarks_row"]);
  });

  test("no bookmark at all gives the empty state as the only drop row", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 0), shelf("b", 0)], filtering: true }));
    expect(types(result.rows)).toEqual(["empty_state"]);
    expect(result.ranges.get("all")).toEqual({ first: 0, last: 0 });
    expect(types(buildShelfRows(input({ groups: [shelf("a", 0)] })).rows)).toEqual(["empty_state"]);
    expect(types(buildShelfRows(input({ groups: [] })).rows)).toEqual(["empty_state"]);
  });

  test("the filter chips and the quick-access row come first", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 1)], showFilterChips: true, showQuickAccess: true }));
    expect(types(result.rows)).toEqual(["filter_chips", "quick_access", "shelf_header", "bookmarks_row"]);
    expect(result.headerIndexes).toEqual([2]);
    expect(result.ranges.get("a")).toEqual({ first: 2, last: 3 });
  });

  test("a collection of a million bookmarks does not overflow the call arguments", () => {
    const count = 1_000_000;
    // The same bookmark a million times: the number of ids is what overflows a spread, and a million distinct bookmarks cost hundreds of MB.
    const bookmark = makeBookmark("big-1", { collectionId: "big" });
    const big: ShelfGroup = { ...shelf("big", 0), bookmarks: Array.from({ length: count }, () => bookmark) };
    const result = buildShelfRows(input({ groups: [big] }));
    expect(result.viewOrder).toHaveLength(count);
    expect(result.viewOrder[0]).toBe(bookmark.id);
    expect(result.viewOrder[count - 1]).toBe(bookmark.id);
  });
});

describe("buildShelfRows for one collection", () => {
  const bookmarks = Array.from({ length: 10 }, (_, index) => makeBookmark(`b${index + 1}`, { collectionId: "reading" }));

  test("lists every bookmark without a header or a preview", () => {
    const result = buildShelfRows(input({ bookmarks, collectionId: "reading" }));
    expect(types(result.rows)).toEqual(["bookmarks_row", "bookmarks_row", "bookmarks_row"]);
    expect(bookmarkRows(result.rows).map((row) => row.bookmarks.length)).toEqual([4, 4, 2]);
    expect(result.viewOrder).toHaveLength(10);
    expect(result.onScreenOrder).toEqual(result.viewOrder);
    expect(result.ranges.get("reading")).toEqual({ first: 0, last: 2 });
    expect(result.headerIndexes).toEqual([]);
  });

  test("puts one bookmark on each list row", () => {
    const result = buildShelfRows(input({ bookmarks, collectionId: "reading", viewMode: "list", columns: 1 }));
    expect(bookmarkRows(result.rows)).toHaveLength(10);
  });

  test("an empty collection gives the empty state", () => {
    const result = buildShelfRows(input({ collectionId: "reading", showFilterChips: true }));
    expect(types(result.rows)).toEqual(["filter_chips", "empty_state"]);
    expect(result.ranges.get("reading")).toEqual({ first: 1, last: 1 });
  });
});

describe("findBookmarkRowIndex", () => {
  test("finds the row that renders a bookmark, or -1", () => {
    const { rows } = buildShelfRows(input({ groups: [shelf("a", 9)] }));
    expect(findBookmarkRowIndex(rows, "a-1")).toBe(1);
    expect(findBookmarkRowIndex(rows, "a-6")).toBe(2);
    expect(findBookmarkRowIndex(rows, "a-9")).toBe(-1);
    expect(findBookmarkRowIndex(rows, "missing")).toBe(-1);
  });
});
