import * as React from "react";
import type { Bookmark } from "@/lib/types";
import type { BookmarkViewMode } from "@/lib/view-preferences";
import { GalleryCard } from "./gallery-card";
import { GridCard } from "./grid-card";
import { ListCard } from "./list-card";

export { SelectionBadge } from "./selection-badge";

export interface BookmarkCardProps {
  bookmark: Bookmark;
  /** `grid` is the card, `list` the one-line row, `gallery` the card with a cover. */
  variant?: BookmarkViewMode;
  /** Cards only: one line without the address and tags. */
  compact?: boolean;
  isHighlighted?: boolean;
}

export const BookmarkCard = React.memo(function BookmarkCard({
  bookmark,
  variant = "grid",
  compact = false,
  isHighlighted = false,
}: BookmarkCardProps) {
  if (variant === "gallery") {
    return <GalleryCard bookmark={bookmark} isHighlighted={isHighlighted} />;
  }
  if (variant === "list") {
    return <ListCard bookmark={bookmark} isHighlighted={isHighlighted} />;
  }
  return <GridCard bookmark={bookmark} compact={compact} isHighlighted={isHighlighted} />;
});
