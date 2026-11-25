// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Active, ClientRect } from "@dnd-kit/core";
import type { DropAnimationArgs } from "@/lib/drag-overlay";
import { setupDom, teardownDom } from "./helpers/dom-environment";

let overlay: typeof import("@/lib/drag-overlay");

beforeAll(async () => {
  setupDom();
  overlay = await import("@/lib/drag-overlay");
});

afterAll(async () => {
  await teardownDom();
});

function rect(left: number, top: number, width: number, height: number): ClientRect {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

function active(initial: ClientRect | null): Active {
  return { id: "card", data: { current: undefined }, rect: { current: { initial, translated: null } } };
}

const press = (x: number, y: number) => new MouseEvent("mousedown", { clientX: x, clientY: y });
const moved = { x: 30, y: 40, scaleX: 1, scaleY: 1 };

function snap(source: ClientRect, pointerX: number, pointerY: number) {
  return overlay.snapPreviewToPointer({
    activatorEvent: press(pointerX, pointerY),
    active: active(source),
    activeNodeRect: source,
    draggingNodeRect: null,
    containerNodeRect: null,
    over: null,
    overlayNodeRect: null,
    scrollableAncestors: [],
    scrollableAncestorRects: [],
    transform: moved,
    windowRect: null,
  });
}

describe("previewWidth", () => {
  test("follows the dragged item between 200 and 280px", () => {
    expect(overlay.previewWidth(120)).toBe(200);
    expect(overlay.previewWidth(240)).toBe(240);
    expect(overlay.previewWidth(900)).toBe(280);
  });
});

describe("snapPreviewToPointer", () => {
  test("leaves the preview alone when the press was near the item's top-left corner", () => {
    expect(snap(rect(100, 100, 240, 80), 110, 120)).toEqual(moved);
  });

  test("brings the preview to a press far into a wide list row", () => {
    // Pressed 600px into the row: the 280px preview keeps the pointer 256px in.
    expect(snap(rect(100, 100, 900, 36), 700, 118)).toEqual({ ...moved, x: 30 + 600 - 256 });
  });

  test("keeps the pointer within 40px of the preview's top edge", () => {
    expect(snap(rect(100, 100, 240, 300), 110, 300)).toEqual({ ...moved, y: 40 + 200 - 40 });
  });

  test("leaves the transform alone without a press", () => {
    expect(overlay.snapPreviewToPointer({
      activatorEvent: null,
      active: active(rect(0, 0, 240, 80)),
      activeNodeRect: null,
      draggingNodeRect: null,
      containerNodeRect: null,
      over: null,
      overlayNodeRect: null,
      scrollableAncestors: [],
      scrollableAncestorRects: [],
      transform: moved,
      windowRect: null,
    })).toEqual(moved);
  });
});

describe("createDropAnimation", () => {
  interface Played {
    keyframes: Keyframe[];
    options: KeyframeAnimationOptions;
  }

  function play(outcome: "landed" | "returned", reducedMotion = false): Played[] {
    const played: Played[] = [];
    const node = document.createElement("div");
    node.animate = (keyframes: Keyframe[] | PropertyIndexedKeyframes | null, options?: number | KeyframeAnimationOptions) => {
      played.push({
        keyframes: Array.isArray(keyframes) ? keyframes : [],
        options: typeof options === "object" ? options : {},
      });
      return new Animation();
    };
    const args: DropAnimationArgs = {
      active: { rect: rect(100, 100, 240, 80) },
      dragOverlay: { node, rect: rect(400, 300, 240, 52) },
      transform: { x: 300, y: 200, scaleX: 1, scaleY: 1 },
    };
    void overlay.createDropAnimation(() => outcome, () => reducedMotion)(args);
    return played;
  }

  test("a drop that changed data fades the preview out where it is", () => {
    const [animation] = play("landed");
    expect(animation.options.duration).toBe(overlay.LANDED_FADE_MS);
    expect(animation.keyframes.map((frame) => frame.opacity)).toEqual([1, 0]);
    expect(animation.keyframes[0].transform).toBe(animation.keyframes[1].transform);
  });

  test("a cancelled drop flies the preview back to where the drag started", () => {
    const [animation] = play("returned");
    expect(animation.options.duration).toBe(overlay.RETURN_MS);
    expect(animation.keyframes[0].transform).toBe("translate3d(300px, 200px, 0) scaleX(1) scaleY(1)");
    expect(animation.keyframes[1].transform).toBe("translate3d(0px, 0px, 0) scaleX(1) scaleY(1)");
  });

  test("with reduced motion nothing animates", () => {
    expect(play("landed", true)).toEqual([]);
    expect(play("returned", true)).toEqual([]);
  });
});
