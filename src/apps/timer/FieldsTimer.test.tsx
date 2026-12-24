// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import FieldsTimer, { type FieldsTimerProps } from './FieldsTimer';

afterEach(cleanup);

const draw = (p: Partial<FieldsTimerProps> = {}) => {
  const props: FieldsTimerProps = {
    remainingMs: 767_000, durationMs: 1_500_000, endsAt: new Date(2026, 9, 2, 14, 13).getTime(), running: true,
    onPause: vi.fn(), onResume: vi.fn(), onCancel: vi.fn(), ...p,
  };
  return { props, ...render(<FieldsTimer {...props} />) };
};

describe('FieldsTimer', () => {
  it('shows the remaining time, the duration and the end time while running', () => {
    draw();
    expect(screen.getByText('12:47')).toBeTruthy();
    expect(screen.getByText('of 25:00, ends 14:13')).toBeTruthy();
  });

  it('says Paused and offers resume while paused', () => {
    draw({ running: false, endsAt: null });
    expect(screen.getByText('Paused')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Resume timer' })).toBeTruthy();
    expect(screen.queryByText(/ends/)).toBeNull();
    expect(screen.getByText('12:47').getAttribute('style')).toContain('--fields-timer-ink-soft');
  });

  it('calls onPause, onResume and onCancel from its buttons', () => {
    const { props } = draw();
    fireEvent.click(screen.getByRole('button', { name: 'Pause timer' }));
    expect(props.onPause).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel timer' }));
    expect(props.onCancel).toHaveBeenCalledTimes(1);
    cleanup();
    const paused = draw({ running: false, endsAt: null });
    fireEvent.click(screen.getByRole('button', { name: 'Resume timer' }));
    expect(paused.props.onResume).toHaveBeenCalledTimes(1);
  });

  it('reads only --fields-timer roles', () => {
    const { container } = draw();
    expect(container.innerHTML).toContain('--fields-timer');
    expect(container.innerHTML).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it('draws the progress ring at the remaining fraction', () => {
    const { container } = draw();
    const arc = container.querySelector('circle[stroke-dasharray]')!;
    expect(Number(arc.getAttribute('stroke-dasharray')!.split(' ')[0])).toBeCloseTo((767 / 1500) * 2 * Math.PI * 488, 3);
  });

  it('draws no arc at zero, where a round cap would leave a dot', () => {
    const { container } = draw({ remainingMs: 0 });
    expect(container.querySelector('circle[stroke-dasharray]')).toBeNull();
  });
});
