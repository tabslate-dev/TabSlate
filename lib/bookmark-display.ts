import { bookmarkCreatedAtTime, bookmarkEditedAt } from "@/lib/bookmark-utils";
import type { Bookmark } from "@/lib/types";
import type { BookmarkSortBy } from "@/lib/view-preferences";

const TITLE_SEPARATORS = [" – ", " — ", ": ", " | ", " · "];
const DAY_MS = 86_400_000;
const RELATIVE_DAYS = 7;

/** The part of a title before its first separator: a short name for a quick-access tile. */
export function quickAccessName(title: string): string {
  let end = title.length;
  for (const separator of TITLE_SEPARATORS) {
    const index = title.indexOf(separator);
    if (index > 0 && index < end) {
      end = index;
    }
  }
  return title.slice(0, end).trim() || title.trim();
}

function startOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/**
 * "today" or "3 days ago" within a week of `now`, otherwise the month and day in `locale`,
 * plus the year when the date is not in the same calendar year as `now`.
 */
export function formatListDate(timestamp: number, now: number, locale: string): string {
  const days = Math.round((startOfDay(now) - startOfDay(timestamp)) / DAY_MS);
  if (days >= 0 && days < RELATIVE_DAYS) {
    return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-days, "day");
  }
  const date = new Date(timestamp);
  const showYear = date.getFullYear() !== new Date(now).getFullYear();
  return new Intl.DateTimeFormat(locale, {
    year: showYear ? "numeric" : undefined,
    month: "short",
    day: "numeric",
  }).format(date);
}

/** The time a list row shows: the edit time when the list is ordered by it, else the creation time. */
export function listTimestamp(bookmark: Bookmark, sortBy: BookmarkSortBy): number {
  if (sortBy === "updated-newest" || sortBy === "updated-oldest") {
    return bookmarkEditedAt(bookmark.updatedAt, bookmark.createdAt);
  }
  return bookmarkCreatedAtTime(bookmark.createdAt);
}
