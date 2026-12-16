// src/core/gesture-resolve.ts
// Pure drag-end decision function for the root gesture handler.
// Extracted so the branchy classification can be unit-tested without React or
// @use-gesture (the handler in useGestures.ts is otherwise all closure).
//
// Spec: docs/specs/2026-07-24-kiosk-navigation-gestures-spec.md — a gesture is
// classified by its ORIGIN zone at drag start (gesture-zones.ts) and resolved
// to exactly one action here. An assigned-arc origin OWNS its gesture: it never
// falls through to inner app behavior (sub-threshold = snap-back no-op).
//
// Spec v1 (2026-12-16, Nick): edges switch apps, the inner disc belongs to the
// app. Left edge dragged right = previous app, right edge dragged left = next
// app; an inner sideways swipe pages inside the app (or goes back from a
// drilled view); an inner vertical drag is the app's own scroll, never a nav
// action. Top edge = grid, bottom edge = quick settings, as before.

import type { NavMode } from './navigation';
import type { TouchZone } from './gesture-zones';
import { ARC_MIN_TRAVEL, COMMIT_PROGRESS } from './gesture-zones';

export const SWIPE_THRESHOLD = 50;
export const SWIPE_VELOCITY = 0.3;

export type DragAction =
  | { type: 'none' }
  | { type: 'hideSettings' }
  | { type: 'showSettings' }
  | { type: 'showGrid' }
  | { type: 'hideGrid' }
  | { type: 'page'; dir: 'next' | 'prev' }
  | { type: 'next' }
  | { type: 'prev' };

/** Decide the single action a completed drag maps to. Pure — the caller reads
 *  live nav state, passes it in, and dispatches the returned tag. */
export function resolveDragEnd(
  zone: TouchZone,
  mode: NavMode,
  settingsOpen: boolean,
  mx: number,
  my: number,
  vx: number,
  vy: number,
  sheetH: number,
): DragAction {
  // ---- Settings open: only dismissal gestures exist ----
  if (settingsOpen) {
    return my > SWIPE_THRESHOLD ? { type: 'hideSettings' } : { type: 'none' };
  }

  const absX = Math.abs(mx);
  const absY = Math.abs(my);
  const isVerticalSwipe =
    absY > absX && absY > SWIPE_THRESHOLD && Math.abs(vy) > SWIPE_VELOCITY;

  // ---- Grid open: swipe-up dismisses from ANY origin (incl. arcs) ----
  // Full-screen overlay ⇒ no rim-misfire risk; keeps the established gesture.
  if (mode === 'grid') {
    return isVerticalSwipe && my < 0 ? { type: 'hideGrid' } : { type: 'none' };
  }

  // ---- Arc gestures (system) — app mode, origin-in-arc + inward travel ≥ 80px ----
  if (mode === 'app' && zone === 'bottom-arc' && -my >= ARC_MIN_TRAVEL) {
    return -my / sheetH >= COMMIT_PROGRESS ? { type: 'showSettings' } : { type: 'none' };
  }
  if (mode === 'app' && zone === 'top-arc' && my >= ARC_MIN_TRAVEL) {
    return { type: 'showGrid' };
  }
  if (mode === 'app' && zone === 'left-arc' && mx >= ARC_MIN_TRAVEL && mx > absY) {
    return { type: 'prev' };
  }
  if (mode === 'app' && zone === 'right-arc' && -mx >= ARC_MIN_TRAVEL && -mx > absY) {
    return { type: 'next' };
  }

  // Every other arc origin owns its gesture: below threshold, or the wrong
  // direction for its edge, is a snap-back no-op.
  if (zone !== 'inner') return { type: 'none' };

  // Inner vertical: the app scrolls its own content (native overflow), the
  // shell does nothing.
  if (isVerticalSwipe) return { type: 'none' };

  if (mode !== 'app') return { type: 'none' };
  if (absX < SWIPE_THRESHOLD || Math.abs(vx) < SWIPE_VELOCITY) return { type: 'none' };
  // Content follows the finger: a swipe left brings the next page in.
  return { type: 'page', dir: mx < 0 ? 'next' : 'prev' };
}
