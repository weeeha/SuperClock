import type { DailyFaceInputs } from './record';

/** The fields of a calendar event this needs. Titles are deliberately not among them. */
export interface EventTimes {
  start: string;
  end: string;
  allDay: boolean;
}

type Part = 'morning' | 'afternoon' | 'evening';

function partOf(hour: number): Part {
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

/**
 * The shape of one day's calendar, as the daily-face prompt is allowed to see
 * it: how many events, how many all-day, and which part of the day holds the
 * most timed ones. Hours are read in the host's local zone, which on the Mac
 * running the job is Montreal's.
 */
export function calendarShape(events: EventTimes[]): NonNullable<DailyFaceInputs['calendar']> {
  const counts: Record<Part, number> = { morning: 0, afternoon: 0, evening: 0 };
  let allDay = 0;
  for (const e of events) {
    if (e.allDay) {
      allDay++;
      continue;
    }
    const start = new Date(e.start);
    if (!Number.isNaN(start.getTime())) counts[partOf(start.getHours())]++;
  }
  const timed = counts.morning + counts.afternoon + counts.evening;
  let busiest: Part | null = null;
  if (timed > 0) {
    busiest = (['morning', 'afternoon', 'evening'] as const).reduce((a, b) => (counts[b] > counts[a] ? b : a));
  }
  return { events: events.length, allDay, busiest };
}
