import * as React from "react";
import { useDraggable } from "@dnd-kit/core";
import { Check, ChevronDown, Globe, GripVertical, Loader2 } from "lucide-react";
import { CARD_SURFACE_CLASSES } from "@/components/dashboard/bookmark-card/card-state";
import { coverHost } from "@/components/dashboard/bookmark-cover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FaviconImage } from "@/components/ui/favicon-image";
import { useTranslation } from "@/hooks/use-translation";
import { getNormalizedUrlSet, normalizeUrl } from "@/lib/bookmark-utils";
import type { TabDragData } from "@/lib/drag-data";
import type { ExtensionMessage } from "@/lib/messages";
import { cn } from "@/lib/utils";
import { getActiveWorkspaceCollectionIds } from "@/lib/workspace-visibility";
import { useAdsStore } from "@/store/ads-store";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useSettingsStore } from "@/store/settings-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { TabsAdStrip } from "./tabs-panel/tabs-ad-strip";

export interface RailTab {
  id: number;
  title: string;
  url: string;
  favIconUrl: string;
  active: boolean;
  windowId: number;
}

interface RailWindow {
  id: number;
  focused: boolean;
  tabs: RailTab[];
}

interface RailTabRowProps {
  tab: RailTab;
  /** A visible bookmark of this workspace has the same address (strict rule). */
  saved: boolean;
  onFocus: (tab: RailTab) => void;
}

/**
 * One open tab: a two-line card, the title and the host below it (the title
 * alone when the address has no host), on the bookmark cards' surface so it
 * reads as something to drag. It switches to the tab on click and can be
 * dragged to a collection. A tab already saved as a bookmark shows a check,
 * which takes the place of the current-tab dot; the dot alone marks the
 * current tab.
 */
export const RailTabRow = React.memo(function RailTabRow({ tab, saved, onFocus }: RailTabRowProps) {
  const { t } = useTranslation();
  const dragData = React.useMemo<TabDragData>(() => ({
    type: "tab",
    tabId: tab.id,
    fromGroupId: -1,
    title: tab.title,
    url: tab.url,
    favIconUrl: tab.favIconUrl,
  }), [tab.id, tab.title, tab.url, tab.favIconUrl]);
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({
    id: `rail-tab-${tab.id}`,
    data: dragData,
  });
  const host = coverHost(tab.url);

  return (
    <button
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      type="button"
      data-drag-handle
      data-rail-tab={tab.id}
      title={host ? `${tab.title}\n${host}` : tab.title}
      onClick={() => onFocus(tab)}
      className={cn(
        "flex h-[46px] w-full shrink-0 cursor-grab touch-none items-center gap-2 rounded-md px-2.5 text-left transition-shadow duration-[120ms] active:cursor-grabbing motion-reduce:transition-none",
        CARD_SURFACE_CLASSES,
        isDragging && "opacity-40",
      )}
    >
      <FaviconImage src={tab.favIconUrl} className="size-4 shrink-0 rounded-sm" />
      <span className="min-w-0 flex-1">
        <span data-rail-tab-title="" className="block truncate text-[13px] leading-[18px]">{tab.title}</span>
        {host !== "" && (
          <span data-rail-tab-host="" className="block truncate text-[11.5px] leading-4 text-muted-foreground">{host}</span>
        )}
      </span>
      <span data-rail-tab-status="" className="flex shrink-0 items-center">
        {saved ? (
          <span role="img" aria-label={t("tabsRail_saved")} className="flex">
            <Check className="size-3.5 text-selection" aria-hidden="true" />
          </span>
        ) : (
          tab.active && <span role="img" aria-label={t("tabsRail_activeTab")} className="size-2 rounded-full bg-green-500" />
        )}
      </span>
    </button>
  );
});

function isUserUrl(url: string) {
  return (
    !!url &&
    !url.startsWith("chrome://") &&
    !url.startsWith("chrome-extension://") &&
    !url.startsWith("about:") &&
    !url.startsWith("edge://")
  );
}

function toRailTab(tab: chrome.tabs.Tab): RailTab[] {
  if (tab.id === undefined || !tab.url || !isUserUrl(tab.url)) {
    return [];
  }
  return [{
    id: tab.id,
    title: tab.title ?? tab.url,
    url: tab.url,
    favIconUrl: tab.favIconUrl ?? "",
    active: tab.active,
    windowId: tab.windowId,
  }];
}

async function loadWindows(): Promise<RailWindow[]> {
  return new Promise((resolve) => {
    chrome.windows.getAll({ populate: true }, (found) => {
      resolve((found ?? []).flatMap((browserWindow) => {
        if (browserWindow.id === undefined) {
          return [];
        }
        return [{
          id: browserWindow.id,
          focused: browserWindow.focused ?? false,
          tabs: (browserWindow.tabs ?? []).flatMap(toRailTab),
        }];
      }));
    });
  });
}

async function focusTab(tab: RailTab): Promise<void> {
  await new Promise<void>((resolve) =>
    chrome.windows.update(tab.windowId, { focused: true }, () =>
      chrome.tabs.update(tab.id, { active: true }, () => resolve())
    )
  );
}

function TabsRailPanel() {
  const { t } = useTranslation();
  const [windows, setWindows] = React.useState<RailWindow[]>([]);
  const [selectedWindowId, setSelectedWindowId] = React.useState<number | null>(null);
  const [loading, setLoading] = React.useState(true);
  const hasAds = useAdsStore((s) => s.sidebarAds.length > 0);
  const bookmarks = useBookmarksStore((s) => s.bookmarks);
  const collections = useWorkspaceStore((s) => s.collections);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);

  /** Addresses of the bookmarks a dropped tab would duplicate: the strict rule, active and visible bookmarks only. */
  const savedUrls = React.useMemo(() => {
    const visibleCollectionIds = getActiveWorkspaceCollectionIds(activeWorkspaceId, workspaces, collections);
    return getNormalizedUrlSet(
      [...bookmarks.values()].filter((bookmark) => bookmark.collectionId === "" || visibleCollectionIds.has(bookmark.collectionId)),
    );
  }, [bookmarks, collections, workspaces, activeWorkspaceId]);

  React.useEffect(() => {
    let mounted = true;
    const refresh = async () => {
      const found = await loadWindows();
      if (!mounted) {
        return;
      }
      setWindows(found);
      // Keep the chosen window while it exists; otherwise follow the focused one.
      setSelectedWindowId((previous) => {
        if (previous !== null && found.some((candidate) => candidate.id === previous)) {
          return previous;
        }
        return found.find((candidate) => candidate.focused)?.id ?? found[0]?.id ?? null;
      });
      setLoading(false);
    };
    void refresh();
    const handleMessage = (message: ExtensionMessage) => {
      if (message.type === "TABS_CHANGED") {
        void refresh();
      }
    };
    chrome.runtime.onMessage.addListener(handleMessage);
    return () => {
      mounted = false;
      chrome.runtime.onMessage.removeListener(handleMessage);
    };
  }, []);

  const handleFocus = React.useCallback((tab: RailTab) => {
    void focusTab(tab);
  }, []);

  const selectedIndex = windows.findIndex((candidate) => candidate.id === selectedWindowId);
  const tabs = selectedIndex === -1 ? [] : windows[selectedIndex].tabs;
  const windowLabel = (candidate: RailWindow, index: number) =>
    t(candidate.focused ? "tabsRail_thisWindow" : "tabsRail_window", [(index + 1).toString()]);

  return (
    <aside
      data-tabs-rail=""
      aria-label={t("tabsRail_title")}
      className="hidden w-[248px] shrink-0 flex-col overflow-hidden border-l lg:flex"
    >
      {hasAds && (
        <div className="shrink-0 border-b px-2 pb-2 pt-2.5">
          <div className="px-1 pb-1.5 text-[11px] font-medium text-muted-foreground">{t("tabsRail_ads")}</div>
          <TabsAdStrip vertical />
        </div>
      )}

      <header className="flex h-10 shrink-0 items-center gap-1.5 px-3">
        <h2 className="text-[13px] font-semibold">{t("tabsRail_title")}</h2>
        {!loading && <span className="text-xs tabular-nums text-muted-foreground">{tabs.length}</span>}
        {windows.length > 1 && selectedIndex !== -1 && (
          <DropdownMenu>
            <DropdownMenuTrigger className="ml-auto flex items-center gap-1 rounded-md text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
              {windowLabel(windows[selectedIndex], selectedIndex)}
              <ChevronDown className="size-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              {windows.map((candidate, index) => (
                <DropdownMenuItem
                  key={candidate.id}
                  onClick={() => setSelectedWindowId(candidate.id)}
                  className={cn(selectedWindowId === candidate.id && "bg-muted font-medium")}
                >
                  <Globe className="mr-2 size-3.5 text-muted-foreground" />
                  <span className="min-w-0 truncate">{windowLabel(candidate, index)}</span>
                  <span className="ml-auto text-xs text-muted-foreground">{candidate.tabs.length}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>

      <div className="flex flex-1 flex-col gap-1 overflow-y-auto px-2 pb-2 pt-0.5">
        {loading && (
          <div className="flex justify-center py-8">
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          </div>
        )}
        {!loading && tabs.length === 0 && (
          <p className="px-3 py-8 text-center text-xs text-muted-foreground">{t("tabsRail_empty")}</p>
        )}
        {!loading && tabs.map((tab) => (
          <RailTabRow key={tab.id} tab={tab} saved={savedUrls.has(normalizeUrl(tab.url))} onFocus={handleFocus} />
        ))}
      </div>

      <footer data-rail-hint="" className="flex shrink-0 items-center gap-2 border-t px-4 py-2.5 text-xs text-muted-foreground">
        <GripVertical className="size-3.5" aria-hidden="true" />
        {t("tabsRail_dragHint")}
      </footer>
    </aside>
  );
}

/** The open tabs of a window, beside the content. The top bar's switch hides it; below `lg` it never shows. */
export function TabsRail() {
  const open = useSettingsStore((s) => s.tabsRailOpen);
  if (!open) {
    return null;
  }
  return <TabsRailPanel />;
}
