import { MouseSensor, TouchSensor } from "@dnd-kit/core";

/**
 * Places a press must not start a drag from: controls marked `data-no-drag`
 * (selection badge, card actions, tags, notes), open menus and popovers, and
 * text fields. Menus and popovers render in portals, but React still bubbles
 * their presses to the draggable they belong to.
 */
const NO_DRAG_SELECTOR = [
  "[data-no-drag]",
  '[role="menu"]',
  '[role="dialog"]',
  "input",
  "textarea",
  "select",
  '[contenteditable]:not([contenteditable="false"])',
].join(", ");

/** Whether a press on `target` may start a drag. */
export function canStartDragFrom(target: EventTarget | null): boolean {
  if (!(target instanceof Node)) {
    return true;
  }
  const element = target instanceof Element ? target : target.parentElement;
  return element === null || element.closest(NO_DRAG_SELECTOR) === null;
}

/** The part of a React mouse event the mouse activator reads. */
export interface MousePress {
  nativeEvent: { target: EventTarget | null; button: number };
}

/** The part of a React touch event the touch activator reads. */
export interface TouchPress {
  nativeEvent: { target: EventTarget | null; touches: { length: number } };
}

/** A mouse drag starts once the pointer has moved this far, so a plain click still opens the card. */
export const MOUSE_DRAG_CONSTRAINT = { distance: 5 };

/** A touch drag starts after a hold; moving further than the tolerance first means the user is scrolling. */
export const TOUCH_DRAG_CONSTRAINT = { delay: 250, tolerance: 5 };

/**
 * dnd-kit's MouseSensor for the dashboard: left button only, and never from a
 * place `canStartDragFrom` rules out. A pen is reported as a mouse.
 */
export class DashboardMouseSensor extends MouseSensor {
  static activators = [
    {
      eventName: "onMouseDown" as const,
      handler: ({ nativeEvent: event }: MousePress): boolean => {
        if (event.button !== 0) {
          return false;
        }
        return canStartDragFrom(event.target);
      },
    },
  ];
}

/** dnd-kit's TouchSensor for the dashboard: one finger, and never from a place `canStartDragFrom` rules out. */
export class DashboardTouchSensor extends TouchSensor {
  static activators = [
    {
      eventName: "onTouchStart" as const,
      handler: ({ nativeEvent: event }: TouchPress): boolean => {
        if (event.touches.length > 1) {
          return false;
        }
        return canStartDragFrom(event.target);
      },
    },
  ];
}
