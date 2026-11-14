import { useEffect, useMemo, useState } from 'react';
import type { AppProps } from '../../core/types';
import { useNavigation } from '../../core/navigation';
import { agentsAppSchema } from '../../shared/schemas/app.agents';
import { mockAgentProvider, type Agent } from './provider';
import { openAgent, backToList, onVerticalSwipe, type AgentsView } from './view-state';
import type { MicState } from './mic-state';
import { useDeviceConfig } from '../../core/device-config';
import { voiceCapable } from '../../core/voice/capability';
import { micStateFor, useVoice } from '../../core/voice/voice-store';
import { useRingOwner } from '../../core/voice/useRingOwner';
import AgentListView from './AgentListView';
import AgentChatView from './AgentChatView';
import AgentAvatarView from './AgentAvatarView';

export default function AgentsApp({ isActive, config }: AppProps) {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [view, setView] = useState<AgentsView>({ kind: 'list' });
  const setVerticalSwipeCallback = useNavigation((s) => s.setVerticalSwipeCallback);

  useEffect(() => {
    let cancelled = false;
    mockAgentProvider.listAgents().then((a) => {
      if (!cancelled) setAgents(a);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Vertical swipe toggles chat ⇅ avatar — registered ONLY while a per-agent
  // view is active, cleared on deactivate/unmount (navigation invariant; the
  // Habits pattern). On the list we register nothing, so the shell's
  // swipe-down → grid keeps working. In-app view changes never touch nav mode.
  useEffect(() => {
    if (!isActive || view.kind === 'list') {
      setVerticalSwipeCallback(null);
      return;
    }
    const cb = () => setView((v) => onVerticalSwipe(v));
    setVerticalSwipeCallback(cb);
    return () => {
      // popLayout keeps the exiting app mounted after the next app registers —
      // only clear the slot if it's still ours (HabitsApp's guarded cleanup).
      if (useNavigation.getState().verticalSwipeCallback === cb) setVerticalSwipeCallback(null);
    };
  }, [isActive, view, setVerticalSwipeCallback]);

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

  const agent =
    view.kind === 'list' ? undefined : visible.find((a) => a.id === view.agentId);

  // The ring and the chat follow the live voice session (src/core/voice), and
  // only for the agent that session is with. Backgrounded apps stay mounted
  // (the grid overlay only deactivates them), so an inactive app shows the
  // static 'idle' ring and no CSS animation runs.
  const voiceStatus = useVoice((s) => s.status);
  const voiceAgentId = useVoice((s) => s.agentId);
  const toggleVoice = useVoice((s) => s.toggle);
  const turns = useVoice((s) => s.turns);
  const canTalk = voiceCapable(useDeviceConfig()?.deviceId);
  const withThisAgent = agent !== undefined && voiceAgentId === agent.id;
  const shownMicState: MicState = isActive && withThisAgent ? micStateFor(voiceStatus) : 'idle';
  const liveTurns = useMemo(() => turns.filter((t) => agent !== undefined && t.agentId === agent.id), [turns, agent]);
  const onTalk = canTalk && agent !== undefined ? () => void toggleVoice(agent.id) : undefined;
  const talking = withThisAgent && voiceStatus !== 'off';
  // The chat and avatar views draw the ring for the live agent; the list draws none.
  useRingOwner('agents', isActive && talking && view.kind !== 'list');

  // Viewed agent vanished (disabled via config mid-view): snap back to the
  // list during render so the swipe effect re-runs and releases the vertical
  // swipe slot — otherwise swipe-down-to-grid stays dead on the fallback.
  if (view.kind !== 'list' && agents.length > 0 && !agent) {
    setView(backToList());
  }

  if (view.kind === 'list' || !agent) {
    return (
      <AgentListView agents={visible} onSelect={(a) => setView(openAgent(a.id))} />
    );
  }

  return view.kind === 'chat' ? (
    <AgentChatView
      agent={agent}
      micState={shownMicState}
      liveTurns={liveTurns}
      onBack={() => setView(backToList())}
    />
  ) : (
    <AgentAvatarView agent={agent} micState={shownMicState} onTalk={onTalk} talking={talking} />
  );
}
