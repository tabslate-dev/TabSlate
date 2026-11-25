import { defaultRangeExtractor, type Range } from "@tanstack/react-virtual";

/** The last sticky row at or above the first visible row: the one that sticks to the top. */
export function activeStickyIndex(stickyIndexes: readonly number[], startIndex: number): number | null {
  let active: number | null = null;
  for (const index of stickyIndexes) {
    if (index > startIndex) {
      break;
    }
    active = index;
  }
  return active;
}

/**
 * A range extractor that also renders the active sticky row and every pinned
 * row. `getStickyIndexes` returns ascending indexes; both getters are read on
 * each call, so they can follow the latest rows without a new extractor.
 */
export function createRangeExtractor(
  getStickyIndexes: () => readonly number[],
  getPinnedIndexes: () => readonly number[],
): (range: Range) => number[] {
  return (range) => {
    const indexes = new Set(defaultRangeExtractor(range));
    const sticky = activeStickyIndex(getStickyIndexes(), range.startIndex);
    if (sticky !== null) {
      indexes.add(sticky);
    }
    for (const pinned of getPinnedIndexes()) {
      if (pinned >= 0 && pinned < range.count) {
        indexes.add(pinned);
      }
    }
    return [...indexes].sort((a, b) => a - b);
  };
}
