// @vitest-environment jsdom
// The Fields skin in TimerApp. A separate file so the skin mock does not reach
// the Classic tests.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
import TimerApp from './TimerApp';
import { useTimer } from './timer-store';
import { useAlerts } from '../../core/alerts/alert-store';

vi.mock('../../core/skin', () => ({ useSkin: () => 'fields' }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 2, 9, 0, 0));
  useAlerts.setState({ scheduled: [], ringing: null });
  useTimer.setState({ state: { status: 'idle', durationMs: 0 } });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const config = { presets: ['5', '10'], sound: true };
const start = () => {
  render(<TimerApp isActive config={config} />);
  fireEvent.click(screen.getByRole('button', { name: 'Start timer' }));
};

describe('TimerApp in the Fields skin', () => {
  it('keeps the Classic set-up screen with the dial while idle', () => {
    const { container } = render(<TimerApp isActive config={config} />);
    expect(screen.getByRole('button', { name: 'Start timer' })).toBeTruthy();
    expect(screen.getByText('5 min')).toBeTruthy();
    expect(container.querySelector('[data-gesture="claim"]')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel timer' })).toBeNull();
  });

  it('shows the Fields screen while running and counts down', () => {
    start();
    expect(screen.getByRole('button', { name: 'Cancel timer' })).toBeTruthy();
    expect(screen.getByText('of 5:00, ends 09:05')).toBeTruthy();
    act(() => vi.advanceTimersByTime(61_000));
    expect(screen.getByText('03:59')).toBeTruthy();
  });

  it('pauses, and resumes from where it stopped with the alert rescheduled', () => {
    start();
    act(() => vi.advanceTimersByTime(60_000));
    fireEvent.click(screen.getByRole('button', { name: 'Pause timer' }));
    expect(useAlerts.getState().scheduled).toEqual([]);
    act(() => vi.advanceTimersByTime(30_000));
    expect(screen.getByText('04:00')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Resume timer' }));
    expect(screen.getByText('04:00')).toBeTruthy();
    expect(useAlerts.getState().scheduled[0]).toMatchObject({ id: 'timer', sound: true, firesAt: Date.now() + 240_000 });
  });

  it('cancel resets the timer to idle and drops its alert', () => {
    start();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel timer' }));
    expect(useTimer.getState().state).toEqual({ status: 'idle', durationMs: 300_000 });
    expect(useAlerts.getState().scheduled).toEqual([]);
  });

  it('leaves the alert scheduled for the core layer to ring, and holds at 00:00', () => {
    start();
    const { firesAt } = useAlerts.getState().scheduled[0];
    act(() => vi.advanceTimersByTime(301_000));
    expect(firesAt).toBeLessThanOrEqual(Date.now());
    expect(screen.getByText('00:00')).toBeTruthy();
    act(() => useAlerts.getState().fire('timer', Date.now()));
    expect(useAlerts.getState().ringing).toMatchObject({ id: 'timer', appId: 'timer' });
    expect(useTimer.getState().state.status).toBe('running');
  });

  it('runs no interval while inactive', () => {
    useTimer.setState({ state: { status: 'running', durationMs: 600_000, endsAt: Date.now() + 600_000 } });
    render(<TimerApp isActive={false} config={config} />);
    expect(vi.getTimerCount()).toBe(0);
  });
});
