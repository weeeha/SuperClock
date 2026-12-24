import { useRef, type MouseEvent, type PointerEvent } from 'react';

/** How far a finger may travel and still be a tap. */
export const TAP_SLOP_PX = 12;

/** Click handlers that fire only for a tap in place, never for the click a
 *  swipe can end in: a voice session must never start from a swipe across a
 *  portrait or a face. */
export function useTap(onTap: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown: (e: PointerEvent) => {
      start.current = { x: e.clientX, y: e.clientY };
    },
    onClick: (e: MouseEvent) => {
      const s = start.current;
      start.current = null;
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > TAP_SLOP_PX) return;
      onTap();
    },
  };
}
