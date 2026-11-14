import type { Agent } from './provider';
import AgentPortrait from './AgentPortrait';
import StateRing from './StateRing';
import { MIC_STATUS, type MicState } from './mic-state';
import { useTap } from '../../core/voice/tap';

// Deliberately self-contained (agent + micState in, nothing else) so it can
// later mount as a playlist "presence" face — parked direction C in the spec.
// On a clock that can talk (onTalk given) the portrait is the button that
// starts and stops a voice session with this agent.
export default function AgentAvatarView({
  agent,
  micState,
  onTalk,
  talking = false,
}: {
  agent: Agent;
  micState: MicState;
  onTalk?: () => void;
  talking?: boolean;
}) {
  const tap = useTap(() => onTalk?.());
  const portrait = <AgentPortrait name={agent.name} src={agent.portrait} size={520} />;
  return (
    <div className="relative w-full h-full bg-(--face-bg) text-(--face-ink) flex flex-col items-center justify-center">
      <StateRing state={micState} />
      {onTalk ? (
        <button
          type="button"
          {...tap}
          aria-label={talking ? `Stop talking to ${agent.name}` : `Talk to ${agent.name}`}
          className="rounded-full active:opacity-80"
        >
          {portrait}
        </button>
      ) : (
        portrait
      )}
      <div className="text-5xl font-semibold mt-10">{agent.name}</div>
      <div className="text-2xl text-(--face-ink-muted) mt-4 h-8">{MIC_STATUS[micState]}</div>
    </div>
  );
}
