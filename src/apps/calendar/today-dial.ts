import type { CalendarEvent } from '../../api/types';

// Geometry for Calendar's Today page (spec v1 "Calendar redesign"): the day
// as a 24-hour ring, midnight at the top, each timed event an arc on it, the
// next event the one accent quantity (CAL-2). Pure, so the dial is tested
// without rendering.

export interface DayArc {
  uid: string;
  /** Degrees clockwise from 12 o'clock (midnight), 0..360. */
  from: number;
  to: number;
  isNext: boolean;
}

const DAY_MS = 86_400_000;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Degrees on the 24 h ring for a moment, clamped to the given day. */
export function dayAngle(t: Date, day: Date): number {
  const ms = t.getTime() - startOfDay(day).getTime();
  return (Math.min(Math.max(ms, 0), DAY_MS) / DAY_MS) * 360;
}

/** The next timed event that has not ended yet today: one in progress counts. */
export function nextEvent(events: CalendarEvent[], now: Date): CalendarEvent | null {
  const end = startOfDay(now).getTime() + DAY_MS;
  const timed = events
    .filter((e) => !e.allDay)
    .filter((e) => new Date(e.end).getTime() > now.getTime() && new Date(e.start).getTime() < end)
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
  return timed[0] ?? null;
}

/** Arcs for today's timed events. Very short events get a minimum sweep so
 *  they stay visible on glass. */
export function dayArcs(events: CalendarEvent[], now: Date, minSweep = 3): DayArc[] {
  const next = nextEvent(events, now);
  const day0 = startOfDay(now).getTime();
  return events
    .filter((e) => !e.allDay)
    .filter((e) => new Date(e.end).getTime() > day0 && new Date(e.start).getTime() < day0 + DAY_MS)
    .map((e) => {
      const from = dayAngle(new Date(e.start), now);
      const to = Math.max(dayAngle(new Date(e.end), now), from + minSweep);
      return { uid: e.uid, from, to: Math.min(to, 360), isNext: next?.uid === e.uid };
    });
}

/** "in 18 min", "in 2 h 5 min", "now" for an event in progress. */
export function untilLabel(e: CalendarEvent, now: Date): string {
  const start = new Date(e.start).getTime();
  if (start <= now.getTime()) return 'now';
  const min = Math.round((start - now.getTime()) / 60_000);
  if (min < 60) return `in ${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `in ${h} h` : `in ${h} h ${m} min`;
}
