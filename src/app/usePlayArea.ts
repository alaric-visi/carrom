import { useLayoutEffect, useState, type RefObject } from 'react';
import type { Rect } from '../render/cameraFit';

const same = (a: Rect | null, b: Rect) =>
  a !== null && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/**
 * The play area's place within the game's frame, kept up to date as the
 * screen changes shape. Null until first measured.
 */
export function usePlayArea(
  area: RefObject<HTMLElement | null>,
  frame: RefObject<HTMLElement | null>,
): Rect | null {
  const [rect, setRect] = useState<Rect | null>(null);

  useLayoutEffect(() => {
    const element = area.current;
    const container = frame.current;
    if (!element || !container) return;
    // Called once straight after observing starts, and again on every resize.
    const observer = new ResizeObserver(() => {
      const inner = element.getBoundingClientRect();
      const outer = container.getBoundingClientRect();
      const next = {
        x: inner.left - outer.left,
        y: inner.top - outer.top,
        width: inner.width,
        height: inner.height,
      };
      setRect((previous) => (same(previous, next) ? previous : next));
    });
    observer.observe(element);
    observer.observe(container);
    return () => {
      observer.disconnect();
    };
  }, [area, frame]);

  return rect;
}
