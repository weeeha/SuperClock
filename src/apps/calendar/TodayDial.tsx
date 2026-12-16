import type { CalendarEvent } from '../../api/types';
import { dayAngle, dayArcs, nextEvent, untilLabel } from './today-dial';

// Calendar's Today page (spec v1 "Calendar redesign", CAL-1..CAL-4): the day
// as a dark 24-hour dial. Warm hour ticks, each timed event an arc on the
// ring, the next event large in the middle and the only thing in the accent.
// It replaced the red date tile and the flat Fields cover Nick called ugly.
//
// The dial stays dark in both palettes, like the quick-settings sheet, so it
// reads the sheet's roles (bg-sheet, --sheet-ink) rather than --face-*, which
// invert at night by design.

interface TodayDialProps {
  now: Date;
  events: CalendarEvent[];
  timeFormat: '12h' | '24h';
  /** One line under the date when there is nothing live to show. */
  tell?: string | null;
}

const C = 500; // viewBox centre
const R_TICK = 470;
const R_ARC = 418;
const ARC_W = 26;

function polar(deg: number, r: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}

function arcPath(from: number, to: number, r: number): string {
  const [x1, y1] = polar(from, r);
  const [x2, y2] = polar(to, r);
  const large = to - from > 180 ? 1 : 0;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

function fmtTime(d: Date, timeFormat: '12h' | '24h'): string {
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: timeFormat === '12h' });
}

export default function TodayDial({ now, events, timeFormat, tell }: TodayDialProps) {
  const arcs = dayArcs(events, now);
  const next = nextEvent(events, now);
  const later = events
    .filter((e) => !e.allDay && next && e.uid !== next.uid && new Date(e.start) > new Date(next.start))
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())
    .filter((e) => new Date(e.start).getDate() === now.getDate())
    .slice(0, 2);
  const dateLine = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric' });
  const [hx, hy] = polar(dayAngle(now, now), R_TICK - 4);

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-sheet"
      style={{
        color: 'hsl(var(--sheet-ink))',
        backgroundImage: 'radial-gradient(circle at 50% 38%, hsl(var(--sheet-ink) / 0.09), transparent 62%)',
      }}
      data-testid="calendar-today"
    >
      <svg viewBox="0 0 1000 1000" className="absolute inset-0 h-full w-full" aria-hidden="true">
        {Array.from({ length: 24 }, (_, h) => {
          const major = h % 6 === 0;
          const [x1, y1] = polar(h * 15, R_TICK);
          const [x2, y2] = polar(h * 15, R_TICK - (major ? 30 : 16));
          return (
            <line key={h} x1={x1} y1={y1} x2={x2} y2={y2}
              stroke="hsl(var(--sheet-ink))" strokeOpacity={major ? 0.55 : 0.28}
              strokeWidth={major ? 5 : 3} strokeLinecap="round" />
          );
        })}
        <circle cx={C} cy={C} r={R_ARC} fill="none" stroke="hsl(var(--sheet-ink))" strokeOpacity={0.07} strokeWidth={ARC_W} />
        {arcs.map((a) => (
          <path key={a.uid} d={arcPath(a.from, a.to, R_ARC)} fill="none"
            stroke={a.isNext ? 'var(--color-accent)' : 'hsl(var(--sheet-ink))'}
            strokeOpacity={a.isNext ? 1 : 0.42} strokeWidth={ARC_W} strokeLinecap="round" />
        ))}
        <circle cx={hx} cy={hy} r={11} fill="hsl(var(--sheet-ink))" />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center px-[16vmin] text-center">
        <div className="text-[4.2vmin]" style={{ opacity: 0.66 }}>{dateLine}</div>
        {next ? (
          <>
            <div className="mt-[3vmin] text-[4vmin] font-medium" style={{ color: 'var(--color-accent)' }}>
              {untilLabel(next, now)}, {fmtTime(new Date(next.start), timeFormat)}
            </div>
            <div className="mt-[1vmin] max-w-[62vmin] text-[6.4vmin] font-semibold leading-[1.08] line-clamp-2">
              {next.title}
            </div>
            {later.length > 0 && (
              <div className="mt-[2.4vmin] text-[3vmin]" style={{ opacity: 0.66 }}>
                Then {later.map((e) => `${e.title} ${fmtTime(new Date(e.start), timeFormat)}`).join(', ')}
              </div>
            )}
          </>
        ) : (
          <div className="mt-[2.4vmin] text-[5.4vmin] font-semibold leading-tight">
            {tell ?? 'Nothing else today'}
          </div>
        )}
        {next && tell && <div className="mt-[2vmin] text-[2.8vmin]" style={{ opacity: 0.66 }}>{tell}</div>}
      </div>
    </div>
  );
}
