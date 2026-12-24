import { Pause, Play, Timer, X } from 'lucide-react';
import { FieldsDisc, Subline, TitleRow, type FieldsRoles } from '../../core/fields';
import { C } from '../../core/fields-util';
import { formatClock, formatMinutes, formatMMSS } from './format';

// The running and paused Timer in the Fields skin (src/shared/skins.ts), v2,
// the watchOS look: Figma SupeClock-Design, "4B v2 · Watch quality", Timer V1.
// A pure render of props: the tick and the store stay in TimerApp. Colour comes
// from the --fields-timer* roles, which flip for night in tokens.css.

const ROLES: FieldsRoles = {
  field: 'var(--fields-timer)',
  ink: 'var(--fields-timer-ink)',
  soft: 'var(--fields-timer-ink-soft)',
  // No platter here: the panel tone is the ring's track and the cancel disc.
  panel: 'var(--fields-timer-panel)',
};
const R = 488;
const CIRC = 2 * Math.PI * R;

/** The rim ring: what is left, anchored at 12, its end retreating. */
function Ring({ fraction, ink }: { fraction: number; ink: string }) {
  const f = Math.min(1, Math.max(0, fraction));
  return (
    <g fill="none" strokeWidth={36}>
      <circle cx={C} cy={C} r={R} style={{ stroke: ROLES.panel }} />
      {f > 0 && (
        <circle cx={C} cy={C} r={R} strokeLinecap="round" strokeDasharray={`${CIRC * f} ${CIRC}`}
                transform={`rotate(-90 ${C} ${C})`} style={{ stroke: ink }}
                className="transition-[stroke-dasharray] duration-1000 ease-linear" />
      )}
    </g>
  );
}

// The buttons are HTML over the SVG, because an SVG with role="img" hides its
// children from assistive tech. Placed in % of the disc: 154 of 1080 units
// across, centred at (410, 759) and (670, 759), inside the gesture arcs.
const BUTTON =
  'absolute top-[70.28%] flex h-[14.26%] w-[14.26%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full';

export interface FieldsTimerProps {
  remainingMs: number;
  durationMs: number;
  /** Epoch ms the timer rings at, or null while paused. */
  endsAt: number | null;
  running: boolean;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
}

export default function FieldsTimer({
  remainingMs, durationMs, endsAt, running, onPause, onResume, onCancel,
}: FieldsTimerProps) {
  const ink = running ? ROLES.ink : ROLES.soft;
  const left = formatMMSS(remainingMs);
  const caption = endsAt === null ? 'Paused' : `of ${formatMinutes(durationMs)}, ends ${formatClock(endsAt)}`;
  const Toggle = running ? Pause : Play;

  return (
    <div className="relative h-full w-full">
      <FieldsDisc roles={ROLES} summary={`Timer: ${left} left. ${caption}.`} page={0} pageCount={1}>
        <Ring fraction={durationMs > 0 ? remainingMs / durationMs : 0} ink={ink} />
        <TitleRow
          roles={ROLES}
          title="Timer"
          leadWidth={56}
          lead={(x0) => (
            <g style={{ color: ROLES.ink }}>
              <Timer x={x0} y={122} width={40} height={40} strokeWidth={2.6} />
            </g>
          )}
        />
        <text x={C - 4} y={392} textAnchor="middle" dominantBaseline="central" fontSize="280" fontWeight={900}
              letterSpacing="-6" className="font-fields-num tabular-nums" style={{ fill: ink }}>
          {left}
        </text>
        <Subline roles={ROLES} y={593}>{caption}</Subline>
      </FieldsDisc>
      <button type="button" aria-label="Cancel timer" onClick={onCancel} className={`${BUTTON} left-[37.96%]`}
              style={{ background: ROLES.panel, color: ROLES.ink }}>
        <X className="h-[40%] w-[40%]" strokeWidth={3} aria-hidden="true" />
      </button>
      <button type="button" aria-label={running ? 'Pause timer' : 'Resume timer'}
              onClick={running ? onPause : onResume} className={`${BUTTON} left-[62.04%]`}
              style={{ background: ROLES.ink, color: ROLES.field }}>
        <Toggle className="h-[40%] w-[40%] fill-current" strokeWidth={1} aria-hidden="true" />
      </button>
    </div>
  );
}
