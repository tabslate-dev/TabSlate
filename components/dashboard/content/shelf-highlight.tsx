import { useTabsDndContext } from "@/components/dashboard/tabs-dnd-provider";
import { ACCEPTED_DRAG_TYPES } from "./droppable-band";
import type { BandRect } from "./row-metrics";

interface ShelfHighlightProps {
  /** The band of the collection under the pointer, in the list's coordinates; null when it has no rows here. */
  getRect: (collectionKey: string) => BandRect | null;
  /** Distance from the list's left and right edges. */
  insetX: number;
}

/**
 * The highlight of the shelf a drag is over. It is the only part of the list
 * that reads the drag context, so moving the pointer from one shelf to another
 * re-renders this element and no card. It is drawn before the rows, so cards
 * paint above it, and it takes no pointer events.
 */
export function ShelfHighlight({ getRect, insetX }: ShelfHighlightProps) {
  const { activeData, overCollectionId } = useTabsDndContext();
  if (!activeData || overCollectionId === null || !ACCEPTED_DRAG_TYPES.includes(activeData.type)) {
    return null;
  }
  const rect = getRect(overCollectionId);
  if (!rect) {
    return null;
  }
  return (
    <div
      aria-hidden="true"
      data-shelf-highlight={overCollectionId}
      className="pointer-events-none absolute rounded-[14px] bg-selection/[0.07] shadow-[inset_0_0_0_1.5px_var(--selection)]"
      style={{ top: rect.top, height: rect.height, left: insetX, right: insetX }}
    />
  );
}
