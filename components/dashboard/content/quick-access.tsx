import * as React from "react";
import { ExternalLink, HeartOff, Pencil } from "lucide-react";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { FaviconImage } from "@/components/ui/favicon-image";
import { useTranslation } from "@/hooks/use-translation";
import { openBookmarkDialog } from "@/lib/bookmark-dialog-events";
import { quickAccessName } from "@/lib/bookmark-display";
import { openInNewTab, smartOpenUrl } from "@/lib/chrome/tabs";
import type { Bookmark } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { quickAccessCapacity } from "./row-metrics";
import { SponsoredCard, useSponsoredAd } from "./sponsored-card";

interface QuickAccessTileProps {
  bookmark: Bookmark;
}

function QuickAccessTile({ bookmark }: QuickAccessTileProps) {
  const { t } = useTranslation();
  const toggleFavorite = useBookmarksStore((s) => s.toggleFavorite);
  const handleOpen = React.useCallback(() => {
    void smartOpenUrl(bookmark.url);
  }, [bookmark.url]);
  const handleOpenNewTab = React.useCallback(() => {
    void openInNewTab(bookmark.url);
  }, [bookmark.url]);
  const handleEdit = React.useCallback(() => openBookmarkDialog({ bookmarkId: bookmark.id }), [bookmark.id]);
  const handleRemove = React.useCallback(() => toggleFavorite(bookmark.id), [toggleFavorite, bookmark.id]);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          data-quick-access-id={bookmark.id}
          title={bookmark.title}
          onClick={handleOpen}
          className="flex w-[76px] shrink-0 flex-col items-center gap-1.5 rounded-[10px] p-1.5 hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex size-10 items-center justify-center rounded-[10px] bg-card shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_1px_2px_rgb(0_0_0/0.04)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.07)]">
            <FaviconImage src={bookmark.favicon} className="size-5" hasDarkIcon={bookmark.hasDarkIcon} />
          </span>
          <span className="w-full truncate text-center text-[11.5px] leading-4 text-muted-foreground">
            {quickAccessName(bookmark.title)}
          </span>
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onSelect={handleOpen}>
          <ExternalLink className="size-4" />
          {t("bookmarkCard_openSmart")}
        </ContextMenuItem>
        <ContextMenuItem onSelect={handleOpenNewTab}>
          <ExternalLink className="size-4" />
          {t("bookmarkCard_openNewTab")}
        </ContextMenuItem>
        <ContextMenuItem onSelect={handleEdit}>
          <Pencil className="size-4" />
          {t("bookmarkCard_edit")}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={handleRemove}>
          <HeartOff className="size-4" />
          {t("quickAccess_removeFavorite")}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

interface QuickAccessProps {
  /** The workspace's favourites in the current order; the row shows as many as fit. */
  favorites: readonly Bookmark[];
  /** The row's width in px: the scroll area without its padding. */
  width: number;
  /** The scroll area is under 760px wide: the sponsored card wraps below the tiles. */
  narrow: boolean;
}

/** Shortcuts to the favourites, with one sponsored card at the end. Renders nothing when it has neither. */
export const QuickAccess = React.memo(function QuickAccess({ favorites, width, narrow }: QuickAccessProps) {
  const { t } = useTranslation();
  const ad = useSponsoredAd();
  const tiles = React.useMemo(
    () => favorites.slice(0, quickAccessCapacity(width, ad !== null && !narrow)),
    [favorites, width, ad, narrow],
  );
  if (tiles.length === 0 && !ad) {
    return null;
  }
  return (
    <div
      role="group"
      aria-label={t("quickAccess_label")}
      data-quick-access=""
      className={cn("flex", narrow ? "flex-col gap-2" : "items-center gap-3")}
    >
      {tiles.length > 0 && (
        <div className="flex min-w-0 flex-1 gap-0.5 overflow-hidden">
          {tiles.map((bookmark) => (
            <QuickAccessTile key={bookmark.id} bookmark={bookmark} />
          ))}
        </div>
      )}
      {ad && <SponsoredCard ad={ad} className={narrow ? "w-full" : undefined} />}
    </div>
  );
});
