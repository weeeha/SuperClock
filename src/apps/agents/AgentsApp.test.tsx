// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import AgentsApp from './AgentsApp';
import { mockAgentProvider } from './provider';
import { useNavigation } from '../../core/navigation';
import { useVoice } from '../../core/voice/voice-store';

let config: { deviceId: string } | null = { deviceId: 'superclock-fast' };
vi.mock('../../core/device-config', () => ({ useDeviceConfig: () => config }));

const toggle = vi.fn(async () => {});

/** The clock's /api/agents proxy, answering with the canned agents. */
async function gateway(url: string): Promise<Response> {
  const id = /^\/api\/agents\/([^/]+)\/messages$/.exec(url)?.[1];
  const body = id
    ? await mockAgentProvider.getConversation(decodeURIComponent(id))
    : await mockAgentProvider.listAgents();
  return new Response(JSON.stringify(body), { status: 200 });
}
const settle = () => act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); });

async function open(name: string, view: 'chat' | 'avatar', isActive = true) {
  const r = render(<AgentsApp isActive={isActive} />);
  await settle();
  fireEvent.click(screen.getByText(name));
  await settle();
  if (view === 'avatar') act(() => useNavigation.getState().pageCallback?.('next'));
  return r;
}

function ringState(container: HTMLElement) {
  return container.querySelector('[data-ring]')?.getAttribute('data-state');
}

beforeEach(() => {
  config = { deviceId: 'superclock-fast' };
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(gateway));
  toggle.mockClear();
  useVoice.setState({ status: 'off', agentId: null, error: null, turns: [], toggle, ringOwner: null });
  useNavigation.setState({ pageCallback: null });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('AgentsApp and live voice', () => {
  it('polls only while active: a backgrounded app holds no timer', async () => {
    vi.useFakeTimers();
    const { rerender } = await open('Lifey', 'chat');
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    rerender(<AgentsApp isActive={false} />);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('the chat line follows the live session over the gateway', async () => {
    useVoice.setState({ status: 'listening', agentId: 'main' });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.endsWith('/messages')) throw new Error('down');
      return gateway(url);
    }));
    await open('Lifey', 'chat');
    expect(screen.getByText(/listening/)).toBeTruthy();
    act(() => useVoice.setState({ status: 'off', agentId: null }));
    expect(screen.getByText('Agents offline, showing saved messages')).toBeTruthy();
  });

  it('says there is no voice only on a clock that cannot talk', async () => {
    await open("Dr. O'Body", 'chat');
    expect(screen.queryByText('No voice on this clock')).toBeNull();
    cleanup();
    config = { deviceId: 'superclock-small' };
    await open("Dr. O'Body", 'chat');
    expect(screen.getByText('No voice on this clock')).toBeTruthy();
  });

  it('a tap on the portrait talks to that agent', async () => {
    await open('Lifey', 'avatar');
    fireEvent.click(screen.getByRole('button', { name: 'Talk to Lifey' }));
    expect(toggle).toHaveBeenCalledWith('main');
  });

  it('names the stop while a session with that agent is live', async () => {
    useVoice.setState({ status: 'listening', agentId: 'main' });
    await open('Lifey', 'avatar');
    expect(screen.getByRole('button', { name: 'Stop talking to Lifey' })).toBeTruthy();
  });

  it('offers no tap on a clock that cannot talk', async () => {
    config = { deviceId: 'superclock-small' };
    await open('Lifey', 'avatar');
    expect(screen.queryByRole('button', { name: 'Talk to Lifey' })).toBeNull();
  });

  it('the ring follows the session only for the agent it is with', async () => {
    useVoice.setState({ status: 'speaking', agentId: 'main' });
    const a = await open('Lifey', 'avatar');
    expect(ringState(a.container)).toBe('speaking');
    cleanup();
    const b = await open("Dr. O'Body", 'avatar');
    expect(ringState(b.container)).toBe('idle');
  });

  it('the chat shows only the live turns during a session, and the gateway again after it', async () => {
    useVoice.setState({ status: 'listening', agentId: 'main' });
    await open('Lifey', 'chat');
    expect(screen.getByText('Perfect.')).toBeTruthy();
    act(() =>
      useVoice.setState({ turns: [{ id: 'u1', agentId: 'main', role: 'user', text: 'hello there', final: true }] }),
    );
    expect(screen.getByText('hello there')).toBeTruthy();
    expect(screen.queryByText('Perfect.')).toBeNull();
    act(() => useVoice.setState({ status: 'off', agentId: null }));
    expect(screen.getByText('Perfect.')).toBeTruthy();
  });

  it('keeps the spoken turns on screen after a session when the gateway has nothing', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.endsWith('/messages') ? new Response('[]', { status: 200 }) : gateway(url)));
    useVoice.setState({ turns: [{ id: 'u1', agentId: 'main', role: 'user', text: 'hello there', final: true }] });
    await open('Lifey', 'chat');
    expect(screen.getByText('hello there')).toBeTruthy();
  });

  it('shows an idle ring while inactive whatever the store says', async () => {
    useVoice.setState({ status: 'speaking', agentId: 'main' });
    const { container, rerender } = await open('Lifey', 'avatar');
    rerender(<AgentsApp isActive={false} />);
    expect(ringState(container)).toBe('idle');
  });

  it('claims the ring only while it draws it for the live agent', async () => {
    useVoice.setState({ status: 'listening', agentId: 'main' });
    const r = render(<AgentsApp isActive />);
    await settle();
    expect(useVoice.getState().ringOwner).toBeNull(); // the list draws no ring
    fireEvent.click(screen.getByText('Lifey'));
    await settle();
    expect(useVoice.getState().ringOwner).toBe('agents');
    r.unmount();
    expect(useVoice.getState().ringOwner).toBeNull();
  });
});
