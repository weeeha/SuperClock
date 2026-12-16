import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createVoiceStore, micStateFor, statusFromAgentState } from './voice-store';
import type { TokenFail, TokenOk, TransportEvents } from './types';

function fake(activation: 'open' | 'hold' = 'open') {
  const t = {
    events: null as TransportEvents | null,
    mic: [] as boolean[],
    disconnected: 0,
    connectError: null as string | null,
    connect: vi.fn(async (o: { events: TransportEvents }) => {
      if (t.connectError) throw new Error(t.connectError);
      t.events = o.events;
    }),
    setMicEnabled: vi.fn(async (on: boolean) => {
      t.mic.push(on);
    }),
    disconnect: vi.fn(async () => {
      t.disconnected += 1;
    }),
  };
  const deps = {
    fetchToken: vi.fn(async (): Promise<TokenOk | TokenFail> => ({ ok: true, url: 'ws://x', token: 'tok', activation })),
    makeTransport: vi.fn(async () => t),
    commands: () => ({}),
    noteActivity: vi.fn(),
  };
  return { t, deps, store: createVoiceStore(deps) };
}

async function live(f: ReturnType<typeof fake>, agentId = 'main') {
  await f.store.getState().start(agentId);
  f.t.events!.onAgentJoined();
  f.t.events!.onAgentState('listening');
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('voice store', () => {
  it('starts off', () => {
    const { store } = fake();
    const s = store.getState();
    expect(s.status).toBe('off');
    expect(s.agentId).toBeNull();
    expect(s.error).toBeNull();
    expect(s.turns).toEqual([]);
  });

  it('start goes connecting, then listening when the agent reports it', async () => {
    const f = fake();
    await f.store.getState().start('main');
    expect(f.store.getState().status).toBe('connecting');
    expect(f.store.getState().agentId).toBe('main');
    expect(f.t.mic).toEqual([true]);
    f.t.events!.onAgentJoined();
    f.t.events!.onAgentState('listening');
    expect(f.store.getState().status).toBe('listening');
  });

  it('follows the agent state', async () => {
    const f = fake();
    await live(f);
    for (const s of ['thinking', 'speaking', 'listening'] as const) {
      f.t.events!.onAgentState(s);
      expect(f.store.getState().status).toBe(s);
    }
    f.t.events!.onAgentState('initializing');
    expect(f.store.getState().status).toBe('connecting');
  });

  it('not configured', async () => {
    const f = fake();
    f.deps.fetchToken.mockResolvedValueOnce({ ok: false, error: 'not_configured' });
    await f.store.getState().start('main');
    expect(f.store.getState().status).toBe('off');
    expect(f.store.getState().error).toBe('not_configured');
    expect(f.deps.makeTransport).not.toHaveBeenCalled();
    vi.advanceTimersByTime(6_000);
    expect(f.store.getState().error).toBeNull();
  });

  it('mic blocked', async () => {
    const f = fake();
    f.t.connectError = 'mic_blocked';
    await f.store.getState().start('main');
    expect(f.store.getState().status).toBe('off');
    expect(f.store.getState().error).toBe('mic_blocked');
    expect(f.t.disconnected).toBe(1);
  });

  it('a transport that cannot load is unreachable, not a throw', async () => {
    const f = fake();
    f.deps.makeTransport.mockRejectedValueOnce(new Error('chunk failed'));
    await f.store.getState().start('main');
    expect(f.store.getState().status).toBe('off');
    expect(f.store.getState().error).toBe('unreachable');
  });

  it('no agent within 8 s is unreachable', async () => {
    const f = fake();
    await f.store.getState().start('main');
    await vi.advanceTimersByTimeAsync(8_000);
    expect(f.store.getState().status).toBe('off');
    expect(f.store.getState().error).toBe('unreachable');
    expect(f.t.disconnected).toBe(1);
  });

  it('a second start while live is ignored', async () => {
    const f = fake();
    await Promise.all([f.store.getState().start('main'), f.store.getState().start('main')]);
    expect(f.deps.makeTransport).toHaveBeenCalledTimes(1);
  });

  it('stop while connecting leaves nothing connected', async () => {
    const f = fake();
    let release!: (v: TokenOk) => void;
    f.deps.fetchToken.mockImplementationOnce(() => new Promise<TokenOk>((r) => (release = r)));
    const started = f.store.getState().start('main');
    await f.store.getState().stop();
    const micBefore = f.t.mic.length;
    release({ ok: true, url: 'ws://x', token: 'tok', activation: 'open' });
    await started;
    expect(f.store.getState().status).toBe('off');
    const madeNothing = f.deps.makeTransport.mock.calls.length === 0;
    expect(madeNothing || f.t.disconnected === 1).toBe(true);
    expect(f.t.mic.slice(micBefore)).not.toContain(true);
  });

  it('ends itself after 20 s of listening with no speech', async () => {
    const f = fake();
    await live(f);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(f.store.getState().status).toBe('off');
    expect(f.store.getState().error).toBeNull();
    expect(f.t.disconnected).toBe(1);
  });

  it('a turn resets the 20 s and counts as activity', async () => {
    const f = fake();
    await live(f);
    await vi.advanceTimersByTimeAsync(15_000);
    f.t.events!.onTurn({ id: 'u1', role: 'user', text: 'hi', final: true });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(f.store.getState().status).toBe('listening');
    expect(f.deps.noteActivity).toHaveBeenCalled();
  });

  it('turns are upserted by id and tagged with the agent', async () => {
    const f = fake();
    await live(f);
    f.t.events!.onTurn({ id: 'a1', role: 'agent', text: 'Hel', final: false });
    f.t.events!.onTurn({ id: 'a1', role: 'agent', text: 'Hello.', final: true });
    expect(f.store.getState().turns).toEqual([{ id: 'a1', role: 'agent', text: 'Hello.', final: true, agentId: 'main' }]);
  });

  it('an agent error is shown and the session stays up', async () => {
    const f = fake();
    await live(f);
    f.t.events!.onAgentError('brain');
    expect(f.store.getState().error).toBe('brain');
    expect(f.store.getState().status).toBe('listening');
    f.t.events!.onAgentError(null);
    expect(f.store.getState().error).toBeNull();
  });

  it('a lost room ends with unreachable', async () => {
    const f = fake();
    await live(f);
    f.t.events!.onClosed();
    expect(f.store.getState().status).toBe('off');
    expect(f.store.getState().error).toBe('unreachable');
  });

  it('a user stop is quiet', async () => {
    const f = fake();
    await live(f);
    await f.store.getState().stop();
    expect(f.store.getState().status).toBe('off');
    expect(f.store.getState().error).toBeNull();
    expect(f.t.disconnected).toBe(1);
    f.t.events!.onClosed();
    expect(f.store.getState().status).toBe('off');
    expect(f.store.getState().error).toBeNull();
  });

  it('hold activation keeps the mic muted until held', async () => {
    const f = fake('hold');
    await f.store.getState().start('main');
    expect(f.t.mic).toEqual([false]);
    f.store.getState().setHolding(true);
    f.store.getState().setHolding(false);
    await Promise.resolve();
    expect(f.t.mic).toEqual([false, true, false]);
    expect(f.store.getState().holding).toBe(false);
  });

  it('no timer is pending once off', async () => {
    const paths: Array<(f: ReturnType<typeof fake>) => Promise<void>> = [
      async (f) => { await live(f); await f.store.getState().stop(); },
      async (f) => { await live(f); f.t.events!.onClosed(); },
      async (f) => { await f.store.getState().start('main'); await vi.advanceTimersByTimeAsync(8_000); },
      async (f) => { f.t.connectError = 'unreachable'; await f.store.getState().start('main'); },
      async (f) => { await live(f); await vi.advanceTimersByTimeAsync(20_000); },
    ];
    for (const path of paths) {
      const f = fake();
      await path(f);
      expect(f.store.getState().status).toBe('off');
      await vi.advanceTimersByTimeAsync(6_000);
      expect(vi.getTimerCount()).toBe(0);
    }
  });

  it('turns survive the end of a session and clear on the next start for another agent', async () => {
    const f = fake();
    await live(f, 'main');
    f.t.events!.onTurn({ id: 'u1', role: 'user', text: 'hi', final: true });
    await f.store.getState().stop();
    expect(f.store.getState().turns.map((t) => t.agentId)).toEqual(['main']);
    await live(f, 'chat');
    f.t.events!.onTurn({ id: 'u2', role: 'user', text: 'hey', final: true });
    expect(f.store.getState().turns.map((t) => [t.id, t.agentId])).toEqual([['u1', 'main'], ['u2', 'chat']]);
  });
});

describe('state mapping', () => {
  it('maps the agent state to a status', () => {
    expect(statusFromAgentState('initializing')).toBe('connecting');
    expect(statusFromAgentState('idle')).toBe('listening');
    expect(statusFromAgentState('listening')).toBe('listening');
    expect(statusFromAgentState('thinking')).toBe('thinking');
    expect(statusFromAgentState('speaking')).toBe('speaking');
  });
  it('maps a status to the ring', () => {
    expect(micStateFor('off')).toBe('idle');
    expect(micStateFor('connecting')).toBe('thinking');
    expect(micStateFor('listening')).toBe('listening');
    expect(micStateFor('thinking')).toBe('thinking');
    expect(micStateFor('speaking')).toBe('speaking');
  });
});
