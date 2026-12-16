import { describe, expect, test } from 'vitest';
import { timerReducer, type TimerState } from './timer-state';
import { assignStyles, dialDeg, ringSegments, formatClock } from './task-kinds';

const MIN = 60_000;
const base: TimerState = { phase: 'work', banked: 0, runStart: null, rounds: 0, now: 0, log: [] };
const tick = (s: TimerState, at: number) => timerReducer(s, { type: 'tick', at, task: 'work', workMs: 25 * MIN, restMs: 5 * MIN });

describe('timerReducer', () => {
  test('a finished work round logs its time and starts the rest by itself', () => {
    const running = timerReducer(base, { type: 'resume', at: 1000 });
    const s = tick(running, 1000 + 25 * MIN + 500);
    expect(s.phase).toBe('rest');
    expect(s.rounds).toBe(1);
    expect(s.runStart).toBe(1000 + 25 * MIN);
    expect(s.log).toEqual([{ task: 'work', start: 1000, end: 1000 + 25 * MIN }]);
  });

  test('catching up past work and rest leaves the next work round waiting for a tap', () => {
    const running = timerReducer(base, { type: 'resume', at: 0 });
    const s = tick(running, 40 * MIN);
    expect(s.phase).toBe('work');
    expect(s.runStart).toBeNull();
    expect(s.banked).toBe(0);
    expect(s.rounds).toBe(1);
  });

  test('pausing banks the time and logs only work', () => {
    let s = timerReducer(base, { type: 'resume', at: 0 });
    s = timerReducer(s, { type: 'pause', at: 10 * MIN, task: 'work' });
    expect(s.banked).toBe(10 * MIN);
    expect(s.log).toHaveLength(1);
    s = timerReducer(s, { type: 'resume', at: 20 * MIN });
    s = tick(s, 35 * MIN); // 10 + 15 = 25 min of work
    expect(s.phase).toBe('rest');
    expect(s.log[1]).toEqual({ task: 'work', start: 20 * MIN, end: 35 * MIN });
  });

  test('switching task closes the old segment and keeps the round going', () => {
    let s = timerReducer(base, { type: 'resume', at: 0 });
    s = timerReducer(s, { type: 'switchTask', at: 5 * MIN, from: 'work' });
    expect(s.log).toEqual([{ task: 'work', start: 0, end: 5 * MIN }]);
    expect(s.banked).toBe(5 * MIN);
    expect(s.runStart).toBe(5 * MIN);
  });
});

describe('task styles and the day ring', () => {
  test('keywords pick the Figma tile, unknown names take unused tiles', () => {
    const kinds = assignStyles(['Work', 'Gym', 'Read', 'Sketch']).map((s) => s.kind);
    expect(kinds).toEqual(['laptop', 'gym', 'health', 'art']);
    expect(new Set(assignStyles(['a', 'b', 'c', 'd', 'e', 'f', 'g']).map((s) => s.kind)).size).toBe(7);
  });

  test('segments outside the last 12 hours are clipped; same-task neighbours merge', () => {
    const now = 24 * 60 * MIN;
    const segs = ringSegments(
      [
        { task: 'a', start: 0, end: 13 * 60 * MIN },
        { task: 'a', start: 13 * 60 * MIN + 30_000, end: 14 * 60 * MIN },
        { task: 'b', start: 20 * 60 * MIN, end: 21 * 60 * MIN },
      ],
      now,
    );
    expect(segs).toEqual([
      { task: 'a', start: 12 * 60 * MIN, end: 14 * 60 * MIN },
      { task: 'b', start: 20 * 60 * MIN, end: 21 * 60 * MIN },
    ]);
  });

  test('dial angle and clock text', () => {
    expect(dialDeg(new Date(2026, 0, 5, 15, 30).getTime())).toBe(105);
    expect(formatClock(29 * MIN + 16_000)).toBe('29:16');
    expect(formatClock(2 * MIN + 16_000)).toBe('2:16');
  });
});
