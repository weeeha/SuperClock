// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';

const night = vi.hoisted(() => ({ value: false }));
vi.mock('../../core/apply-settings', () => ({ useIsNight: () => night.value }));
const frame = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }));
vi.mock('./AvatarFrame', () => ({
  default: (p: Record<string, unknown>) => { frame.props = p; return null; },
}));

const device = vi.hoisted(() => ({ id: 'superclock-fast' as string }));
vi.mock('../../core/device-config', () => ({ useDeviceConfig: () => ({ deviceId: device.id }) }));

import AiFaceApp from './AiFaceApp';
import { fireEvent } from '@testing-library/react';
import { useVoice } from '../../core/voice/voice-store';

afterEach(() => { cleanup(); night.value = false; device.id = 'superclock-fast'; vi.useRealTimers(); });

describe('AiFaceApp', () => {
  it('defaults to Wheatley in demo with the Demo tell', () => {
    render(<AiFaceApp isActive />);
    expect((frame.props!.design as { id: string }).id).toBe('core-eyes/wheatley');
    expect(screen.getByText('Demo')).toBeTruthy();
  });

  it('holds a fixed state with no Demo tell', () => {
    render(<AiFaceApp isActive config={{ source: 'fixed', activity: 'thinking', expression: 'curious' }} />);
    expect(frame.props!.state).toEqual({ activity: 'thinking', expression: 'curious' });
    expect(screen.queryByText('Demo')).toBeNull();
  });

  it('sleeps at night', () => {
    night.value = true;
    render(<AiFaceApp isActive config={{ source: 'fixed', activity: 'thinking', expression: 'curious' }} />);
    expect(frame.props!.state).toEqual({ activity: 'sleeping', expression: 'curious' });
  });

  it('falls back to defaults on a design this build does not know', () => {
    render(<AiFaceApp isActive config={{ design: 'unknown-family/nobody' }} />);
    expect((frame.props!.design as { id: string }).id).toBe('core-eyes/wheatley');
  });

  it('passes isActive through and shows the time only when asked', () => {
    render(<AiFaceApp isActive={false} config={{ showTime: true }} />);
    expect(frame.props!.active).toBe(false);
    expect(screen.getByTestId('ai-face-time')).toBeTruthy();
  });

  // The surface is bg-black in both modes, so its text must read a role that
  // does not flip with the mode (--sheet-ink), never --face-ink, which is
  // black in day mode.
  it('paints the time label and the Demo tell with the mode-stable ink', () => {
    render(<AiFaceApp isActive config={{ showTime: true }} />);
    for (const el of [screen.getByTestId('ai-face-time'), screen.getByText('Demo')]) {
      expect(el.className).toContain('--sheet-ink');
      expect(el.className).not.toContain('--face-ink');
    }
  });

  it('refreshes the time label at once on activation, not at the next minute', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 9, 10, 0, 0));
    const fmt = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const cfg = { source: 'fixed', showTime: true } as const;
    const { rerender } = render(<AiFaceApp isActive={false} config={cfg} />);
    const before = screen.getByTestId('ai-face-time').textContent;
    expect(before).toBe(fmt(new Date(2026, 9, 9, 10, 0, 0)));

    vi.setSystemTime(new Date(2026, 9, 9, 10, 7, 30)); // grid overlay was open for 7 minutes
    rerender(<AiFaceApp isActive config={cfg} />);
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.getByTestId('ai-face-time').textContent).toBe(fmt(new Date(2026, 9, 9, 10, 7, 30)));
  });

  it('keeps the night-applied state identity across renders', () => {
    night.value = true;
    const cfg = { source: 'fixed', activity: 'thinking', expression: 'curious' } as const;
    const { rerender } = render(<AiFaceApp isActive config={cfg} />);
    const first = frame.props!.state;
    rerender(<AiFaceApp isActive config={{ ...cfg }} />);
    expect(frame.props!.state).toBe(first);
  });

  it('main-agent on a clock that can talk: a tap on the face talks to Lifey', () => {
    const toggle = vi.fn(async () => {});
    useVoice.setState({ status: 'off', error: null, toggle });
    render(<AiFaceApp isActive config={{ source: 'main-agent' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Talk to Lifey' }));
    expect(toggle).toHaveBeenCalledWith('main');
  });

  it('has no tap target for demo, or on a clock that cannot talk', () => {
    render(<AiFaceApp isActive />);
    expect(screen.queryByRole('button', { name: 'Talk to Lifey' })).toBeNull();
    cleanup();
    device.id = 'superclock-small';
    render(<AiFaceApp isActive config={{ source: 'main-agent' }} />);
    expect(screen.queryByRole('button', { name: 'Talk to Lifey' })).toBeNull();
  });
});
