import * as React from "react";

const DEFAULT_RELEASE_DELAY_MS = 600;

export interface SettledHeight<T extends HTMLElement> {
  /**
   * Callback ref: attach to the element to measure. The hook follows the
   * element when it mounts after the first render or is replaced by a new node,
   * and measures each one as soon as it attaches.
   */
  ref: (element: T | null) => void;
  /** The element's last settled `offsetHeight` in px; 0 before the first measurement. */
  height: number;
  /** Stop following size changes and keep the current height, until released or the element detaches. */
  hold: () => void;
  /** Follow size changes again after the release delay, then measure once. */
  release: () => void;
}

/**
 * Tracks an element's height, except while it is held.
 *
 * The sidebar uses this for the floating quota overlay: the card grows while
 * the pointer is on it, and the rows above must keep clearing its collapsed
 * height instead of following the growth. The release waits for the card's
 * collapse animation to end before measuring again.
 *
 * In a narrow window the sidebar renders inside a sheet, so the overlay mounts
 * when the sheet opens and is replaced when the window crosses the breakpoint.
 * The element is therefore state rather than a ref object, and observing is
 * re-established whenever it changes.
 */
export function useSettledHeight<T extends HTMLElement>(
  releaseDelayMs: number = DEFAULT_RELEASE_DELAY_MS,
): SettledHeight<T> {
  const [element, setElement] = React.useState<T | null>(null);
  const [height, setHeight] = React.useState(0);
  // The attached element for code that runs outside render: a release timer can fire after a replacement.
  const elementRef = React.useRef<T | null>(null);
  const heldRef = React.useRef(false);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const ref = React.useCallback((node: T | null) => {
    elementRef.current = node;
    if (!node) {
      // The hovered quota card is gone with its element, so the hold ends too.
      heldRef.current = false;
    }
    setElement(node);
  }, []);

  const measure = React.useCallback(() => {
    const current = elementRef.current;
    if (!current || heldRef.current) {
      return;
    }
    setHeight(current.offsetHeight);
  }, []);

  React.useLayoutEffect(() => {
    if (!element) {
      return;
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [element, measure]);

  // A pending release must survive an element change, so only unmounting cancels it.
  React.useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const hold = React.useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    heldRef.current = true;
  }, []);

  const release = React.useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      heldRef.current = false;
      measure();
    }, releaseDelayMs);
  }, [measure, releaseDelayMs]);

  return { ref, height, hold, release };
}
