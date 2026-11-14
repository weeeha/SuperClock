// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import AgentsApp from './AgentsApp';
import { useNavigation } from '../../core/navigation';
import { useVoice } from '../../core/voice/voice-store';

let config: { deviceId: string } | null = { deviceId: 'superclock-fast' };
vi.mock('../../core/device-config', () => ({ useDeviceConfig: () => config }));

const toggle = vi.fn(async () => {});

async function open(name: string, view: 'chat' | 'avatar', isActive = true) {
  const r = render(<AgentsApp isActive={isActive} />);
  await act(async () => {});
  fireEvent.click(screen.getByText(name));
  await act(async () => {});
  if (view === 'avatar') act(() => useNavigation.getState().verticalSwipeCallback?.('up'));
  return r;
}

function ringState(container: HTMLElement) {
  return container.querySelector('[data-ring]')?.getAttribute('data-state');
}

beforeEach(() => {
  config = { deviceId: 'superclock-fast' };
  toggle.mockClear();
  useVoice.setState({ status: 'off', agentId: null, error: null, turns: [], toggle, ringOwner: null });
  useNavigation.setState({ verticalSwipeCallback: null });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('AgentsApp and live voice', () => {
  it('runs no timer in any view', async () => {
    vi.useFakeTimers();
    await open('Lifey', 'chat');
    expect(vi.getTimerCount()).toBe(0);
    act(() => useNavigation.getState().verticalSwipeCallback?.('up'));
    expect(vi.getTimerCount()).toBe(0);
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

  it('the chat shows the canned lines until this session speaks, then only the live turns', async () => {
    await open('Lifey', 'chat');
    expect(screen.getByText('Perfect.')).toBeTruthy();
    act(() =>
      useVoice.setState({ turns: [{ id: 'u1', agentId: 'main', role: 'user', text: 'hello there', final: true }] }),
    );
    expect(screen.getByText('hello there')).toBeTruthy();
    expect(screen.queryByText('Perfect.')).toBeNull();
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
    await act(async () => {});
    expect(useVoice.getState().ringOwner).toBeNull(); // the list draws no ring
    fireEvent.click(screen.getByText('Lifey'));
    await act(async () => {});
    expect(useVoice.getState().ringOwner).toBe('agents');
    r.unmount();
    expect(useVoice.getState().ringOwner).toBeNull();
  });
});
