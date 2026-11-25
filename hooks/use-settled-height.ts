import * as React from "react";

const DEFAULT_RELEASE_DELAY_MS = 600;

export interface SettledHeight<T extends HTMLElement> {
  /** Attach to the element to measure. */
  ref: React.RefObject<T | null>;
  /** The element's last settled `offsetHeight` in px; 0 before the first measurement. */
  height: number;
  /** Stop following size changes and keep the current height. */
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
 */
export function useSettledHeight<T extends HTMLElement>(
  releaseDelayMs: number = DEFAULT_RELEASE_DELAY_MS,
): SettledHeight<T> {
  const ref = React.useRef<T | null>(null);
  const [height, setHeight] = React.useState(0);
  const heldRef = React.useRef(false);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const measure = React.useCallback(() => {
    const element = ref.current;
    if (!element || heldRef.current) {
      return;
    }
    setHeight(element.offsetHeight);
  }, []);

  React.useLayoutEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [measure]);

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
