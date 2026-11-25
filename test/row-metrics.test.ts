// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import {
  CONTENT_PADDING_TOP,
  SHELF_GAP,
  estimateRowHeight,
  quickAccessCapacity,
  rowPaddingBottom,
  shelfBandRect,
  type RowMetrics,
} from "@/components/dashboard/content/row-metrics";
import type { BookmarksRow, ShelfHeaderRow, ShelfRow } from "@/lib/shelf-rows";

const header: ShelfHeaderRow = {
  type: "shelf_header",
  collectionId: "c",
  name: "C",
  icon: "folder",
  count: 0,
  bookmarkIds: [],
  collapsed: false,
  expanded: false,
};
const cards: BookmarksRow = { type: "bookmarks_row", collectionId: "c", rowIndex: 0, bookmarks: [], moreCount: 0 };
const more: ShelfRow = { type: "shelf_more", collectionId: "c", moreCount: 3 };
const empty: ShelfRow = { type: "shelf_empty", collectionId: "c" };

describe("quickAccessCapacity", () => {
  test("counts 76px tiles with a 2px gap", () => {
    expect(quickAccessCapacity(0, false)).toBe(0);
    expect(quickAccessCapacity(75, false)).toBe(0);
    expect(quickAccessCapacity(76, false)).toBe(1);
    expect(quickAccessCapacity(400, false)).toBe(5);
    expect(quickAccessCapacity(1100, false)).toBe(14);
  });

  test("a sponsored card beside the tiles takes 236px and its gap first", () => {
    expect(quickAccessCapacity(400, true)).toBe(1);
    expect(quickAccessCapacity(1100, true)).toBe(10);
    expect(quickAccessCapacity(200, true)).toBe(0);
  });
});

describe("rowPaddingBottom", () => {
  test("rows of cards are spaced by the view's gap", () => {
    expect(rowPaddingBottom(cards, "grid", false)).toBe(12);
    expect(rowPaddingBottom(cards, "gallery", false)).toBe(16);
    expect(rowPaddingBottom(cards, "list", false)).toBe(0);
  });

  test("the last row of a shelf leaves the shelf gap instead", () => {
    expect(rowPaddingBottom(cards, "grid", true)).toBe(SHELF_GAP);
    expect(rowPaddingBottom(cards, "list", true)).toBe(SHELF_GAP);
    expect(rowPaddingBottom(more, "list", true)).toBe(SHELF_GAP);
    expect(rowPaddingBottom(empty, "grid", true)).toBe(SHELF_GAP);
  });

  test("a header keeps its own small gap, also when its shelf is collapsed", () => {
    expect(rowPaddingBottom(header, "grid", false)).toBe(8);
    expect(rowPaddingBottom({ ...header, collapsed: true }, "grid", true)).toBe(8);
  });

  test("the rows above the shelves and the empty state", () => {
    expect(rowPaddingBottom({ type: "filter_chips" }, "grid", false)).toBe(12);
    expect(rowPaddingBottom({ type: "quick_access" }, "grid", false)).toBe(18);
    expect(rowPaddingBottom({ type: "empty_state" }, "grid", true)).toBe(0);
  });
});

describe("estimateRowHeight", () => {
  const grid: RowMetrics = { viewMode: "grid", compact: false, columnWidth: 240 };

  test("adds the space under the row to the height of its content", () => {
    expect(estimateRowHeight(header, grid, false, false)).toBe(38);
    expect(estimateRowHeight(cards, grid, false, false)).toBe(92);
    expect(estimateRowHeight(cards, { ...grid, compact: true }, false, false)).toBe(60);
    expect(estimateRowHeight(cards, { ...grid, viewMode: "list" }, false, false)).toBe(36);
    expect(estimateRowHeight(cards, grid, true, false)).toBe(100);
  });

  test("a gallery row follows the cover's 1.91:1 ratio", () => {
    expect(estimateRowHeight(cards, { viewMode: "gallery", compact: false, columnWidth: 382 }, false, false)).toBe(200 + 78 + 16);
  });

  test("the first row also carries the padding above the list", () => {
    expect(estimateRowHeight(header, grid, false, true)).toBe(38 + CONTENT_PADDING_TOP);
  });
});

describe("shelfBandRect", () => {
  test("wraps a shelf from above its header to below its last card", () => {
    expect(shelfBandRect(100, 400, false, 20)).toEqual({ top: 94, height: 292 });
  });

  test("skips the padding above the list when the shelf starts at the top", () => {
    expect(shelfBandRect(0, 300, true, 20)).toEqual({ top: 8, height: 278 });
  });

  test("never has a negative height", () => {
    expect(shelfBandRect(10, 10, false, 20).height).toBe(0);
  });
});
