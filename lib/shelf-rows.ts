import type { PreviewRows } from "@/lib/display-preferences";
import type { Bookmark, Collection } from "@/lib/types";
import type { BookmarkViewMode } from "@/lib/view-preferences";

/** The shelf for bookmarks whose collection is empty or no longer exists. */
export const UNCATEGORIZED_SHELF_ID = "uncategorized";

const GRID_MIN_COLUMN = 200;
const GRID_GAP = 12;
const GALLERY_MIN_COLUMN = 236;
const GALLERY_GAP = 16;
const LIST_ROWS_PER_PREVIEW_ROW = 3;
/** Below this width of the scroll area the layout tightens: less padding, and the sponsored card wraps under the tiles. */
export const NARROW_SCROLL_WIDTH = 760;

/** Left and right padding of the scroll area. */
export function contentPaddingX(scrollWidth: number): number {
  return scrollWidth < NARROW_SCROLL_WIDTH ? 16 : 24;
}

/** Space between cards, both across and down. */
export function cardGap(viewMode: BookmarkViewMode): number {
  if (viewMode === "list") {
    return 0;
  }
  return viewMode === "gallery" ? GALLERY_GAP : GRID_GAP;
}

/** How many cards fit across `contentWidth`, the scroll area's width without its padding. */
export function columnsForWidth(viewMode: BookmarkViewMode, contentWidth: number): number {
  if (viewMode === "list") {
    return 1;
  }
  const minColumn = viewMode === "gallery" ? GALLERY_MIN_COLUMN : GRID_MIN_COLUMN;
  const gap = cardGap(viewMode);
  return Math.max(1, Math.floor((contentWidth + gap) / (minColumn + gap)));
}

/** How many cells a shelf previews; infinite when the preview is off. */
export function previewCapacity(viewMode: BookmarkViewMode, previewRows: PreviewRows, columns: number): number {
  if (previewRows === 0) {
    return Number.POSITIVE_INFINITY;
  }
  if (viewMode === "list") {
    return previewRows * LIST_ROWS_PER_PREVIEW_ROW;
  }
  if (viewMode === "gallery") {
    return columns * (previewRows / 2);
  }
  return columns * previewRows;
}

export interface ShelfGroup {
  /** A collection id, or UNCATEGORIZED_SHELF_ID. */
  collectionId: string;
  name: string;
  icon: string;
  isDefault: boolean;
  bookmarks: readonly Bookmark[];
}

/** One shelf per collection, in the given order, then the uncategorized shelf when it has bookmarks. */
export function groupBookmarksByShelf(
  bookmarks: readonly Bookmark[],
  collections: readonly Collection[],
  uncategorizedName: string,
): ShelfGroup[] {
  const byCollection = new Map<string, Bookmark[]>(collections.map((collection) => [collection.id, []]));
  const uncategorized: Bookmark[] = [];
  for (const bookmark of bookmarks) {
    const shelf = byCollection.get(bookmark.collectionId);
    if (shelf) {
      shelf.push(bookmark);
    } else {
      uncategorized.push(bookmark);
    }
  }
  const groups: ShelfGroup[] = collections.map((collection) => ({
    collectionId: collection.id,
    name: collection.name,
    icon: collection.icon,
    isDefault: collection.isDefault ?? false,
    bookmarks: byCollection.get(collection.id) ?? [],
  }));
  if (uncategorized.length > 0) {
    groups.push({
      collectionId: UNCATEGORIZED_SHELF_ID,
      name: uncategorizedName,
      icon: "bookmark",
      isDefault: false,
      bookmarks: uncategorized,
    });
  }
  return groups;
}

export interface FilterChipsRow {
  type: "filter_chips";
}

export interface QuickAccessRow {
  type: "quick_access";
}

export interface ShelfHeaderRow {
  type: "shelf_header";
  collectionId: string;
  name: string;
  icon: string;
  count: number;
  /** Every bookmark of the shelf under the current filter, shown or not. */
  bookmarkIds: readonly string[];
  collapsed: boolean;
  /** The user asked to see past the preview. */
  expanded: boolean;
}

export interface BookmarksRow {
  type: "bookmarks_row";
  collectionId: string;
  rowIndex: number;
  bookmarks: readonly Bookmark[];
  /** Above zero on a card shelf's last row: the cell after the bookmarks reads "N more". */
  moreCount: number;
}

export interface ShelfMoreRow {
  type: "shelf_more";
  collectionId: string;
  moreCount: number;
}

export interface ShelfEmptyRow {
  type: "shelf_empty";
  collectionId: string;
}

export interface EmptyStateRow {
  type: "empty_state";
}

export type ShelfRow =
  | FilterChipsRow
  | QuickAccessRow
  | ShelfHeaderRow
  | BookmarksRow
  | ShelfMoreRow
  | ShelfEmptyRow
  | EmptyStateRow;

export interface BuildShelfRowsInput {
  /** Shelves in display order for the "All bookmarks" view; null when one collection is selected. */
  groups: readonly ShelfGroup[] | null;
  /** The filtered, sorted bookmarks of the selected collection. Used when `groups` is null. */
  bookmarks: readonly Bookmark[];
  /** The selected collection id, or "all". The empty state and a single collection are keyed by it. */
  collectionId: string;
  viewMode: BookmarkViewMode;
  columns: number;
  previewRows: PreviewRows;
  collapsedIds: ReadonlySet<string>;
  expandedIds: ReadonlySet<string>;
  /** A type, tag or search filter is active: shelves without a match are left out. */
  filtering: boolean;
  showFilterChips: boolean;
  showQuickAccess: boolean;
}

/** First and last row index of a shelf, or of the single collection. */
export interface ShelfRange {
  first: number;
  last: number;
}

export interface ShelfRowsResult {
  rows: ShelfRow[];
  /** Every bookmark of the view in display order, including collapsed and cut-off ones. */
  viewOrder: string[];
  /** Only the bookmarks that have a card on the page. */
  onScreenOrder: string[];
  ranges: Map<string, ShelfRange>;
  /** Indexes of the shelf header rows, ascending. */
  headerIndexes: number[];
}

function pushBookmarkRows(
  rows: ShelfRow[],
  collectionId: string,
  bookmarks: readonly Bookmark[],
  perRow: number,
  moreCount: number,
): void {
  const cells = bookmarks.length + (moreCount > 0 ? 1 : 0);
  for (let rowIndex = 0; rowIndex * perRow < cells; rowIndex += 1) {
    const isLast = (rowIndex + 1) * perRow >= cells;
    rows.push({
      type: "bookmarks_row",
      collectionId,
      rowIndex,
      bookmarks: bookmarks.slice(rowIndex * perRow, (rowIndex + 1) * perRow),
      moreCount: isLast ? moreCount : 0,
    });
  }
}

/** Turns the filtered bookmarks into the rows the virtual list renders. */
export function buildShelfRows(input: BuildShelfRowsInput): ShelfRowsResult {
  const rows: ShelfRow[] = [];
  const viewOrder: string[] = [];
  const onScreenOrder: string[] = [];
  const ranges = new Map<string, ShelfRange>();
  const headerIndexes: number[] = [];
  const perRow = input.viewMode === "list" ? 1 : Math.max(1, input.columns);
  const result: ShelfRowsResult = { rows, viewOrder, onScreenOrder, ranges, headerIndexes };

  if (input.showFilterChips) {
    rows.push({ type: "filter_chips" });
  }
  if (input.showQuickAccess) {
    rows.push({ type: "quick_access" });
  }

  const pushEmptyState = () => {
    rows.push({ type: "empty_state" });
    ranges.set(input.collectionId, { first: rows.length - 1, last: rows.length - 1 });
  };

  if (input.groups === null) {
    if (input.bookmarks.length === 0) {
      pushEmptyState();
      return result;
    }
    const first = rows.length;
    for (const bookmark of input.bookmarks) {
      viewOrder.push(bookmark.id);
      onScreenOrder.push(bookmark.id);
    }
    pushBookmarkRows(rows, input.collectionId, input.bookmarks, perRow, 0);
    ranges.set(input.collectionId, { first, last: rows.length - 1 });
    return result;
  }

  const total = input.groups.reduce((sum, group) => sum + group.bookmarks.length, 0);
  if (total === 0) {
    pushEmptyState();
    return result;
  }

  for (const group of input.groups) {
    if (group.bookmarks.length === 0 && input.filtering) {
      continue;
    }
    const collapsed = input.collapsedIds.has(group.collectionId);
    const expanded = input.expandedIds.has(group.collectionId);
    const bookmarkIds = group.bookmarks.map((bookmark) => bookmark.id);
    const first = rows.length;
    // One at a time: spreading a whole shelf into push() overflows the call stack on a huge collection.
    for (const id of bookmarkIds) {
      viewOrder.push(id);
    }
    headerIndexes.push(first);
    rows.push({
      type: "shelf_header",
      collectionId: group.collectionId,
      name: group.name,
      icon: group.icon,
      count: group.bookmarks.length,
      bookmarkIds,
      collapsed,
      expanded,
    });
    if (!collapsed) {
      if (group.bookmarks.length === 0) {
        rows.push({ type: "shelf_empty", collectionId: group.collectionId });
      } else {
        const capacity = expanded ? Number.POSITIVE_INFINITY : previewCapacity(input.viewMode, input.previewRows, perRow);
        const overflows = group.bookmarks.length > capacity;
        const moreInGrid = overflows && input.viewMode === "grid";
        const shownCount = overflows ? (moreInGrid ? capacity - 1 : capacity) : group.bookmarks.length;
        const shown = group.bookmarks.slice(0, shownCount);
        const moreCount = group.bookmarks.length - shown.length;
        for (const bookmark of shown) {
          onScreenOrder.push(bookmark.id);
        }
        pushBookmarkRows(rows, group.collectionId, shown, perRow, moreInGrid ? moreCount : 0);
        if (overflows && !moreInGrid) {
          rows.push({ type: "shelf_more", collectionId: group.collectionId, moreCount });
        }
      }
    }
    ranges.set(group.collectionId, { first, last: rows.length - 1 });
  }
  return result;
}

/** The index of the row that renders a bookmark's card, or -1 when it has none. */
export function findBookmarkRowIndex(rows: readonly ShelfRow[], bookmarkId: string): number {
  return rows.findIndex(
    (row) => row.type === "bookmarks_row" && row.bookmarks.some((bookmark) => bookmark.id === bookmarkId),
  );
}
