import { describe, it, expect } from 'vitest';
import { dayAngle, dayArcs, nextEvent, untilLabel } from './today-dial';
import type { CalendarEvent } from '../../api/types';

const at = (h: number, m = 0) => new Date(2026, 11, 16, h, m);
const ev = (uid: string, sh: number, eh: number, allDay = false): CalendarEvent => ({
  uid, title: uid, allDay, start: at(sh).toISOString(), end: at(eh).toISOString(),
});

describe('Calendar Today dial', () => {
  it('maps the day onto a 24 h ring, midnight at the top', () => {
    expect(dayAngle(at(0), at(9))).toBe(0);
    expect(dayAngle(at(6), at(9))).toBe(90);
    expect(dayAngle(at(18), at(9))).toBe(270);
  });

  it('the next event is the first that has not ended, in-progress included', () => {
    const evs = [ev('a', 8, 9), ev('b', 9, 11), ev('c', 14, 15)];
    expect(nextEvent(evs, at(9, 30))?.uid).toBe('b');
    expect(nextEvent(evs, at(11, 30))?.uid).toBe('c');
    expect(nextEvent(evs, at(16))).toBeNull();
  });

  it('all-day events are not arcs and never the next event', () => {
    const evs = [ev('all', 0, 24, true), ev('t', 10, 11)];
    expect(dayArcs(evs, at(8)).map((a) => a.uid)).toEqual(['t']);
    expect(nextEvent(evs, at(8))?.uid).toBe('t');
  });

  it('marks exactly one arc as next (the one accent)', () => {
    const arcs = dayArcs([ev('a', 10, 11), ev('b', 12, 13)], at(9));
    expect(arcs.filter((a) => a.isNext).map((a) => a.uid)).toEqual(['a']);
  });

  it('gives a tiny event a visible sweep', () => {
    const tiny: CalendarEvent = { uid: 'x', title: 'x', allDay: false, start: at(10).toISOString(), end: at(10, 1).toISOString() };
    const [a] = dayArcs([tiny], at(9));
    expect(a.to - a.from).toBeGreaterThanOrEqual(3);
  });

  it('says how long until the event', () => {
    expect(untilLabel(ev('a', 10, 11), at(9, 42))).toBe('in 18 min');
    expect(untilLabel(ev('a', 12, 13), at(9, 55))).toBe('in 2 h 5 min');
    expect(untilLabel(ev('a', 9, 11), at(9, 30))).toBe('now');
  });
});
