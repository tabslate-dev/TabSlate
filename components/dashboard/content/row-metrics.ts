import { cardGap, type ShelfRow } from "@/lib/shelf-rows";
import type { BookmarkViewMode } from "@/lib/view-preferences";

/** Space above the first row of the scroll area. */
export const CONTENT_PADDING_TOP = 14;
/** Space below the last row; it leaves room for the bulk action bar. */
export const CONTENT_PADDING_BOTTOM = 104;
/** Space under the last row of a shelf. */
export const SHELF_GAP = 20;

export const QUICK_TILE_WIDTH = 76;
const QUICK_TILE_GAP = 2;
export const SPONSORED_CARD_WIDTH = 236;
const SPONSORED_CARD_GAP = 12;

const SHELF_HEADER_HEIGHT = 30;
const SHELF_HEADER_GAP = 8;
const FILTER_CHIPS_HEIGHT = 28;
const FILTER_CHIPS_GAP = 12;
const QUICK_ACCESS_HEIGHT = 74;
const QUICK_ACCESS_GAP = 18;
const GRID_CARD_HEIGHT = 80;
const COMPACT_CARD_HEIGHT = 48;
const LIST_ROW_HEIGHT = 36;
const GALLERY_BODY_HEIGHT = 78;
const COVER_RATIO = 1.91;
const MORE_ROW_HEIGHT = 32;
const EMPTY_SHELF_HEIGHT = 44;
const EMPTY_STATE_HEIGHT = 260;
/** How far a shelf's highlight reaches beyond its header and its last card. */
const BAND_OUTSET = 6;

/** How many quick-access tiles fit in `width`; a sponsored card beside them takes its share first. */
export function quickAccessCapacity(width: number, adBeside: boolean): number {
  const available = adBeside ? width - SPONSORED_CARD_WIDTH - SPONSORED_CARD_GAP : width;
  return Math.max(0, Math.floor((available + QUICK_TILE_GAP) / (QUICK_TILE_WIDTH + QUICK_TILE_GAP)));
}

/** The space under a row. It is part of the row, so the virtual list measures it with the row. */
export function rowPaddingBottom(row: ShelfRow, viewMode: BookmarkViewMode, lastOfShelf: boolean): number {
  if (row.type === "shelf_header") {
    return SHELF_HEADER_GAP;
  }
  if (row.type === "filter_chips") {
    return FILTER_CHIPS_GAP;
  }
  if (row.type === "quick_access") {
    return QUICK_ACCESS_GAP;
  }
  if (row.type === "empty_state") {
    return 0;
  }
  return lastOfShelf ? SHELF_GAP : cardGap(viewMode);
}

export interface RowMetrics {
  viewMode: BookmarkViewMode;
  /** Cards without the address and tags line. */
  compact: boolean;
  /** Width of one column, for the height of a gallery cover. */
  columnWidth: number;
}

function contentHeight(row: ShelfRow, metrics: RowMetrics): number {
  if (row.type === "shelf_header") {
    return SHELF_HEADER_HEIGHT;
  }
  if (row.type === "filter_chips") {
    return FILTER_CHIPS_HEIGHT;
  }
  if (row.type === "quick_access") {
    return QUICK_ACCESS_HEIGHT;
  }
  if (row.type === "shelf_more") {
    return MORE_ROW_HEIGHT;
  }
  if (row.type === "shelf_empty") {
    return EMPTY_SHELF_HEIGHT;
  }
  if (row.type === "empty_state") {
    return EMPTY_STATE_HEIGHT;
  }
  if (metrics.viewMode === "list") {
    return LIST_ROW_HEIGHT;
  }
  if (metrics.viewMode === "gallery") {
    return Math.round(metrics.columnWidth / COVER_RATIO) + GALLERY_BODY_HEIGHT;
  }
  return metrics.compact ? COMPACT_CARD_HEIGHT : GRID_CARD_HEIGHT;
}

/** The height the virtual list assumes for a row until the row is measured. */
export function estimateRowHeight(row: ShelfRow, metrics: RowMetrics, lastOfShelf: boolean, first: boolean): number {
  return contentHeight(row, metrics)
    + rowPaddingBottom(row, metrics.viewMode, lastOfShelf)
    + (first ? CONTENT_PADDING_TOP : 0);
}

export interface BandRect {
  top: number;
  height: number;
}

/**
 * Where a shelf's highlight sits. `start` is where the shelf's first row
 * starts and `end` where its last row ends; `trailing` is the space under the
 * last row, and `startsAtTop` says the first row carries the list's top padding.
 */
export function shelfBandRect(start: number, end: number, startsAtTop: boolean, trailing: number): BandRect {
  const top = start + (startsAtTop ? CONTENT_PADDING_TOP : 0) - BAND_OUTSET;
  const bottom = end - trailing + BAND_OUTSET;
  return { top, height: Math.max(0, bottom - top) };
}
