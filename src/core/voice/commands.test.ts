// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import manifest from '../../shared/voice-commands.json';
import { ALL_KIOSK_APP_IDS } from '../../shared/capabilities';
import { createCoreCommands, END_SESSION_DELAY_MS, safe, voiceCommands } from './commands';
import '../../apps';

function deps(order = ['clock', 'weather']) {
  return {
    appOrder: () => order,
    switchToApp: vi.fn(),
    panicHome: vi.fn(),
    noteUserGesture: vi.fn(),
    endSession: vi.fn(),
  };
}

describe('core voice commands', () => {
  it('opens an app that is on this clock', async () => {
    const d = deps();
    expect(await createCoreCommands(d)['clock.open_app']({ app: 'weather' })).toEqual({ ok: true, app: 'weather' });
    expect(d.switchToApp).toHaveBeenCalledWith('weather');
    expect(d.noteUserGesture).toHaveBeenCalled();
  });

  it('refuses an app that is not on this clock, or no app at all', async () => {
    const d = deps();
    const open = createCoreCommands(d)['clock.open_app'];
    expect(await open({ app: 'calendar' })).toEqual({ ok: false, reason: 'app_not_enabled', app: 'calendar' });
    expect(await open({ app: 42 })).toEqual({ ok: false, reason: 'app_not_enabled' });
    expect(await open({})).toEqual({ ok: false, reason: 'app_not_enabled' });
    expect(d.switchToApp).not.toHaveBeenCalled();
  });

  it('goes home', async () => {
    const d = deps();
    expect(await createCoreCommands(d)['clock.go_home']({})).toEqual({ ok: true });
    expect(d.panicHome).toHaveBeenCalled();
  });

  it('answers end_session before it ends the session, so the answer and the goodbye leave first', async () => {
    vi.useFakeTimers();
    const d = deps();
    const answer = await createCoreCommands(d)['clock.end_session']({});
    expect(answer).toEqual({ ok: true });
    await Promise.resolve();
    expect(d.endSession).not.toHaveBeenCalled();
    vi.advanceTimersByTime(END_SESSION_DELAY_MS);
    expect(d.endSession).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('turns a throw into a refusal', async () => {
    expect(await safe(() => { throw new Error('x'); })({})).toEqual({ ok: false, reason: 'failed' });
  });
});

describe('the command manifest contract', () => {
  it('every manifest rpc has exactly one handler, app-owned or core', () => {
    const appOwned = Object.keys(voiceCommands());
    const core = Object.keys(createCoreCommands(deps()));
    expect(appOwned.filter((k) => core.includes(k))).toEqual([]);
    const rpcs = manifest.commands.map((c) => c.rpc).filter((r): r is string => r !== null);
    expect([...appOwned, ...core].sort()).toEqual([...rpcs].sort());
  });

  it('every spoken app name points at a real kiosk app', () => {
    for (const id of Object.keys(manifest.apps)) expect(ALL_KIOSK_APP_IDS).toContain(id);
  });
});
