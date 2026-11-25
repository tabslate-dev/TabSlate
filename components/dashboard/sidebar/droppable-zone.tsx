import type * as React from "react";
import { useDroppable } from "@dnd-kit/core";
import { useTabsDndContext } from "@/components/dashboard/tabs-dnd-provider";
import { cn } from "@/lib/utils";

/**
 * The look of a sidebar drop target while releasing on it would change data:
 * a tint, an inset outline, and the row's leading icon in the selection colour.
 */
export const SIDEBAR_DROP_HIGHLIGHT =
  "bg-selection/[0.07] shadow-[inset_0_0_0_1.5px_var(--selection)] [&_a>svg:first-child]:text-selection";

interface DroppableZoneProps {
  id: string;
  children: React.ReactNode;
}

/**
 * A sidebar drop target: a collection row, All bookmarks, or the saved tab
 * groups. It is highlighted only while it is the target under the pointer and
 * the drop policy says releasing there would change data. It owns its drag
 * subscription, so the sidebar itself does not re-render during a drag.
 */
export function DroppableZone({ id, children }: DroppableZoneProps) {
  const { setNodeRef } = useDroppable({ id });
  const { highlightedDropId } = useTabsDndContext();
  return (
    <div
      ref={setNodeRef}
      data-drop-target={id}
      className={cn("rounded-md transition-colors duration-[120ms]", highlightedDropId === id && SIDEBAR_DROP_HIGHLIGHT)}
    >
      {children}
    </div>
  );
}
