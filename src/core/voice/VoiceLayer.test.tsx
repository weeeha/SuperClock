// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import VoiceLayer from './VoiceLayer';
import { VOICE_TELLS } from './tells';
import { registerVoiceRing } from './ring';
import { createVoiceStore } from './voice-store';
import { useNavigation } from '../navigation';
import type { VoiceError } from './types';

function FakeRing({ state }: { state: string }) {
  return <div data-testid="ring" data-state={state} />;
}

function makeStore() {
  const store = createVoiceStore({
    fetchToken: async () => ({ ok: false, error: 'unreachable' }),
    makeTransport: async () => {
      throw new Error('unused');
    },
    commands: () => ({}),
    noteActivity: () => {},
  });
  const setHolding = vi.fn();
  store.setState({ setHolding });
  return { store, setHolding };
}

beforeEach(() => {
  registerVoiceRing(FakeRing);
  useNavigation.setState({ activeAppId: 'weather', homeHold: null });
});
afterEach(cleanup);

describe('VoiceLayer', () => {
  it('renders nothing while voice is off and there is nothing to tell', () => {
    const { store } = makeStore();
    const { container } = render(<VoiceLayer store={store} />);
    expect(container.firstChild).toBeNull();
  });

  it('draws the ring over any app while a session is live', () => {
    const { store } = makeStore();
    store.setState({ status: 'listening' });
    render(<VoiceLayer store={store} />);
    expect(screen.getByTestId('ring').dataset.state).toBe('listening');
  });

  it('shows connecting as thinking', () => {
    const { store } = makeStore();
    store.setState({ status: 'connecting' });
    render(<VoiceLayer store={store} />);
    expect(screen.getByTestId('ring').dataset.state).toBe('thinking');
  });

  it('leaves the ring to an app that claims it, and only then', () => {
    const { store } = makeStore();
    store.setState({ status: 'listening', ringOwner: 'agents' });
    useNavigation.setState({ activeAppId: 'agents' });
    render(<VoiceLayer store={store} />);
    expect(screen.queryByTestId('ring')).toBeNull();
    act(() => store.setState({ ringOwner: null }));
    expect(screen.getByTestId('ring').dataset.state).toBe('listening');
  });

  it('draws the ring on the Agents list, which has none of its own', () => {
    const { store } = makeStore();
    store.setState({ status: 'listening', ringOwner: null });
    useNavigation.setState({ activeAppId: 'agents' });
    render(<VoiceLayer store={store} />);
    expect(screen.getByTestId('ring')).toBeTruthy();
  });

  it('tells each error in plain words', () => {
    expect(VOICE_TELLS).toEqual({
      not_configured: 'Voice is not set up on this clock',
      unreachable: 'Lifey is not answering',
      mic_blocked: 'The microphone is blocked',
      brain: "Lifey's model is offline. Clock commands still work",
      no_agent: 'This agent is not set up for voice',
    });
    const { store } = makeStore();
    store.setState({ status: 'off', error: 'unreachable' });
    render(<VoiceLayer store={store} />);
    expect(screen.getByText('Lifey is not answering')).toBeTruthy();
    for (const e of Object.keys(VOICE_TELLS) as VoiceError[]) {
      act(() => store.setState({ error: e }));
      expect(screen.getByText(VOICE_TELLS[e])).toBeTruthy();
    }
  });

  it('draws a hold to talk button in hold activation only', () => {
    const { store, setHolding } = makeStore();
    store.setState({ status: 'listening', activation: 'hold' });
    render(<VoiceLayer store={store} />);
    const button = screen.getByRole('button', { name: 'Hold to talk' });
    fireEvent.pointerDown(button);
    expect(setHolding).toHaveBeenLastCalledWith(true);
    fireEvent.pointerUp(button);
    expect(setHolding).toHaveBeenLastCalledWith(false);
    fireEvent.pointerDown(button);
    fireEvent.pointerCancel(button);
    expect(setHolding).toHaveBeenLastCalledWith(false);
    act(() => store.setState({ activation: 'open' }));
    expect(screen.queryByRole('button', { name: 'Hold to talk' })).toBeNull();
  });

  it('takes no touches except on the hold button', () => {
    const { store } = makeStore();
    store.setState({ status: 'listening', activation: 'hold' });
    const { container } = render(<VoiceLayer store={store} />);
    expect((container.firstChild as HTMLElement).style.pointerEvents).toBe('none');
    expect(screen.getByRole('button', { name: 'Hold to talk' }).style.pointerEvents).toBe('auto');
  });

  it('holds the home screen while a session is live', () => {
    const { store } = makeStore();
    store.setState({ status: 'listening' });
    render(<VoiceLayer store={store} />);
    expect(useNavigation.getState().homeHold).toBe('voice');
    act(() => store.setState({ status: 'off' }));
    expect(useNavigation.getState().homeHold).toBeNull();
  });
});
