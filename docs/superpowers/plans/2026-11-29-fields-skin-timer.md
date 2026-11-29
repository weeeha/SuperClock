# Fields Skin, Next Step (Timer) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the Timer's running and paused screen in the Fields skin (the one skin that exists), make skin coverage visible in `docs/health.md`, and bring the skins spec in line with what shipped, so the next app can be drawn and built the same way.

**Architecture:** Follow the shipped Fields pattern, not the spec's glance model: a hand-built `Fields<App>.tsx` per app on the shared SVG blocks in `src/core/fields.tsx`, drawn 1:1 in a 1080 viewBox, colour only from `--fields-<app>*` roles in `src/styles/tokens.css` (which flip for night there), chosen when `useSkin() === 'fields'`. Interactive and detail views stay Classic.

**Tech Stack:** React 19, SVG, Tailwind v4 tokens, Vitest with jsdom and Testing Library, lucide-react glyphs.

**Spec:** `docs/superpowers/specs/2026-10-01-app-skins-design.md` (section 8 is the Fields skin). Design reference: `docs/design/2026-10-02-fields-v2-watch.png`, frame "Timer · V1 Watch · day" (Figma SupeClock-Design, section `63:2`, personal account). Reference implementations: `src/apps/countdown/FieldsCountdown.tsx` (smallest), `src/apps/weather/FieldsWeather.tsx`.

## Where it stands on main (2026-11-29)

1. The spec's three skins (Chronograph, Dot matrix, Poster) are not built and no `GlanceView` or `Glance` type exists.
2. The fourth skin, Fields (spec section 8), is the only one shipped: `SKIN_IDS = ['fields']` in `src/shared/skins.ts`, optional `settings.skin`, `useSkin()` in `src/core/skin.ts`, an admin "App skin" row.
3. Fields renderers exist for three apps: Weather (Now and the dial pages), Calendar (resting cover only), Countdown. Each has tests and day and night roles with contrast pairs.
4. They are hand-built per app on shared blocks (`FieldsDisc`, `TitleRow`, `Headline`, `Subline`, `OutlineChip`, `HeroGlyph`), which is the alternative the spec rejected ("three hand-built components per app").
5. Out of date: section 8 says ink is always black; v2 (2026-10-02, "Watch quality") moved to a deep category hue with white ink by day.
6. Out of date: the Constraints say "Inter only"; Fields uses Fraunces and Nunito (`src/index.css`), and no rule record carries that exception.
7. Out of date: open question 1 (which skin first) was answered by events: Fields.
8. Still promised: every app in Fields, a designed tell for each non-live status, a scaffolder that emits the skin stub, skin coverage visible to the admin.
9. The Timer was drawn in v2 but not built, because it lived on another branch at the time; it is on main now.
10. The other 11 apps have v1 (black ink) frames only; they need v2 frames before they are built.

## Global Constraints

- 1080 viewBox, round disc; nothing that carries meaning outside it; arc gesture zones stay clear.
- Colour only through `--fields-timer*` roles; the component writes role names as literal strings so `token-liveness` sees the reader. A role is declared in the same change that reads it.
- Night is `html.dark`; roles flip in `tokens.css`, the component has no night branch.
- Contrast: every ink and surface pair 4.5:1 in both modes, held by `src/shared/token-contrast.test.ts`. If the frame's deep orange cannot reach 4.5:1 with a soft ink, stop and ask Nick; never shift the field colour to pass.
- Copy: no spaced middle dot and no em dash on the glass (`CPY-5`): the frame's "of 25:00 · ends 14:13" is written "of 25:00, ends 14:13".
- `KIO-1`: the per-second tick stays in `TimerApp` and stays gated on `isActive`; the Fields screen is a pure render of props.
- Font sizes: reuse sizes the Fields screens already use (read them in `FieldsCountdown.tsx` and `FieldsWeather.tsx`) so `CEILINGS.fontSizes` in `scripts/lib/design-ratchet.mjs` does not move.

## Review Focus

1. A timer that reaches 0 while the Fields screen shows: the alert path (`TimerAlert`) must still take over exactly as in Classic. Test in Task 2.
2. A paused timer: the ring and the numerals switch to the soft ink and the pause button becomes a resume button; nothing ticks. Test in Task 1.
3. Night: the black disc with orange ink; the ring track uses the night plate. Checked in Task 4 by screenshot, held by the contrast pairs in Task 1.
4. A long press on the numerals resets in Classic; Fields has an explicit cancel button. Both must call `actions.reset()`. Test in Task 2.
5. The "ends 14:13" clock time uses the clock's local time, the same as Classic's `formatClock`. Test in Task 1 with a fixed `endsAt`.

---

### Task 1: `FieldsTimer` and its roles

**Files:**
- Create: `src/apps/timer/FieldsTimer.tsx`, `src/apps/timer/FieldsTimer.test.tsx`
- Modify: `src/styles/tokens.css` (orange ramp steps next to `--field-pink-*`; day roles next to `--fields-countdown*`; night roles in the `html.dark` block), `src/shared/token-contrast.test.ts`, `docs/health.md` (regenerated)

**Interfaces:**
- Produces: `export default function FieldsTimer(props: { remainingMs: number; durationMs: number; endsAt: number | null; running: boolean; onPause: () => void; onResume: () => void; onCancel: () => void }): JSX.Element`. `endsAt` is `null` while paused.

- [ ] **Step 1: Write the failing tests** in `FieldsTimer.test.tsx` (jsdom, like `FieldsCountdown.test.tsx`):
  - `it('shows the remaining time, the duration and the end time while running')`: `remainingMs: 767_000, durationMs: 1_500_000, endsAt: <a fixed epoch at 14:13 local>` renders `12:47` and `of 25:00, ends 14:13`.
  - `it('says Paused and offers resume while paused')`: `running: false, endsAt: null` renders `Paused` and a button named `Resume timer`, no `ends`.
  - `it('calls onPause, onResume and onCancel from its buttons')` with `getByRole('button', { name: 'Pause timer' | 'Resume timer' | 'Cancel timer' })`.
  - `it('reads only --fields-timer roles')`: the rendered markup contains `--fields-timer` and no `#` hex colour.
  - `it('draws the progress ring at the remaining fraction')`: the ring arc's `stroke-dasharray` reflects `767/1500` of the circumference for r 488.
- [ ] **Step 2: Run** `npx vitest run src/apps/timer/FieldsTimer.test.tsx`. Expected: FAIL, module not found.
- [ ] **Step 3: Add the tokens.** Ramp (day values measured from the frame; the plate uses the Weather and Calendar recipe, white at 14% over the deep hue):
  - `--field-orange-deep: #c2410c`, `--field-orange-plate: #cb5c2e`, `--field-orange-mist: #fff1ea`, `--field-orange-night-ink: #ffdccb`, `--field-orange-night-soft: #e09a78`, `--field-orange-night-plate: #3a1404`.
  - Day roles: `--fields-timer: var(--field-orange-deep)`, `--fields-timer-ink: var(--stone-0)`, `--fields-timer-ink-soft: var(--field-orange-mist)`, `--fields-timer-panel: var(--field-orange-plate)`.
  - Night roles: `--fields-timer: var(--stone-1000)`, `-ink: var(--field-orange-night-ink)`, `-ink-soft: var(--field-orange-night-soft)`, `-panel: var(--field-orange-night-plate)`.
  - Contrast pairs added after the Countdown ones: `['--fields-timer-ink', '--fields-timer']`, `['--fields-timer-ink-soft', '--fields-timer']`. No text sits on the panel (it is the ring track and the button discs), so there is no ink-on-panel pair.
- [ ] **Step 4: Implement `FieldsTimer`** on `FieldsDisc` (`pageCount={1}`), geometry from the frame in 1080 units:
  - `TitleRow` with a lucide `Timer` glyph lead and the title `Timer` (the frame's "Focus" is sample text; the Timer schema has no label).
  - Numerals `formatMMSS(remainingMs)` centred at y 380, Nunito Black (`font-fields-num`, weight 900), in `ink` while running and `soft` while paused.
  - `Subline` at y 593: running `of ${formatMinutes(durationMs)}, ends ${formatClock(endsAt)}`; paused `Paused`.
  - Rim ring: r 488, stroke 34, round caps; track in `panel`, the remaining arc in `ink` (soft while paused), drawn from 12 o'clock clockwise.
  - Two buttons as HTML `<button>` elements absolutely positioned over the SVG (an SVG with `role="img"` holds no controls): discs of 154 px (in 1080 units) centred at (410, 759) and (670, 759). Left: lucide `X`, `aria-label="Cancel timer"`, disc in `panel`, glyph in `ink`. Right: disc in `ink`, glyph in `field`, lucide `Pause` (`Pause timer`) while running, `Play` (`Resume timer`) while paused.
- [ ] **Step 5: Run** `npx vitest run src/apps/timer src/shared/token-contrast.test.ts src/shared/token-liveness.test.ts`. Expected: PASS. If a contrast pair fails, adjust only the soft or night values, never `--field-orange-deep`; if no soft value passes, stop and ask Nick.
- [ ] **Step 6: Regenerate and gate:** `npm run report && npm run check:tokens && npm run check:rules`. Expected: exit 0, no new ratchet step.
- [ ] **Step 7: Commit** `git add src/apps/timer src/styles/tokens.css src/shared/token-contrast.test.ts docs/health.md && git commit -m "timer: Fields skin for the running and paused screen"`.

### Task 2: Wire it into `TimerApp`

**Files:**
- Modify: `src/apps/timer/TimerApp.tsx`, `src/apps/timer/TimerApp.test.tsx`

**Interfaces:**
- Consumes: `FieldsTimer` (Task 1), `useSkin()` from `src/core/skin.ts`.

- [ ] **Step 1: Write the failing tests** in a new file `src/apps/timer/TimerApp.fields.test.tsx` (a separate file so its `vi.mock('../../core/skin', () => ({ useSkin: () => 'fields' }))` does not touch the Classic tests):
  - `it('shows the Fields screen while running when the clock skin is fields')`: start a timer, expect `Cancel timer`.
  - `it('keeps the Classic set-up screen with the dial while idle')`: idle shows `Start timer` and the presets, not `Cancel timer`.
  - `it('cancel resets the timer to idle')`.
  - `it('hands over to the alert when the time is up')`: advance fake timers past `endsAt`; expect the same alert assertion the Classic tests use in `TimerApp.test.tsx`.
- [ ] **Step 2: Run** `npx vitest run src/apps/timer/TimerApp.fields.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement**: read `const skin = useSkin()` at the top of `TimerApp`; in the running or paused branch, when `skin === 'fields'`, return `<FieldsTimer ... onPause={actions.pause} onResume={() => { actions.resume(cfg.sound); setNow(Date.now()); }} onCancel={actions.reset} />`. Keep `useHomeHold` and the interval exactly as they are.
- [ ] **Step 4: Run** `npx vitest run src/apps/timer && npm run check:rules`. Expected: PASS, 0 violations (`KIO-1`, `NAV-*`).
- [ ] **Step 5: Commit** `"timer: TimerApp picks the Fields screen when the clock skin is fields"`.

### Task 3: Skin coverage, declared and checked

**Files:**
- Create: `src/shared/skin-coverage.ts`, `src/shared/skin-coverage.test.ts`
- Modify: `scripts/lib/health-report.ts`, `scripts/lib/health-report.test.ts` (if it pins the header), `docs/health.md` (regenerated)

**Interfaces:**
- Produces: `export const SKIN_COVERAGE: Record<SkinId, readonly string[]>` with `fields: ['calendar', 'countdown', 'timer', 'weather']`; the health report's Apps table gains a `skins` column holding `fields`, or the report's existing empty-cell mark for apps with no skin.

- [ ] **Step 1: Write the failing test** `skin-coverage.test.ts`: `it('lists exactly the apps that have a Fields renderer')`: the set of `<id>` for which `src/apps/<id>/Fields*.tsx` (excluding `.test.`) exists equals `SKIN_COVERAGE.fields`, both directions; `it('names only registered app ids')` against `ALL_KIOSK_APP_IDS`.
- [ ] **Step 2: Run** `npx vitest run src/shared/skin-coverage.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** the constant and the column in `appsSection()`.
- [ ] **Step 4: Run** `npm run report && npm test`. Expected: PASS, `docs/health.md` shows `fields` for the four apps.
- [ ] **Step 5: Commit** `"skins: coverage declared, gated two-way, shown in the health report"`.

### Task 4: Browser pass, spec refresh, agent log

**Files:**
- Modify: `docs/superpowers/specs/2026-10-01-app-skins-design.md`, `docs/agent-log.md`
- Create: `docs/design/2026-11-29-fields-timer-{day,night}.png` (screenshots)

- [ ] **Step 1: Gates** `./scripts/gates.sh`. Expected: exit 0.
- [ ] **Step 2: Browser pass.** `preview_start` `dev-alt` (5181) at 1080 by 1080. In the gitignored local `config/fleet.json`, set `settings.skin: 'fields'` and a Timer instance first in the order (change `updatedAt`). Start a 25-minute timer; screenshot running, paused, and running with theme dark. Compare against the frame in `docs/design/2026-10-02-fields-v2-watch.png`. Repeat running and paused in WebKit through Playwright. Restore `config/fleet.json`.
- [ ] **Step 3: Spec refresh**, docs only: set the Status line to "Fields shipped for Calendar, Countdown, Timer, Weather; Chronograph, Dot matrix and Poster parked; the glance model is not used"; note under Constraints that Fields uses Fraunces and Nunito by Nick's choice of variant B; add a Changelog line for 2026-11-29.
- [ ] **Step 4 (needs fastclock):** deploy and see the Timer in Fields on glass; otherwise write "not seen on glass" in the log.
- [ ] **Step 5: Commit** screenshots, spec and an agent-log entry (what was verified in Chromium and WebKit, what was not: real Safari, the glass).

## After this plan

Each further app is one plan of this shape, preceded by a v2 frame in Figma section `63:2` that Nick has seen: the v1 frames (black ink, `docs/design/2026-10-02-skin-b-*.png`) predate the white-ink change and are not a build reference.

## My calls (planner)

- Timer before any other app, because its v2 frame exists and every other app needs drawing first.
- Running and paused screens only; the set-up screen with the dial stays Classic (the spec keeps interactive views shared).
- Buttons as drawn (cancel, pause or resume) instead of Classic's tap and long press on the numerals.
- Title "Timer", not "Focus", because the Timer has no label field and adding one is a schema change nobody asked for.
- Skin coverage goes into the health report now; whether the admin's skin picker shows it (spec open question 9) is left to Nick.

## Needs Nick

1. Keep Fields as the one skin and park Chronograph, Dot matrix and Poster. Recommended: yes; it is what shipped, after you chose variant B on 2026-10-02 and then the v2 Watch look.
2. Order of the next apps to draw in v2. Recommended: Habits, Todo, Claude usage (daily glances with data already on the clocks).
3. Should the admin's skin picker say which apps a skin covers (open question 9)? Recommended: yes, one line under the picker, from `SKIN_COVERAGE`.
