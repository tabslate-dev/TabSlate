import * as React from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Bookmark as BookmarkIcon } from "lucide-react";
import { BulkActionBar } from "@/components/dashboard/bulk-actions";
import { ActiveFilterChips } from "@/components/dashboard/shared/active-filter-chips";
import { SelectionOrdersProvider } from "@/components/dashboard/shared/selection-orders";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useElementWidth } from "@/hooks/use-element-width";
import { useHighlightDeepLink } from "@/hooks/use-highlight-deep-link";
import { useSelectionScope } from "@/hooks/use-selection-scope";
import { useTagTree } from "@/hooks/use-tag-tree";
import { useTranslation } from "@/hooks/use-translation";
import { useWorkspaceCollectionReset } from "@/hooks/use-workspace-collection-reset";
import { sortBookmarks } from "@/lib/bookmark-utils";
import {
  buildShelfRows,
  cardGap,
  columnsForWidth,
  contentPaddingX,
  findBookmarkRowIndex,
  groupBookmarksByShelf,
  NARROW_SCROLL_WIDTH,
  UNCATEGORIZED_SHELF_ID,
  type ShelfRange,
  type ShelfRow,
} from "@/lib/shelf-rows";
import { expandTagSelection } from "@/lib/tag-tree";
import type { Collection } from "@/lib/types";
import { cn } from "@/lib/utils";
import { activeStickyIndex, createRangeExtractor } from "@/lib/virtual-range";
import { getActiveWorkspaceCollectionIds, getActiveWorkspaceCollections } from "@/lib/workspace-visibility";
import { useAdsStore } from "@/store/ads-store";
import { bookmarksAsArray, useBookmarksStore } from "@/store/bookmarks-store";
import { useContentSummaryStore } from "@/store/content-summary-store";
import { useDragFeedbackStore } from "@/store/drag-feedback-store";
import { useSettingsStore } from "@/store/settings-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { DraggableBookmarkCard } from "./draggable-bookmark-card";
import { bandCollectionKey, DroppableBand } from "./droppable-band";
import { QuickAccess } from "./quick-access";
import {
  CONTENT_PADDING_BOTTOM,
  CONTENT_PADDING_TOP,
  estimateRowHeight,
  rowPaddingBottom,
  shelfBandRect,
  type BandRect,
  type RowMetrics,
} from "./row-metrics";
import { ShelfHeader } from "./shelf-header";
import { ShelfHighlight } from "./shelf-highlight";

const NO_SHELVES: ReadonlySet<string> = new Set<string>();
/** No row is pinned while no card is being dragged. */
const NO_PINNED_ROWS: readonly number[] = [];
/** The highlight reaches this far into the list's side padding. */
const BAND_SIDE_OUTSET = 10;
const STICKY_HEADER_Z_INDEX = 5;

/** A row's key in the virtual list. `variant` separates the views, whose rows have different heights. */
function rowKey(row: ShelfRow | undefined, index: number, variant: string): string | number {
  if (!row) {
    return index;
  }
  if (row.type === "shelf_header") {
    return `header:${row.collectionId}`;
  }
  if (row.type === "bookmarks_row") {
    return `cards:${variant}:${row.collectionId}:${row.rowIndex}`;
  }
  if (row.type === "shelf_more") {
    return `more:${variant}:${row.collectionId}`;
  }
  if (row.type === "shelf_empty") {
    return `empty:${row.collectionId}`;
  }
  return row.type;
}

/** The collection a row belongs to, or undefined for the rows above the shelves. */
function rowShelf(row: ShelfRow): string | undefined {
  if (row.type === "shelf_header" || row.type === "bookmarks_row" || row.type === "shelf_more" || row.type === "shelf_empty") {
    return row.collectionId;
  }
  return undefined;
}

/** The style of a row's wrapper: the list positions it, except the shelf header that sticks to the top. */
function rowStyle(
  start: number,
  sticky: boolean,
  first: boolean,
  paddingX: number,
  paddingBottom: number,
): React.CSSProperties {
  const padding: React.CSSProperties = {
    paddingLeft: paddingX,
    paddingRight: paddingX,
    paddingTop: first ? CONTENT_PADDING_TOP : 0,
    paddingBottom,
  };
  if (sticky) {
    return { ...padding, position: "sticky", top: first ? -CONTENT_PADDING_TOP : 0, zIndex: STICKY_HEADER_Z_INDEX };
  }
  return { ...padding, position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${start}px)` };
}

interface ShowAllButtonProps {
  collectionId: string;
  label: string;
  className: string;
  /** A dropped bookmark landed beyond the preview, behind this button. */
  flash: boolean;
  onShowAll: (collectionId: string) => void;
}

/** "N more" at the end of a card shelf, or "Show N more" under a list or gallery shelf. */
function ShowAllButton({ collectionId, label, className, flash, onShowAll }: ShowAllButtonProps) {
  return (
    <button
      type="button"
      data-shelf-more={collectionId}
      onClick={() => onShowAll(collectionId)}
      className={cn(
        "text-[13px] text-muted-foreground transition-colors duration-[120ms] motion-reduce:transition-none hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        flash && "text-selection",
        className,
      )}
    >
      {label}
    </button>
  );
}

export function BookmarksContent() {
  const { t } = useTranslation();

  const selectedCollection = useBookmarksStore((s) => s.selectedCollection);
  const setSelectedCollection = useBookmarksStore((s) => s.setSelectedCollection);
  const viewMode = useBookmarksStore((s) => s.viewMode);
  const selectedTags = useBookmarksStore((s) => s.selectedTags);
  const clearTags = useBookmarksStore((s) => s.clearTags);
  const filterType = useBookmarksStore((s) => s.filterType);
  const setFilterType = useBookmarksStore((s) => s.setFilterType);
  const sortBy = useBookmarksStore((s) => s.sortBy);
  const bookmarks = useBookmarksStore((s) => bookmarksAsArray(s.bookmarks));
  const searchQuery = useBookmarksStore((s) => s.searchQuery);
  const setSearchQuery = useBookmarksStore((s) => s.setSearchQuery);
  const getFilteredBookmarks = useBookmarksStore((s) => s.getFilteredBookmarks);
  const highlightedBookmarkId = useBookmarksStore((s) => s.highlightedBookmarkId);

  const collections = useWorkspaceStore((s) => s.collections);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);

  const display = useSettingsStore((s) => s.display);
  const collapsedCollectionIds = useSettingsStore((s) => s.collapsedCollectionIds);
  const toggleCollectionCollapsed = useSettingsStore((s) => s.toggleCollectionCollapsed);
  const pruneCollapsedCollections = useSettingsStore((s) => s.pruneCollapsedCollections);

  const dragSourceId = useDragFeedbackStore((s) => s.sourceId);
  const landedIds = useDragFeedbackStore((s) => s.landedIds);
  const landedCollectionId = useDragFeedbackStore((s) => s.landedCollectionId);

  const hasHomepageAds = useAdsStore((s) => s.homepageAds.length > 0);
  const ensureAdsFresh = useAdsStore((s) => s.ensureFresh);
  const setVisibleCount = useContentSummaryStore((s) => s.setVisibleCount);

  /** Shelves showing everything instead of their preview. Lasts until the page is reloaded. */
  const [expandedIds, setExpandedIds] = React.useState<ReadonlySet<string>>(NO_SHELVES);

  const scrollRef = React.useRef<HTMLDivElement>(null);
  const scrollWidth = useElementWidth(scrollRef);
  const paddingX = contentPaddingX(scrollWidth);
  const contentWidth = Math.max(0, scrollWidth - 2 * paddingX);
  const columns = columnsForWidth(viewMode, contentWidth);
  const gap = cardGap(viewMode);
  const compact = viewMode === "grid" && !display.showCardMeta;

  const workspaceCollectionIds = React.useMemo(
    () => getActiveWorkspaceCollectionIds(activeWorkspaceId, workspaces, collections),
    [activeWorkspaceId, workspaces, collections],
  );
  const activeCollections = React.useMemo(
    () => getActiveWorkspaceCollections(activeWorkspaceId, workspaces, collections),
    [activeWorkspaceId, workspaces, collections],
  );
  const collectionsById = React.useMemo(
    () => new Map<string, Collection>(activeCollections.map((collection) => [collection.id, collection])),
    [activeCollections],
  );

  const tree = useTagTree();
  const expandedTagIds = React.useMemo(() => expandTagSelection(tree, selectedTags), [tree, selectedTags]);
  const filteredBookmarks = React.useMemo(
    () => getFilteredBookmarks(workspaceCollectionIds, expandedTagIds),
    [bookmarks, selectedCollection, selectedTags, filterType, searchQuery, sortBy, workspaceCollectionIds, expandedTagIds],
  );
  const favorites = React.useMemo(
    () => sortBookmarks(
      bookmarks.filter((bookmark) =>
        bookmark.isFavorite && (bookmark.collectionId === "" || workspaceCollectionIds.has(bookmark.collectionId))),
      sortBy,
    ),
    [bookmarks, workspaceCollectionIds, sortBy],
  );

  useWorkspaceCollectionReset(selectedCollection, workspaceCollectionIds, setSelectedCollection);
  useHighlightDeepLink();

  const showsShelves = selectedCollection === "all";
  const filtering = selectedTags.length > 0 || filterType !== "all" || searchQuery.trim() !== "";
  const showFilterChips = selectedTags.some((tagId) => tree.tagsById.has(tagId));
  const showQuickAccess = showsShelves && !filtering && display.showQuickAccess
    && (favorites.length > 0 || hasHomepageAds);
  const uncategorizedName = t("bookmarksContent_uncategorized");

  const groups = React.useMemo(
    () => (showsShelves ? groupBookmarksByShelf(filteredBookmarks, activeCollections, uncategorizedName) : null),
    [showsShelves, filteredBookmarks, activeCollections, uncategorizedName],
  );
  const collapsedIds = React.useMemo(() => new Set(collapsedCollectionIds), [collapsedCollectionIds]);
  const model = React.useMemo(
    () => buildShelfRows({
      groups,
      bookmarks: filteredBookmarks,
      collectionId: selectedCollection,
      viewMode,
      columns,
      previewRows: display.previewRows,
      collapsedIds,
      expandedIds,
      filtering,
      showFilterChips,
      showQuickAccess,
    }),
    [
      groups,
      filteredBookmarks,
      selectedCollection,
      viewMode,
      columns,
      display.previewRows,
      collapsedIds,
      expandedIds,
      filtering,
      showFilterChips,
      showQuickAccess,
    ],
  );
  const { rows, viewOrder, onScreenOrder } = model;
  useSelectionScope(viewOrder);

  const lastRowIndexes = React.useMemo(() => {
    const indexes = new Set<number>();
    for (const range of model.ranges.values()) {
      indexes.add(range.last);
    }
    return indexes;
  }, [model.ranges]);
  /** Shelf ranges by the collection a drop on them resolves to. */
  const rangesByKey = React.useMemo(() => {
    const byKey = new Map<string, ShelfRange>();
    for (const [collectionId, range] of model.ranges) {
      byKey.set(bandCollectionKey(collectionId), range);
    }
    return byKey;
  }, [model.ranges]);

  const metrics = React.useMemo<RowMetrics>(
    () => ({
      viewMode,
      compact,
      columnWidth: (contentWidth - gap * (columns - 1)) / columns,
    }),
    [viewMode, compact, contentWidth, gap, columns],
  );
  const variantKey = `${viewMode}:${compact ? "compact" : "full"}`;
  const getItemKey = React.useCallback(
    (index: number) => rowKey(rows[index], index, variantKey),
    [rows, variantKey],
  );
  // The dragged card stays mounted however far the list scrolls: dnd-kit needs its node until the drop.
  const pinnedRows = React.useMemo(() => {
    const index = dragSourceId === null ? -1 : findBookmarkRowIndex(rows, dragSourceId);
    return index === -1 ? NO_PINNED_ROWS : [index];
  }, [dragSourceId, rows]);
  // A new extractor whenever the headers move or the pinned row changes, so the list recomputes which rows it renders.
  const rangeExtractor = React.useMemo(
    () => createRangeExtractor(() => model.headerIndexes, () => pinnedRows),
    [model.headerIndexes, pinnedRows],
  );
  // A drop that lands where it cannot be seen (a collapsed shelf, beyond a preview) flashes that shelf's count.
  const flashShelfId = React.useMemo(() => {
    if (landedCollectionId === null) {
      return null;
    }
    const onScreen = new Set(onScreenOrder);
    return [...landedIds].some((id) => !onScreen.has(id)) ? landedCollectionId : null;
  }, [landedIds, landedCollectionId, onScreenOrder]);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => {
      const row = rows[index];
      return row ? estimateRowHeight(row, metrics, lastRowIndexes.has(index), index === 0) : 0;
    },
    getItemKey,
    rangeExtractor,
    paddingEnd: CONTENT_PADDING_BOTTOM,
    overscan: 5,
  });

  React.useEffect(() => {
    ensureAdsFresh();
  }, [ensureAdsFresh]);

  React.useEffect(() => {
    setVisibleCount(filteredBookmarks.length);
  }, [filteredBookmarks.length, setVisibleCount]);
  React.useEffect(() => () => setVisibleCount(null), [setVisibleCount]);

  React.useEffect(() => {
    const known = new Set(collections.map((collection) => collection.id));
    known.add(UNCATEGORIZED_SHELF_ID);
    pruneCollapsedCollections(known);
  }, [collections, pruneCollapsedCollections]);

  // A highlighted bookmark that has no card is in a collapsed shelf or beyond a preview: open that shelf.
  React.useEffect(() => {
    if (!highlightedBookmarkId) {
      return;
    }
    const rowIndex = findBookmarkRowIndex(rows, highlightedBookmarkId);
    if (rowIndex !== -1) {
      virtualizer.scrollToIndex(rowIndex, { align: "center" });
      return;
    }
    const bookmark = filteredBookmarks.find((candidate) => candidate.id === highlightedBookmarkId);
    if (!bookmark || !groups) {
      return;
    }
    const shelfId = groups.some((group) => group.collectionId === bookmark.collectionId)
      ? bookmark.collectionId
      : UNCATEGORIZED_SHELF_ID;
    if (collapsedIds.has(shelfId)) {
      toggleCollectionCollapsed(shelfId);
    }
    setExpandedIds((current) => (current.has(shelfId) ? current : new Set(current).add(shelfId)));
  }, [highlightedBookmarkId, rows, virtualizer, filteredBookmarks, groups, collapsedIds, toggleCollectionCollapsed]);

  const handleShowAll = React.useCallback((collectionId: string) => {
    setExpandedIds((current) => new Set(current).add(collectionId));
  }, []);
  const handleShowLess = React.useCallback((collectionId: string) => {
    setExpandedIds((current) => {
      const next = new Set(current);
      next.delete(collectionId);
      return next;
    });
    // The header sticks while its shelf scrolls under it; bring the shortened shelf back into view.
    const headerIndex = model.ranges.get(collectionId)?.first;
    if (headerIndex === undefined) {
      return;
    }
    const start = virtualizer.measurementsCache[headerIndex]?.start;
    if (start !== undefined && (virtualizer.scrollOffset ?? 0) > start) {
      virtualizer.scrollToIndex(headerIndex, { align: "start" });
    }
  }, [model.ranges, virtualizer]);
  const handleClearFilters = React.useCallback(() => {
    setFilterType("all");
    clearTags();
    setSearchQuery("");
  }, [setFilterType, clearTags, setSearchQuery]);

  const getBandRect = React.useCallback((collectionKey: string): BandRect | null => {
    const range = rangesByKey.get(collectionKey);
    if (!range) {
      return null;
    }
    const first = virtualizer.measurementsCache[range.first];
    const last = virtualizer.measurementsCache[range.last];
    const lastRow = rows[range.last];
    if (!first || !last || !lastRow) {
      return null;
    }
    return shelfBandRect(first.start, last.end, range.first === 0, rowPaddingBottom(lastRow, viewMode, true));
  }, [rangesByKey, virtualizer, rows, viewMode]);

  const renderRow = (row: ShelfRow) => {
    if (row.type === "filter_chips") {
      return <ActiveFilterChips />;
    }
    if (row.type === "quick_access") {
      return <QuickAccess favorites={favorites} width={contentWidth} narrow={scrollWidth < NARROW_SCROLL_WIDTH} />;
    }
    if (row.type === "shelf_header") {
      return (
        <ShelfHeader
          row={row}
          collection={collectionsById.get(row.collectionId)}
          countFlash={row.collectionId === flashShelfId}
          onToggleCollapsed={toggleCollectionCollapsed}
          onShowLess={handleShowLess}
        />
      );
    }
    if (row.type === "bookmarks_row") {
      return (
        <DroppableBand
          collectionId={row.collectionId}
          suffix={`row-${row.rowIndex}`}
          className={viewMode === "list" ? undefined : "grid"}
          style={viewMode === "list" ? undefined : { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap }}
        >
          {row.bookmarks.map((bookmark) => (
            <DraggableBookmarkCard
              key={bookmark.id}
              bookmark={bookmark}
              variant={viewMode}
              compact={compact}
              isHighlighted={bookmark.id === highlightedBookmarkId}
            />
          ))}
          {row.moreCount > 0 && (
            <ShowAllButton
              collectionId={row.collectionId}
              label={t("shelf_more", [row.moreCount.toString()])}
              className={cn(
                "flex items-center justify-center rounded-[10px] border border-dashed border-foreground/15 hover:border-foreground/30",
                compact ? "h-12" : "h-20",
              )}
              flash={row.collectionId === flashShelfId}
              onShowAll={handleShowAll}
            />
          )}
        </DroppableBand>
      );
    }
    if (row.type === "shelf_more") {
      return (
        <DroppableBand collectionId={row.collectionId} suffix="more">
          <ShowAllButton
            collectionId={row.collectionId}
            label={t("shelf_showRest", [row.moreCount.toString()])}
            className="h-8 rounded-md px-2 hover:bg-foreground/5"
            flash={row.collectionId === flashShelfId}
            onShowAll={handleShowAll}
          />
        </DroppableBand>
      );
    }
    if (row.type === "shelf_empty") {
      return (
        <DroppableBand
          collectionId={row.collectionId}
          suffix="dropzone"
          className="flex h-11 items-center justify-center rounded-[10px] border border-dashed border-foreground/15 text-xs text-muted-foreground"
        >
          {t("bookmarksContent_emptyCollectionDropHint")}
        </DroppableBand>
      );
    }
    return (
      <DroppableBand collectionId={selectedCollection} suffix="empty-state">
        <EmptyState
          icon={BookmarkIcon}
          title={t("bookmarksContent_emptyTitle")}
          description={t("bookmarksContent_emptyDesc")}
          action={
            filtering ? (
              <Button variant="outline" size="sm" onClick={handleClearFilters}>
                {t("bookmarksContent_clearFilters")}
              </Button>
            ) : undefined
          }
        />
      </DroppableBand>
    );
  };

  const virtualItems = virtualizer.getVirtualItems();
  // Read after getVirtualItems(), which computes the range.
  const stickyIndex = activeStickyIndex(model.headerIndexes, virtualizer.range?.startIndex ?? 0);

  return (
    <SelectionOrdersProvider viewOrder={viewOrder} onScreenOrder={onScreenOrder}>
      <div ref={scrollRef} data-content-scroll="" className="@container/content relative w-full flex-1 overflow-auto">
        <div style={{ height: virtualizer.getTotalSize(), width: "100%", position: "relative" }}>
          <ShelfHighlight getRect={getBandRect} insetX={Math.max(0, paddingX - BAND_SIDE_OUTSET)} />
          {virtualItems.map((item) => {
            const row = rows[item.index];
            if (!row) {
              return null;
            }
            const sticky = item.index === stickyIndex;
            return (
              <div
                key={item.key}
                ref={virtualizer.measureElement}
                data-index={item.index}
                data-row-type={row.type}
                data-shelf={rowShelf(row)}
                className={sticky ? "bg-canvas" : undefined}
                style={rowStyle(
                  item.start,
                  sticky,
                  item.index === 0,
                  paddingX,
                  rowPaddingBottom(row, viewMode, lastRowIndexes.has(item.index)),
                )}
              >
                {renderRow(row)}
              </div>
            );
          })}
        </div>
        <BulkActionBar />
      </div>
    </SelectionOrdersProvider>
  );
}
