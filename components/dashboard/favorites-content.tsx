import * as React from "react";
import { Heart } from "lucide-react";
import { BulkActionBar } from "@/components/dashboard/bulk-actions";
import { DraggableBookmarkCard } from "@/components/dashboard/content/draggable-bookmark-card";
import { CONTENT_PADDING_BOTTOM, CONTENT_PADDING_TOP } from "@/components/dashboard/content/row-metrics";
import { ActiveFilterChips } from "@/components/dashboard/shared/active-filter-chips";
import { SelectionOrdersProvider } from "@/components/dashboard/shared/selection-orders";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useElementWidth } from "@/hooks/use-element-width";
import { useSelectionScope } from "@/hooks/use-selection-scope";
import { useTagTree } from "@/hooks/use-tag-tree";
import { useTranslation } from "@/hooks/use-translation";
import { sortBookmarks } from "@/lib/bookmark-utils";
import { cardGap, columnsForWidth, contentPaddingX } from "@/lib/shelf-rows";
import { expandTagSelection } from "@/lib/tag-tree";
import { getActiveWorkspaceCollectionIds } from "@/lib/workspace-visibility";
import { bookmarksAsArray, useBookmarksStore } from "@/store/bookmarks-store";
import { useContentSummaryStore } from "@/store/content-summary-store";
import { useSettingsStore } from "@/store/settings-store";
import { useWorkspaceStore } from "@/store/workspace-store";

export function FavoritesContent() {
  const { t } = useTranslation();
  const bookmarks = useBookmarksStore(s => bookmarksAsArray(s.bookmarks));
  const viewMode = useBookmarksStore(s => s.viewMode);
  const sortBy = useBookmarksStore(s => s.sortBy);
  const selectedTags = useBookmarksStore(s => s.selectedTags);
  const clearTags = useBookmarksStore(s => s.clearTags);

  const collections = useWorkspaceStore(s => s.collections);
  const workspaces = useWorkspaceStore(s => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore(s => s.activeWorkspaceId);

  const showCardMeta = useSettingsStore(s => s.display.showCardMeta);
  const setVisibleCount = useContentSummaryStore(s => s.setVisibleCount);

  const scrollRef = React.useRef<HTMLDivElement>(null);
  const scrollWidth = useElementWidth(scrollRef);
  const paddingX = contentPaddingX(scrollWidth);
  const columns = columnsForWidth(viewMode, Math.max(0, scrollWidth - 2 * paddingX));
  const compact = viewMode === "grid" && !showCardMeta;

  const workspaceCollectionIds = React.useMemo(
    () => getActiveWorkspaceCollectionIds(activeWorkspaceId, workspaces, collections),
    [activeWorkspaceId, workspaces, collections]
  );

  const allFavorites = React.useMemo(
    () => bookmarks.filter(
      b => b.isFavorite && (b.collectionId === "" || workspaceCollectionIds.has(b.collectionId))
    ),
    [bookmarks, workspaceCollectionIds]
  );

  const tree = useTagTree();
  const expandedTagIds = React.useMemo(
    () => expandTagSelection(tree, selectedTags),
    [tree, selectedTags]
  );

  const favoriteBookmarks = React.useMemo(
    () => sortBookmarks(
      selectedTags.length === 0
        ? allFavorites
        : allFavorites.filter(b => b.tags.some(tag => expandedTagIds.has(tag))),
      sortBy,
    ),
    [allFavorites, selectedTags, expandedTagIds, sortBy]
  );

  const viewOrder = React.useMemo(() => favoriteBookmarks.map((bookmark) => bookmark.id), [favoriteBookmarks]);
  useSelectionScope(viewOrder);

  React.useEffect(() => {
    setVisibleCount(favoriteBookmarks.length);
  }, [favoriteBookmarks.length, setVisibleCount]);
  React.useEffect(() => () => setVisibleCount(null), [setVisibleCount]);

  return (
    <SelectionOrdersProvider viewOrder={viewOrder} onScreenOrder={viewOrder}>
      <div ref={scrollRef} data-content-scroll="" className="@container/content relative w-full flex-1 overflow-auto">
        <div
          className="space-y-3"
          style={{
            paddingTop: CONTENT_PADDING_TOP,
            paddingBottom: CONTENT_PADDING_BOTTOM,
            paddingLeft: paddingX,
            paddingRight: paddingX,
          }}
        >
          <ActiveFilterChips />

          {favoriteBookmarks.length > 0 && (
            <div
              data-favorites-grid=""
              className={viewMode === "list" ? undefined : "grid"}
              style={
                viewMode === "list"
                  ? undefined
                  : { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: cardGap(viewMode) }
              }
            >
              {favoriteBookmarks.map((bookmark) => (
                <DraggableBookmarkCard
                  key={bookmark.id}
                  bookmark={bookmark}
                  variant={viewMode}
                  compact={compact}
                  isHighlighted={false}
                />
              ))}
            </div>
          )}

          {favoriteBookmarks.length === 0 && allFavorites.length > 0 && (
            <EmptyState
              icon={Heart}
              title={t("favoritesContent_noMatchTitle")}
              description={t("favoritesContent_noMatchDesc")}
              action={
                <Button variant="outline" size="sm" onClick={() => clearTags()}>
                  {t("favoritesContent_clearTagFilter")}
                </Button>
              }
            />
          )}

          {allFavorites.length === 0 && (
            <EmptyState
              icon={Heart}
              title={t("favoritesContent_emptyTitle")}
              description={t("favoritesContent_emptyDesc")}
            />
          )}
        </div>
        <BulkActionBar />
      </div>
    </SelectionOrdersProvider>
  );
}
