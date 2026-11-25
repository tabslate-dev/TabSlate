import * as React from "react";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useDragFeedbackStore } from "@/store/drag-feedback-store";
import { useSelectionStore } from "@/store/selection-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { isEditableTarget } from "@/lib/editable-target";

/**
 * Ties the selection to the view that shows it. The selection keeps only
 * bookmarks still in `viewOrder`; it clears when the active workspace,
 * selected collection, tags, filter or search change, when the view unmounts
 * (a route change), and on Esc, unless another component handled the key
 * (Radix calls preventDefault when it closes a menu or dialog), it came
 * from a field, or a drag is in progress (Esc then only cancels the drag).
 */
export function useSelectionScope(viewOrder: readonly string[]): void {
  const retain = useSelectionStore((s) => s.retain);
  const clear = useSelectionStore((s) => s.clear);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const selectedCollection = useBookmarksStore((s) => s.selectedCollection);
  const selectedTags = useBookmarksStore((s) => s.selectedTags);
  const filterType = useBookmarksStore((s) => s.filterType);
  const searchQuery = useBookmarksStore((s) => s.searchQuery);

  React.useEffect(() => {
    clear();
  }, [activeWorkspaceId, selectedCollection, selectedTags, filterType, searchQuery, clear]);

  React.useEffect(() => () => clear(), [clear]);

  React.useEffect(() => {
    retain(viewOrder);
  }, [viewOrder, retain]);

  React.useEffect(() => {
    // dnd-kit cancels a drag on Esc from a document listener and ends it
    // synchronously, before this window listener runs. The capture phase sees
    // the key first, while the drag is still in progress.
    let escapeDuringDrag = false;
    const handleKeyDownCapture = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        escapeDuringDrag = useDragFeedbackStore.getState().dragging;
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || isEditableTarget(event.target)) {
        return;
      }
      if (escapeDuringDrag || useDragFeedbackStore.getState().dragging) {
        return;
      }
      clear();
    };
    window.addEventListener("keydown", handleKeyDownCapture, true);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDownCapture, true);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [clear]);
}
