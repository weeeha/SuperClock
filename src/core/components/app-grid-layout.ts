import { APP_ICONS } from '../../shared/app-icons';

// The app switcher's shape (spec v1 "App switcher", 2026-12-16), kept apart
// from the component so react-refresh stays happy and AppGrid.test.tsx can pin
// it without rendering.
//
// The switcher is a carousel on a shallow arc: the app you came from sits in
// the middle, large enough to read as itself, and its neighbours shrink toward
// the bezel in swipe order. Only SLOTS cards exist at once, so at most five
// real previews are ever mounted (SW-2). It replaced rows of 3, 4, 4, 4, 3 icon
// tiles, whose outline read as a broken circle on the round panel.

/** Offsets from the centre card that get a card, left to right. */
export const SLOT_OFFSETS = [-2, -1, 0, 1, 2] as const;
export type SlotOffset = (typeof SLOT_OFFSETS)[number];

/** The outer pair (|offset| 2) sits half under the bezel on purpose: a hint
 *  that the carousel goes on, not a card to read (SW-4).
 *  Geometry per |offset|, in vmin of the 1080 disc: card diameter, centre x
 *  distance from the disc centre, and drop below the centre line (the arc). */
export const SLOT_GEOMETRY: Record<0 | 1 | 2, { size: number; x: number; y: number }> = {
  0: { size: 42, x: 0, y: -4 },
  1: { size: 20, x: 32, y: 3 },
  2: { size: 10, x: 46, y: 13 },
};

export interface SwitcherCard {
  id: string;
  offset: SlotOffset;
  icon: string;
}

/** Cards for a carousel centred on `order[centre]`. Wraps around, so the
 *  first app's left neighbour is the last app; with fewer apps than slots the
 *  outer slots are left empty rather than showing an app twice. */
export function switcherCards(order: readonly string[], centre: number): SwitcherCard[] {
  const n = order.length;
  if (n === 0) return [];
  const c = ((centre % n) + n) % n;
  const half = Math.floor(Math.min(n, SLOT_OFFSETS.length) / 2);
  const cards: SwitcherCard[] = [];
  for (const offset of SLOT_OFFSETS) {
    if (Math.abs(offset) > half) continue;
    if (n % 2 === 0 && n < SLOT_OFFSETS.length && offset === half) continue; // even count: no double
    const id = order[(((c + offset) % n) + n) % n];
    cards.push({ id, offset, icon: APP_ICONS[id] });
  }
  return cards;
}

/** Index of the app to centre on open: the active app, else the first. */
export function initialCentre(order: readonly string[], activeAppId: string): number {
  const i = order.indexOf(activeAppId);
  return i < 0 ? 0 : i;
}
