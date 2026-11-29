import * as React from "react";
import { cn } from "@/lib/utils";
import { openInNewTab } from "@/lib/chrome/tabs";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import {
  useGroupsStore,
  type GroupPurgeResult,
  type SavedGroup,
  type GroupTab,
} from "@/store/groups-store";
import { TAB_GROUP_COLORS } from "@/lib/chrome/tab-groups";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FaviconImage } from "@/components/ui/favicon-image";
import { TagList } from "@/components/ui/tag-list";
import { useTagTree } from "@/hooks/use-tag-tree";
import { displayTagPath } from "@/lib/tag-tree";
import type { Tag } from "@/lib/types";

const EMPTY_TAGS: Tag[] = [];
const EMPTY_PATH_MAP: ReadonlyMap<string, string> = new Map();
import { EmptyState } from "@/components/ui/empty-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Bookmark,
  BookOpen,
  Code,
  Folder,
  Globe,
  Heart,
  Inbox,
  MoreHorizontal,
  Palette,
  RotateCcw,
  Sparkles,
  Star,
  Trash2,
  Wrench,
  XCircle,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  Check,
  Layers,
  AlertCircle,
} from "lucide-react";
import type { Bookmark as BookmarkType, Collection } from "@/lib/types";
import { usePlanStore } from "@/store/plan-store";
import { useTranslation } from "@/hooks/use-translation";
import {
  getActiveWorkspaceCollections,
  getCollectionsUnderActiveWorkspace,
  isActiveWorkspace,
  purgeTargetsRemainVisible,
  type PurgeTargets,
} from "@/lib/workspace-visibility";
import { compareBookmarksTrashedFirst } from "@/lib/bookmark-utils";
import { resolveRestoreCollectionId } from "@/lib/restore-target";

export interface GroupPurgeUiOutcome {
  shouldClose: boolean;
  messageKey: string | null;
}

interface ExecuteGroupPurgeActionInput {
  operation: () => Promise<GroupPurgeResult>;
  setPending: (pending: boolean) => void;
  onCompleted: () => void;
}

function getGroupPurgeMessageKey(result: GroupPurgeResult): string {
  if (result.reason === "offline") {
    return "trashContent_groupPurgeOffline";
  }
  if (result.reason === "pending") {
    return "trashContent_groupPurgePending";
  }
  return "trashContent_groupPurgeFailed";
}

export async function executeGroupPurgeAction({
  operation,
  setPending,
  onCompleted,
}: ExecuteGroupPurgeActionInput): Promise<GroupPurgeUiOutcome> {
  setPending(true);
  try {
    const result = await operation();
    if (result.status !== "completed") {
      return { shouldClose: false, messageKey: getGroupPurgeMessageKey(result) };
    }
    onCompleted();
    return { shouldClose: true, messageKey: null };
  } catch {
    return { shouldClose: false, messageKey: "trashContent_groupPurgeFailed" };
  } finally {
    setPending(false);
  }
}

// ---------------------------------------------------------------------------
// Icon map (mirrors sidebar)
// ---------------------------------------------------------------------------
const ICON_MAP: Record<string, React.ElementType> = {
  folder: Folder,
  bookmark: Bookmark,
  code: Code,
  palette: Palette,
  wrench: Wrench,
  "book-open": BookOpen,
  sparkles: Sparkles,
  star: Star,
  heart: Heart,
  globe: Globe,
  inbox: Inbox,
};

function CollectionIcon({ icon, className }: { icon: string; className?: string }) {
  const Icon = ICON_MAP[icon] ?? Folder;
  return <Icon className={className ?? "size-4"} />;
}

function TrashedCollectionCard({
  collection,
  bookmarks,
  selected,
  onSelect,
  selectedBmIds,
  onToggleBm,
  onPermanentlyDelete,
  onPermanentlyDeleteBookmark,
}: {
  collection: Collection;
  bookmarks: BookmarkType[];
  selected?: boolean;
  onSelect?: (checked: boolean) => void;
  selectedBmIds?: Set<string>;
  onToggleBm?: (id: string) => void;
  onPermanentlyDelete: () => void;
  onPermanentlyDeleteBookmark: (bookmark: BookmarkType) => void;
}) {
  const { t } = useTranslation();
  const restoreCollection = useWorkspaceStore(s => s.restoreCollection);
  const [expanded, setExpanded] = React.useState(false);
  const [targetUnavailable, setTargetUnavailable] = React.useState(false);

  return (
    <div className="flex flex-col rounded-lg border bg-card overflow-hidden">
      {targetUnavailable && (
        <Alert variant="destructive" className="m-3 mb-0">
          <AlertCircle />
          <AlertDescription>{t("workspaceVisibility_targetUnavailable")}</AlertDescription>
        </Alert>
      )}
      <div
        className="flex items-center gap-4 p-4 hover:bg-accent/50 transition-colors opacity-75 hover:opacity-100 cursor-pointer"
        onClick={() => setExpanded(!expanded)}
      >
        {onSelect && (
          <div
            className={cn(
              "flex size-4 shrink-0 items-center justify-center rounded-sm border border-primary transition-all cursor-pointer",
              selected ? "bg-primary text-primary-foreground" : "bg-transparent text-transparent"
            )}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(!selected);
            }}
          >
            <Check className={cn("size-3", selected ? "opacity-100" : "opacity-0")} strokeWidth={3} />
          </div>
        )}
        <div className="size-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
          <CollectionIcon icon={collection.icon} className="size-5 text-muted-foreground" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <h3 className="font-medium truncate">{collection.name}</h3>
            {expanded ? <ChevronDown className="size-3.5 text-muted-foreground" /> : <ChevronRight className="size-3.5 text-muted-foreground" />}
          </div>
          <p className="text-sm text-muted-foreground">
            {t(bookmarks.length === 1 ? "trashContent_bookmarkCount_one" : "trashContent_bookmarkCount_other", [bookmarks.length.toString()])}
          </p>
        </div>
        <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => {
              const state = useWorkspaceStore.getState();
              const visibleCollection = getCollectionsUnderActiveWorkspace(
                state.activeWorkspaceId,
                state.workspaces,
                state.collections,
              ).find((candidate) => candidate.id === collection.id && !!candidate.deletedAt);
              if (!visibleCollection) {
                setTargetUnavailable(true);
                return;
              }
              restoreCollection(collection.id);
              // Restore ALL bookmarks currently in this collection, ignoring selection
              bookmarks.forEach(b => {
                useBookmarksStore.getState().restoreFromTrash(b.id, collection.id);
              });
              setTargetUnavailable(false);
            }}
          >
            <RotateCcw className="size-4 mr-1" />
            {t("trashContent_restore")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-xs" aria-label={t("collectionMenu_more")}>
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={onPermanentlyDelete}
              >
                <XCircle className="size-4 mr-2" />
                {t("trashContent_deletePermanently")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {expanded && bookmarks.length > 0 && (
        <div className="flex flex-col border-t bg-card/30 divide-y divide-border/50">
          {bookmarks.map((b) => (
            <TrashedBookmarkCard
              key={b.id}
              bookmark={b}
              isNested
              selected={selectedBmIds?.has(b.id)}
              onSelect={onToggleBm ? () => onToggleBm(b.id) : undefined}
              onPermanentlyDelete={() => onPermanentlyDeleteBookmark(b)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function TrashedBookmarkCard({
  bookmark,
  isNested,
  selected,
  onSelect,
  onPermanentlyDelete,
}: {
  bookmark: BookmarkType;
  isNested?: boolean;
  selected?: boolean;
  onSelect?: (checked: boolean) => void;
  onPermanentlyDelete: () => void;
}) {
  const { t } = useTranslation();
  const restoreFromTrash = useBookmarksStore(s => s.restoreFromTrash);
  const [targetUnavailable, setTargetUnavailable] = React.useState(false);
  const tree = useTagTree();
  const bookmarkTags = React.useMemo(
    () =>
      bookmark.tags.length === 0
        ? EMPTY_TAGS
        : bookmark.tags.flatMap((id) => {
            const tag = tree.tagsById.get(id);
            return tag ? [tag] : [];
          }),
    [tree.tagsById, bookmark.tags]
  );
  const pathByTagId = React.useMemo(() => {
    if (bookmark.tags.length === 0) {
      return EMPTY_PATH_MAP;
    }
    const map = new Map<string, string>();
    for (const tag of bookmarkTags) {
      map.set(tag.id, displayTagPath(tree, tag.id));
    }
    return map;
  }, [tree, bookmark.tags.length, bookmarkTags]);

  function handleRestore() {
    const state = useWorkspaceStore.getState();
    const active = getActiveWorkspaceCollections(
      state.activeWorkspaceId,
      state.workspaces,
      state.collections,
    );
    const scopedIds = new Set(
      getCollectionsUnderActiveWorkspace(
        state.activeWorkspaceId,
        state.workspaces,
        state.collections,
      ).map((collection) => collection.id),
    );
    if (bookmark.collectionId !== "" && !scopedIds.has(bookmark.collectionId)) {
      setTargetUnavailable(true);
      return;
    }

    restoreFromTrash(bookmark.id, resolveRestoreCollectionId(bookmark.collectionId, active, state.collections));
    setTargetUnavailable(false);
  }

  return (
    <div className={cn(
      "group relative flex items-center gap-4 p-4 hover:bg-accent/50 transition-colors opacity-75 hover:opacity-100",
      !isNested && "rounded-lg border bg-card",
      onSelect && "cursor-pointer"
    )} onClick={() => onSelect?.(!selected)}>
      {targetUnavailable && (
        <Alert variant="destructive" className="absolute z-10">
          <AlertCircle />
          <AlertDescription>{t("workspaceVisibility_targetUnavailable")}</AlertDescription>
        </Alert>
      )}
      {onSelect && (
        <div
          className={cn(
            "flex size-4 shrink-0 items-center justify-center rounded-sm border border-primary transition-all cursor-pointer",
            selected ? "bg-primary text-primary-foreground" : "bg-transparent text-transparent"
          )}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(!selected);
          }}
        >
          <Check className={cn("size-3", selected ? "opacity-100" : "opacity-0")} strokeWidth={3} />
        </div>
      )}
      <div className="size-10 rounded-lg bg-muted flex items-center justify-center overflow-hidden shrink-0">
        <FaviconImage
          src={bookmark.favicon}
          alt={bookmark.title}
          className="size-6 grayscale"
          hasDarkIcon={bookmark.hasDarkIcon}
        />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <h3 className="font-medium truncate">{bookmark.title}</h3>
          <TagList tags={bookmarkTags} pathByTagId={pathByTagId} max={2} className="hidden sm:flex" />
        </div>
        <p className="text-sm text-muted-foreground truncate">{bookmark.url}</p>
      </div>

      <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
        <Button variant="outline" size="sm" onClick={handleRestore}>
          <RotateCcw className="size-4 mr-1" />
          {t("trashContent_restore")}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-xs" aria-label={t("bookmarkCard_moreActions")}>
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => openInNewTab(bookmark.url)}>
              <ExternalLink className="size-4 mr-2" />
              {t("trashContent_openUrl")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive"
              onClick={onPermanentlyDelete}
            >
              <XCircle className="size-4 mr-2" />
              {t("trashContent_deletePermanently")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

export function TrashedGroupCard({
  group,
  tabs,
  isGroupSelected,
  onToggleGroup,
  selectedTabIds,
  onToggleTab,
  onPermanentlyDeleteGroup,
  onPermanentlyDeleteTab,
  actionsDisabled = false,
}: {
  group: SavedGroup;
  tabs: GroupTab[];
  isGroupSelected: boolean;
  onToggleGroup: () => void;
  selectedTabIds: Set<string>;
  onToggleTab: (tabId: string) => void;
  onPermanentlyDeleteGroup: () => void;
  onPermanentlyDeleteTab: (tab: GroupTab) => void;
  actionsDisabled?: boolean;
}) {
  const { t } = useTranslation();
  const restoreGroup = useGroupsStore(s => s.restoreGroup);
  const createGroup = useGroupsStore(s => s.createGroup);
  const addTabToGroup = useGroupsStore(s => s.addTabToGroup);
  const deleteTabFromTrash = useGroupsStore(s => s.deleteTabFromTrash);
  const [expanded, setExpanded] = React.useState(false);
  const [targetUnavailable, setTargetUnavailable] = React.useState(false);

  const handleRestoreTab = (tab: GroupTab) => {
    const activeGroups = useGroupsStore.getState().groups;
    const workspaceState = useWorkspaceStore.getState();
    const activeWorkspace = workspaceState.workspaces.find(
      (workspace) => workspace.id === workspaceState.activeWorkspaceId,
    );
    const sourceGroup = activeGroups.find(
      (candidate) => candidate.id === group.id &&
        candidate.workspaceId === workspaceState.activeWorkspaceId,
    );
    if (!isActiveWorkspace(activeWorkspace) || !sourceGroup) {
      setTargetUnavailable(true);
      return;
    }
    const existing = activeGroups.find(
      (candidate) => candidate.name === group.name &&
        !candidate.deletedAt &&
        candidate.workspaceId === workspaceState.activeWorkspaceId,
    );
    const targetId = existing
      ? existing.id
      : createGroup(group.name, group.color, group.isCompact, workspaceState.activeWorkspaceId);
    addTabToGroup(targetId, { title: tab.title, url: tab.url, favicon: tab.favicon });
    deleteTabFromTrash(tab.id);
    setTargetUnavailable(false);
  };

  return (
    <div className="flex flex-col rounded-lg border bg-card overflow-hidden">
      {targetUnavailable && (
        <Alert variant="destructive" className="m-3 mb-0">
          <AlertCircle />
          <AlertDescription>{t("workspaceVisibility_targetUnavailable")}</AlertDescription>
        </Alert>
      )}
      <div
        className="flex items-center gap-4 p-4 hover:bg-accent/50 transition-colors opacity-75 hover:opacity-100 cursor-pointer"
        onClick={() => setExpanded(!expanded)}
      >
        <div
          className={cn(
            "flex size-4 shrink-0 items-center justify-center rounded-sm border border-primary transition-all cursor-pointer",
            isGroupSelected ? "bg-primary text-primary-foreground" : "bg-transparent text-transparent"
          )}
          onClick={(e) => { e.stopPropagation(); onToggleGroup(); }}
        >
          <Check className={cn("size-3", isGroupSelected ? "opacity-100" : "opacity-0")} strokeWidth={3} />
        </div>
        <div className="size-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
          <Layers className="size-5 text-muted-foreground" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="size-2.5 rounded-full shrink-0"
              style={{ backgroundColor: TAB_GROUP_COLORS[group.color] }}
            />
            <div className="flex items-center gap-1">
              <h3 className="font-medium truncate">{group.name}</h3>
              {tabs.length > 0 && (expanded ? <ChevronDown className="size-3.5 text-muted-foreground" /> : <ChevronRight className="size-3.5 text-muted-foreground" />)}
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            {t(tabs.length === 1 ? "trashContent_tabCount_one" : "trashContent_tabCount_other", [tabs.length.toString()])}
          </p>
        </div>
        <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
          <Button
            variant="outline"
            size="sm"
            disabled={actionsDisabled}
            onClick={() => {
              const workspaceState = useWorkspaceStore.getState();
              const activeWorkspace = workspaceState.workspaces.find(
                (workspace) => workspace.id === workspaceState.activeWorkspaceId,
              );
              const currentGroup = useGroupsStore.getState().groups.find(
                (candidate) => candidate.id === group.id &&
                  candidate.workspaceId === workspaceState.activeWorkspaceId,
              );
              if (!isActiveWorkspace(activeWorkspace) || !currentGroup) {
                setTargetUnavailable(true);
                return;
              }
              restoreGroup(group.id);
              setTargetUnavailable(false);
            }}
          >
            <RotateCcw className="size-4 mr-1" />
            {t("trashContent_restore")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-xs" disabled={actionsDisabled} aria-label={t("trashContent_groupActions")}>
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={onPermanentlyDeleteGroup}
              >
                <XCircle className="size-4 mr-2" />
                {t("trashContent_deletePermanently")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {expanded && tabs.length > 0 && (
        <div className="flex flex-col border-t bg-card/30 divide-y divide-border/50">
          {[...tabs].sort((a, b) => a.position - b.position).map(tab => {
            const tabSelected = selectedTabIds.has(tab.id);
            return (
              <div
                key={tab.id}
                className="flex items-center gap-3 px-4 py-2.5 opacity-75 hover:opacity-100 hover:bg-accent/30 cursor-pointer"
                onClick={() => onToggleTab(tab.id)}
              >
                <div
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded-sm border border-primary transition-all",
                    tabSelected ? "bg-primary text-primary-foreground" : "bg-transparent text-transparent"
                  )}
                >
                  <Check className={cn("size-3", tabSelected ? "opacity-100" : "opacity-0")} strokeWidth={3} />
                </div>
                <FaviconImage src={tab.favicon} alt={tab.title} className="size-4 grayscale shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{tab.title}</p>
                  <p className="text-xs text-muted-foreground truncate">{tab.url}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={actionsDisabled}
                    onClick={() => handleRestoreTab(tab)}
                  >
                    <RotateCcw className="size-3.5 mr-1" />
                    {t("trashContent_restore")}
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-xs" disabled={actionsDisabled} aria-label={t("trashContent_tabActions")}>
                        <MoreHorizontal className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        className="text-destructive focus:text-destructive"
                        onClick={() => onPermanentlyDeleteTab(tab)}
                      >
                        <XCircle className="size-4 mr-2" />
                        {t("trashContent_deletePermanently")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * The selection without the ids that are no longer visible. When none dropped out it is the selection itself,
 * so a state setter given it skips the update.
 */
function retainVisible(selected: Set<string>, visible: ReadonlySet<string>): Set<string> {
  const kept = [...selected].filter(id => visible.has(id));
  if (kept.length === selected.size) {
    return selected;
  }
  return new Set(kept);
}

export function TrashContent() {
  const { t } = useTranslation();
  React.useEffect(() => {
    void useBookmarksStore.getState().loadTrashedBookmarks();
  }, []);

  const trashedBookmarks = useBookmarksStore(s => s.trashedBookmarks);
  const restoreFromTrash = useBookmarksStore(s => s.restoreFromTrash);
  const permanentlyDeleteBookmark = useBookmarksStore(s => s.permanentlyDelete);
  const permanentlyDeleteBookmarkBatch = useBookmarksStore(s => s.permanentlyDeleteBatch);
  
  const collections = useWorkspaceStore(s => s.collections);
  const workspaces = useWorkspaceStore(s => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore(s => s.activeWorkspaceId);
  const restoreCollection = useWorkspaceStore(s => s.restoreCollection);
  const trashGraceDays = usePlanStore(s => s.limits?.trash_grace_days ?? 30);
  const permanentlyDeleteCollection = useWorkspaceStore(s => s.permanentlyDeleteCollection);

  const allGroups = useGroupsStore(s => s.groups);
  const allGroupTabs = useGroupsStore(s => s.groupTabs);
  const restoreGroup = useGroupsStore(s => s.restoreGroup);
  const permanentlyDeleteGroup = useGroupsStore(s => s.permanentlyDeleteGroup);
  const createGroup = useGroupsStore(s => s.createGroup);
  const addTabToGroup = useGroupsStore(s => s.addTabToGroup);
  const deleteTabFromTrash = useGroupsStore(s => s.deleteTabFromTrash);
  const trashedGroups = React.useMemo(
    () => {
      const parentIsActive = workspaces.some(
        (workspace) => workspace.id === activeWorkspaceId && workspace.deletedAt === undefined,
      );
      return parentIsActive
        ? allGroups.filter(g => !!g.deletedAt && g.workspaceId === activeWorkspaceId)
        : [];
    },
    [allGroups, activeWorkspaceId, workspaces]
  );

  const groupTabsMap = React.useMemo(() => {
    const map: Record<string, GroupTab[]> = {};
    for (const t of allGroupTabs) {
      if (!map[t.groupId]) { map[t.groupId] = []; }
      map[t.groupId].push(t);
    }
    return map;
  }, [allGroupTabs]);

  const wsAllColIds = React.useMemo(
    () => new Set(
      getCollectionsUnderActiveWorkspace(activeWorkspaceId, workspaces, collections)
        .map((collection) => collection.id),
    ),
    [activeWorkspaceId, workspaces, collections]
  );

  const trashedCollections = React.useMemo(
    () => getCollectionsUnderActiveWorkspace(activeWorkspaceId, workspaces, collections)
      .filter(c => !!c.deletedAt && c.workspaceId === activeWorkspaceId),
    [activeWorkspaceId, workspaces, collections]
  );

  const individualTrashedBookmarks = React.useMemo(() => {
    const trashedCollectionIds = new Set(trashedCollections.map(c => c.id));
    const unique = new Map<string, BookmarkType>();
    for (const b of trashedBookmarks) {
      if (!trashedCollectionIds.has(b.collectionId) && (b.collectionId === "" || wsAllColIds.has(b.collectionId))) {
        unique.set(b.id, b);
      }
    }
    // Storage order is IDB key order, or server order after a pull — sort so the
    // list does not reshuffle between reloads.
    return Array.from(unique.values()).sort(compareBookmarksTrashedFirst);
  }, [trashedBookmarks, trashedCollections, wsAllColIds]);

  const collectionBookmarks = React.useMemo(() => {
    const trashedCollectionIds = new Set(trashedCollections.map(c => c.id));
    const map: Record<string, BookmarkType[]> = {};
    const seen = new Set<string>();
    for (const b of trashedBookmarks) {
      if (trashedCollectionIds.has(b.collectionId)) {
        if (seen.has(b.id)) continue;
        seen.add(b.id);
        if (!map[b.collectionId]) map[b.collectionId] = [];
        map[b.collectionId].push(b);
      }
    }
    for (const bookmarks of Object.values(map)) {
      bookmarks.sort(compareBookmarksTrashedFirst);
    }
    return map;
  }, [trashedBookmarks, trashedCollections]);

  const totalCount = trashedCollections.length + trashedGroups.length + individualTrashedBookmarks.length;

  const [selectedColIds, setSelectedColIds] = React.useState<Set<string>>(new Set());
  // Full group selection (group header checkbox — all tabs selected)
  const [selectedGroupIds, setSelectedGroupIds] = React.useState<Set<string>>(new Set());
  // Individual tab selection across all trashed groups
  const [selectedTabIds, setSelectedTabIds] = React.useState<Set<string>>(new Set());
  const [selectedBmIds, setSelectedBmIds] = React.useState<Set<string>>(new Set());
  const [groupPurgePending, setGroupPurgePending] = React.useState(false);
  const [confirmErrorKey, setConfirmErrorKey] = React.useState<string | null>(null);
  const [targetUnavailable, setTargetUnavailable] = React.useState(false);

  React.useEffect(() => {
    setSelectedColIds(new Set());
    setSelectedGroupIds(new Set());
    setSelectedTabIds(new Set());
    setSelectedBmIds(new Set());
  }, [activeWorkspaceId]);

  // The ids the page shows. The selection keeps only these, as useSelectionScope does in the main views: an item
  // restored or deleted on its own card, or removed by a pull, drops out of it.
  const shownColIds = React.useMemo(() => new Set(trashedCollections.map(c => c.id)), [trashedCollections]);
  const shownGroupIds = React.useMemo(() => new Set(trashedGroups.map(g => g.id)), [trashedGroups]);
  const shownTabIds = React.useMemo(
    () => new Set(trashedGroups.flatMap(g => (groupTabsMap[g.id] ?? []).map(tab => tab.id))),
    [trashedGroups, groupTabsMap]
  );
  const shownBmIds = React.useMemo(
    () => new Set([
      ...individualTrashedBookmarks.map(b => b.id),
      ...Object.values(collectionBookmarks).flat().map(b => b.id),
    ]),
    [individualTrashedBookmarks, collectionBookmarks]
  );

  React.useEffect(() => {
    setSelectedColIds(selected => retainVisible(selected, shownColIds));
    setSelectedGroupIds(selected => retainVisible(selected, shownGroupIds));
    setSelectedTabIds(selected => retainVisible(selected, shownTabIds));
    setSelectedBmIds(selected => retainVisible(selected, shownBmIds));
  }, [shownColIds, shownGroupIds, shownTabIds, shownBmIds]);

  // A group counts as "touched" if fully selected OR has any individually selected tabs.
  const groupsWithSelection = React.useMemo(() => {
    const ids = new Set(selectedGroupIds);
    for (const tabId of selectedTabIds) {
      const tab = allGroupTabs.find(t => t.id === tabId);
      if (tab) { ids.add(tab.groupId); }
    }
    return ids;
  }, [selectedGroupIds, selectedTabIds, allGroupTabs]);

  // Each collection counts once, like a group: when it is selected or any bookmark inside it is. The bookmarks inside
  // a collection do not count on their own, so Select All and the checkboxes give the same number for the same items,
  // and it equals totalCount once everything is selected either way.
  const selectedCount = React.useMemo(() => {
    const collectionsWithSelection = trashedCollections.filter(
      c => selectedColIds.has(c.id) || (collectionBookmarks[c.id] ?? []).some(b => selectedBmIds.has(b.id))
    ).length;
    const individualSelected = individualTrashedBookmarks.filter(b => selectedBmIds.has(b.id)).length;
    return collectionsWithSelection + groupsWithSelection.size + individualSelected;
  }, [trashedCollections, collectionBookmarks, individualTrashedBookmarks, selectedColIds, selectedBmIds, groupsWithSelection]);

  const toggleCol = (id: string) => {
    if (groupPurgePending) { return; }
    setSelectedColIds(prev => {
      const next = new Set(prev);
      const isSelecting = !next.has(id);
      if (isSelecting) next.add(id);
      else next.delete(id);

      const bmsInCol = collectionBookmarks[id] || [];
      setSelectedBmIds(prevBm => {
        const nextBm = new Set(prevBm);
        for (const bm of bmsInCol) {
          if (isSelecting) nextBm.add(bm.id);
          else nextBm.delete(bm.id);
        }
        return nextBm;
      });

      return next;
    });
  };

  // Toggle all tabs in a group (group header checkbox)
  const toggleGroup = (groupId: string) => {
    if (groupPurgePending) { return; }
    const tabs = groupTabsMap[groupId] ?? [];
    const isFullySelected = selectedGroupIds.has(groupId);
    if (isFullySelected) {
      setSelectedGroupIds(prev => { const next = new Set(prev); next.delete(groupId); return next; });
      setSelectedTabIds(prev => {
        const next = new Set(prev);
        for (const t of tabs) { next.delete(t.id); }
        return next;
      });
    } else {
      setSelectedGroupIds(prev => new Set([...prev, groupId]));
      setSelectedTabIds(prev => {
        const next = new Set(prev);
        for (const t of tabs) { next.add(t.id); }
        return next;
      });
    }
  };

  // Toggle a single tab; auto-promote group to full selection when all tabs selected
  const toggleTab = (tabId: string) => {
    if (groupPurgePending) { return; }
    const tab = allGroupTabs.find(t => t.id === tabId);
    if (!tab) { return; }
    const groupTabs = groupTabsMap[tab.groupId] ?? [];
    setSelectedTabIds(prev => {
      const next = new Set(prev);
      if (next.has(tabId)) {
        next.delete(tabId);
        setSelectedGroupIds(prevG => { const nextG = new Set(prevG); nextG.delete(tab.groupId); return nextG; });
      } else {
        next.add(tabId);
        if (groupTabs.every(t => next.has(t.id))) {
          setSelectedGroupIds(prevG => new Set([...prevG, tab.groupId]));
        }
      }
      return next;
    });
  };

  const toggleBm = (id: string) => {
    if (groupPurgePending) { return; }
    setSelectedBmIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const [confirmDialog, setConfirmDialog] = React.useState<{
    title: string;
    description: string;
    onConfirm: () => void | GroupPurgeUiOutcome | Promise<void | GroupPurgeUiOutcome>;
  } | null>(null);

  const requestConfirm = (
    title: string,
    description: string,
    onConfirm: () => void | GroupPurgeUiOutcome | Promise<void | GroupPurgeUiOutcome>,
  ) => {
    setConfirmErrorKey(null);
    setConfirmDialog({ title, description, onConfirm });
  };

  const handleConfirm = async () => {
    if (!confirmDialog || groupPurgePending) { return; }
    setConfirmErrorKey(null);
    try {
      const outcome = await confirmDialog.onConfirm();
      if (outcome && !outcome.shouldClose) {
        setConfirmErrorKey(outcome.messageKey ?? "trashContent_groupPurgeFailed");
        return;
      }
      setConfirmDialog(null);
    } catch {
      setConfirmErrorKey("trashContent_groupPurgeFailed");
    }
  };

  const handleSelectAll = () => {
    if (groupPurgePending) { return; }
    if (selectedCount === totalCount) {
      setSelectedColIds(new Set());
      setSelectedGroupIds(new Set());
      setSelectedTabIds(new Set());
      setSelectedBmIds(new Set());
    } else {
      setSelectedColIds(new Set(trashedCollections.map(c => c.id)));
      setSelectedGroupIds(new Set(trashedGroups.map(g => g.id)));
      setSelectedTabIds(new Set(
        allGroupTabs.filter(t => trashedGroups.some(g => g.id === t.groupId)).map(t => t.id)
      ));
      setSelectedBmIds(new Set(shownBmIds));
    }
  };

  const clearSelection = React.useCallback(() => {
    setSelectedColIds(new Set());
    setSelectedGroupIds(new Set());
    setSelectedTabIds(new Set());
    setSelectedBmIds(new Set());
  }, []);

  const purgeGroups = React.useCallback(async (
    groupIds: readonly string[],
  ): Promise<GroupPurgeResult> => {
    for (const groupId of groupIds) {
      const result = await permanentlyDeleteGroup(groupId);
      if (result.status !== "completed") {
        return result;
      }
    }
    return { status: "completed" };
  }, [permanentlyDeleteGroup]);

  // Re-check purge targets against live store state, because the confirm dialog
  // runs a closure captured when it opened and a remote pull may have retired
  // the parent workspace since then.
  const purgeTargetsStillVisible = (targets: PurgeTargets): boolean => {
    const workspaceState = useWorkspaceStore.getState();
    const groupsState = useGroupsStore.getState();
    return purgeTargetsRemainVisible(
      {
        activeWorkspaceId: workspaceState.activeWorkspaceId,
        workspaces: workspaceState.workspaces,
        collections: workspaceState.collections,
        groups: groupsState.groups,
        groupTabs: groupsState.groupTabs,
        trashedBookmarks: useBookmarksStore.getState().trashedBookmarks,
      },
      targets,
    );
  };

  const rejectStalePurge = (): GroupPurgeUiOutcome => {
    clearSelection();
    setTargetUnavailable(true);
    return { shouldClose: true, messageKey: null };
  };

  // Shared by the bookmarks listed on their own and the ones inside a trashed collection.
  const requestBookmarkPurge = (bookmark: BookmarkType) => requestConfirm(
    t("trashContent_bookmarkDeleteConfirmTitle"),
    t("trashContent_bookmarkDeleteConfirmDesc", [bookmark.title]),
    () => {
      if (!purgeTargetsStillVisible({ bookmarkIds: [bookmark.id] })) {
        rejectStalePurge();
        return;
      }
      permanentlyDeleteBookmark(bookmark.id);
    }
  );

  // The confirmation names the tab by its title. The tab row shows the URL under the title, so a tab whose title is
  // empty or only spaces is named by the URL.
  const requestTabPurge = (tab: GroupTab) => requestConfirm(
    t("trashContent_tabDeleteConfirmTitle"),
    t("trashContent_tabDeleteConfirmDesc", [tab.title.trim() === "" ? tab.url : tab.title]),
    () => {
      if (!purgeTargetsStillVisible({ tabIds: [tab.id] })) {
        rejectStalePurge();
        return;
      }
      deleteTabFromTrash(tab.id);
    }
  );

  const handleBatchRestore = () => {
    if (groupPurgePending) { return; }
    const workspaceState = useWorkspaceStore.getState();
    const activeWorkspace = workspaceState.workspaces.find(
      (workspace) => workspace.id === workspaceState.activeWorkspaceId,
    );
    const scopedCollections = getCollectionsUnderActiveWorkspace(
      workspaceState.activeWorkspaceId,
      workspaceState.workspaces,
      workspaceState.collections,
    );
    const scopedCollectionIds = new Set(scopedCollections.map((collection) => collection.id));
    const currentGroups = useGroupsStore.getState().groups;
    const visibleGroupIds = new Set(currentGroups.filter(
      (candidate) => candidate.workspaceId === workspaceState.activeWorkspaceId,
    ).map((candidate) => candidate.id));
    if (
      !isActiveWorkspace(activeWorkspace) ||
      Array.from(selectedColIds).some((id) => !scopedCollectionIds.has(id)) ||
      Array.from(selectedGroupIds).some((id) => !visibleGroupIds.has(id)) ||
      Array.from(selectedBmIds).some((id) => {
        const bookmark = trashedBookmarks.find((candidate) => candidate.id === id);
        return !bookmark || (bookmark.collectionId !== "" && !scopedCollectionIds.has(bookmark.collectionId));
      })
    ) {
      clearSelection();
      setTargetUnavailable(true);
      return;
    }
    const active = getActiveWorkspaceCollections(
      workspaceState.activeWorkspaceId,
      workspaceState.workspaces,
      workspaceState.collections,
    );
    const defaultCol = active.find(c => c.isDefault);

    // 1. Restore selected collections first
    for (const colId of selectedColIds) {
      restoreCollection(colId);
      const allBmsInCol = collectionBookmarks[colId] || [];
      for (const bm of allBmsInCol) {
        if (!selectedBmIds.has(bm.id)) {
          useBookmarksStore.getState().updateBookmark(bm.id, { collectionId: defaultCol?.id ?? bm.collectionId });
        }
      }
    }

    // 2a. Fully-selected groups → restore as-is
    for (const groupId of selectedGroupIds) {
      restoreGroup(groupId);
    }

    // 2b. Partially-selected groups → new group with same name/color, selected tabs only
    const partialGroups = trashedGroups.filter(
      g => !selectedGroupIds.has(g.id) && (groupTabsMap[g.id] ?? []).some(t => selectedTabIds.has(t.id))
    );
    const activeGroupsSnap = useGroupsStore.getState().groups;
    for (const group of partialGroups) {
      const tabsToRestore = (groupTabsMap[group.id] ?? []).filter(t => selectedTabIds.has(t.id));
      const existing = activeGroupsSnap.find(g =>
        g.name === group.name &&
        !g.deletedAt &&
        g.workspaceId === workspaceState.activeWorkspaceId
      );
      const targetId = existing
        ? existing.id
        : createGroup(group.name, group.color, group.isCompact, workspaceState.activeWorkspaceId);
      for (const tab of tabsToRestore) {
        addTabToGroup(targetId, { title: tab.title, url: tab.url, favicon: tab.favicon });
        deleteTabFromTrash(tab.id);
      }
    }

    // 3. Restore selected bookmarks
    for (const bmId of selectedBmIds) {
      const bm = trashedBookmarks.find(b => b.id === bmId);
      if (!bm) { continue; }

      const targetColId = selectedColIds.has(bm.collectionId)
        ? bm.collectionId
        : resolveRestoreCollectionId(bm.collectionId, active, workspaceState.collections);
      restoreFromTrash(bmId, targetColId);
    }

    clearSelection();
    setTargetUnavailable(false);
  };

  const handleBatchDelete = () => !purgeTargetsStillVisible({
    collectionIds: Array.from(selectedColIds),
    groupIds: Array.from(selectedGroupIds),
    bookmarkIds: Array.from(selectedBmIds),
    tabIds: Array.from(selectedTabIds),
  }) ? rejectStalePurge() : executeGroupPurgeAction({
    operation: () => purgeGroups(Array.from(selectedGroupIds)),
    setPending: setGroupPurgePending,
    onCompleted: () => {
      for (const colId of selectedColIds) {
        permanentlyDeleteCollection(colId);
      }
      // Partial tab selections → delete only those individual tabs
      for (const tabId of selectedTabIds) {
        const tab = allGroupTabs.find(t => t.id === tabId);
        if (tab && !selectedGroupIds.has(tab.groupId)) {
          deleteTabFromTrash(tabId);
        }
      }
      // The collections' own purge removes the bookmarks inside them, as Empty Trash relies on, so those are left out
      // here: they would be purged twice, and also when the collection's push fails and it is rolled back.
      const purgedWithCollections = new Set(
        Array.from(selectedColIds).flatMap(colId => (collectionBookmarks[colId] ?? []).map(b => b.id))
      );
      const bookmarkIdsToPurge = Array.from(selectedBmIds).filter(id => !purgedWithCollections.has(id));
      // Batch the rest into one push (≤900 per request) instead of N requests.
      if (bookmarkIdsToPurge.length > 0) {
        permanentlyDeleteBookmarkBatch(bookmarkIdsToPurge);
      }
      clearSelection();
    },
  });

  const handleEmptyTrash = () => !purgeTargetsStillVisible({
    collectionIds: trashedCollections.map(collection => collection.id),
    groupIds: trashedGroups.map(group => group.id),
    bookmarkIds: individualTrashedBookmarks.map(bookmark => bookmark.id),
  }) ? rejectStalePurge() : executeGroupPurgeAction({
    operation: () => purgeGroups(trashedGroups.map(group => group.id)),
    setPending: setGroupPurgePending,
    onCompleted: () => {
      for (const col of trashedCollections) {
        permanentlyDeleteCollection(col.id);
      }
      // Batch all individual bookmarks into one push (≤900 per request) instead of N requests.
      if (individualTrashedBookmarks.length > 0) {
        permanentlyDeleteBookmarkBatch(individualTrashedBookmarks.map((b) => b.id));
      }
      clearSelection();
    },
  });

  return (
    <div className="flex-1 w-full overflow-auto">
      <div className="p-4 md:p-6 space-y-6">
        {targetUnavailable && (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertDescription>{t("workspaceVisibility_targetUnavailable")}</AlertDescription>
          </Alert>
        )}
        <div className="flex items-center justify-between gap-4 p-4 rounded-xl border bg-card">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-lg bg-destructive/10 text-destructive flex items-center justify-center">
              <Trash2 className="size-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">{t("trashContent_title")}</h2>
              <p className="text-sm text-muted-foreground">
                {trashedCollections.length > 0 && `${t(trashedCollections.length === 1 ? "trashContent_collectionCount_one" : "trashContent_collectionCount_other", [trashedCollections.length.toString()])}, `}
                {trashedGroups.length > 0 && `${t(trashedGroups.length === 1 ? "trashContent_groupCount_one" : "trashContent_groupCount_other", [trashedGroups.length.toString()])}, `}
                {t(individualTrashedBookmarks.length === 1 ? "trashContent_bookmarkCount_one" : "trashContent_bookmarkCount_other", [individualTrashedBookmarks.length.toString()])}
              </p>
            </div>
          </div>
          {totalCount > 0 && selectedCount === 0 && (
            <div className="flex items-center gap-4">
              <p className="text-xs text-muted-foreground hidden md:block mr-2">
                {t("trashContent_gracePeriod", [trashGraceDays.toString()])}
              </p>
              <Button
                variant="destructive"
                size="sm"
                disabled={groupPurgePending}
                onClick={() => requestConfirm(
                  t("trashContent_emptyConfirmTitle"),
                  t("trashContent_emptyConfirmDesc"),
                  handleEmptyTrash
                )}
              >
                {t("trashContent_emptyTrash")}
              </Button>
              <Button variant="outline" size="sm" disabled={groupPurgePending} onClick={handleSelectAll}>
                {t("trashContent_selectAll")}
              </Button>
            </div>
          )}

          {selectedCount > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium mr-2 hidden sm:inline-block">{t("trashContent_selectedCount", [selectedCount.toString()])}</span>
              <Button variant="outline" size="sm" disabled={groupPurgePending} onClick={clearSelection}>
                {t("trashContent_cancel")}
              </Button>
              <Button variant="outline" size="sm" disabled={groupPurgePending} onClick={handleSelectAll}>
                {selectedCount === totalCount ? t("trashContent_deselectAll") : t("trashContent_selectAll")}
              </Button>
              <Button size="sm" disabled={groupPurgePending} onClick={handleBatchRestore}>
                <RotateCcw className="size-4 mr-1" /> {t("trashContent_restore")}
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={groupPurgePending}
                onClick={() => requestConfirm(
                  t(selectedCount === 1 ? "trashContent_deleteConfirmTitle_one" : "trashContent_deleteConfirmTitle_other", [selectedCount.toString()]),
                  t("trashContent_deleteConfirmDesc"),
                  handleBatchDelete
                )}
              >
                <Trash2 className="size-4 mr-1" /> {t("trashContent_delete")}
              </Button>
            </div>
          )}
        </div>

        {trashedCollections.length > 0 && (
          <div className="flex flex-col gap-2">
            {trashedCollections.map(col => (
              <TrashedCollectionCard
                key={col.id}
                collection={col}
                bookmarks={collectionBookmarks[col.id] || []}
                selected={selectedColIds.has(col.id)}
                onSelect={() => toggleCol(col.id)}
                selectedBmIds={selectedBmIds}
                onToggleBm={toggleBm}
                onPermanentlyDelete={() => requestConfirm(
                  t("trashContent_collectionDeleteConfirmTitle"),
                  t("trashContent_collectionDeleteConfirmDesc", [col.name]),
                  () => {
                    if (!purgeTargetsStillVisible({ collectionIds: [col.id] })) {
                      rejectStalePurge();
                      return;
                    }
                    permanentlyDeleteCollection(col.id);
                  }
                )}
                onPermanentlyDeleteBookmark={requestBookmarkPurge}
              />
            ))}
          </div>
        )}

        {trashedGroups.length > 0 && (
          <div className="flex flex-col gap-2">
            {trashedGroups.map(group => (
              <TrashedGroupCard
                key={group.id}
                group={group}
                tabs={groupTabsMap[group.id] ?? []}
                isGroupSelected={selectedGroupIds.has(group.id)}
                onToggleGroup={() => toggleGroup(group.id)}
                selectedTabIds={selectedTabIds}
                onToggleTab={toggleTab}
                actionsDisabled={groupPurgePending}
                onPermanentlyDeleteGroup={() => requestConfirm(
                  t("trashContent_groupDeleteConfirmTitle"),
                  t("trashContent_groupDeleteConfirmDesc", [group.name]),
                  () => !purgeTargetsStillVisible({ groupIds: [group.id] })
                    ? rejectStalePurge()
                    : executeGroupPurgeAction({
                    operation: () => permanentlyDeleteGroup(group.id),
                    setPending: setGroupPurgePending,
                    onCompleted: () => {
                      setSelectedGroupIds(previous => {
                        const next = new Set(previous);
                        next.delete(group.id);
                        return next;
                      });
                      setSelectedTabIds(previous => {
                        const next = new Set(previous);
                        for (const tab of groupTabsMap[group.id] ?? []) {
                          next.delete(tab.id);
                        }
                        return next;
                      });
                    },
                  })
                )}
                onPermanentlyDeleteTab={requestTabPurge}
              />
            ))}
          </div>
        )}

        <div className="flex flex-col gap-2">
          {individualTrashedBookmarks.map((bookmark) => (
            <TrashedBookmarkCard
              key={bookmark.id}
              bookmark={bookmark}
              selected={selectedBmIds.has(bookmark.id)}
              onSelect={() => toggleBm(bookmark.id)}
              onPermanentlyDelete={() => requestBookmarkPurge(bookmark)}
            />
          ))}
        </div>

        {totalCount === 0 && (
          <EmptyState
            icon={Trash2}
            title={t("trashContent_emptyTitle")}
            description={t("trashContent_emptyDesc")}
          />
        )}
      </div>

      <Dialog
        open={!!confirmDialog}
        onOpenChange={(open) => {
          if (!open && !groupPurgePending) {
            setConfirmDialog(null);
            setConfirmErrorKey(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md" showCloseButton={!groupPurgePending}>
          <DialogHeader>
            <DialogTitle>{confirmDialog?.title}</DialogTitle>
            <DialogDescription>{confirmDialog?.description}</DialogDescription>
          </DialogHeader>
          {confirmErrorKey && (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertDescription>{t(confirmErrorKey)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={groupPurgePending}
              onClick={() => {
                setConfirmDialog(null);
                setConfirmErrorKey(null);
              }}
            >
              {t("trashContent_cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={groupPurgePending}
              onClick={() => { void handleConfirm(); }}
            >
              {t("trashContent_delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
