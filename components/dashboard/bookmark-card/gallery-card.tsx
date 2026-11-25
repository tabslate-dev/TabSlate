import { BookmarkCover } from "@/components/dashboard/bookmark-cover";
import { contextMenuPrimitives, dropdownMenuPrimitives } from "@/components/dashboard/shared/menu-primitives";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import type { Bookmark } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CARD_SURFACE_CLASSES, cardStateClassName } from "./card-state";
import { CardStatus } from "./card-status";
import { HoverActions } from "./hover-actions";
import { InlineTags } from "./inline-tags";
import { SelectionBadge } from "./selection-badge";
import { useBookmarkCard } from "./use-bookmark-card";

const MAX_TAGS = 2;

interface GalleryCardProps {
  bookmark: Bookmark;
  isHighlighted: boolean;
}

/** The gallery view: the page's cover, a title of up to two lines, then tags (or the host when there are none). */
export function GalleryCard({ bookmark, isHighlighted }: GalleryCardProps) {
  const card = useBookmarkCard(bookmark);
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          data-bookmark-id={bookmark.id}
          data-selected={card.isSelected || undefined}
          className={cn(
            "group relative flex cursor-pointer flex-col rounded-xl transition-shadow duration-[120ms] motion-reduce:transition-none",
            CARD_SURFACE_CLASSES,
            cardStateClassName(
              { selected: card.isSelected, highlighted: isHighlighted, landed: card.landed, dragSource: card.dragSource },
              "card",
            ),
          )}
          onClick={card.handleCardClick}
          onMouseDown={card.handleMouseDown}
        >
          <div className="relative" data-bookmark-cover="">
            <BookmarkCover
              imageUrl={bookmark.imageUrl}
              url={bookmark.url}
              favicon={bookmark.favicon}
              hasDarkIcon={bookmark.hasDarkIcon}
            />
          </div>
          {card.selectable && (
            <SelectionBadge
              title={bookmark.title}
              checked={card.isSelected}
              visible={card.selectionActive}
              placement="corner"
              onClick={card.handleBadgeClick}
            />
          )}
          <div className="px-3 pb-2.5 pt-2.5">
            <h3 title={bookmark.title} className="line-clamp-2 min-h-9 break-words text-[13px] font-medium leading-[18px]">
              {bookmark.title}
            </h3>
            <div className="mt-0.5 flex h-5 items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11.5px] leading-4 text-muted-foreground">
              {card.tags.length > 0 ? (
                <InlineTags
                  tags={card.tags}
                  max={MAX_TAGS}
                  pathByTagId={card.pathByTagId}
                  selectedTagIds={card.selectedTagIds}
                  onTagClick={card.handleTagClick}
                />
              ) : (
                <span data-card-host="" title={bookmark.url} className="min-w-0 truncate">{card.host}</span>
              )}
              <CardStatus bookmarkId={bookmark.id} notes={card.notes} isFavorite={bookmark.isFavorite} className="ml-auto" />
            </div>
          </div>
          {!card.selectionActive && (
            <HoverActions
              className="right-2 top-2"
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
