import * as React from "react";
import { useDraggable } from "@dnd-kit/core";
import { BookmarkCard } from "@/components/dashboard/bookmark-card";
import type { BookmarkDragData } from "@/components/dashboard/tabs-dnd-provider";
import type { Bookmark } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { BookmarkViewMode } from "@/lib/view-preferences";

interface DraggableBookmarkCardProps {
  bookmark: Bookmark;
  variant: BookmarkViewMode;
  compact: boolean;
  isHighlighted: boolean;
}

/** A card of the library, draggable to a collection. While it is dragged, a dashed outline keeps its place. */
export const DraggableBookmarkCard = React.memo(function DraggableBookmarkCard({
  bookmark,
  variant,
  compact,
  isHighlighted,
}: DraggableBookmarkCardProps) {
  const dragData = React.useMemo<BookmarkDragData>(() => ({
    type: "bookmark",
    bookmarkId: bookmark.id,
    title: bookmark.title,
    url: bookmark.url,
    favicon: bookmark.favicon,
    imageUrl: bookmark.imageUrl ?? "",
    variant,
  }), [bookmark.id, bookmark.title, bookmark.url, bookmark.favicon, bookmark.imageUrl, variant]);
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({
    id: `bookmark-${bookmark.id}`,
    data: dragData,
  });

  return (
    <div ref={setNodeRef} {...listeners} {...attributes} className="relative h-full min-w-0">
      <div className={cn("h-full", isDragging && "pointer-events-none opacity-0")}>
        <BookmarkCard bookmark={bookmark} variant={variant} compact={compact} isHighlighted={isHighlighted} />
      </div>
      {isDragging && (
        <div
          className={cn(
            "absolute inset-0 border-2 border-dashed border-muted-foreground/25 bg-muted/10",
            variant === "gallery" ? "rounded-xl" : "rounded-[10px]",
          )}
        />
      )}
    </div>
  );
});
