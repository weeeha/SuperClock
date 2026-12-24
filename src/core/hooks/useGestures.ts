import { useEffect, useRef } from 'react';
import { useGesture } from '@use-gesture/react';
import { useNavigation } from '../navigation';
import { useVoice } from '../voice/voice-store';
import { classifyTouchStart, isClaimedTarget } from '../gesture-zones';
import type { TouchZone } from '../gesture-zones';
import { resolveDragEnd } from '../gesture-resolve';
import { isScreenHeld } from '../alerts/alert-store';

const PINCH_IN_THRESHOLD = 0.9;

export function useAppGestures(containerRef: React.RefObject<HTMLDivElement | null>) {
  // Prevent context menu on long-press
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const prevent = (e: Event) => e.preventDefault();
    el.addEventListener('contextmenu', prevent);
    return () => el.removeEventListener('contextmenu', prevent);
  }, [containerRef]);

  // 3-finger touch — listen on BOTH pointer and touch event channels in capture phase
  // so use-gesture can't swallow them, plus update a debug overlay.
  useEffect(() => {
    const active = new Set<number>();
    const debug = document.getElementById('gesture-debug');
    const updateDebug = (label: string) => {
      if (debug) debug.textContent = `${label}: ptr=${active.size}`;
    };
    // Panic/home per spec: unconditional, from any state — not gated on mode.
    // It also ends a live voice session (spec 2026-11-14 section 5.3); the
    // spoken go_home command calls panicHome() too and must not, so the stop
    // lives here, in the gesture, not in the nav action.
    const trigger = () => {
      useNavigation.getState().panicHome();
      if (useVoice.getState().status !== 'off') void useVoice.getState().stop();
    };
    const onPointerDown = (e: PointerEvent) => {
      active.add(e.pointerId);
      // A tap is activity for the idle return too; swipes write lastGestureMs
      // through the nav actions, but a person tapping through a timer never
      // swipes, and the home return pulled them off it (2026-11-01).
      useNavigation.getState().noteUserGesture();
      updateDebug('pd');
      if (active.size >= 3) trigger();
    };
    const onPointerEnd = (e: PointerEvent) => {
      active.delete(e.pointerId);
      updateDebug('pu');
    };
    const onTouchStart = (e: TouchEvent) => {
      updateDebug(`ts(${e.touches.length})`);
      if (e.touches.length >= 3) trigger();
    };
    window.addEventListener('pointerdown', onPointerDown, { capture: true });
    window.addEventListener('pointerup', onPointerEnd, { capture: true });
    window.addEventListener('pointercancel', onPointerEnd, { capture: true });
    window.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, { capture: true });
      window.removeEventListener('pointerup', onPointerEnd, { capture: true });
      window.removeEventListener('pointercancel', onPointerEnd, { capture: true });
      window.removeEventListener('touchstart', onTouchStart, { capture: true });
    };
  }, []);

  // Fires once per pinch gesture so we don't re-trigger while fingers are still down
  const pinchFired = useRef(false);

  // Zone is decided at drag START (spec: origin owns the gesture) and
  // consumed at drag end. Ref, not state — gestures must not re-render.
  const zoneRef = useRef<TouchZone>('inner');
  // A drag that starts on a claiming element, or while an alert rings, belongs
  // to that element or to the alert: decided at start, honoured until the end.
  const claimedRef = useRef(false);
  // Sheet height the peek progress is measured against (half the disc).
  const sheetHeight = () => window.innerHeight / 2;

  useGesture(
    {
      // `initial` is the touch-down point. `xy` here is already past the 10px
      // threshold, so a fast edge flick would read as an inner swipe.
      onDragStart: ({ initial: [x, y], event }) => {
        claimedRef.current = isClaimedTarget(event.target) || isScreenHeld();
        zoneRef.current = classifyTouchStart(x, y, window.innerWidth, window.innerHeight);
      },
      onDrag: ({ movement: [, my] }) => {
        if (claimedRef.current) return;
        const { mode, settingsOpen, setPeek } = useNavigation.getState();
        if (mode !== 'app' || settingsOpen) return;
        // Peek-follow: bottom arc drags the settings sheet up with the finger.
        if (zoneRef.current === 'bottom-arc' && my < 0) {
          setPeek({ target: 'settings', progress: Math.min(1, -my / sheetHeight()) });
        }
      },
      onDragEnd: ({ movement: [mx, my], velocity: [vx, vy] }) => {
        const claimed = claimedRef.current || isScreenHeld();
        claimedRef.current = false;
        if (claimed) {
          zoneRef.current = 'inner';
          return;
        }
        const nav = useNavigation.getState();
        const zone = zoneRef.current;
        zoneRef.current = 'inner';
        nav.setPeek(null);

        // Origin zone + live nav state decide exactly one action (pure, tested
        // in gesture-resolve.test.ts). Edge origins never fall through to app
        // gestures; inner vertical is the app's own scroll, never an action.
        const action = resolveDragEnd(zone, nav.mode, nav.settingsOpen, mx, my, vx, vy, sheetHeight());
        switch (action.type) {
          case 'hideSettings': nav.hideSettings(); break;
          case 'showSettings': nav.showSettings(); break;
          case 'showGrid': nav.showGrid(); break;
          case 'hideGrid': nav.hideGrid(); break;
          case 'page':
            // App-owned. From a drilled view (a registered back handler) a
            // swipe right is back (spec v1 NAV-B1); otherwise the app pages.
            // Strict no-op when the active app registered nothing.
            if (action.dir === 'prev' && nav.backCallback) nav.goBack();
            else if (nav.pageCallback) nav.pageCallback(action.dir);
            break;
          case 'next': nav.swipeToNext(); break;
          case 'prev': nav.swipeToPrev(); break;
          case 'none': break;
        }
      },
      onPinchStart: () => {
        pinchFired.current = false;
      },
      onPinch: ({ movement: [dScale] }) => {
        if (pinchFired.current || isScreenHeld()) return;
        // movement is per-gesture (offset is cumulative across gestures and
        // would instantly re-trigger every pinch after the first pinch-in).
        if (dScale < -(1 - PINCH_IN_THRESHOLD)) {
          const { mode, showGrid } = useNavigation.getState();
          if (mode === 'app') showGrid();
          pinchFired.current = true;
        }
      },
    },
    {
      target: containerRef,
      drag: {
        filterTaps: true,
        threshold: 10,
      },
      pinch: {
        scaleBounds: { min: 0.5, max: 2 },
      },
    },
  );
}
