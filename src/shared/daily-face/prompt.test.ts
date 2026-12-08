import { describe, it, expect } from 'vitest';
import { buildPrompt, seasonFor, styleFor, STYLES } from './prompt';
import type { DailyFaceInputs } from './record';

const base: DailyFaceInputs = {
  date: '2026-12-07',
  weekday: 'Monday',
  season: 'winter',
  place: 'Montreal',
  weather: { condition: 'Rain', high: 9.6, low: -0.8, sunset: '16:10' },
  calendar: { events: 1, allDay: 0, busiest: 'morning' },
};

describe('daily face prompt', () => {
  it('carries both fixes from the first samples', () => {
    const { prompt } = buildPrompt(base);
    expect(prompt).toMatch(/edge to edge; do not draw a circle/);
    expect(prompt).toMatch(/away from the corners/);
    expect(prompt).toMatch(/No text, no numbers/);
  });

  it('is driven by the day: date, season, weather, calendar shape', () => {
    const { prompt } = buildPrompt(base);
    expect(prompt).toContain('Monday 7 December in Montreal, winter');
    expect(prompt).toContain('rain, high 10C, low -1C, sunset at 16:10');
    expect(prompt).toContain('a quiet day with one event, most of it in the morning');
  });

  it('never carries anything but the calendar shape', () => {
    // The inputs type has no room for titles; this pins the wording too.
    const { prompt } = buildPrompt({ ...base, calendar: { events: 6, allDay: 1, busiest: 'afternoon' } });
    expect(prompt).toContain('a busy day with 6 events, most of it in the afternoon');
  });

  it('goes on without weather or calendar when they were unavailable', () => {
    const { prompt } = buildPrompt({ ...base, weather: null, calendar: null });
    expect(prompt).not.toContain('Weather:');
    expect(prompt).not.toContain('Calendar:');
    expect(prompt).toContain('Medium:');
  });

  it('rotates the style by date, the same style for the same day', () => {
    expect(styleFor('2026-12-07')).toBe(styleFor('2026-12-07'));
    const twelve = Array.from({ length: STYLES.length }, (_, i) => {
      const d = new Date(Date.UTC(2026, 11, 7 + i));
      return styleFor(d.toISOString().slice(0, 10));
    });
    expect(new Set(twelve).size).toBe(STYLES.length);
  });

  it('maps months to Montreal seasons', () => {
    expect(seasonFor('2026-12-07')).toBe('winter');
    expect(seasonFor('2027-03-01')).toBe('spring');
    expect(seasonFor('2027-07-16')).toBe('summer');
    expect(seasonFor('2027-10-31')).toBe('autumn');
  });
});
