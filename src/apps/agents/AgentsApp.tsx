import { useEffect, useMemo, useState } from 'react';
import type { AppProps } from '../../core/types';
import { useNavigation } from '../../core/navigation';
import { agentsAppSchema } from '../../shared/schemas/app.agents';
import { openAgent, backToList, onPageSwipe, type AgentsView } from './view-state';
import type { MicState } from './mic-state';
import { useAgents } from './useAgents';
import AgentListView from './AgentListView';
import AgentChatView from './AgentChatView';
import AgentAvatarView from './AgentAvatarView';

export default function AgentsApp({ isActive, config }: AppProps) {
  const { agents, status, lastSeen } = useAgents(isActive);
  const [view, setView] = useState<AgentsView>({ kind: 'list' });
  const setPageCallback = useNavigation((s) => s.setPageCallback);

  // Vertical swipe toggles chat ⇅ avatar — registered ONLY while a per-agent
  // view is active, cleared on deactivate/unmount (navigation invariant; the
  // Habits pattern). On the list we register nothing, so the shell's
  // swipe-down → grid keeps working. In-app view changes never touch nav mode.
  useEffect(() => {
    if (!isActive || view.kind === 'list') {
      setPageCallback(null);
      return;
    }
    const cb = () => setView((v) => onPageSwipe(v));
    setPageCallback(cb);
    return () => {
      // popLayout keeps the exiting app mounted after the next app registers —
      // only clear the slot if it's still ours (HabitsApp's guarded cleanup).
      if (useNavigation.getState().pageCallback === cb) setPageCallback(null);
    };
  }, [isActive, view, setPageCallback]);

  const visible = useMemo(() => {
    // Calendar pattern: the admin's config validated against app.agents, or
    // the schema defaults — never raw field reads (decision D4).
    const parsed = agentsAppSchema.safeParse(config ?? {});
    const { enabledAgents, defaultAgent } = parsed.success
      ? parsed.data
      : agentsAppSchema.parse({});
    const filtered =
      enabledAgents.length > 0
        ? agents.filter((a) => enabledAgents.includes(a.id))
        : agents;
    // defaultAgent pinned to the top; provider order otherwise (stable sort).
    return [...filtered].sort((a, b) =>
      a.id === defaultAgent ? -1 : b.id === defaultAgent ? 1 : 0,
    );
  }, [agents, config]);

  // No voice pipeline is connected yet, so the ring rests at idle. The old
  // mock cycled through listening and thinking on a timer, which read on the
  // glass as a clock that was listening and never answered (AGT-3).
  const shownMicState: MicState = 'idle';

  const agent =
    view.kind === 'list' ? undefined : visible.find((a) => a.id === view.agentId);

  // Viewed agent vanished (disabled via config mid-view): snap back to the
  // list during render so the swipe effect re-runs and releases the vertical
  // swipe slot — otherwise swipe-down-to-grid stays dead on the fallback.
  if (view.kind !== 'list' && agents.length > 0 && !agent) {
    setView(backToList());
  }

  if (view.kind === 'list' || !agent) {
    return (
      <AgentListView
        agents={visible}
        status={status}
        lastSeen={lastSeen}
        onSelect={(a) => setView(openAgent(a.id))}
      />
    );
  }

  return view.kind === 'chat' ? (
    <AgentChatView
      agent={agent}
      isActive={isActive}
      micState={shownMicState}
      onBack={() => setView(backToList())}
    />
  ) : (
    <AgentAvatarView agent={agent} micState={shownMicState} />
  );
}
