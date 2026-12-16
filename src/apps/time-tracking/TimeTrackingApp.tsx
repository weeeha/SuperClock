import { useState, useEffect, useMemo, useCallback, useReducer } from 'react';
import { useHomeHold } from '../../core/hooks/useHomeHold';
import { useClockHands } from '../../core/hooks/useClockHands';
import type { AppProps } from '../../core/types';
import { useNavigation } from '../../core/navigation';
import { useRadar } from '../../core/radar';
import { timeTrackingAppSchema } from '../../shared/schemas/app.time-tracking';
import PageDots from '../../core/widgets/PageDots';
import type { OccupancySummary } from '../../shared/occupancy';
import { TaskIcon, WORK_GLYPH } from './TaskIcon';
import { timerReducer, type Phase } from './timer-state';
import {
  REST_RING,
  arcPath,
  assignStyles,
  dialDeg,
  formatClock,
  ringSegments,
  sectorPath,
  type Segment,
  type TaskStyle,
} from './task-kinds';

// Layout and colours follow the Figma "Timetrack" section (Clock-Design-WIP,
// node 627:25624): Working / Rest, Task View and Day View, all on a 1000 grid.

type View = 0 | 1 | 2; // 0 timer (Working / Rest), 1 task tiles, 2 day ring

// Radar absence longer than this auto-pauses a running timer; returning
// auto-resumes it. The ring should only count time actually at the desk.
const AWAY_GRACE_MS = 45_000;
const OCCUPANCY_POLL_MS = 60_000;

function formatHours(ms: number): string {
  const totalMin = Math.round(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}
const LOG_KEY = 'superclock.time-tracking.log';
const FONT = 'Inter, sans-serif';

const C = 500;
const RING_R = 441; // centre line of the Working ring band
const RING_W = 95.8;

function loadLog(): Segment[] {
  try {
    const raw = localStorage.getItem(LOG_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is Segment =>
        typeof s === 'object' && s !== null && typeof s.task === 'string' && typeof s.start === 'number' && typeof s.end === 'number',
    );
  } catch {
    return [];
  }
}

// ── Working / Rest ───────────────────────────────────────────────────────────

function TimerView({
  phase,
  style,
  task,
  remainingMs,
  fraction,
  rounds,
  status,
  onToggle,
}: {
  phase: Phase;
  style: TaskStyle;
  task: string;
  remainingMs: number;
  fraction: number;
  rounds: number;
  status: string | null;
  onToggle: () => void;
}) {
  const ring = phase === 'rest' ? REST_RING : style.ring;
  const done = rounds % 4 === 0 && rounds > 0 && phase === 'rest' ? 4 : rounds % 4;
  return (
    <svg viewBox="0 0 1000 1000" className="h-full w-full" onClick={onToggle}>
      <defs>
        <linearGradient id="tt-ring" x1="532.7" y1="941" x2="703.1" y2="150.5" gradientUnits="userSpaceOnUse">
          <stop stopColor={ring[0]} />
          <stop offset="1" stopColor={ring[1]} />
        </linearGradient>
        <linearGradient id="tt-glyph" x1="87" y1="0" x2="163" y2="196" gradientUnits="userSpaceOnUse">
          <stop stopColor="#284BFF" />
          <stop offset="1" stopColor="#263999" />
        </linearGradient>
      </defs>
      <circle cx={C} cy={C} r={RING_R} fill="none" stroke="var(--face-plate)" strokeWidth={RING_W} />
      {fraction > 0 && (
        <path
          d={arcPath(C, C, RING_R, fraction)}
          fill="none"
          stroke="url(#tt-ring)"
          strokeWidth={RING_W}
          strokeLinecap="round"
        />
      )}
      {[0, 90, 180].map((deg) => {
        const a = ((deg - 90) * Math.PI) / 180;
        return <circle key={deg} cx={C + RING_R * Math.cos(a)} cy={C + RING_R * Math.sin(a)} r={16} fill="var(--face-ink)" fillOpacity={0.3} />;
      })}

      {phase === 'work' &&
        (style.kind === 'laptop' ? (
          <path d={WORK_GLYPH} transform="translate(413 260)" fill="url(#tt-glyph)" fillRule="evenodd" />
        ) : (
          <TaskIcon kind={style.kind} cx={C} cy={333} size={150} color={ring[0]} opacity={1} />
        ))}

      <text x={C} y={487} textAnchor="middle" fill="var(--face-ink)" fontSize="64" fontWeight={600} fontFamily={FONT}>
        {phase === 'rest' ? 'Rest' : task}
      </text>
      <text
        x={C}
        y={671}
        textAnchor="middle"
        fill="var(--face-ink)"
        fillOpacity={status ? 0.5 : 1}
        fontSize="140"
        fontWeight={600}
        fontFamily={FONT}
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {formatClock(remainingMs)}
      </text>
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} cx={396.5 + i * 69} cy={716} r={24} fill={i < done ? '#19A340' : 'var(--face-ghost)'} />
      ))}
      {status && (
        <text x={C} y={812} textAnchor="middle" fill="var(--face-ink)" fillOpacity={0.55} fontSize={34} fontFamily={FONT}>
          {status}
        </text>
      )}
    </svg>
  );
}

// ── Task View ────────────────────────────────────────────────────────────────

const TILE_RADIUS = 325.5; // tile centre distance from the disc centre
const TILE = 229.25;

function TaskTilesView({
  projects,
  styles,
  activeTask,
  onPick,
}: {
  projects: string[];
  styles: TaskStyle[];
  activeTask: string;
  onPick: (name: string) => void;
}) {
  const n = projects.length;
  // Seven tiles fit at full size (360/7 degrees apart); more shrink to fit.
  const size = n <= 7 ? TILE : Math.min(TILE, 2 * TILE_RADIUS * Math.sin(Math.PI / n) * 0.82);
  const rx = size * 0.44;
  return (
    <svg viewBox="0 0 1000 1000" className="h-full w-full">
      <defs>
        <linearGradient id="tt-gym" x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#FF8826" />
          <stop offset="1" stopColor="#FF7012" />
        </linearGradient>
        {styles.map((s, i) =>
          s.glow ? (
            <filter key={i} id={`tt-glow-${i}`} x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow dx="0" dy="0" stdDeviation={projects[i] === activeTask ? 13.75 : 7.2} floodColor={s.glow} />
            </filter>
          ) : null,
        )}
      </defs>
      {projects.map((name, i) => {
        const s = styles[i];
        const deg = (i * 360) / n;
        const cy = C - TILE_RADIUS;
        const active = name === activeTask;
        return (
          <g
            key={name}
            transform={`rotate(${deg} ${C} ${C})`}
            onClick={() => onPick(name)}
            style={{ cursor: 'pointer' }}
            role="button"
            aria-label={name}
            aria-pressed={active}
          >
            <rect
              x={C - size / 2}
              y={cy - size / 2}
              width={size}
              height={size}
              rx={rx}
              fill={s.tile}
              fillOpacity={s.tileOpacity}
              filter={s.glow ? `url(#tt-glow-${i})` : undefined}
              stroke={s.glow ? undefined : 'var(--face-ink)'}
              strokeOpacity={s.glow ? undefined : active ? 0.6 : 0.22}
              strokeWidth={s.glow ? undefined : 2}
            />
            <TaskIcon kind={s.kind} cx={C} cy={cy} size={size * 0.48} color={s.glow ? 'white' : 'var(--face-ink)'} />
          </g>
        );
      })}
    </svg>
  );
}

// ── Day View ─────────────────────────────────────────────────────────────────

const RING_OUT = 493;
const RING_IN = 340.4;

function DayView({
  isActive,
  segments,
  colourOf,
  desk,
}: {
  isActive: boolean;
  segments: Segment[];
  colourOf: (task: string) => string;
  desk: { label: string; dot: string | null };
}) {
  const { time, hourDeg, minuteDeg, secondDeg } = useClockHands(isActive);
  const shown = ringSegments(segments, time.getTime());
  const weekday = time.toLocaleDateString('en-US', { weekday: 'short' });
  return (
    <svg viewBox="0 0 1000 1000" className="h-full w-full">
      <defs>
        <filter id="tt-hand" x="-50%" y="-10%" width="200%" height="120%">
          <feDropShadow dx="0" dy="4" stdDeviation="2" floodColor="var(--face-bg)" />
        </filter>
      </defs>
      <path d={sectorPath(C, C, RING_IN, RING_OUT, 0, 359.99)} fill="var(--face-plate)" />
      {shown.map((s) => (
        <path
          key={`${s.task}-${s.start}`}
          d={sectorPath(C, C, RING_IN, RING_OUT, dialDeg(s.start), dialDeg(s.end))}
          fill={colourOf(s.task)}
          stroke="var(--face-bg)"
          strokeWidth={4}
          strokeLinejoin="round"
        />
      ))}

      {/* Minute dial: twelve ticks on the 630 dial of the Figma GenericClockFace */}
      {Array.from({ length: 12 }, (_, i) => (
        <rect key={i} x={C - 6} y={C - 315} width={12} height={28.5} rx={6} fill="var(--face-ink)" transform={`rotate(${i * 30} ${C} ${C})`} />
      ))}

      <text x={C} y={319} textAnchor="middle" fontSize="76" fontWeight={600} fontFamily={FONT}>
        <tspan fill="var(--face-ink)">{weekday}</tspan>
        <tspan fill="#FF7A00"> {time.getDate()}</tspan>
      </text>

      {/* Radar-fed desk time against the daily target (not in the Figma frame;
          kept on Nick's call, 2026-12-16). Sits above the 6 o'clock tick. */}
      <text x={C} y={720} textAnchor="middle" fill="var(--face-ink)" fillOpacity={0.6} fontSize={34} fontFamily={FONT}>
        {desk.dot && <tspan fill={desk.dot}>● </tspan>}
        {desk.label}
      </text>

      <g filter="url(#tt-hand)">
        <rect x={C - 18} y={C - 247.68} width={36} height={265.68} rx={18} fill="var(--face-ink)" transform={`rotate(${hourDeg} ${C} ${C})`} />
        <rect x={C - 18} y={C - 319.68} width={36} height={337.68} rx={18} fill="var(--face-ink)" transform={`rotate(${minuteDeg} ${C} ${C})`} />
      </g>
      <g transform={`rotate(${secondDeg} ${C} ${C})`}>
        <rect x={C - 3.96} y={C - 319.3} width={7.92} height={396.3} rx={3.96} fill="#FF7A00" />
        <circle cx={C} cy={C} r={18} fill="#FF7A00" />
        <circle cx={C} cy={C} r={9.36} fill="var(--face-bg)" />
      </g>
    </svg>
  );
}

// ── Root component ───────────────────────────────────────────────────────────

/** Time Tracking — Pomodoro rounds per task with radar auto-pause. Work time
 *  is logged per task on this clock and drawn as coloured segments around a
 *  12-hour dial, with the radar-fed desk time from /api/occupancy under it. Vertical swipe cycles timer → task tiles → day ring. */
export default function TimeTrackingApp({ isActive, config }: AppProps) {
  const cfg = useMemo(() => {
    const parsed = timeTrackingAppSchema.safeParse(config ?? {});
    return parsed.success ? parsed.data : timeTrackingAppSchema.parse({});
  }, [config]);
  const workMs = cfg.workMinutes * 60_000;
  const restMs = cfg.restMinutes * 60_000;

  const [view, setView] = useState<View>(0);
  const [timer, dispatch] = useReducer(timerReducer, undefined, () => ({
    phase: 'work' as Phase,
    banked: 0,
    runStart: null,
    rounds: 0,
    now: Date.now(),
    log: loadLog(),
  }));
  const { phase, banked, runStart, rounds, now, log } = timer;
  const [autoPaused, setAutoPaused] = useState(false);
  const [selectedTask, setSelectedTask] = useState<string | null>(null);
  const running = runStart !== null;
  useHomeHold('time-tracking', isActive && running);
  const setVerticalSwipeCallback = useNavigation((s) => s.setVerticalSwipeCallback);
  const showGrid = useNavigation((s) => s.showGrid);

  const radar = useRadar();
  const radarLive = radar?.available === true;
  const present = radarLive ? radar.present === true : true;
  const [occupancy, setOccupancy] = useState<OccupancySummary | null>(null);

  const projects = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const raw of cfg.projects) {
      const name = raw.trim();
      if (!name || seen.has(name.toLowerCase())) continue; // duplicates would collide as React keys
      seen.add(name.toLowerCase());
      list.push(name);
    }
    // defaultProject stays the fallback when no projects are configured
    return list.length > 0 ? list : [cfg.defaultProject.trim() || 'Focus'];
  }, [cfg]);
  const styles = useMemo(() => assignStyles(projects), [projects]);

  // A config push can remove the selected project: fall back to the first.
  const task = selectedTask !== null && projects.includes(selectedTask) ? selectedTask : projects[0];
  const taskStyle = styles[projects.indexOf(task)];

  // Wall-clock based, so a round keeps its time while another app is on
  // screen; only the redraw is gated on isActive.
  useEffect(() => {
    if (!isActive || !running) return;
    const tick = () => dispatch({ type: 'tick', at: Date.now(), task, workMs, restMs });
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [isActive, running, task, workMs, restMs]);

  // Persist the work log (an external system; nothing renders from here).
  useEffect(() => {
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify(log));
    } catch {
      // storage full or blocked: the ring shows this session only
    }
  }, [log]);

  // Auto-pause after sustained absence; auto-resume shortly after return.
  // Only pauses we initiated resume themselves: a manual pause stays paused.
  useEffect(() => {
    if (!radarLive) return;
    let t: number | null = null;
    if (running && !present) {
      t = window.setTimeout(() => {
        dispatch({ type: 'pause', at: Date.now() - AWAY_GRACE_MS, task }); // they left when absence began
        setAutoPaused(true);
      }, AWAY_GRACE_MS);
    } else if (!running && autoPaused && present) {
      t = window.setTimeout(() => {
        dispatch({ type: 'resume', at: Date.now() });
        setAutoPaused(false);
      }, 500);
    }
    return () => {
      if (t !== null) window.clearTimeout(t);
    };
  }, [radarLive, present, running, autoPaused, task]);

  // Poll the server's occupancy log (radar desk time) while this screen is shown.
  useEffect(() => {
    if (!isActive) return;
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch('/api/occupancy');
        if (!res.ok) return;
        const data = (await res.json()) as OccupancySummary;
        if (!cancelled) setOccupancy(data);
      } catch {
        // server unreachable: keep the last summary on screen
      }
    };
    void load();
    const t = window.setInterval(() => void load(), OCCUPANCY_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [isActive]);

  // View switching consumes vertical swipes via the shell's callback slot
  // (same mechanism as HabitsApp's daily/monthly toggle).
  useEffect(() => {
    if (!isActive) {
      setVerticalSwipeCallback(null);
      return;
    }
    const cb = (dir: 'up' | 'down') => {
      if (dir === 'up') {
        if (view < 2) setView((view + 1) as View);
      } else if (view > 0) {
        setView((view - 1) as View);
      } else {
        showGrid(); // swipe down at the timer = the shell's default gesture
      }
    };
    setVerticalSwipeCallback(cb);
    return () => {
      // popLayout keeps the exiting app mounted after the next app registers;
      // only clear the slot if it's still ours.
      if (useNavigation.getState().verticalSwipeCallback === cb) setVerticalSwipeCallback(null);
    };
  }, [isActive, view, setVerticalSwipeCallback, showGrid]);

  function toggleTimer() {
    setAutoPaused(false);
    if (running) dispatch({ type: 'pause', at: Date.now(), task });
    else dispatch({ type: 'resume', at: Date.now() });
  }

  function pickTask(name: string) {
    if (name !== task) dispatch({ type: 'switchTask', at: Date.now(), from: task });
    setSelectedTask(name);
    setView(0); // picking a task returns to the timer it now labels
  }

  const phaseMs = phase === 'work' ? workMs : restMs;
  const elapsed = Math.min(phaseMs, banked + (runStart !== null ? Math.max(0, now - runStart) : 0));

  // The running segment is drawn live on the day ring.
  const daySegments = useMemo(
    () => (phase === 'work' && runStart !== null ? [...log, { task, start: runStart, end: now }] : log),
    [log, phase, runStart, task, now],
  );
  const colourOf = useCallback(
    (name: string) => {
      const i = projects.indexOf(name);
      return i >= 0 ? styles[i].segment : 'var(--face-tick)'; // a task since removed from config
    },
    [projects, styles],
  );

  // Honest offline: no server summary means no number, never a fake zero.
  const desk = occupancy
    ? {
        label: `at desk ${formatHours(occupancy.totalMs)} / ${cfg.dailyTargetHours}h`,
        dot: radarLive ? (present ? '#22C55E' : 'var(--face-tick)') : null,
      }
    : { label: 'desk time unavailable', dot: null };

  let status: string | null = null;
  if (!running) {
    if (autoPaused) status = 'Paused, away from desk';
    else if (elapsed > 0) status = 'Paused, tap to resume';
    else status = 'Tap to start';
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-(--face-bg)">
      {view === 0 && (
        <TimerView
          phase={phase}
          style={taskStyle}
          task={task}
          remainingMs={phaseMs - elapsed}
          fraction={elapsed / phaseMs}
          rounds={rounds}
          status={status}
          onToggle={toggleTimer}
        />
      )}
      {view === 1 && <TaskTilesView projects={projects} styles={styles} activeTask={task} onPick={pickTask} />}
      {view === 2 && <DayView isActive={isActive} segments={daySegments} colourOf={colourOf} desk={desk} />}
      <div className="text-(--face-ink)">
        <PageDots count={3} index={view} />
      </div>
    </div>
  );
}
