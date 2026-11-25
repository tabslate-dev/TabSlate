import { pointerWithin, type Collision, type CollisionDetection } from "@dnd-kit/core";

/** How far above or below a drop target the pointer may be and still count as on it, in px. */
export const DROP_GAP_TOLERANCE = 24;

/**
 * Drops on what is under the pointer. A shelf is several drop targets in a
 * column (its header and each of its rows) with gaps between them, so a
 * pointer in such a gap counts as on the nearest target above or below it,
 * within DROP_GAP_TOLERANCE, as long as it is between that target's left and
 * right edges. Anywhere else is empty space, where releasing cancels.
 */
export const pointerCollision: CollisionDetection = (args) => {
  const within = pointerWithin(args);
  if (within.length > 0 || !args.pointerCoordinates) {
    return within;
  }
  const { x, y } = args.pointerCoordinates;
  let nearest: Collision | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const container of args.droppableContainers) {
    const rect = args.droppableRects.get(container.id);
    if (!rect || x < rect.left || x > rect.right) {
      continue;
    }
    const distance = y < rect.top ? rect.top - y : y - rect.bottom;
    if (distance <= DROP_GAP_TOLERANCE && distance < nearestDistance) {
      nearest = { id: container.id, data: { droppableContainer: container, value: distance } };
      nearestDistance = distance;
    }
  }
  return nearest ? [nearest] : [];
};
