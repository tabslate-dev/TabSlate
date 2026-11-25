import * as React from "react";
import { contextMenuPrimitives, dropdownMenuPrimitives } from "@/components/dashboard/shared/menu-primitives";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { FaviconImage } from "@/components/ui/favicon-image";
import { useTranslation } from "@/hooks/use-translation";
import { formatListDate, listTimestamp } from "@/lib/bookmark-display";
import type { Bookmark } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { resolveAcceptLanguage } from "@/store/i18n-store";
import { cardStateClassName } from "./card-state";
import { CardStatus } from "./card-status";
import { HoverActions } from "./hover-actions";
import { InlineTags } from "./inline-tags";
import { SelectionBadge } from "./selection-badge";
import { useBookmarkCard } from "./use-bookmark-card";

const MAX_TAGS = 3;

interface ListCardProps {
  bookmark: Bookmark;
  isHighlighted: boolean;
}

/**
 * The list view: one 36px line per bookmark. The host and date columns hide by
 * the width of the `content` container (the scroll area), not of the window.
 */
export function ListCard({ bookmark, isHighlighted }: ListCardProps) {
  const { language } = useTranslation();
  const sortBy = useBookmarksStore((s) => s.sortBy);
  const card = useBookmarkCard(bookmark);
  const timestamp = listTimestamp(bookmark, sortBy);
  const date = React.useMemo(
    () => (timestamp > 0 ? formatListDate(timestamp, Date.now(), resolveAcceptLanguage(language)) : ""),
    [timestamp, language],
  );
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          data-bookmark-id={bookmark.id}
          data-selected={card.isSelected || undefined}
          className={cn(
            "group relative flex h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-[13px] transition-colors duration-[120ms] motion-reduce:transition-none hover:bg-foreground/5",
            cardStateClassName(
              { selected: card.isSelected, highlighted: isHighlighted, landed: card.landed, dragSource: card.dragSource },
              "row",
            ),
          )}
          onClick={card.handleCardClick}
          onMouseDown={card.handleMouseDown}
        >
          {card.selectable && (
            <SelectionBadge
              title={bookmark.title}
              checked={card.isSelected}
              visible={card.selectionActive}
              placement="leading"
              onClick={card.handleBadgeClick}
            />
          )}
          <div data-card-icon="" className="flex size-5 shrink-0 items-center justify-center rounded bg-muted">
            <FaviconImage src={bookmark.favicon} className="size-3.5" hasDarkIcon={bookmark.hasDarkIcon} />
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap text-[11.5px] text-muted-foreground">
            <h3 title={bookmark.title} className="min-w-0 truncate text-[13px] font-medium text-foreground">
              {bookmark.title}
            </h3>
            <InlineTags
              tags={card.tags}
              max={MAX_TAGS}
              pathByTagId={card.pathByTagId}
              selectedTagIds={card.selectedTagIds}
              onTagClick={card.handleTagClick}
            />
            <CardStatus bookmarkId={bookmark.id} notes={card.notes} isFavorite={bookmark.isFavorite} />
          </div>
          <span
            data-card-host=""
            title={bookmark.url}
            className="hidden w-[168px] shrink-0 truncate text-right text-xs text-muted-foreground @min-[720px]/content:block"
          >
            {card.host}
          </span>
          <span
            data-card-date=""
            className="hidden w-[60px] shrink-0 truncate text-right text-xs text-muted-foreground @min-[560px]/content:block"
          >
            {date}
          </span>
          {!card.selectionActive && (
            <HoverActions
              className="top-1/2 -translate-y-1/2"
              isFavorite={bookmark.isFavorite}
              copied={card.copied}
              menuOpen={card.menuOpen}
              onMenuOpenChange={card.setMenuOpen}
              onToggleFavorite={card.handleToggleFavorite}
              onCopyUrl={card.handleCopyUrl}
              menuItems={card.renderMenuItems(dropdownMenuPrimitives)}
            />
          )}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>{card.renderMenuItems(contextMenuPrimitives)}</ContextMenuContent>
    </ContextMenu>
  );
}
