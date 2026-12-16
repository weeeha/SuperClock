import { useEffect, useState } from 'react';
import { mockAgentProvider, type Agent, type AgentMessage } from './provider';
import AgentPortrait from './AgentPortrait';
import StateRing from './StateRing';
import { MIC_STATUS, type MicState } from './mic-state';
import type { VoiceTurn } from '../../core/voice/types';

const MASK =
  'linear-gradient(to bottom, transparent 0, black 48px, black calc(100% - 48px), transparent 100%)';

export default function AgentChatView({
  agent,
  micState,
  liveTurns = [],
  onBack,
}: {
  agent: Agent;
  micState: MicState;
  /** This agent's turns from live voice sessions on this clock. Once there are
   *  any they are the conversation shown; the canned preview goes. */
  liveTurns?: VoiceTurn[];
  onBack: () => void;
}) {
  const [messages, setMessages] = useState<AgentMessage[]>([]);

  // Reset synchronously during render (not in the effect below) so a switch
  // to a new agent never paints the previous agent's messages, even for a
  // frame — the repo's react-hooks ruleset bans setState-in-effect for this
  // exact reason. See https://react.dev/learn/you-might-not-need-an-effect.
  const [conversationAgentId, setConversationAgentId] = useState(agent.id);
  if (conversationAgentId !== agent.id) {
    setConversationAgentId(agent.id);
    setMessages([]);
  }

  useEffect(() => {
    let cancelled = false;
    mockAgentProvider.getConversation(agent.id).then((m) => {
      if (!cancelled) setMessages(m);
    });
    return () => {
      cancelled = true;
    };
  }, [agent.id]);

  return (
    <div className="relative w-full h-full bg-(--face-bg) text-(--face-ink) flex flex-col items-center">
      <StateRing state={micState} />

      {/* Header — the back affordance (vertical swipe is avatar, horizontal is apps) */}
      <button
        onClick={onBack}
        className="flex flex-col items-center gap-1 pt-16 pb-2 active:opacity-70"
      >
        <AgentPortrait name={agent.name} src={agent.portrait} size={48} />
        <span className="text-2xl font-semibold">{agent.name}</span>
      </button>

      {/* Read-only timeline. No input bar, ever. */}
      <div
        className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 py-6"
        style={{
          width: 'min(62%, 680px)',
          touchAction: 'pan-y',
          overscrollBehavior: 'contain',
          WebkitOverflowScrolling: 'touch',
          maskImage: MASK,
          WebkitMaskImage: MASK,
        }}
      >
        {(liveTurns.length > 0
          ? liveTurns.map((t) => ({ id: t.id, from: t.role, text: t.text }))
          : messages
        ).map((m) => (
          <div
            key={m.id}
            className={
              m.from === 'agent'
                ? 'self-start bg-(--face-plate) text-(--face-ink) rounded-3xl px-5 py-3 max-w-[70%] text-lg break-words'
                : 'self-end bg-(--face-spent) text-(--face-ink) rounded-3xl px-5 py-3 max-w-[70%] text-lg break-words'
            }
          >
            {m.text}
          </div>
        ))}
      </div>

      <div className="pb-14 h-8 text-(--face-ink-muted) text-lg">{MIC_STATUS[micState]}</div>
    </div>
  );
}
