import * as React from "react";
import { GitBranch, PanelRight, Plus } from "lucide-react";
import { useLocation } from "react-router-dom";
import { SearchBox } from "@/components/dashboard/search-box";
import { LanguageSelector } from "@/components/language-selector";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useTranslation } from "@/hooks/use-translation";
import { openBookmarkDialog } from "@/lib/bookmark-dialog-events";
import { findSearchShortcut } from "@/lib/browser/commands";
import { isBookmarkListRoute, routeTitleKey } from "@/lib/route-titles";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useContentSummaryStore } from "@/store/content-summary-store";
import { resolveAcceptLanguage } from "@/store/i18n-store";
import { useSettingsStore } from "@/store/settings-store";
import { useTabsStore } from "@/store/tabs-store";
import { useWorkspaceStore } from "@/store/workspace-store";

const MINUTE_MS = 60_000;
const GITHUB_URL = "https://github.com/TabSlate-dev/TabSlate";

/** The current time, refreshed at the start of every minute. */
function useMinuteClock(): Date {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleNext = () => {
      timer = setTimeout(() => {
        setNow(new Date());
        scheduleNext();
      }, MINUTE_MS - (Date.now() % MINUTE_MS));
    };
    scheduleNext();
    return () => {
      if (timer !== null) {
        clearTimeout(timer);
      }
    };
  }, []);
  return now;
}

/** Hours and minutes; the full date is in the tooltip and the accessible name. Hidden in a narrow bar. */
function TopBarClock() {
  const { language } = useTranslation();
  const now = useMinuteClock();
  const locale = resolveAcceptLanguage(language);
  const time = React.useMemo(
    () => new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now),
    [locale, now],
  );
  const fullDate = React.useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: "full" }).format(now), [locale, now]);
  return (
    <time
      data-topbar-clock=""
      dateTime={now.toISOString()}
      title={fullDate}
      aria-label={`${fullDate} ${time}`}
      className="hidden px-1 text-[12.5px] tabular-nums text-muted-foreground @min-[760px]/topbar:block"
    >
      {time}
    </time>
  );
}

/** The bar above every route: where you are, the search box, and the page-wide controls. */
export function DashboardTopBar() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const selectedCollection = useBookmarksStore((s) => s.selectedCollection);
  const collections = useWorkspaceStore((s) => s.collections);
  const collectionName = React.useMemo(
    () => selectedCollection === "all"
      ? null
      : (collections.find((collection) => collection.id === selectedCollection)?.name ?? null),
    [collections, selectedCollection],
  );
  const visibleCount = useContentSummaryStore((s) => s.visibleCount);
  const tabsRailOpen = useSettingsStore((s) => s.tabsRailOpen);
  const setTabsRailOpen = useSettingsStore((s) => s.setTabsRailOpen);
  const loadTabs = useTabsStore((s) => s.loadTabs);
  const [shortcut, setShortcut] = React.useState("");

  // The search box lists open tabs, and no other part of most routes loads them.
  React.useEffect(() => {
    if (useTabsStore.getState().openTabs.length === 0) {
      void loadTabs(true);
    }
  }, [loadTabs]);

  React.useEffect(() => {
    chrome.commands.getAll((commands) => setShortcut(findSearchShortcut(commands)));
  }, []);

  const handleAdd = React.useCallback(() => openBookmarkDialog(), []);
  const handleToggleRail = React.useCallback(
    () => setTabsRailOpen(!tabsRailOpen),
    [setTabsRailOpen, tabsRailOpen],
  );

  const isLibrary = pathname === "/";
  const titleKey = routeTitleKey(pathname);
  const title = titleKey ? t(titleKey) : (collectionName ?? t("bookmarksContent_allBookmarks"));
  const count = isBookmarkListRoute(pathname) ? visibleCount : null;

  return (
    <header className="@container/topbar flex h-14 shrink-0 items-center gap-3 border-b px-4">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <SidebarTrigger />
        <h1 className="min-w-0 truncate text-[15px] font-semibold">{title}</h1>
        {count !== null && (
          <span
            data-topbar-count=""
            aria-label={t(
              count === 1 ? "bookmarksContent_bookmarkCount_one" : "bookmarksContent_bookmarkCount_other",
              [count.toString()],
            )}
            className="shrink-0 text-[13px] tabular-nums text-muted-foreground"
          >
            {count}
          </span>
        )}
      </div>

      <SearchBox
        collectionId={isLibrary && selectedCollection !== "all" ? selectedCollection : undefined}
        shortcut={shortcut}
        shortcutClassName="hidden @min-[760px]/topbar:inline-flex"
        className="min-w-0 flex-[0_1_440px]"
      />

      <div className="flex flex-1 items-center justify-end gap-1">
        <TopBarClock />
        <Button type="button" size="sm" aria-label={t("header_addBookmark")} onClick={handleAdd}>
          <Plus className="size-4" />
          <span className="hidden @min-[760px]/topbar:inline">{t("header_addBookmark")}</span>
        </Button>
        <ThemeToggle />
        <LanguageSelector />
        <Button variant="ghost" size="icon-sm" asChild>
          <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" aria-label={t("topBar_github")}>
            <GitBranch className="size-4" />
          </a>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="hidden lg:inline-flex"
          aria-label={t("topBar_toggleTabsRail")}
          aria-pressed={tabsRailOpen}
          onClick={handleToggleRail}
        >
          <PanelRight className="size-4" />
        </Button>
      </div>
    </header>
  );
}
