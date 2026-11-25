import { create } from "zustand";

interface ContentSummaryState {
  /** How many bookmarks the current page lists after filtering; null on pages that report none. */
  visibleCount: number | null;
  setVisibleCount: (count: number | null) => void;
}

/** What the page under the top bar tells it. Memory only. */
export const useContentSummaryStore = create<ContentSummaryState>()((set) => ({
  visibleCount: null,
  setVisibleCount: (visibleCount) => set({ visibleCount }),
}));
