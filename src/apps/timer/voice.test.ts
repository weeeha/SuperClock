import { describe, it, expect, vi } from 'vitest';
import { createAlertStore } from '../../core/alerts/alert-store';
import { createTimerStore } from './timer-store';
import { createTimerCommands } from './voice';

function setup(sound = true) {
  const alerts = createAlertStore(null);
  const timer = createTimerStore(null, alerts);
  const showTimer = vi.fn();
  const cmds = createTimerCommands(timer, { sound: () => sound, showTimer });
  return { alerts, timer, showTimer, start: cmds['clock.start_timer'], cancel: cmds['clock.cancel_timer'] };
}

describe('timer voice commands', () => {
  it('starts an idle timer for whole minutes and shows the Timer', async () => {
    const { timer, start, showTimer } = setup();
    expect(await start({ minutes: 10 })).toEqual({ ok: true, minutes: 10 });
    const s = timer.getState().state;
    expect(s.status).toBe('running');
    expect(s.durationMs).toBe(600_000);
    expect(showTimer).toHaveBeenCalledTimes(1);
  });

  it('refuses anything that is not 1 to 60 whole minutes and leaves the timer idle', async () => {
    for (const params of [{ minutes: 61 }, { minutes: 0 }, { minutes: 2.5 }, { minutes: 'ten' }, {}]) {
      const { timer, start, showTimer } = setup();
      expect(await start(params)).toEqual({ ok: false, reason: 'out_of_range' });
      expect(timer.getState().state.status).toBe('idle');
      expect(showTimer).not.toHaveBeenCalled();
    }
  });

  it('will not replace a running or paused timer', async () => {
    const { timer, start } = setup();
    await start({ minutes: 5 });
    const before = timer.getState().state;
    expect(await start({ minutes: 10 })).toEqual({ ok: false, reason: 'timer_running' });
    expect(timer.getState().state).toEqual(before);
    timer.getState().pause();
    expect(await start({ minutes: 10 })).toEqual({ ok: false, reason: 'timer_running' });
  });

  it('cancels a running timer, and says when there is none', async () => {
    const { timer, start, cancel } = setup();
    expect(await cancel({})).toEqual({ ok: false, reason: 'no_timer' });
    await start({ minutes: 5 });
    expect(await cancel({})).toEqual({ ok: true });
    expect(timer.getState().state.status).toBe('idle');
  });

  it('follows the Timer config for sound', async () => {
    const { alerts, start } = setup(false);
    await start({ minutes: 3 });
    expect(alerts.getState().scheduled[0]).toMatchObject({ sound: false });
  });
});
