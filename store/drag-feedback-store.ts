import { create } from "zustand";

/** How long a landed bookmark stays highlighted, in ms. */
export const LANDED_HIGHLIGHT_MS = 700;

interface DragFeedbackState {
  /** Whether a drag is in progress. */
  dragging: boolean;
  /** Bookmarks the current drag carries. Replaced, never mutated. */
  draggedIds: ReadonlySet<string>;
  /** The bookmark whose card the drag started from, or null for a tab or a tab group. */
  sourceId: string | null;
  /** Bookmarks that just landed. Replaced, never mutated. */
  landedIds: ReadonlySet<string>;
  /** The collection the landed bookmarks went to, or null. */
  landedCollectionId: string | null;
  startDrag: (bookmarkIds: readonly string[], sourceId: string | null) => void;
  endDrag: () => void;
  /** Highlights a drop's results for LANDED_HIGHLIGHT_MS. */
  markLanded: (bookmarkIds: readonly string[], collectionId: string | null) => void;
}

const NONE: ReadonlySet<string> = new Set<string>();

let _landedTimer: ReturnType<typeof setTimeout> | null = null;

/** What the cards, shelves and toolbars show during and right after a drag. Never persisted. */
export const useDragFeedbackStore = create<DragFeedbackState>()((set) => ({
  dragging: false,
  draggedIds: NONE,
  sourceId: null,
  landedIds: NONE,
  landedCollectionId: null,

  startDrag: (bookmarkIds, sourceId) => set({
    dragging: true,
    draggedIds: bookmarkIds.length > 0 ? new Set(bookmarkIds) : NONE,
    sourceId,
  }),

  endDrag: () => set((state) => (
    state.dragging || state.draggedIds.size > 0 || state.sourceId !== null
      ? { dragging: false, draggedIds: NONE, sourceId: null }
      : state
  )),

  markLanded: (bookmarkIds, collectionId) => {
    if (_landedTimer) {
      clearTimeout(_landedTimer);
      _landedTimer = null;
    }
    if (bookmarkIds.length === 0) {
      set({ landedIds: NONE, landedCollectionId: null });
      return;
    }
    set({ landedIds: new Set(bookmarkIds), landedCollectionId: collectionId });
    _landedTimer = setTimeout(() => {
      _landedTimer = null;
      set({ landedIds: NONE, landedCollectionId: null });
    }, LANDED_HIGHLIGHT_MS);
  },
}));
