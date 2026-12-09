import { describe, it, expect } from 'vitest';
import { calendarShape } from './calendar-shape';

const at = (h: number) => new Date(2026, 11, 7, h, 0).toISOString();

describe('calendarShape', () => {
  it('is empty for an empty day', () => {
    expect(calendarShape([])).toEqual({ events: 0, allDay: 0, busiest: null });
  });

  it('counts timed and all-day events and finds the busiest part of the day', () => {
    const shape = calendarShape([
      { start: at(9), end: at(10), allDay: false },
      { start: at(13), end: at(14), allDay: false },
      { start: at(15), end: at(16), allDay: false },
      { start: at(0), end: at(23), allDay: true },
    ]);
    expect(shape).toEqual({ events: 4, allDay: 1, busiest: 'afternoon' });
  });

  it('keeps only times: an event with a title in it yields no title', () => {
    const shape = calendarShape([{ start: at(19), end: at(20), allDay: false, title: 'Dentist' } as never]);
    expect(JSON.stringify(shape)).not.toContain('Dentist');
    expect(shape.busiest).toBe('evening');
  });
});
