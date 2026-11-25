import * as React from "react";
import { useDraggable } from "@dnd-kit/core";
import { BookmarkCard } from "@/components/dashboard/bookmark-card";
import { useSelectionOrders } from "@/components/dashboard/shared/selection-orders";
import type { BookmarkDragData } from "@/lib/drag-data";
import type { Bookmark } from "@/lib/types";
import type { BookmarkViewMode } from "@/lib/view-preferences";
import { useSelectionStore } from "@/store/selection-store";

interface DraggableBookmarkCardProps {
  bookmark: Bookmark;
  variant: BookmarkViewMode;
  compact: boolean;
  isHighlighted: boolean;
}

/**
 * A card that can be dragged to a collection or to the sidebar. Dragging a
 * selected card carries the whole selection, in view order, including
 * bookmarks outside the preview; dragging an unselected card carries only it.
 * The card stays in place and shows itself as carried (BookmarkCard reads
 * the drag feedback store).
 */
export const DraggableBookmarkCard = React.memo(function DraggableBookmarkCard({
  bookmark,
  variant,
  compact,
  isHighlighted,
}: DraggableBookmarkCardProps) {
  const orders = useSelectionOrders();
  const bookmarkId = bookmark.id;
  const getDragIds = React.useCallback((): readonly string[] => {
    const selectedIds = useSelectionStore.getState().selectedIds;
    if (!orders || !selectedIds.has(bookmarkId)) {
      return [bookmarkId];
    }
    return orders.current.viewOrder.filter((id) => selectedIds.has(id));
  }, [orders, bookmarkId]);
  const dragData = React.useMemo<BookmarkDragData>(() => ({
    type: "bookmark",
    bookmarkId,
    title: bookmark.title,
    url: bookmark.url,
    favicon: bookmark.favicon,
    getDragIds,
  }), [bookmarkId, bookmark.title, bookmark.url, bookmark.favicon, getDragIds]);
  const { setNodeRef, listeners, attributes } = useDraggable({
    id: `bookmark-${bookmarkId}`,
    data: dragData,
  });

  return (
    <div ref={setNodeRef} {...listeners} {...attributes} className="relative h-full min-w-0">
      <BookmarkCard bookmark={bookmark} variant={variant} compact={compact} isHighlighted={isHighlighted} />
    </div>
  );
});
