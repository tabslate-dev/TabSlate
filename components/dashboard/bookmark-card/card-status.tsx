import { Heart } from "lucide-react";
import { BookmarkNotesPopover } from "@/components/dashboard/shared/bookmark-notes-popover";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";

interface CardStatusProps {
  bookmarkId: string;
  notes: string;
  isFavorite: boolean;
  className?: string;
}

/** The notes button and the favourite mark at the end of a card's meta line. */
export function CardStatus({ bookmarkId, notes, isFavorite, className }: CardStatusProps) {
  const { t } = useTranslation();
  const hasNotes = notes.trim() !== "";
  if (!hasNotes && !isFavorite) {
    return null;
  }
  return (
    <span className={cn("flex shrink-0 items-center gap-1", className)}>
      {hasNotes && (
        <BookmarkNotesPopover bookmarkId={bookmarkId} notes={notes} triggerClassName="size-5 text-muted-foreground" />
      )}
      {isFavorite && (
        <Heart role="img" aria-label={t("bookmarkCard_isFavorite")} className="size-3.5 fill-red-500 text-red-500" />
      )}
    </span>
  );
}
