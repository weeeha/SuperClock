import { registerVoiceCommand } from '../../core/voice/commands';
import type { CommandHandler } from '../../core/voice/types';
import { useNavigation } from '../../core/navigation';
import { loadLocalConfig } from '../../shared/local-config';
import { timerAppSchema } from '../../shared/schemas/app.timer';
import { MAX_MS } from './dial';
import { useTimer } from './timer-store';

// "Ten minute timer", spoken: start the one timer, or cancel it. Whole minutes
// from 1 to 60, the Timer's own range, so nothing is ever snapped to another
// value; the answer carries the minutes set, which the agent speaks back.

const MAX_MINUTES = MAX_MS / 60_000;

export function createTimerCommands(
  timer: typeof useTimer,
  o: { sound(): boolean; showTimer(): void },
): Record<string, CommandHandler> {
  return {
    'clock.start_timer': (params) => {
      const minutes = params.minutes;
      if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES) {
        return { ok: false, reason: 'out_of_range' };
      }
      if (timer.getState().state.status !== 'idle') return { ok: false, reason: 'timer_running' };
      timer.getState().setDuration(minutes * 60_000);
      timer.getState().start(o.sound());
      if (timer.getState().state.status !== 'running') return { ok: false, reason: 'failed' };
      o.showTimer();
      return { ok: true, minutes };
    },
    'clock.cancel_timer': () => {
      if (timer.getState().state.status === 'idle') return { ok: false, reason: 'no_timer' };
      timer.getState().reset();
      return { ok: true };
    },
  };
}

function timerSound(): boolean {
  const config = loadLocalConfig()?.instances.find((i) => i.appId === 'timer')?.config ?? {};
  const parsed = timerAppSchema.safeParse(config);
  return (parsed.success ? parsed.data : timerAppSchema.parse({})).sound;
}

function showTimer(): void {
  const nav = useNavigation.getState();
  if (nav.appOrder.includes('timer') && nav.activeAppId !== 'timer') nav.switchToApp('timer');
}

for (const [rpc, handler] of Object.entries(createTimerCommands(useTimer, { sound: timerSound, showTimer }))) {
  registerVoiceCommand(rpc, handler);
}
