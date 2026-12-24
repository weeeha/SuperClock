import { useState, useEffect, useMemo, useRef } from 'react';
import type { AppProps } from '../../core/types';
import { useNavigation } from '../../core/navigation';
import { habitsAppSchema } from '../../shared/schemas/app.habits';
import PageDots from '../../core/widgets/PageDots';
import type { HabitIconName } from '../../shared/schemas/app.habits';
import { HABIT_ICON_COMPONENTS, iconFor } from './habit-icons';

type View = 'daily' | 'monthly';

type Habit = { id: string; name: string; icon: HabitIconName };

// Ids are lowercased names — identical to the ids the old hardcoded list used,
// so completions stored under STORAGE_KEY keep resolving after the move to
// config-driven habits. Done is one accent for every habit (HAB-3), so a
// habit no longer carries its own colour.
function habitsFromNames(names: string[], picks: Record<string, HabitIconName>): Habit[] {
  const habits: Habit[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const id = name.trim().toLowerCase();
    if (!id || seen.has(id)) continue; // duplicate ids would collide in storage + React keys
    seen.add(id);
    habits.push({ id, name: name.trim(), icon: iconFor(id, picks) });
  }
  return habits;
}

/** Hold this long on a done habit to undo it (HAB-3). */
const UNDO_HOLD_MS = 600;
/** A press that travels further than this is a swipe, not a hold. */
const HOLD_SLOP_PX = 14;

const CX = 500;
const CY = 500;
const STORAGE_KEY = 'superclock-habits-v2';

// One accent for the month ring — the kiosk's, so the admin's accent reaches it.
const ACCENT = 'var(--color-accent)';

// LOCAL calendar date, not toISOString() (UTC) — mixing the two shifted
// day keys by one around midnight in any UTC+ timezone, so a habit toggled
// today lit up the wrong cell in the monthly ring.
function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function hKey(habitId: string, dateStr: string): string {
  return `${habitId}:${dateStr}`;
}

function loadCompletions(): Record<string, boolean> {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}'); }
  catch { return {}; }
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function polarToXY(r: number, angleDeg: number): [number, number] {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return [CX + r * Math.cos(rad), CY + r * Math.sin(rad)];
}

function arcPath(r: number, startDeg: number, endDeg: number): string {
  const [sx, sy] = polarToXY(r, startDeg);
  const [ex, ey] = polarToXY(r, endDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M${sx.toFixed(1)},${sy.toFixed(1)} A${r},${r} 0 ${large} 1 ${ex.toFixed(1)},${ey.toFixed(1)}`;
}

// ── Daily view ──────────────────────────────────────────────────────────────

function HabitGlyph({ icon, x, y, size, color }: { icon: HabitIconName; x: number; y: number; size: number; color: string }) {
  if (icon === 'dot') return <circle cx={x} cy={y} r={size * 0.14} fill={color} />;
  const Icon = HABIT_ICON_COMPONENTS[icon];
  return (
    <Icon
      x={x - size / 2} y={y - size / 2} width={size} height={size}
      color={color} strokeWidth={2.4} absoluteStrokeWidth={false}
      aria-hidden
    />
  );
}

function DailyView({
  habits,
  completions,
  onPress,
  now,
  hint,
}: {
  habits: Habit[];
  completions: Record<string, boolean>;
  onPress: (habit: Habit, done: boolean, e: React.PointerEvent) => void;
  now: Date;
  hint: string | null;
}) {
  const todayStr = toDateStr(now);
  const dateLine = now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const doneCount = habits.filter(h => completions[hKey(h.id, todayStr)]).length;
  const ORBIT = 318;
  const BTN_R = 104;
  const ICON = 64;

  return (
    <svg viewBox="0 0 1000 1000" className="w-full h-full">
      {habits.map((habit, i) => {
        const angle = (i / habits.length) * 360;
        const [bx, by] = polarToXY(ORBIT, angle);
        const done = !!completions[hKey(habit.id, todayStr)];
        // Done: the accent with always-dark ink. Not done: the plate with a
        // hairline, the icon in full ink so it still reads across a room.
        const ink = done ? 'var(--color-sheet)' : 'var(--face-ink)';
        return (
          <g
            key={habit.id}
            role="button"
            aria-label={`${habit.name}, ${done ? 'done, hold to undo' : 'not done'}`}
            aria-pressed={done}
            onPointerDown={(e) => onPress(habit, done, e)}
            style={{ cursor: 'pointer' }}
          >
            <circle
              cx={bx} cy={by} r={BTN_R}
              fill={done ? ACCENT : 'var(--face-plate)'}
              stroke={done ? ACCENT : 'var(--face-ghost)'}
              strokeWidth="2"
            />
            <HabitGlyph icon={habit.icon} x={bx} y={by - 20} size={ICON} color={ink} />
            <text
              x={bx} y={by + 46}
              textAnchor="middle" dominantBaseline="middle"
              fill={done ? ink : 'var(--face-ink-muted)'}
              fontSize="26" fontFamily="Inter, sans-serif" fontWeight="600"
            >
              {habit.name}
            </text>
          </g>
        );
      })}

      {/* Centre: the count is what you glance for (HAB-4); the date is small. */}
      <circle cx={CX} cy={CY} r={150} fill="var(--face-plate)" />
      <text x={CX} y={CY - 8} textAnchor="middle" dominantBaseline="middle" fill="var(--face-ink)"
        fontSize="90" fontFamily="Inter, sans-serif" fontWeight="700"
        style={{ fontVariantNumeric: 'tabular-nums' }}>
        {doneCount}/{habits.length}
      </text>
      <text x={CX} y={CY + 72} textAnchor="middle" fill="var(--face-ink-muted)"
        fontSize="30" fontFamily="Inter, sans-serif">{hint ?? dateLine}</text>
    </svg>
  );
}

// ── Monthly view ─────────────────────────────────────────────────────────────

function MonthlyView({
  habits,
  completions,
  now,
}: {
  habits: Habit[];
  completions: Record<string, boolean>;
  now: Date;
}) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const totalDays = daysInMonth(year, month);
  const todayDay = now.getDate();
  const monthName = now.toLocaleDateString('en-US', { month: 'long' });

  // One ring, not one per habit.
  //
  // This was seven concentric rings of 31 segments, each habit its own
  // saturated hue. It was legible only up close: seven primaries competed at
  // equal weight, habit identity was carried by seven 6px dots, and there were
  // no day marks, so it read as decoration. On a wall clock the month view's
  // job is "how am I doing", and that is one quantity per day.
  //
  // Each day's band grows outward with how many habits were completed, and
  // brightens with it. Radius and lightness carry the same number twice on
  // purpose — either one alone is too fine to read across a room.
  //
  // What this drops is per-habit history: "I have skipped Reading for a
  // fortnight" is no longer visible here. That was the accepted cost of the
  // change (Nick, 2026-09-07); the daily view shows every habit by name, but
  // only for today.
  const R_BASE = 152;
  const R_MAX = 384;
  const SEG = 360 / totalDays;
  const GAP = 1.8;

  const doneOn = (dayNum: number) => {
    const dateStr = toDateStr(new Date(year, month, dayNum));
    return habits.reduce((n, h) => n + (completions[hKey(h.id, dateStr)] ? 1 : 0), 0);
  };

  const days = Array.from({ length: totalDays }, (_, d) => {
    const dayNum = d + 1;
    return { dayNum, n: dayNum <= todayDay ? doneOn(dayNum) : 0, isFuture: dayNum > todayDay };
  });

  // Elapsed days only: dividing by the whole month would report a falling
  // score every day for reasons that have nothing to do with the habits.
  const possible = todayDay * habits.length;
  const achieved = days.reduce((sum, d) => sum + d.n, 0);
  const pct = possible > 0 ? Math.round((achieved / possible) * 100) : 0;
  const nothingLogged = achieved === 0;

  return (
    <svg viewBox="0 0 1000 1000" className="w-full h-full">
      {days.map(({ dayNum, n, isFuture }) => {
        const frac = habits.length > 0 ? n / habits.length : 0;
        const startDeg = (dayNum - 1) * SEG + GAP / 2;
        const endDeg = dayNum * SEG - GAP / 2;
        if (n === 0) {
          // An empty day is still a day: it keeps a track so the month reads as
          // a full circle and a gap means "none", not "missing". It has to be
          // visible enough to actually close that circle — at a near-background tone and 6px the
          // ring vanished into the page and early in a month the view looked like a
          // few bars floating with nothing to belong to.
          return (
            <path
              key={dayNum}
              d={arcPath(R_BASE, startDeg, endDeg)}
              fill="none"
              stroke={isFuture ? 'var(--face-spent)' : 'var(--face-ghost)'}
              strokeWidth={9}
              strokeLinecap="round"
            />
          );
        }
        const outer = R_BASE + (R_MAX - R_BASE) * frac;
        return (
          <path
            key={dayNum}
            d={arcPath((R_BASE + outer) / 2, startDeg, endDeg)}
            fill="none"
            stroke={ACCENT}
            strokeOpacity={0.34 + 0.66 * frac}
            strokeWidth={outer - R_BASE}
            strokeLinecap="butt"
          />
        );
      })}

      {/* Day marks at the quarter points, so a band can be located in the month. */}
      {[1, 8, 15, 22, 29].filter((d) => d <= totalDays).map((d) => {
        const [x, y] = polarToXY(R_MAX + 28, (d - 1) * SEG + SEG / 2);
        return (
          <text
            key={d}
            x={x} y={y}
            textAnchor="middle" dominantBaseline="central"
            fill="var(--face-tick)" fontSize="26" fontFamily="Inter, sans-serif"
          >
            {d}
          </text>
        );
      })}

      <circle cx={CX} cy={CY} r={118} fill="var(--face-plate)" />
      <text x={CX} y={CY - 26} textAnchor="middle" fill="var(--face-ink-muted)"
        fontSize="28" fontFamily="Inter, sans-serif">{monthName}</text>
      <text x={CX} y={CY + 30} textAnchor="middle" dominantBaseline="middle" fill="var(--face-ink)"
        fontSize="72" fontFamily="Inter, sans-serif" fontWeight="700">{todayDay}</text>

      {/* The month's own number, or an honest empty state. The ring alone
          cannot say "nothing logged yet" — with no data it is just a faint
          circle, which is what the old view left on screen with no message. */}
      {nothingLogged ? (
        <text x={CX} y={CY + 168} textAnchor="middle" fill="var(--face-tick)"
          fontSize="26" fontFamily="Inter, sans-serif">
          nothing logged this month
        </text>
      ) : (
        <text x={CX} y={CY + 168} textAnchor="middle" fill="var(--face-tick)"
          fontSize="26" fontFamily="Inter, sans-serif">
          {pct}% of {monthName}
        </text>
      )}
    </svg>
  );
}

// ── Root component ────────────────────────────────────────────────────────────

export default function HabitsApp({ isActive, config }: AppProps) {
  const cfg = useMemo(() => {
    const parsed = habitsAppSchema.safeParse(config ?? {});
    return parsed.success ? parsed.data : habitsAppSchema.parse({});
  }, [config]);
  const habits = useMemo(() => habitsFromNames(cfg.habits, cfg.icons), [cfg.habits, cfg.icons]);
  const [view, setView] = useState<View>('daily');
  const [completions, setCompletions] = useState<Record<string, boolean>>(loadCompletions);
  const setPageCallback = useNavigation((s) => s.setPageCallback);

  // Ticks at most once a day: same-date checks return the previous state,
  // so a kiosk left on this screen overnight rolls over to the new day
  // (the old frozen `now` kept checking yesterday's keys after midnight,
  // making taps look like no-ops).
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!isActive) return;
    const id = setInterval(() => {
      setNow((prev) => {
        const d = new Date();
        return toDateStr(d) === toDateStr(prev) ? prev : d;
      });
    }, 30_000);
    return () => clearInterval(id);
  }, [isActive]);

  // View switching consumes vertical swipes via the shell's callback slot
  // (same mechanism as ClockApp's face cycling). The old touch-event
  // stopPropagation never reached the shell — it listens on the POINTER
  // channel with pointer capture — so a swipe both switched views AND
  // opened the app grid on top.
  useEffect(() => {
    if (!isActive) {
      setPageCallback(null);
      return;
    }
    const cb = (dir: 'next' | 'prev') => {
      if (dir === 'next') {
        if (view === 'daily') setView('monthly');
      } else if (view === 'monthly') {
        setView('daily');
      }
    };
    setPageCallback(cb);
    return () => {
      // popLayout keeps the exiting app mounted after the next app registers —
      // only clear the slot if it's still ours.
      if (useNavigation.getState().pageCallback === cb) setPageCallback(null);
    };
  }, [isActive, view, setPageCallback]);

  function setDone(habitId: string, done: boolean) {
    const key = hKey(habitId, toDateStr(new Date()));
    setCompletions((prev) => {
      const next = { ...prev, [key]: done };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }

  // Tap marks a habit done; undo takes a deliberate hold, so a brush against
  // the glass never erases a day (HAB-3). A tap on a done habit says how to
  // undo instead of silently doing nothing. The press is followed on window:
  // the shell captures the pointer, so the button itself may never see the
  // release. Moving past the slop makes it a swipe and cancels the hold.
  const [hint, setHint] = useState<string | null>(null);
  const pressRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!hint || !isActive) return;
    const id = setTimeout(() => setHint(null), 2000);
    return () => clearTimeout(id);
  }, [hint, isActive]);
  useEffect(() => () => pressRef.current?.(), []);

  function onPress(habit: Habit, done: boolean, e: React.PointerEvent) {
    pressRef.current?.();
    const x0 = e.clientX;
    const y0 = e.clientY;
    let held = false;
    const timer = done
      ? setTimeout(() => {
          held = true;
          setDone(habit.id, false);
          setHint(null);
        }, UNDO_HOLD_MS)
      : undefined;
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', cleanup);
      window.removeEventListener('pointermove', onMove);
      pressRef.current = null;
    };
    const onMove = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > HOLD_SLOP_PX) cleanup();
    };
    const onUp = () => {
      cleanup();
      if (held) return;
      if (!done) setDone(habit.id, true);
      else setHint('Hold to undo');
    };
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', cleanup);
    window.addEventListener('pointermove', onMove);
    pressRef.current = cleanup;
  }

  return (
    <div className="relative w-full h-full bg-(--face-bg) overflow-hidden">
      {view === 'daily'
        ? <DailyView habits={habits} completions={completions} onPress={onPress} now={now} hint={hint} />
        : <MonthlyView habits={habits} completions={completions} now={now} />
      }
      <div className="text-(--face-ink)">
        <PageDots count={2} index={view === 'daily' ? 0 : 1} />
      </div>
    </div>
  );
}
