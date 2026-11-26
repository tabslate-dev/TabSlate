import { findDuplicateBookmark } from "@/lib/bookmark-utils";
import type { TabGroupColor } from "@/lib/chrome/tab-groups";
import type { DragData, TabDragData, TabGroupDragData } from "@/lib/drag-data";
import {
  SIDEBAR_GROUPS_DROP_ID,
  isCollectionDropId,
  isSavedGroupDropId,
  parseChromeGroupDropId,
  parseCollectionDropId,
  parseSavedGroupDropId,
  parseSidebarNavDropId,
} from "@/lib/drop-ids";
import type { MessageRef } from "@/lib/message-ref";
import type { Bookmark, Collection, Workspace } from "@/lib/types";
import {
  getActiveWorkspaceCollectionIds,
  getActiveWorkspaceCollections,
  isActiveWorkspace,
  resolveActiveWorkspaceCollectionTarget,
} from "@/lib/workspace-visibility";

/** The text that follows the pointer, as a message key and its substitutions. */
export type DropLabel = MessageRef;

export interface DroppedTab {
  id: number;
  title: string;
  url: string;
  favIconUrl: string;
}

/** Dragged tabs that are not saved because a bookmark with the same address exists (strict rule). */
export interface DuplicateTabs {
  tabIds: number[];
  /** Collections holding the existing bookmarks, for the sidebar highlight. */
  collectionIds: string[];
  firstBookmarkId: string | null;
}

export type DropAction =
  | { type: "none" }
  | { type: "target-unavailable" }
  | { type: "move-bookmarks"; ids: string[]; collectionId: string; collectionName: string }
  | { type: "favorite-bookmarks"; ids: string[] }
  | { type: "archive-bookmarks"; ids: string[] }
  | { type: "trash-bookmarks"; ids: string[] }
  | { type: "save-tabs"; tabs: DroppedTab[]; collectionId: string; collectionName: string; duplicates: DuplicateTabs }
  | { type: "show-duplicates"; duplicates: DuplicateTabs }
  | { type: "move-tab-to-group"; tabId: number; groupId: number }
  | { type: "add-tabs-to-saved-group"; savedGroupId: string; tabs: DroppedTab[] }
  | { type: "save-tab-group"; name: string; color: TabGroupColor; tabs: DroppedTab[] }
  | { type: "ungroup-tab"; tabId: number };

export interface DropDecision {
  /** Whether releasing here changes data. Only executable targets are highlighted. */
  executable: boolean;
  /** The text that follows the pointer. */
  label: DropLabel;
  /** What releasing here does; a non-executable drop can still point at something, e.g. an existing duplicate. */
  action: DropAction;
}

/** The fields of a saved tab group the policy reads. */
export interface DropSavedGroup {
  id: string;
  name: string;
  workspaceId: string;
  deletedAt?: number;
}

/** Everything the policy needs to know about the library at one moment. */
export interface DropSnapshot {
  bookmarks: ReadonlyMap<string, Bookmark>;
  activeWorkspaceId: string;
  workspaces: readonly Workspace[];
  collections: readonly Collection[];
  savedGroups: readonly DropSavedGroup[];
  /** Display titles of the browser's tab groups, by group id. */
  tabGroupTitles: ReadonlyMap<number, string>;
}

function cancel(): DropDecision {
  return { executable: false, label: { key: "dragLabel_cancel", args: [] }, action: { type: "none" } };
}

/** The target exists as a drop zone but can no longer take the drop, e.g. its workspace was retired. */
function unavailable(): DropDecision {
  return { executable: false, label: { key: "dragLabel_cancel", args: [] }, action: { type: "target-unavailable" } };
}

/** `<base>_one` with the extra substitutions, or `<base>_other` with the count first. */
function countLabel(base: string, count: number, ...extra: string[]): DropLabel {
  return count === 1
    ? { key: `${base}_one`, args: extra }
    : { key: `${base}_other`, args: [String(count), ...extra] };
}

/** The collection behind a collection drop id; the "all" sentinel means the default collection. */
function resolveCollection(dropId: string, snapshot: DropSnapshot): Collection | undefined {
  const raw = parseCollectionDropId(dropId);
  const collectionId = raw === "all"
    ? getActiveWorkspaceCollections(snapshot.activeWorkspaceId, snapshot.workspaces, snapshot.collections)
      .find((collection) => collection.isDefault)?.id ?? ""
    : raw;
  return resolveActiveWorkspaceCollectionTarget(
    collectionId,
    snapshot.activeWorkspaceId,
    snapshot.workspaces,
    snapshot.collections,
  );
}

function decideBookmarkDrop(dragIds: readonly string[], dropId: string | null, snapshot: DropSnapshot): DropDecision {
  const dragged: Bookmark[] = [];
  const seen = new Set<string>();
  for (const id of dragIds) {
    const bookmark = snapshot.bookmarks.get(id);
    if (bookmark && !seen.has(id)) {
      seen.add(id);
      dragged.push(bookmark);
    }
  }
  if (dropId === null || dragged.length === 0) {
    return cancel();
  }

  if (isCollectionDropId(dropId)) {
    const target = resolveCollection(dropId, snapshot);
    if (!target) {
      return unavailable();
    }
    const moving = dragged.filter((bookmark) => bookmark.collectionId !== target.id);
    if (moving.length === 0) {
      return { executable: false, label: { key: "dragLabel_alreadyIn", args: [target.name] }, action: { type: "none" } };
    }
    return {
      executable: true,
      label: countLabel("dragLabel_move", moving.length, target.name),
      action: {
        type: "move-bookmarks",
        ids: moving.map((bookmark) => bookmark.id),
        collectionId: target.id,
        collectionName: target.name,
      },
    };
  }

  const navTarget = parseSidebarNavDropId(dropId);
  if (navTarget === "favorites") {
    const fresh = dragged.filter((bookmark) => !bookmark.isFavorite);
    if (fresh.length === 0) {
      return { executable: false, label: { key: "dragLabel_alreadyFavorite", args: [] }, action: { type: "none" } };
    }
    return {
      executable: true,
      label: countLabel("dragLabel_favorite", fresh.length),
      action: { type: "favorite-bookmarks", ids: fresh.map((bookmark) => bookmark.id) },
    };
  }
  if (navTarget === "archive") {
    return {
      executable: true,
      label: countLabel("dragLabel_archive", dragged.length),
      action: { type: "archive-bookmarks", ids: dragged.map((bookmark) => bookmark.id) },
    };
  }
  if (navTarget === "trash") {
    return {
      executable: true,
      label: countLabel("dragLabel_trash", dragged.length),
      action: { type: "trash-bookmarks", ids: dragged.map((bookmark) => bookmark.id) },
    };
  }
  return cancel();
}

/** Splits tabs into the ones to save and the ones an active, visible bookmark already covers. */
function splitDuplicates(tabs: readonly DroppedTab[], snapshot: DropSnapshot): { unique: DroppedTab[]; duplicates: DuplicateTabs } {
  const activeCollectionIds = getActiveWorkspaceCollectionIds(
    snapshot.activeWorkspaceId,
    snapshot.workspaces,
    snapshot.collections,
  );
  const existing = [...snapshot.bookmarks.values()].filter(
    (bookmark) => bookmark.collectionId === "" || activeCollectionIds.has(bookmark.collectionId),
  );
  const unique: DroppedTab[] = [];
  const tabIds: number[] = [];
  const collectionIds = new Set<string>();
  let firstBookmarkId: string | null = null;
  for (const tab of tabs) {
    const match = findDuplicateBookmark(existing, tab.url);
    if (!match) {
      unique.push(tab);
      continue;
    }
    tabIds.push(tab.id);
    firstBookmarkId = firstBookmarkId ?? match.id;
    if (match.collectionId) {
      collectionIds.add(match.collectionId);
    }
  }
  return { unique, duplicates: { tabIds, collectionIds: [...collectionIds], firstBookmarkId } };
}

function decideTabsToCollection(
  tabs: readonly DroppedTab[],
  dropId: string,
  snapshot: DropSnapshot,
  single: boolean,
): DropDecision {
  if (tabs.length === 0) {
    return cancel();
  }
  const target = resolveCollection(dropId, snapshot);
  if (!target) {
    return unavailable();
  }
  const { unique, duplicates } = splitDuplicates(tabs, snapshot);
  if (unique.length === 0) {
    return {
      executable: false,
      label: { key: "dragLabel_alreadySaved", args: [] },
      action: { type: "show-duplicates", duplicates },
    };
  }
  return {
    executable: true,
    label: single
      ? { key: "dragLabel_saveTab", args: [target.name] }
      : countLabel("dragLabel_saveTabs", unique.length, target.name),
    action: { type: "save-tabs", tabs: unique, collectionId: target.id, collectionName: target.name, duplicates },
  };
}

function decideTabsToSavedGroup(tabs: DroppedTab[], dropId: string, snapshot: DropSnapshot): DropDecision {
  if (tabs.length === 0) {
    return cancel();
  }
  const savedGroupId = parseSavedGroupDropId(dropId);
  const workspace = snapshot.workspaces.find((candidate) => candidate.id === snapshot.activeWorkspaceId);
  const group = snapshot.savedGroups.find(
    (candidate) => candidate.id === savedGroupId
      && !candidate.deletedAt
      && candidate.workspaceId === snapshot.activeWorkspaceId,
  );
  if (!isActiveWorkspace(workspace) || !group) {
    return unavailable();
  }
  return {
    executable: true,
    label: { key: "dragLabel_addToSavedGroup", args: [group.name] },
    action: { type: "add-tabs-to-saved-group", savedGroupId: group.id, tabs },
  };
}

function decideTabDrop(drag: TabDragData, dropId: string | null, snapshot: DropSnapshot): DropDecision {
  if (dropId === null) {
    // Existing behaviour of the Tabs page: a grouped tab released on empty space leaves its group.
    return drag.fromGroupId !== -1
      ? { executable: true, label: { key: "dragLabel_ungroup", args: [] }, action: { type: "ungroup-tab", tabId: drag.tabId } }
      : cancel();
  }
  const tab: DroppedTab = { id: drag.tabId, title: drag.title, url: drag.url, favIconUrl: drag.favIconUrl };
  const chromeGroupId = parseChromeGroupDropId(dropId);
  if (chromeGroupId !== null) {
    const title = snapshot.tabGroupTitles.get(chromeGroupId) ?? "";
    return {
      executable: true,
      label: title === ""
        ? { key: "dragLabel_moveToUnnamedGroup", args: [] }
        : { key: "dragLabel_moveToGroup", args: [title] },
      action: { type: "move-tab-to-group", tabId: drag.tabId, groupId: chromeGroupId },
    };
  }
  if (isSavedGroupDropId(dropId)) {
    return decideTabsToSavedGroup([tab], dropId, snapshot);
  }
  if (isCollectionDropId(dropId)) {
    return decideTabsToCollection([tab], dropId, snapshot, true);
  }
  return cancel();
}

function decideTabGroupDrop(drag: TabGroupDragData, dropId: string | null, snapshot: DropSnapshot): DropDecision {
  if (dropId === null) {
    return cancel();
  }
  const tabs: DroppedTab[] = drag.tabs.map((tab) => ({
    id: tab.id,
    title: tab.title,
    url: tab.url,
    favIconUrl: tab.favIconUrl || "",
  }));
  if (isSavedGroupDropId(dropId)) {
    return decideTabsToSavedGroup(tabs, dropId, snapshot);
  }
  if (dropId === SIDEBAR_GROUPS_DROP_ID) {
    if (tabs.length === 0) {
      return cancel();
    }
    const workspace = snapshot.workspaces.find((candidate) => candidate.id === snapshot.activeWorkspaceId);
    if (!isActiveWorkspace(workspace)) {
      return unavailable();
    }
    return {
      executable: true,
      label: { key: "dragLabel_saveGroup", args: [] },
      action: { type: "save-tab-group", name: drag.groupName || "Unnamed", color: drag.groupColor, tabs },
    };
  }
  if (isCollectionDropId(dropId)) {
    return decideTabsToCollection(tabs, dropId, snapshot, false);
  }
  return cancel();
}

/**
 * The single rule for every drag in the dashboard: what releasing `drag` on
 * `dropId` would do, whether that changes data, and the label that says so.
 * The provider asks while the pointer moves between targets, and asks again
 * with a fresh snapshot when the pointer is released, so the label and the
 * result can never disagree.
 *
 * `dragIds` are the bookmarks a bookmark drag carries; other drags ignore it.
 * `dropId` is null over empty space.
 */
export function decideDrop(
  drag: DragData,
  dragIds: readonly string[],
  dropId: string | null,
  snapshot: DropSnapshot,
): DropDecision {
  if (drag.type === "bookmark") {
    return decideBookmarkDrop(dragIds, dropId, snapshot);
  }
  if (drag.type === "tab") {
    return decideTabDrop(drag, dropId, snapshot);
  }
  return decideTabGroupDrop(drag, dropId, snapshot);
}
