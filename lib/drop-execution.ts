import type { DropAction, DuplicateTabs } from "@/lib/drop-policy";
import { generateId } from "@/lib/id";
import type { Translate } from "@/lib/message-ref";
import type { Bookmark } from "@/lib/types";
import { reportingUndo, undoArchive, undoFavorite, undoMove, undoSaveTabs, undoTrash } from "@/lib/undo-actions";
import type { ActionNoticeContent } from "@/store/action-notice-store";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useGroupsStore } from "@/store/groups-store";
import { useTabsStore } from "@/store/tabs-store";
import { useWorkspaceStore } from "@/store/workspace-store";

/** What a drop did. */
export interface DropResult {
  /** Whether data changed. A dragged selection is cleared only then. */
  changed: boolean;
  /** The notice that reports the drop, or null when it needs none. */
  notice: ActionNoticeContent | null;
  /** Bookmarks to highlight where they landed. */
  landedIds: string[];
  /** The collection they landed in, or null. */
  landedCollectionId: string | null;
}

const NOTHING: DropResult = { changed: false, notice: null, landedIds: [], landedCollectionId: null };

/** Points at the bookmarks that already hold dragged tabs: the tabs, their collections and the first bookmark flash. */
function highlightDuplicates(duplicates: DuplicateTabs): void {
  if (duplicates.tabIds.length === 0) {
    return;
  }
  useTabsStore.getState().setHighlightedTabs(duplicates.tabIds);
  useWorkspaceStore.getState().setHighlightedCollectionIds(duplicates.collectionIds);
  useBookmarksStore.getState().setHighlightedBookmarkId(duplicates.firstBookmarkId);
}

function saveTabs(action: Extract<DropAction, { type: "save-tabs" }>, t: Translate): DropResult {
  const createdAt = new Date().toISOString();
  const created: Bookmark[] = action.tabs.map((tab) => ({
    id: generateId(),
    title: tab.title,
    url: tab.url,
    favicon: tab.favIconUrl || "",
    description: "",
    collectionId: action.collectionId,
    tags: [],
    createdAt,
    isFavorite: false,
    seq: 0,
  }));
  useBookmarksStore.getState().addBookmarks(created);
  // Over the bookmark quota nothing is written and the quota alert explains why.
  const active = useBookmarksStore.getState().bookmarks;
  const saved = created.filter((bookmark) => active.has(bookmark.id)).map((bookmark) => bookmark.id);
  if (saved.length === 0) {
    return NOTHING;
  }
  highlightDuplicates(action.duplicates);
  const skipped = action.duplicates.tabIds.length;
  const message = skipped > 0
    ? t("dragNotice_savedTabsWithDuplicates", [String(saved.length), action.collectionName, String(skipped)])
    : saved.length === 1
      ? t("dragNotice_savedTab", [action.collectionName])
      : t("dragNotice_savedTabs", [String(saved.length), action.collectionName]);
  return {
    changed: true,
    notice: { tone: "success", message, undo: reportingUndo(t, () => undoSaveTabs(saved)) },
    landedIds: saved,
    landedCollectionId: action.collectionId,
  };
}

/**
 * Carries out what the drop policy decided, through the same store actions
 * the rest of the dashboard uses, and describes the result: the notice to
 * show (with its undo) and the bookmarks to highlight where they landed.
 */
export function executeDrop(action: DropAction, t: Translate): DropResult {
  switch (action.type) {
    case "none":
      return NOTHING;
    case "target-unavailable":
      return { ...NOTHING, notice: { tone: "error", message: t("workspaceVisibility_targetUnavailable") } };
    case "move-bookmarks": {
      const store = useBookmarksStore.getState();
      const moved = action.ids.flatMap((id) => {
        const bookmark = store.bookmarks.get(id);
        return bookmark ? [{ id, fromCollectionId: bookmark.collectionId }] : [];
      });
      if (moved.length === 0) {
        return NOTHING;
      }
      store.updateBookmarks(moved.map((entry) => ({ id: entry.id, patch: { collectionId: action.collectionId } })));
      return {
        changed: true,
        notice: {
          tone: "success",
          message: moved.length === 1
            ? t("bulkActions_movedOne", [action.collectionName])
            : t("bulkActions_movedOther", [String(moved.length), action.collectionName]),
          undo: reportingUndo(t, () => undoMove(moved, action.collectionId)),
        },
        landedIds: moved.map((entry) => entry.id),
        landedCollectionId: action.collectionId,
      };
    }
    case "favorite-bookmarks": {
      const store = useBookmarksStore.getState();
      const favorited = action.ids.filter((id) => store.bookmarks.get(id)?.isFavorite === false);
      if (favorited.length === 0) {
        return NOTHING;
      }
      store.updateBookmarks(favorited.map((id) => ({ id, patch: { isFavorite: true } })));
      return {
        ...NOTHING,
        changed: true,
        notice: {
          tone: "success",
          message: favorited.length === 1
            ? t("dragNotice_favorited_one")
            : t("dragNotice_favorited_other", [String(favorited.length)]),
          undo: reportingUndo(t, () => undoFavorite(favorited)),
        },
      };
    }
    case "archive-bookmarks": {
      const ids = action.ids.filter((id) => useBookmarksStore.getState().bookmarks.has(id));
      if (ids.length === 0) {
        return NOTHING;
      }
      useBookmarksStore.getState().archiveBookmarks(ids);
      const link = { label: t("bulkActions_viewArchive"), to: "/archive" };
      return {
        ...NOTHING,
        changed: true,
        notice: {
          tone: "success",
          message: ids.length === 1 ? t("bulkActions_archivedOne") : t("bulkActions_archivedOther", [String(ids.length)]),
          link,
          undo: reportingUndo(t, () => undoArchive(ids)),
        },
      };
    }
    case "trash-bookmarks": {
      const store = useBookmarksStore.getState();
      const origins = action.ids.flatMap((id) => {
        const bookmark = store.bookmarks.get(id);
        return bookmark ? [{ id, collectionId: bookmark.collectionId }] : [];
      });
      if (origins.length === 0) {
        return NOTHING;
      }
      store.trashBookmarks(origins.map((origin) => origin.id));
      return {
        ...NOTHING,
        changed: true,
        notice: {
          tone: "success",
          message: origins.length === 1 ? t("bulkActions_trashedOne") : t("bulkActions_trashedOther", [String(origins.length)]),
          link: { label: t("bulkActions_viewTrash"), to: "/trash" },
          undo: reportingUndo(t, () => undoTrash(origins)),
        },
      };
    }
    case "save-tabs":
      return saveTabs(action, t);
    case "show-duplicates": {
      highlightDuplicates(action.duplicates);
      const count = action.duplicates.tabIds.length;
      return {
        ...NOTHING,
        notice: {
          tone: "info",
          message: t(count === 1 ? "workspaceVisibility_duplicateTab_one" : "workspaceVisibility_duplicateTab_other", [String(count)]),
        },
      };
    }
    case "move-tab-to-group":
      void useTabsStore.getState().moveTabsToGroup([action.tabId], action.groupId);
      return { ...NOTHING, changed: true };
    case "add-tabs-to-saved-group": {
      const { addTabToGroup } = useGroupsStore.getState();
      for (const tab of action.tabs) {
        addTabToGroup(action.savedGroupId, { title: tab.title, url: tab.url, favicon: tab.favIconUrl || "" });
      }
      return { ...NOTHING, changed: true };
    }
    case "save-tab-group": {
      const { createGroup, addTabToGroup } = useGroupsStore.getState();
      const savedGroupId = createGroup(action.name, action.color, true, useWorkspaceStore.getState().activeWorkspaceId);
      for (const tab of action.tabs) {
        addTabToGroup(savedGroupId, { title: tab.title, url: tab.url, favicon: tab.favIconUrl || "" });
      }
      return { ...NOTHING, changed: true };
    }
    case "ungroup-tab":
      void useTabsStore.getState().ungroupSpecificTabs([action.tabId]);
      return { ...NOTHING, changed: true };
  }
}
