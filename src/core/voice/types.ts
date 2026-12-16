// Live voice: the types the kiosk's voice store, its transport and the clock
// command handlers share. Spec: docs/superpowers/specs/2026-11-14-live-voice-design.md.

export type VoiceStatus = 'off' | 'connecting' | 'listening' | 'thinking' | 'speaking';
export type VoiceError = 'not_configured' | 'unreachable' | 'mic_blocked' | 'brain' | 'no_agent';
export type Activation = 'open' | 'hold';
/** LiveKit Agents' own states, as the agent publishes them in `lk.agent.state`. */
export type AgentState = 'initializing' | 'idle' | 'listening' | 'thinking' | 'speaking';

export interface VoiceTurn {
  id: string;
  role: 'user' | 'agent';
  text: string;
  final: boolean;
  agentId: string;
}

export type CommandHandler = (
  params: Record<string, unknown>,
) => Promise<Record<string, unknown>> | Record<string, unknown>;

export interface TransportEvents {
  onAgentJoined(): void;
  onAgentState(s: AgentState): void;
  onTurn(t: { id: string; role: 'user' | 'agent'; text: string; final: boolean }): void;
  onAgentError(e: 'brain' | 'no_agent' | null): void;
  /** The room is gone and we did not ask for it. */
  onClosed(): void;
}

export interface VoiceTransport {
  /** Rejects with Error('mic_blocked') or Error('unreachable'). */
  connect(o: {
    url: string;
    token: string;
    events: TransportEvents;
    commands: Record<string, CommandHandler>;
  }): Promise<void>;
  setMicEnabled(on: boolean): Promise<void>;
  disconnect(): Promise<void>;
}

export interface TokenOk {
  ok: true;
  url: string;
  token: string;
  activation: Activation;
}

export interface TokenFail {
  ok: false;
  error: 'not_configured' | 'unreachable';
}
