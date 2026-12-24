import { useEffect, useState } from 'react';
import { AgentsUnavailable, gatewayAgentProvider, type Agent } from './provider';

// The agent list from the clock's /api/agents proxy, polled while the app is
// up. A last-good copy lives in localStorage with the time it was fetched, so
// an offline gateway shows "Agents offline, last seen 14:02" over the agents
// it last had rather than an empty screen or canned data (AGT-3).

const CACHE_KEY = 'superclock-agents-v1';
export const AGENTS_POLL_MS = 30_000;

export type AgentsStatus = 'loading' | 'live' | 'offline' | 'not_configured';

interface Cached {
  agents: Agent[];
  at: number;
}

function loadCache(): Cached | null {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as Cached | null;
    return c && Array.isArray(c.agents) && typeof c.at === 'number' ? c : null;
  } catch {
    return null;
  }
}

export interface AgentsState {
  agents: Agent[];
  status: AgentsStatus;
  /** When the list on screen was last fetched live (ms), or null. */
  lastSeen: number | null;
}

export function useAgents(isActive: boolean): AgentsState {
  const [state, setState] = useState<AgentsState>(() => {
    const c = loadCache();
    return { agents: c?.agents ?? [], status: 'loading', lastSeen: c?.at ?? null };
  });

  useEffect(() => {
    if (!isActive) return;
    let cancelled = false;
    const load = async () => {
      try {
        const agents = await gatewayAgentProvider.listAgents();
        if (cancelled) return;
        const at = Date.now();
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({ agents, at } satisfies Cached));
        } catch { /* storage full: the live list still shows */ }
        setState({ agents, status: 'live', lastSeen: at });
      } catch (err) {
        if (cancelled) return;
        const reason = err instanceof AgentsUnavailable ? err.reason : 'offline';
        setState((s) => ({ ...s, status: reason }));
      }
    };
    load();
    const id = setInterval(load, AGENTS_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [isActive]);

  return state;
}

function hhmm(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** The honest line under the title: why there is nothing live (AGT-3). */
export function agentsTell(status: AgentsStatus, lastSeen: number | null): string | null {
  if (status === 'not_configured') return 'Agents not connected. Set the gateway on the clock\'s server.';
  if (status === 'offline') return lastSeen ? `Agents offline, last seen ${hhmm(lastSeen)}` : 'Agents offline';
  return null;
}
