import RoundList from '../../core/widgets/RoundList';
import AgentPortrait from './AgentPortrait';
import type { Agent } from './provider';
import { agentsTell, type AgentsStatus } from './useAgents';

export default function AgentListView({
  agents,
  status,
  lastSeen,
  onSelect,
}: {
  agents: Agent[];
  status: AgentsStatus;
  lastSeen: number | null;
  onSelect: (agent: Agent) => void;
}) {
  const tell = agentsTell(status, lastSeen);
  return (
    <div className="w-full h-full bg-(--face-bg) text-(--face-ink) pt-24 pb-16">
      <RoundList
        items={agents}
        itemHeight={120}
        onSelect={onSelect}
        header={
          <div className="mb-[3vmin] text-center">
            <h1 className="text-[4.2vmin] font-semibold">Agents</h1>
            {tell && agents.length > 0 && (
              <p className="mt-[1vmin] text-[2.6vmin] text-(--face-ink-muted)">{tell}</p>
            )}
          </div>
        }
        empty={
          <p className="text-(--face-ink-muted) text-center text-[3vmin] mt-[12vmin] px-[14vmin]">
            {tell ?? (status === 'loading' ? 'Loading…' : 'No agents enabled. Check enabledAgents in the admin.')}
          </p>
        }
        renderItem={(a) => (
          <div className="h-full flex items-center gap-5 px-4 rounded-3xl active:bg-(--face-plate)">
            <AgentPortrait name={a.name} src={a.portrait} size={80} />
            <div className="flex-1 min-w-0">
              <div className="text-[3vmin] font-semibold leading-tight">{a.name}</div>
              <div className="text-[2.6vmin] text-(--face-ink-muted) truncate">
                {a.lastMessage?.text ?? 'No messages yet'}
              </div>
            </div>
            {a.unread > 0 && (
              <div className="w-[1.6vmin] h-[1.6vmin] rounded-full bg-sky-400 shrink-0" />
            )}
          </div>
        )}
      />
    </div>
  );
}
