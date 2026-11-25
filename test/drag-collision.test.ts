// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import type { Active, ClientRect, DroppableContainer } from "@dnd-kit/core";
import { DROP_GAP_TOLERANCE, pointerCollision } from "@/lib/drag-collision";

function rect(left: number, top: number, width: number, height: number): ClientRect {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

function container(id: string): DroppableContainer {
  return { id, key: id, data: { current: undefined }, disabled: false, node: { current: null }, rect: { current: null } };
}

const active: Active = { id: "card", data: { current: undefined }, rect: { current: { initial: null, translated: null } } };

/** Two rows of one shelf with a 12px gap, and a sidebar row far to the left. */
const rects = new Map<string, ClientRect>([
  ["row-0", rect(300, 100, 600, 80)],
  ["row-1", rect(300, 192, 600, 80)],
  ["sidebar", rect(0, 100, 200, 32)],
]);

function collide(x: number, y: number): string[] {
  return pointerCollision({
    active,
    collisionRect: rect(x, y, 10, 10),
    droppableRects: rects,
    droppableContainers: [...rects.keys()].map(container),
    pointerCoordinates: { x, y },
  }).map((collision) => String(collision.id));
}

describe("pointerCollision", () => {
  test("a pointer on a target drops there", () => {
    expect(collide(400, 120)).toEqual(["row-0"]);
    expect(collide(100, 110)).toEqual(["sidebar"]);
  });

  test("a pointer in the gap between two rows drops on the nearer row", () => {
    expect(collide(400, 183)).toEqual(["row-0"]);
    expect(collide(400, 189)).toEqual(["row-1"]);
  });

  test("a pointer just above or below a target still drops on it", () => {
    expect(collide(400, 100 - DROP_GAP_TOLERANCE)).toEqual(["row-0"]);
    expect(collide(400, 272 + DROP_GAP_TOLERANCE)).toEqual(["row-1"]);
  });

  test("empty space beyond the tolerance or beside a target drops nowhere", () => {
    expect(collide(400, 100 - DROP_GAP_TOLERANCE - 1)).toEqual([]);
    expect(collide(250, 120)).toEqual([]);
  });

  test("without pointer coordinates nothing collides", () => {
    expect(pointerCollision({
      active,
      collisionRect: rect(400, 120, 10, 10),
      droppableRects: rects,
      droppableContainers: [...rects.keys()].map(container),
      pointerCoordinates: null,
    })).toEqual([]);
  });
});
