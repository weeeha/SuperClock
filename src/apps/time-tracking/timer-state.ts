// Pomodoro timer state for the Time Tracking app: wall-clock based, so a
// round keeps its time while the app is off screen, and work time is logged
// per task as it is paused, switched or finished.
import { pruneLog, type Segment } from './task-kinds';

export type Phase = 'work' | 'rest';

export interface TimerState {
  phase: Phase;
  banked: number; // ms spent in this phase before the current run
  runStart: number | null;
  rounds: number; // finished work rounds
  now: number;
  log: Segment[];
}

export type TimerAction =
  | { type: 'tick'; at: number; task: string; workMs: number; restMs: number }
  | { type: 'pause'; at: number; task: string }
  | { type: 'resume'; at: number }
  | { type: 'switchTask'; at: number; from: string };

function withSegment(log: Segment[], seg: Segment): Segment[] {
  if (seg.end - seg.start < 1000) return log;
  return pruneLog([...log, seg], seg.end);
}

export function timerReducer(state: TimerState, action: TimerAction): TimerState {
  switch (action.type) {
    case 'tick': {
      let next: TimerState = { ...state, now: action.at };
      // Catch up on every round boundary passed since the last tick (the app
      // may have been off screen). Rest starts by itself; the next work round
      // waits for a tap.
      for (;;) {
        if (next.runStart === null) break;
        const phaseMs = next.phase === 'work' ? action.workMs : action.restMs;
        const endAt = next.runStart + (phaseMs - next.banked);
        if (action.at < endAt) break;
        if (next.phase === 'work') {
          next = {
            ...next,
            log: withSegment(next.log, { task: action.task, start: next.runStart, end: endAt }),
            rounds: next.rounds + 1,
            phase: 'rest',
            banked: 0,
            runStart: endAt,
          };
        } else {
          next = { ...next, phase: 'work', banked: 0, runStart: null };
        }
      }
      return next;
    }
    case 'pause': {
      if (state.runStart === null) return state;
      const end = Math.max(state.runStart, action.at);
      return {
        ...state,
        now: end,
        log: state.phase === 'work' ? withSegment(state.log, { task: action.task, start: state.runStart, end }) : state.log,
        banked: state.banked + (end - state.runStart),
        runStart: null,
      };
    }
    case 'resume':
      return state.runStart !== null ? state : { ...state, runStart: action.at, now: action.at };
    case 'switchTask': {
      // Close the old task's segment; the round carries on under the new one.
      if (state.runStart === null || state.phase !== 'work') return state;
      return {
        ...state,
        log: withSegment(state.log, { task: action.from, start: state.runStart, end: action.at }),
        banked: state.banked + (action.at - state.runStart),
        runStart: action.at,
        now: action.at,
      };
    }
  }
}

