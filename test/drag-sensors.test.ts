// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { MousePress, TouchPress } from "@/lib/drag-sensors";
import { setupDom, teardownDom } from "./helpers/dom-environment";

let sensors: typeof import("@/lib/drag-sensors");

beforeAll(async () => {
  setupDom();
  sensors = await import("@/lib/drag-sensors");
});

afterAll(async () => {
  await teardownDom();
});

beforeEach(() => {
  document.body.innerHTML = `
    <div id="card">
      <span id="title">Title</span>
      <button id="badge" data-no-drag><span id="badge-icon">v</span></button>
      <input id="field" />
      <div id="editable" contenteditable="true"><span id="editable-text">text</span></div>
      <div id="not-editable" contenteditable="false">fixed</div>
    </div>
    <div role="menu"><div id="menu-item">Archive</div></div>
    <div role="dialog"><p id="popover-text">Notes</p></div>
  `;
});

const element = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (!found) {
    throw new Error(`No element #${id}`);
  }
  return found;
};

function mouseDown(target: EventTarget, button = 0): MousePress {
  return { nativeEvent: { target, button } };
}

function touchStart(target: EventTarget, touches: number): TouchPress {
  return { nativeEvent: { target, touches: { length: touches } } };
}

describe("canStartDragFrom", () => {
  test("allows the card itself and its plain content", () => {
    expect(sensors.canStartDragFrom(element("card"))).toBe(true);
    expect(sensors.canStartDragFrom(element("title"))).toBe(true);
    expect(sensors.canStartDragFrom(element("not-editable"))).toBe(true);
  });

  test("allows a text node inside plain content and refuses one inside a control", () => {
    const titleText = element("title").firstChild;
    const badgeText = element("badge-icon").firstChild;
    expect(sensors.canStartDragFrom(titleText)).toBe(true);
    expect(sensors.canStartDragFrom(badgeText)).toBe(false);
  });

  test("refuses controls marked data-no-drag and anything inside them", () => {
    expect(sensors.canStartDragFrom(element("badge"))).toBe(false);
    expect(sensors.canStartDragFrom(element("badge-icon"))).toBe(false);
  });

  test("refuses text fields and editable content", () => {
    expect(sensors.canStartDragFrom(element("field"))).toBe(false);
    expect(sensors.canStartDragFrom(element("editable-text"))).toBe(false);
  });

  test("refuses open menus and popovers", () => {
    expect(sensors.canStartDragFrom(element("menu-item"))).toBe(false);
    expect(sensors.canStartDragFrom(element("popover-text"))).toBe(false);
  });

  test("allows a press with no target", () => {
    expect(sensors.canStartDragFrom(null)).toBe(true);
  });
});

describe("DashboardMouseSensor", () => {
  test("listens for mouse presses", () => {
    expect(sensors.DashboardMouseSensor.activators.map((activator) => activator.eventName)).toEqual(["onMouseDown"]);
  });

  test("starts from the card with the left button only", () => {
    const [activator] = sensors.DashboardMouseSensor.activators;
    expect(activator.handler(mouseDown(element("title")))).toBe(true);
    expect(activator.handler(mouseDown(element("title"), 1))).toBe(false);
    expect(activator.handler(mouseDown(element("title"), 2))).toBe(false);
  });

  test("does not start from a control or an open menu", () => {
    const [activator] = sensors.DashboardMouseSensor.activators;
    expect(activator.handler(mouseDown(element("badge")))).toBe(false);
    expect(activator.handler(mouseDown(element("menu-item")))).toBe(false);
  });
});

describe("DashboardTouchSensor", () => {
  test("listens for touches", () => {
    expect(sensors.DashboardTouchSensor.activators.map((activator) => activator.eventName)).toEqual(["onTouchStart"]);
  });

  test("starts from the card with one finger only", () => {
    const [activator] = sensors.DashboardTouchSensor.activators;
    expect(activator.handler(touchStart(element("title"), 1))).toBe(true);
    expect(activator.handler(touchStart(element("title"), 2))).toBe(false);
    expect(activator.handler(touchStart(element("badge"), 1))).toBe(false);
  });
});

describe("activation constraints", () => {
  test("a mouse drag starts after 5px, a touch drag after a 250ms hold", () => {
    expect(sensors.MOUSE_DRAG_CONSTRAINT).toEqual({ distance: 5 });
    expect(sensors.TOUCH_DRAG_CONSTRAINT).toEqual({ delay: 250, tolerance: 5 });
  });
});
