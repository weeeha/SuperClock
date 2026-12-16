import { useEffect, useState } from 'react';
import { gatewayAgentProvider, type Agent, type AgentMessage } from './provider';
import { replyLabel, replyState } from './reply-state';
import AgentPortrait from './AgentPortrait';
import StateRing from './StateRing';
import type { MicState } from './mic-state';

const MASK =
  'linear-gradient(to bottom, transparent 0, black 48px, black calc(100% - 48px), transparent 100%)';

export default function AgentChatView({
  agent,
  isActive,
  micState,
  onBack,
}: {
  agent: Agent;
  isActive: boolean;
  micState: MicState;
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

  // Polled while the chat is on screen, so a reply lands without a tap. The
  // same tick moves `now`, which walks the reply state (sent, thinking, no
  // answer). A failed poll keeps the messages already shown and says offline.
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!isActive) return;
    let cancelled = false;
    const load = () => {
      setNow(Date.now());
      gatewayAgentProvider.getConversation(agent.id).then(
        (m) => {
          if (cancelled) return;
          setMessages(m);
          setOffline(false);
        },
        () => {
          if (!cancelled) setOffline(true);
        },
      );
    };
    load();
    const id = setInterval(load, 5_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [agent.id, isActive]);

  const footer = offline
    ? 'Agents offline, showing saved messages'
    : replyLabel(replyState(messages, now), agent.name) ?? 'Voice not connected yet';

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
        {messages.map((m) => (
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

      <div className="pb-14 text-(--face-ink-muted) text-lg">{footer}</div>
    </div>
  );
}
