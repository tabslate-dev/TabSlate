import { contextMenuPrimitives, dropdownMenuPrimitives } from "@/components/dashboard/shared/menu-primitives";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { FaviconImage } from "@/components/ui/favicon-image";
import type { Bookmark } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CARD_SURFACE_CLASSES, cardStateClassName } from "./card-state";
import { CardStatus } from "./card-status";
import { HoverActions } from "./hover-actions";
import { InlineTags } from "./inline-tags";
import { SelectionBadge } from "./selection-badge";
import { useBookmarkCard } from "./use-bookmark-card";

const MAX_TAGS = 2;

interface GridCardProps {
  bookmark: Bookmark;
  /** One line: the icon and the title, without the address and tags. */
  compact: boolean;
  isHighlighted: boolean;
}

/** The card view: icon, a title of up to two lines, then host, tags and status on one line. */
export function GridCard({ bookmark, compact, isHighlighted }: GridCardProps) {
  const card = useBookmarkCard(bookmark);
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          data-bookmark-id={bookmark.id}
          data-selected={card.isSelected || undefined}
          className={cn(
            "group relative flex cursor-pointer items-center gap-2.5 rounded-[10px] px-3 transition-shadow duration-[120ms] motion-reduce:transition-none",
            compact ? "h-12" : "h-20",
            CARD_SURFACE_CLASSES,
            cardStateClassName(
              { selected: card.isSelected, highlighted: isHighlighted, landed: card.landed, dragSource: card.dragSource },
              "card",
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
              placement="corner"
              onClick={card.handleBadgeClick}
            />
          )}
          <div
            data-card-icon=""
            className={cn(
              "flex shrink-0 items-center justify-center bg-muted",
              compact ? "size-6 rounded-md" : "size-8 rounded-lg",
            )}
          >
            <FaviconImage src={bookmark.favicon} className={compact ? "size-4" : "size-5"} hasDarkIcon={bookmark.hasDarkIcon} />
          </div>
          <div className="min-w-0 flex-1">
            <h3
              title={bookmark.title}
              className={cn("text-[13px] font-medium leading-[18px]", compact ? "truncate" : "line-clamp-2 break-words")}
            >
              {bookmark.title}
            </h3>
            {!compact && (
              <div className="mt-0.5 flex h-5 items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11.5px] leading-4 text-muted-foreground">
                <span data-card-host="" title={bookmark.url} className="min-w-0 truncate">{card.host}</span>
                <InlineTags
                  tags={card.tags}
                  max={MAX_TAGS}
                  pathByTagId={card.pathByTagId}
                  selectedTagIds={card.selectedTagIds}
                  onTagClick={card.handleTagClick}
                />
                <CardStatus bookmarkId={bookmark.id} notes={card.notes} isFavorite={bookmark.isFavorite} className="ml-auto" />
              </div>
            )}
          </div>
          {!card.selectionActive && (
            <HoverActions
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
