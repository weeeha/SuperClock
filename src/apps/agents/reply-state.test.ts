import { describe, expect, it } from 'vitest';
import { replyLabel, replyState } from './reply-state';
import type { AgentMessage } from './provider';

const m = (from: 'agent' | 'user', at: number): AgentMessage => ({ id: String(at), from, text: 'x', at });

describe('replyState', () => {
  it('is none when the agent spoke last or nothing was said', () => {
    expect(replyState([], 0)).toBe('none');
    expect(replyState([m('user', 0), m('agent', 10)], 10_000_000)).toBe('none');
  });
  it('walks sent, thinking, no answer as the wait grows', () => {
    const msgs = [m('user', 1_000)];
    expect(replyState(msgs, 1_000 + 5_000)).toBe('sent');
    expect(replyState(msgs, 1_000 + 30_000)).toBe('thinking');
    expect(replyState(msgs, 1_000 + 120_000)).toBe('no-answer');
  });
  it('names the agent while it thinks', () => {
    expect(replyLabel('thinking', 'Lifey')).toBe('Lifey is thinking');
    expect(replyLabel('none', 'Lifey')).toBeNull();
  });
});

import { agentsTell } from './useAgents';
describe('agentsTell', () => {
  it('says not connected, offline with the last-seen time, or nothing', () => {
    expect(agentsTell('not_configured', null)).toMatch(/not connected/);
    const at = new Date(2026, 11, 16, 14, 2).getTime();
    expect(agentsTell('offline', at)).toBe('Agents offline, last seen 14:02');
    expect(agentsTell('live', at)).toBeNull();
  });
});
