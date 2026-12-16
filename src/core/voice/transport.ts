import type { AgentState, CommandHandler, TokenFail, TokenOk, TransportEvents, VoiceTransport } from './types';

// The LiveKit side of a voice session. livekit-client is loaded with a dynamic
// import the first time a session starts, so the kiosk's entry chunk does not
// carry it and a clock with voice off never loads it. Calls confirmed against
// livekit-client 2.23.0's type definitions (docs/agent-log.md, Phase C entry).

const ERROR_ATTR = 'superclock.voice.error';
const STATE_ATTR = 'lk.agent.state';
const AGENT_STATES: readonly string[] = ['initializing', 'idle', 'listening', 'thinking', 'speaking'];

export function parseAgentError(attrs: Record<string, string>): 'brain' | 'no_agent' | null {
  const v = attrs[ERROR_ATTR];
  return v === 'brain' || v === 'no_agent' ? v : null;
}

export async function fetchVoiceToken(agentId: string, fetchImpl: typeof fetch = fetch): Promise<TokenOk | TokenFail> {
  try {
    const res = await fetchImpl(`/api/voice/token?agent=${encodeURIComponent(agentId)}`, { cache: 'no-store' });
    if (res.status === 503) return { ok: false, error: 'not_configured' };
    if (!res.ok) return { ok: false, error: 'unreachable' };
    const body = (await res.json()) as Partial<{ url: string; token: string; activation: string }>;
    if (typeof body.url !== 'string' || typeof body.token !== 'string') return { ok: false, error: 'unreachable' };
    return { ok: true, url: body.url, token: body.token, activation: body.activation === 'hold' ? 'hold' : 'open' };
  } catch {
    return { ok: false, error: 'unreachable' };
  }
}

export async function createLiveKitTransport(): Promise<VoiceTransport> {
  const { Room, RoomEvent, Track } = await import('livekit-client');
  const room = new Room({
    audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  let closing = false;
  const audioEls: HTMLMediaElement[] = [];

  type Agentish = { isAgent: boolean; attributes: Record<string, string> };
  const readAgent = (p: Agentish, events: TransportEvents) => {
    if (!p.isAgent) return;
    const s = p.attributes[STATE_ATTR];
    if (s && AGENT_STATES.includes(s)) events.onAgentState(s as AgentState);
    events.onAgentError(parseAgentError(p.attributes));
  };

  return {
    async connect({ url, token, events, commands }: {
      url: string;
      token: string;
      events: TransportEvents;
      commands: Record<string, CommandHandler>;
    }) {
      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind !== Track.Kind.Audio) return;
        const el = track.attach();
        el.hidden = true;
        document.body.appendChild(el);
        audioEls.push(el);
      });
      room.on(RoomEvent.ParticipantConnected, (p) => {
        if (!p.isAgent) return;
        events.onAgentJoined();
        readAgent(p, events);
      });
      room.on(RoomEvent.ParticipantAttributesChanged, (_changed, p) => readAgent(p, events));
      room.on(RoomEvent.Disconnected, () => {
        if (!closing) events.onClosed();
      });
      room.registerTextStreamHandler('lk.transcription', (reader, who) => {
        const role = who.identity === room.localParticipant.identity ? 'user' : 'agent';
        const id = reader.info.attributes?.['lk.segment_id'] ?? reader.info.id;
        void (async () => {
          let text = '';
          try {
            for await (const chunk of reader) {
              text += chunk;
              events.onTurn({ id, role, text, final: false });
            }
          } catch {
            // a stream cut short still yields what arrived
          }
          events.onTurn({ id, role, text, final: true });
        })();
      });
      for (const [rpc, handler] of Object.entries(commands)) {
        room.registerRpcMethod(rpc, async (data) => {
          let params: Record<string, unknown> = {};
          try {
            const parsed: unknown = JSON.parse(data.payload || '{}');
            if (parsed && typeof parsed === 'object') params = parsed as Record<string, unknown>;
          } catch {
            return JSON.stringify({ ok: false, reason: 'bad_request' });
          }
          return JSON.stringify(await handler(params));
        });
      }

      try {
        await room.connect(url, token);
      } catch {
        throw new Error('unreachable');
      }
      // An agent already in the room when we arrive counts as joined.
      for (const p of room.remoteParticipants.values()) {
        if (p.isAgent) {
          events.onAgentJoined();
          readAgent(p, events);
        }
      }
      try {
        await room.localParticipant.setMicrophoneEnabled(true);
      } catch (e) {
        const name = e instanceof Error ? e.name : '';
        throw new Error(name === 'NotAllowedError' || name === 'SecurityError' ? 'mic_blocked' : 'unreachable');
      }
    },

    async setMicEnabled(on: boolean) {
      await room.localParticipant.setMicrophoneEnabled(on);
    },

    async disconnect() {
      closing = true;
      for (const el of audioEls.splice(0)) {
        el.remove();
      }
      await room.disconnect();
    },
  };
}
