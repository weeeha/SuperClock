// @vitest-environment jsdom
// The idle return reads lastGestureMs. Swipes and the overlays write it, but
// a person tapping through a timer or a workout for five minutes never swipes,
// and on 2026-11-01 that pulled a running Timer back to the clock. Every
// pointerdown is activity.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useRef } from 'react';
import { useNavigation } from '../navigation';
import { useAppGestures } from './useGestures';
import { useVoice } from '../voice/voice-store';
import '../../apps';

beforeEach(() => {
  useNavigation.setState({ lastGestureMs: 0 });
});

describe('useAppGestures', () => {
  it('a plain tap counts as activity for the idle return', () => {
    renderHook(() => {
      const ref = useRef<HTMLDivElement | null>(document.createElement('div'));
      useAppGestures(ref);
    });
    expect(useNavigation.getState().lastGestureMs).toBe(0);

    window.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, bubbles: true }));
    expect(useNavigation.getState().lastGestureMs).toBeGreaterThan(0);
  });

  it('the three-finger tap also ends a live voice session', () => {
    const stop = vi.fn(async () => {});
    const panicHome = vi.fn();
    useVoice.setState({ status: 'listening', stop });
    useNavigation.setState({ panicHome });
    renderHook(() => {
      const ref = useRef<HTMLDivElement | null>(document.createElement('div'));
      useAppGestures(ref);
    });
    for (const id of [11, 12, 13]) {
      window.dispatchEvent(new PointerEvent('pointerdown', { pointerId: id, bubbles: true }));
    }
    expect(panicHome).toHaveBeenCalled();
    expect(stop).toHaveBeenCalled();
  });

  // use-gesture reports a drag only once it has passed the 10px threshold, so
  // a fast flick's first report can already sit inside the bezel ring.
  it.each([
    ['on the edge switches app', 1060, 1, 0],
    ['inside pages the app', 800, 0, 1],
  ])('a fast swipe that touches down %s', (_name, startX, switches, pages) => {
    vi.stubGlobal('innerWidth', 1080);
    vi.stubGlobal('innerHeight', 1080);
    const swipeToNext = vi.fn();
    const pageCallback = vi.fn();
    useNavigation.setState({ mode: 'app', settingsOpen: false, swipeToNext, pageCallback, backCallback: null });
    const el = document.createElement('div');
    el.setPointerCapture = () => {};
    el.releasePointerCapture = () => {};
    el.hasPointerCapture = () => false;
    document.body.append(el);
    const { unmount } = renderHook(() => useAppGestures({ current: el }));
    // Fixed 16ms steps: use-gesture derives the velocity from timeStamp, and
    // real ones a machine under load spaces arbitrarily.
    let at = 1_000;
    const fire = (type: string, clientX: number, buttons: number) => {
      const e = new PointerEvent(type, { pointerId: 21, isPrimary: true, bubbles: true, clientX, clientY: 540, buttons });
      Object.defineProperty(e, 'timeStamp', { value: (at += 16) });
      el.dispatchEvent(e);
    };
    fire('pointerdown', startX, 1);
    fire('pointermove', startX - 120, 1);
    fire('pointermove', startX - 300, 1);
    fire('pointerup', startX - 300, 0);
    expect(swipeToNext).toHaveBeenCalledTimes(switches);
    expect(pageCallback).toHaveBeenCalledTimes(pages);
    unmount();
    el.remove();
    vi.unstubAllGlobals();
  });
});
