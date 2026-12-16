---
paths:
  - "src/core/**/*.{ts,tsx}"
  - "src/apps/**/*.tsx"
summary: "**Gestures and the nav-store contract** — arc zones, the `mode: 'transitioning'` invariant and the guarded-cleanup shape live in `.claude/rules/gestures-and-navigation.md` (loaded automatically when you touch `src/core/**` or an app component). Gated as `NAV-1`/`NAV-2` in `rules/superclock.json` and by `src/core/navigation.test.ts`."
---

# Gestures and navigation state

Loaded when you touch `src/core/**` or an app component, because that is when
these invariants can be broken. The one-line rule lives in AGENTS.md; this is
the body.

## Navigation state (Zustand)

`src/core/navigation.ts` is the single source of truth: `mode: 'app' | 'grid' | 'transitioning'`, `activeAppId`, `activeInstanceId`. `SwipeContainer` keys its AnimatePresence child on `activeInstanceId ?? activeAppId` — **every action that sets `mode: 'transitioning'` must change that key**, or `onExitComplete → finishTransition()` never fires and all gestures die (they gate on mode). This invariant is pinned by `src/core/navigation.test.ts`. The container also closes the two cases that callback can never reach (`src/core/components/SwipeContainer.test.tsx`): a transition entered while nothing is on screen yet (a boot with a pinned playlist switches instance in the first effect pass, which wedged fastclock from 2026-10-30 to 2026-11-01), and a key that did not change; both finish at once, and a real exit gets a 1.5 s watchdog (`TRANSITION_WATCHDOG_MS`). A configured `faceId` on a clock instance is where the face swipe cycle starts, not a lock (`src/apps/clock/face-cycle.ts`). The store is `window.__nav` in dev. The same store also carries the overlay/back-gesture state consumed by Gestures below (`settingsOpen`, `peek`, `backCallback`) — none of it participates in the mode/transitioning contract above.

## Classification

Classification is split into two pure, unit-tested functions; `src/core/hooks/useGestures.ts` is a thin dispatcher over them — one root `@use-gesture/react` handler (pointer events, pointer capture — no per-app gesture handlers). `src/core/gesture-zones.ts` classifies the touch **origin** at `onDragStart` — disc center + radius/angle math, not a y-coordinate check — into `inner | top-arc | bottom-arc | left-arc | right-arc` (a ~70px-equivalent outer ring, `RING_FRACTION`, tuned on hardware). `src/core/gesture-resolve.ts` takes that zone plus live nav state at drag end and returns exactly one `DragAction` tag; the handler only dispatches.

## Arc map

Spec v1 (2026-12-16, Nick; artifact "Global navigation"): **edges switch apps, the inner disc belongs to the app.** Arc map (app mode): **left-arc drag right → previous app**; **right-arc drag left → next app** (both commit on `ARC_MIN_TRAVEL` of mostly-horizontal travel, no velocity gate); **top-arc swipe down → grid**; **bottom-arc swipe up → quick-settings**, with peek-follow (`nav.peek` tracks the finger) and commit at `COMMIT_PROGRESS` (40% of sheet height, min `ARC_MIN_TRAVEL` 80px). **An arc origin owns its gesture**: sub-threshold travel, or travel the wrong way for that edge, is a snap-back no-op and never falls through to the app underneath. **Inner sideways swipe → the app's pages** through `pageCallback('next' | 'prev')` (swipe left = next, content follows the finger); from a drilled view (a registered `backCallback`) an inner swipe right is **back** instead (`BackChevron` stays deleted; apps never render back chrome). **Inner vertical drag is never a shell action**: it is the app's own scroll. 3-finger tap (home) and pinch-in (grid) are unchanged.

`backCallback` follows the **same registration/cleanup contract as `pageCallback`** below — copy it exactly, including the guarded cleanup. Both are gated as `NAV-1`/`NAV-2` in `rules/superclock.json`.

`settingsOpen` is a boolean **flag**, deliberately not a `NavMode`: mutually exclusive with `grid`, but it must never touch the `mode: 'transitioning'` contract above (opening/closing the sheet can't strand a swipe transition). Its brightness/night writes go through `src/core/local-overrides.ts`, which yields to the admin/scheduled base: an override wins only until the base it was set against changes, then it's silently spent. `src/core/hooks/useIdleReturn.ts` dismisses overlays after 20s idle and returns to the home app after 5min, **deferring only the home-return** (not overlay dismissal) while `isPlaylistDriving()` or while an app holds `homeHold` (a running timer or workout, an alarm being edited; set through `useHomeHold(id, active)` in `src/core/hooks/useHomeHold.ts`, one slot with the same guarded release as `pageCallback`). Every pointerdown is activity: `useGestures` calls `noteUserGesture()` on it, so a person tapping without ever swiping is not idle (2026-11-01).

## Multi-view apps and the guarded cleanup

**Sideways paging is the multi-view pattern** (spec v1, 2026-12-16; it replaced the 2026-07-24 vertical cycling): an app with more than one view registers `pageCallback` and moves through its views on inner swipe left/right. At the first or last page it stays: an inner swipe never changes app or opens the grid. HabitsApp is the reference implementation — copy its registration/cleanup shape exactly, **including the guarded cleanup**: capture the callback in a const and only null the store slot if `useNavigation.getState().pageCallback === cb` (SwipeContainer's `popLayout` keeps the exiting app mounted after the next app registers, so an unconditional null in unmount cleanup stomps the incoming app's registration). The users are the apps declaring `multiView` in `src/shared/app-capabilities.ts` (a list held to the code by `app-capabilities.test.ts`, so it is not repeated here). Multi-view apps show Habits-style pager dots.
