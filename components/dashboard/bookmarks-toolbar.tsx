import { ArrowUpDown, Check, GalleryVerticalEnd, LayoutGrid, List, type LucideIcon } from "lucide-react";
import { useLocation } from "react-router-dom";
import { DisplayOptions } from "@/components/dashboard/display-options";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTranslation } from "@/hooks/use-translation";
import { isBookmarkListRoute } from "@/lib/route-titles";
import { cn } from "@/lib/utils";
import type { BookmarkViewMode } from "@/lib/view-preferences";
import { useBookmarksStore } from "@/store/bookmarks-store";

const SORT_OPTIONS = [
  { value: "date-newest", labelKey: "header_sortDateNewest", shortLabelKey: "header_sortShortAddedNewest" },
  { value: "date-oldest", labelKey: "header_sortDateOldest", shortLabelKey: "header_sortShortAddedOldest" },
  { value: "updated-newest", labelKey: "header_sortUpdatedNewest", shortLabelKey: "header_sortShortUpdatedNewest" },
  { value: "updated-oldest", labelKey: "header_sortUpdatedOldest", shortLabelKey: "header_sortShortUpdatedOldest" },
  { value: "alpha-az", labelKey: "header_sortAlphaAZ", shortLabelKey: "header_sortShortAlphaAZ" },
  { value: "alpha-za", labelKey: "header_sortAlphaZA", shortLabelKey: "header_sortShortAlphaZA" },
  { value: "site-az", labelKey: "header_sortSiteAZ", shortLabelKey: "header_sortShortSite" },
] as const;

const FILTER_OPTIONS = [
  { value: "all", labelKey: "toolbar_filterAll" },
  { value: "favorites", labelKey: "toolbar_filterFavorites" },
  { value: "with-tags", labelKey: "toolbar_filterWithTags" },
  { value: "without-tags", labelKey: "toolbar_filterWithoutTags" },
] as const;

interface ViewOption {
  value: BookmarkViewMode;
  labelKey: string;
  icon: LucideIcon;
}

const VIEW_OPTIONS: readonly ViewOption[] = [
  { value: "grid", labelKey: "toolbar_viewCards", icon: LayoutGrid },
  { value: "list", labelKey: "toolbar_viewList", icon: List },
  { value: "gallery", labelKey: "toolbar_viewGallery", icon: GalleryVerticalEnd },
];

/** The bar of a bookmark list: the type filter (library only), the order, the layout and the display options. */
export function BookmarksToolbar() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const viewMode = useBookmarksStore((s) => s.viewMode);
  const setViewMode = useBookmarksStore((s) => s.setViewMode);
  const sortBy = useBookmarksStore((s) => s.sortBy);
  const setSortBy = useBookmarksStore((s) => s.setSortBy);
  const filterType = useBookmarksStore((s) => s.filterType);
  const setFilterType = useBookmarksStore((s) => s.setFilterType);

  if (!isBookmarkListRoute(pathname)) {
    return null;
  }
  const isLibrary = pathname === "/";
  const currentSort = SORT_OPTIONS.find((option) => option.value === sortBy);

  return (
    <div data-bookmarks-toolbar="" className="flex h-10 shrink-0 items-center gap-2 border-b px-4">
      {isLibrary && (
        <div role="group" aria-label={t("header_filter")} className="flex min-w-0 items-center gap-0.5 overflow-hidden">
          {FILTER_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={filterType === option.value}
              onClick={() => setFilterType(option.value)}
              className={cn(
                "h-7 shrink-0 rounded-md px-2.5 text-[13px] transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                filterType === option.value
                  ? "bg-foreground/[0.07] font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(option.labelKey)}
            </button>
          ))}
        </div>
      )}

      <div className="ml-auto flex shrink-0 items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" title={t("header_sortBy")}>
              <ArrowUpDown className="size-4" />
              {t(currentSort?.shortLabelKey ?? "header_sortShortAddedNewest")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel className="text-xs text-muted-foreground">{t("header_sortBy")}</DropdownMenuLabel>
            {SORT_OPTIONS.map((option) => (
              <DropdownMenuItem
                key={option.value}
                onClick={() => setSortBy(option.value)}
                className="flex items-center justify-between"
              >
                {t(option.labelKey)}
                {sortBy === option.value && <Check className="size-4" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <div role="group" aria-label={t("header_viewModes")} className="flex items-center rounded-md bg-foreground/[0.05] p-0.5">
          {VIEW_OPTIONS.map(({ value, labelKey, icon: Icon }) => (
            <Button
              key={value}
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={t(labelKey)}
              title={t(labelKey)}
              aria-pressed={viewMode === value}
              className={cn("rounded-[5px] text-muted-foreground", viewMode === value && "bg-card text-foreground shadow-sm hover:bg-card")}
              onClick={() => setViewMode(value)}
            >
              <Icon className="size-4" />
            </Button>
          ))}
        </div>

        <DisplayOptions isLibrary={isLibrary} />
      </div>
    </div>
  );
}
