import type { ClientRect, Modifier } from "@dnd-kit/core";
import { CSS, getEventCoordinates, type Transform } from "@dnd-kit/utilities";

/** The drag preview is the dragged item's width, kept between these bounds, in px. */
export const PREVIEW_MIN_WIDTH = 200;
export const PREVIEW_MAX_WIDTH = 280;
/** At least this much of the preview stays to the right of the pointer, in px. */
export const POINTER_INSET_X = 24;
/** The pointer is never further than this below the preview's top edge, in px. */
export const POINTER_MAX_OFFSET_Y = 40;
/** After a drop that changed data, the preview fades out in place. */
export const LANDED_FADE_MS = 160;
/** After a cancelled drop, the preview flies back to where the drag started. */
export const RETURN_MS = 200;

/** The width of the drag preview for an item of the given width. */
export function previewWidth(sourceWidth: number): number {
  return Math.min(PREVIEW_MAX_WIDTH, Math.max(PREVIEW_MIN_WIDTH, sourceWidth));
}

/**
 * Keeps the preview next to the pointer. dnd-kit places the overlay where the
 * dragged item was, so a press far into a wide card or a list row would leave
 * the smaller preview far from the pointer. This moves the preview so the
 * pointer keeps its place inside it, but never further in than the preview
 * allows.
 */
export const snapPreviewToPointer: Modifier = ({ activatorEvent, active, activeNodeRect, transform }) => {
  const start = active?.rect.current.initial ?? activeNodeRect;
  if (!activatorEvent || !start) {
    return transform;
  }
  const pointer = getEventCoordinates(activatorEvent);
  if (!pointer) {
    return transform;
  }
  const grabX = pointer.x - start.left;
  const grabY = pointer.y - start.top;
  const keepX = Math.max(0, Math.min(grabX, previewWidth(start.width) - POINTER_INSET_X));
  const keepY = Math.max(0, Math.min(grabY, POINTER_MAX_OFFSET_Y));
  return { ...transform, x: transform.x + grabX - keepX, y: transform.y + grabY - keepY };
};

/** "landed": the drop changed data. "returned": it was cancelled or could not be done. */
export type DropOutcome = "landed" | "returned";

/** The part of dnd-kit's drop animation arguments the animation reads. */
export interface DropAnimationArgs {
  active: { rect: ClientRect };
  dragOverlay: { node: HTMLElement; rect: ClientRect };
  /** The overlay's transform when the pointer was released. */
  transform: Transform;
}

export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The preview's animation when the pointer is released. dnd-kit picks the
 * animation it was given in an earlier render, so the outcome is read when the
 * animation starts, not passed in. With reduced motion the preview just goes.
 */
export function createDropAnimation(
  getOutcome: () => DropOutcome,
  reducedMotion: () => boolean = prefersReducedMotion,
): (args: DropAnimationArgs) => Promise<void> | undefined {
  return ({ active, dragOverlay, transform }) => {
    if (reducedMotion() || typeof dragOverlay.node.animate !== "function") {
      return undefined;
    }
    const from = CSS.Transform.toString(transform);
    const landed = getOutcome() === "landed";
    const keyframes: Keyframe[] = landed
      ? [{ opacity: 1, transform: from }, { opacity: 0, transform: from }]
      : [
          { transform: from },
          {
            transform: CSS.Transform.toString({
              ...transform,
              x: transform.x - (dragOverlay.rect.left - active.rect.left),
              y: transform.y - (dragOverlay.rect.top - active.rect.top),
            }),
          },
        ];
    const animation = dragOverlay.node.animate(keyframes, {
      duration: landed ? LANDED_FADE_MS : RETURN_MS,
      easing: landed ? "ease-out" : "cubic-bezier(0.2, 0, 0, 1)",
      fill: "forwards",
    });
    return new Promise<void>((resolve) => {
      animation.onfinish = () => resolve();
    });
  };
}
