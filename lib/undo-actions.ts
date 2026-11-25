import { translateMessage, type MessageRef, type Translate } from "@/lib/message-ref";
import { resolveRestoreCollectionId } from "@/lib/restore-target";
import { getActiveWorkspaceCollections, resolveActiveWorkspaceCollectionTarget } from "@/lib/workspace-visibility";
import type { ActionNoticeContent, ActionNoticeLink } from "@/store/action-notice-store";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useWorkspaceStore } from "@/store/workspace-store";

/** How an undo went: bookmarks put back, and bookmarks left alone because they changed since. */
export interface UndoOutcome {
  undone: number;
  skipped: number;
}

export interface MovedBookmark {
  id: string;
  fromCollectionId: string;
}

export interface TrashedBookmarkOrigin {
  id: string;
  collectionId: string;
}

/**
 * Moves bookmarks back to the collection each came from. A bookmark is put
 * back only while it is still in `targetCollectionId` and its old collection
 * is still usable; "" (uncategorized) always is.
 */
export function undoMove(moved: readonly MovedBookmark[], targetCollectionId: string): UndoOutcome {
  const workspace = useWorkspaceStore.getState();
  const store = useBookmarksStore.getState();
  const patches = moved
    .filter((entry) => store.bookmarks.get(entry.id)?.collectionId === targetCollectionId)
    .filter((entry) => entry.fromCollectionId === "" || resolveActiveWorkspaceCollectionTarget(
      entry.fromCollectionId,
      workspace.activeWorkspaceId,
      workspace.workspaces,
      workspace.collections,
    ) !== undefined)
    .map((entry) => ({ id: entry.id, patch: { collectionId: entry.fromCollectionId } }));
  store.updateBookmarks(patches);
  return { undone: patches.length, skipped: moved.length - patches.length };
}

/** Removes the favorite mark from the bookmarks an action favorited, as long as they still carry it. */
export function undoFavorite(ids: readonly string[]): UndoOutcome {
  const store = useBookmarksStore.getState();
  const patches = ids
    .filter((id) => store.bookmarks.get(id)?.isFavorite === true)
    .map((id) => ({ id, patch: { isFavorite: false } }));
  store.updateBookmarks(patches);
  return { undone: patches.length, skipped: ids.length - patches.length };
}

/** Brings back the bookmarks that are still in the archive. */
export async function undoArchive(ids: readonly string[]): Promise<UndoOutcome> {
  const undone = await useBookmarksStore.getState().restoreBookmarksFromArchive(ids);
  return { undone, skipped: ids.length - undone };
}

/**
 * Brings back the bookmarks that are still in the trash. Each returns to its
 * own collection, or, when that is gone, to where the Trash page would put it.
 */
export async function undoTrash(trashed: readonly TrashedBookmarkOrigin[]): Promise<UndoOutcome> {
  const workspace = useWorkspaceStore.getState();
  const active = getActiveWorkspaceCollections(workspace.activeWorkspaceId, workspace.workspaces, workspace.collections);
  const entries = trashed.map((entry) => ({
    id: entry.id,
    collectionId: entry.collectionId === ""
      ? ""
      : resolveRestoreCollectionId(entry.collectionId, active, workspace.collections),
  }));
  const undone = await useBookmarksStore.getState().restoreBookmarksFromTrash(entries);
  return { undone, skipped: trashed.length - undone };
}

/** Undoes saving tabs: the bookmarks the save created, if still active, go to the trash. */
export function undoSaveTabs(createdIds: readonly string[]): UndoOutcome {
  const store = useBookmarksStore.getState();
  const remaining = createdIds.filter((id) => store.bookmarks.has(id));
  store.trashBookmarks(remaining);
  return { undone: remaining.length, skipped: createdIds.length - remaining.length };
}

/** The message that reports an undo. */
export function describeUndoOutcome(outcome: UndoOutcome): MessageRef {
  if (outcome.skipped === 0) {
    return { key: "actionNotice_undone", args: [] };
  }
  if (outcome.undone === 0) {
    return { key: "actionNotice_undoNothing", args: [] };
  }
  return { key: "actionNotice_undonePartial", args: [String(outcome.undone), String(outcome.skipped)] };
}

/** Wraps an undo so that it answers with the notice that reports its result. */
export function reportingUndo(
  t: Translate,
  run: () => UndoOutcome | Promise<UndoOutcome>,
  link?: ActionNoticeLink,
): () => Promise<ActionNoticeContent> {
  return async () => {
    const outcome = await run();
    return {
      tone: outcome.undone > 0 ? "success" : "info",
      message: translateMessage(t, describeUndoOutcome(outcome)),
      link: outcome.undone > 0 ? link : undefined,
    };
  };
}
