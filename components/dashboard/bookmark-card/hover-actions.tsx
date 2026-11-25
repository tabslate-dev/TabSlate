import type * as React from "react";
import { Check, Copy, Heart, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import { useDragFeedbackStore } from "@/store/drag-feedback-store";

interface HoverActionsProps {
  isFavorite: boolean;
  /** The link was copied a moment ago. */
  copied: boolean;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  onToggleFavorite: () => void;
  onCopyUrl: () => void;
  /** The ⋯ menu's items, rendered with the dropdown primitives. */
  menuItems: React.ReactNode;
  className?: string;
}

/**
 * Favourite, copy link and the ⋯ menu, floating over a card's top-right corner
 * so they never push the title. They show on hover, on keyboard focus inside
 * the card (the card is a `group`), and while the menu is open. Touch devices
 * have no hover, so the ⋯ button alone stays visible there. They are not
 * rendered while a drag is under way, so they never cover a card the pointer
 * passes over.
 */
export function HoverActions({
  isFavorite,
  copied,
  menuOpen,
  onMenuOpenChange,
  onToggleFavorite,
  onCopyUrl,
  menuItems,
  className,
}: HoverActionsProps) {
  const { t } = useTranslation();
  const dragging = useDragFeedbackStore((s) => s.dragging);
  if (dragging) {
    return null;
  }
  return (
    <div
      data-hover-actions=""
      data-no-drag=""
      onClick={(event) => event.stopPropagation()}
      className={cn(
        "absolute right-1.5 top-1.5 z-[2] flex items-center gap-px rounded-lg bg-card p-0.5 shadow-[0_0_0_1px_rgb(0_0_0/0.11),0_4px_14px_rgb(0_0_0/0.07)] transition-opacity duration-[120ms] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.17),0_6px_18px_rgb(0_0_0/0.5)]",
        !menuOpen && "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100",
        className,
      )}
    >
      {copied && (
        <div className="pointer-events-none absolute bottom-full right-0 mb-1 whitespace-nowrap rounded bg-green-500 px-1.5 py-0.5 text-xs font-medium text-white animate-in fade-in slide-in-from-bottom-2 duration-150">
          {t("bookmarkCard_copied")}
        </div>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="[@media(hover:none)]:hidden"
        aria-label={t(isFavorite ? "bookmarkCard_unfavorite" : "bookmarkCard_favorite")}
        aria-pressed={isFavorite}
        onClick={onToggleFavorite}
      >
        <Heart className={cn("size-3.5", isFavorite && "fill-red-500 text-red-500")} />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="[@media(hover:none)]:hidden"
        aria-label={t("bookmarkCard_copyLink")}
        onClick={onCopyUrl}
      >
        {copied ? <Check className="size-3.5 text-green-500" /> : <Copy className="size-3.5" />}
      </Button>
      <DropdownMenu open={menuOpen} onOpenChange={onMenuOpenChange}>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon-xs" aria-label={t("bookmarkCard_moreActions")}>
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">{menuItems}</DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
