import type * as React from "react";
import { useDroppable } from "@dnd-kit/core";
import { contentCollectionDropId } from "@/lib/drop-ids";
import { UNCATEGORIZED_SHELF_ID } from "@/lib/shelf-rows";

/** The drag types a collection accepts. */
export const ACCEPTED_DRAG_TYPES: readonly string[] = ["tab", "tab-group", "bookmark"];

/**
 * The collection a band's drop resolves to. The uncategorized shelf and ""
 * have no collection behind them, so they borrow the "all" sentinel the drop
 * handler already resolves to the default collection.
 */
export function bandCollectionKey(collectionId: string): string {
  return collectionId === UNCATEGORIZED_SHELF_ID || collectionId === "" ? "all" : collectionId;
}

export function bandDropId(collectionId: string, suffix?: string): string {
  return contentCollectionDropId(bandCollectionKey(collectionId), suffix);
}

interface DroppableBandProps {
  collectionId: string;
  /** Keeps the dnd-kit id of each row of a collection unique. */
  suffix: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * One row of a collection, registered as a drop target.
 *
 * It must never be the element the virtual list positions. dnd-kit measures
 * droppables with `getTransformAgnosticClientRect`, which strips the element's
 * own CSS transform, so a row carrying the list's `translateY` would be
 * measured at the top of the list and the pointer would never land in it. The
 * positioned wrapper goes around this element.
 */
export function DroppableBand({ collectionId, suffix, className, style, children }: DroppableBandProps) {
  const { setNodeRef } = useDroppable({ id: bandDropId(collectionId, suffix) });
  return (
    <div ref={setNodeRef} className={className} style={style}>
      {children}
    </div>
  );
}
