import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type {
  Activation,
  AgentState,
  CommandHandler,
  TokenFail,
  TokenOk,
  TransportEvents,
  VoiceError,
  VoiceStatus,
  VoiceTransport,
  VoiceTurn,
} from './types';

// The single source of truth for a live voice session on this clock: what the
// ring, the AI Face, the Agents chat and the tells show. With voice off the
// store holds no timer, no connection and no subscription (rule KIO-1).
//
// Every async step of a session carries the session number it started under; a
// step that finds the number moved on (a stop, a second start, an error) drops
// what it made and returns. That is what keeps a stop during connect from
// leaving a live mic behind.

export const AGENT_JOIN_TIMEOUT_MS = 8_000;
export const IDLE_END_MS = 20_000;
export const TELL_MS = 6_000;

export function statusFromAgentState(s: AgentState): VoiceStatus {
  if (s === 'initializing') return 'connecting';
  if (s === 'idle') return 'listening';
  return s;
}

export function micStateFor(status: VoiceStatus): 'idle' | 'listening' | 'thinking' | 'speaking' {
  if (status === 'off') return 'idle';
  if (status === 'connecting') return 'thinking';
  return status;
}

export interface VoiceState {
  status: VoiceStatus;
  agentId: string | null;
  error: VoiceError | null;
  activation: Activation;
  holding: boolean;
  turns: VoiceTurn[];
  /** An app that draws the voice ring itself right now (the Agents app's
   *  portrait views); the layer's own ring yields to it, and only to it. */
  ringOwner: string | null;
  setRingOwner(owner: string | null): void;
  start(agentId: string): Promise<void>;
  stop(): Promise<void>;
  toggle(agentId: string): Promise<void>;
  setHolding(on: boolean): void;
}

export interface VoiceDeps {
  fetchToken(agentId: string): Promise<TokenOk | TokenFail>;
  makeTransport(): Promise<VoiceTransport>;
  commands(): Record<string, CommandHandler>;
  /** nav.noteUserGesture: a spoken turn is activity, so the idle return waits. */
  noteActivity(): void;
}

export function createVoiceStore(deps: VoiceDeps): UseBoundStore<StoreApi<VoiceState>> {
  let session = 0;
  let transport: VoiceTransport | null = null;
  let joinTimer: ReturnType<typeof setTimeout> | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let tellTimer: ReturnType<typeof setTimeout> | null = null;

  const clear = (t: ReturnType<typeof setTimeout> | null) => {
    if (t !== null) clearTimeout(t);
    return null;
  };
  const clearTimers = () => {
    joinTimer = clear(joinTimer);
    idleTimer = clear(idleTimer);
    tellTimer = clear(tellTimer);
  };

  return create<VoiceState>((set, get) => {
    /** Ends the session (whatever stage it is in) with `error` shown for TELL_MS. */
    const end = async (error: VoiceError | null): Promise<void> => {
      session += 1;
      clearTimers();
      const t = transport;
      transport = null;
      set({ status: 'off', error, holding: false });
      if (error !== null) {
        tellTimer = setTimeout(() => {
          tellTimer = null;
          set({ error: null });
        }, TELL_MS);
      }
      if (t) {
        try {
          await t.disconnect();
        } catch {
          // already gone
        }
      }
    };

    const armIdle = (n: number) => {
      idleTimer = clear(idleTimer);
      if (n !== session || get().status !== 'listening') return;
      idleTimer = setTimeout(() => {
        idleTimer = null;
        if (n === session) void end(null);
      }, IDLE_END_MS);
    };

    const start = async (agentId: string): Promise<void> => {
      if (get().status !== 'off') return;
      session += 1;
      const n = session;
      clearTimers();
      set({ status: 'connecting', agentId, error: null, holding: false });

      const token = await deps.fetchToken(agentId);
      if (n !== session) return;
      if (!token.ok) {
        await end(token.error);
        return;
      }
      set({ activation: token.activation });

      let t: VoiceTransport;
      try {
        t = await deps.makeTransport();
      } catch {
        if (n === session) await end('unreachable');
        return;
      }
      if (n !== session) {
        await t.disconnect().catch(() => {});
        return;
      }
      transport = t;
      joinTimer = setTimeout(() => {
        joinTimer = null;
        if (n === session) void end('unreachable');
      }, AGENT_JOIN_TIMEOUT_MS);

      const joined = () => {
        joinTimer = clear(joinTimer);
      };
      const events: TransportEvents = {
        onAgentJoined: () => {
          if (n === session) joined();
        },
        onAgentState: (s) => {
          if (n !== session) return;
          joined();
          set({ status: statusFromAgentState(s) });
          armIdle(n);
        },
        onTurn: (turn) => {
          if (n !== session) return;
          const tagged: VoiceTurn = { ...turn, agentId };
          const turns = get().turns;
          const i = turns.findIndex((x) => x.id === turn.id);
          set({ turns: i < 0 ? [...turns, tagged] : turns.map((x, j) => (j === i ? tagged : x)) });
          deps.noteActivity();
          armIdle(n);
        },
        onAgentError: (e) => {
          if (n === session) set({ error: e });
        },
        onClosed: () => {
          if (n === session) void end('unreachable');
        },
      };

      try {
        await t.connect({ url: token.url, token: token.token, events, commands: deps.commands() });
      } catch (e) {
        if (n !== session) return;
        await end(e instanceof Error && e.message === 'mic_blocked' ? 'mic_blocked' : 'unreachable');
        return;
      }
      if (n !== session) {
        await t.disconnect().catch(() => {});
        return;
      }
      await t.setMicEnabled(token.activation === 'open');
    };

    return {
      status: 'off',
      agentId: null,
      error: null,
      activation: 'open',
      holding: false,
      turns: [],
      ringOwner: null,
      setRingOwner: (owner: string | null) => set({ ringOwner: owner }),
      start,
      stop: () => end(null),
      toggle: async (agentId: string) => {
        const { status, agentId: current } = get();
        if (status === 'off') return start(agentId);
        await end(null);
        if (current !== agentId) await start(agentId);
      },
      setHolding: (on: boolean) => {
        const { status, activation, holding } = get();
        if (status === 'off' || activation !== 'hold' || holding === on || !transport) return;
        set({ holding: on });
        void transport.setMicEnabled(on);
      },
    };
  });
}

// The kiosk's store. Until wireVoice() (src/core/voice/wire.ts) installs the
// real dependencies, a start answers "unreachable" and touches nothing.
let realDeps: VoiceDeps = {
  fetchToken: async () => ({ ok: false, error: 'unreachable' }),
  makeTransport: async () => {
    throw new Error('voice is not wired');
  },
  commands: () => ({}),
  noteActivity: () => {},
};

export function configureVoice(deps: VoiceDeps): void {
  realDeps = deps;
}

export const useVoice = createVoiceStore({
  fetchToken: (agentId) => realDeps.fetchToken(agentId),
  makeTransport: () => realDeps.makeTransport(),
  commands: () => realDeps.commands(),
  noteActivity: () => realDeps.noteActivity(),
});
