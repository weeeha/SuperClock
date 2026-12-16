import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { SLOT_GEOMETRY, SLOT_OFFSETS, initialCentre, switcherCards } from './app-grid-layout';
import { ALL_KIOSK_APP_IDS } from '../../shared/capabilities';

const ORDER = [...ALL_KIOSK_APP_IDS];

describe('App switcher layout (spec v1 SW-1..SW-4)', () => {
  it('opens centred on the app you came from', () => {
    const c = initialCentre(ORDER, 'calendar');
    const mid = switcherCards(ORDER, c).find((k) => k.offset === 0);
    expect(mid?.id).toBe('calendar');
  });

  it('falls back to the first app when the active one is not in the order', () => {
    expect(initialCentre(ORDER, 'nope')).toBe(0);
  });

  it('neighbours follow swipe order and wrap around', () => {
    const ids = switcherCards(ORDER, 0).map((k) => k.id);
    expect(ids).toEqual([ORDER.at(-2), ORDER.at(-1), ORDER[0], ORDER[1], ORDER[2]]);
  });

  it('mounts at most five cards, never one app twice', () => {
    for (const n of [1, 2, 3, 4, 5, ORDER.length]) {
      const cards = switcherCards(ORDER.slice(0, n), 0);
      expect(cards.length).toBeLessThanOrEqual(SLOT_OFFSETS.length);
      expect(new Set(cards.map((k) => k.id)).size).toBe(cards.length);
      expect(cards.length).toBe(Math.min(n, 5));
    }
  });

  it('the centre card and its neighbours sit wholly inside the 1080 disc, without touching', () => {
    // vmin of a 100 vmin disc: centre distance plus radius under 50.
    for (const g of [SLOT_GEOMETRY[0], SLOT_GEOMETRY[1]]) expect(Math.hypot(g.x, g.y) + g.size / 2).toBeLessThan(50);
    expect(SLOT_GEOMETRY[1].x - SLOT_GEOMETRY[1].size / 2).toBeGreaterThan(SLOT_GEOMETRY[0].size / 2);
  });

  it('the outer pair is centred inside the disc, so it reads as a hint at the bezel', () => {
    expect(Math.hypot(SLOT_GEOMETRY[2].x, SLOT_GEOMETRY[2].y)).toBeLessThan(50);
  });

  it('every card has icon art in public/ for its loading state', () => {
    for (const k of switcherCards(ORDER, 0)) expect(existsSync(join('public', k.icon))).toBe(true);
  });
});
