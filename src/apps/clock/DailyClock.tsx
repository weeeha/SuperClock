import { useClockHands } from '../../core/hooks/useClockHands';
import { dailyFaceSchema } from '../../shared/schemas/face.daily';
import { resolveSpecColor, specOf } from '../../shared/part-meta';
import dailyMeta from './DailyClock.meta.json';
import type { FaceProps } from './face-components';
import { Hands, type HandSpec } from './Hands';
import { SECOND_HAND_SPRING } from '../../shared/hand-shadow';
import { localIsoDate, useDailyFace } from './useDailyFace';

// The daily face: generated art behind code-drawn marks and hands. Every
// mark and hand number comes from the contract beside this file. The art is
// produced on the Mac once a day (mac-daemon/daily-face/) and pushed to this
// clock's own server; useDailyFace only ever reads the local /api/daily-face.

const spec = specOf(dailyMeta, 'DailyClock.meta.json');
if (!spec.ticks || !spec.dot || !spec.hands.second) {
  throw new Error('DailyClock.meta.json spec must declare ticks, dot and a second hand');
}
const tickSpec = spec.ticks;
const dotSpec = spec.dot;
const secondSpec = spec.hands.second;
const C = spec.space / 2;

/** Every white stroke on the art gets this dark outline, this much wider. */
const SHADOW = 'var(--face-shadow)';
const OUTLINE_EXTRA = 8;
const SCRIM_CENTRE = { none: 0, soft: 0.38, strong: 0.55 } as const;

function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export default function DailyClock({ isActive, faceConfig }: FaceProps) {
  const { time, hourDeg, minuteDeg, secondDeg } = useClockHands(isActive);
  const parsed = dailyFaceSchema.safeParse(faceConfig ?? {});
  const { accent, showSeconds, scrim } = parsed.success ? parsed.data : dailyFaceSchema.parse({});
  const { art, offline, loading } = useDailyFace(isActive, time);

  const colors = { accent };
  // White over art, outlined so it reads on any picture; with no art the face
  // is a plain dial and draws in the night-aware ink with no outline.
  const ink = art ? resolveSpecColor(spec.face.ink, colors) : 'var(--face-ink)';
  const OUTLINE = art ? SHADOW : 'transparent';
  const stale = art !== null && art.date !== localIsoDate(time);

  const outlined = (deg: number, h: { tip: number; tail?: number; width: number }): HandSpec => ({
    deg,
    tip: h.tip,
    tail: h.tail ?? 0,
    width: h.width + OUTLINE_EXTRA,
    stroke: OUTLINE,
    core: { width: h.width, stroke: ink },
  });
  const hands: HandSpec[] = [outlined(hourDeg, spec.hands.hour), outlined(minuteDeg, spec.hands.minute)];
  if (showSeconds) {
    hands.push({
      deg: secondDeg,
      tip: secondSpec.tip,
      tail: secondSpec.tail ?? 0,
      width: secondSpec.width + 4,
      stroke: OUTLINE,
      core: { width: secondSpec.width, stroke: resolveSpecColor(secondSpec.color ?? spec.face.ink, colors) },
      transition: SECOND_HAND_SPRING,
    });
  }

  const ticks = [];
  for (let i = 0; i < 60; i++) {
    const t = i % 5 === 0 ? tickSpec.hour : tickSpec.minute;
    const line = { x1: C, y1: C - t.outer, x2: C, y2: C - t.inner, strokeLinecap: 'round' as const, transform: `rotate(${i * 6} ${C} ${C})` };
    ticks.push(
      <g key={i}>
        <line {...line} stroke={OUTLINE} strokeWidth={t.width + OUTLINE_EXTRA} strokeOpacity={0.55} />
        <line {...line} stroke={ink} strokeWidth={t.width} />
      </g>,
    );
  }

  // The tell sits low in the dial, under the pivot, in the art's calm centre.
  let tell: string | null = null;
  if (!art && !loading) tell = offline ? 'offline, no art yet' : 'no art yet';
  else if (stale && art) tell = `art from ${shortDate(art.date)}`;

  const centre = SCRIM_CENTRE[scrim];

  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden"
      style={{ background: 'var(--face-bg)' }}
      data-daily-state={art ? (stale ? 'stale' : 'today') : loading ? 'loading' : 'none'}
    >
      {art && (
        <img
          src={art.url}
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover"
          style={{ borderRadius: '50%' }}
        />
      )}
      <svg viewBox={`0 0 ${spec.space} ${spec.space}`} className="relative h-full w-full max-h-screen max-w-screen">
        <defs>
          <radialGradient id="daily-scrim">
            <stop offset="0" style={{ stopColor: SHADOW }} stopOpacity={art ? centre : 0} />
            <stop offset="0.55" style={{ stopColor: SHADOW }} stopOpacity={art ? centre / 3 : 0} />
            <stop offset="1" style={{ stopColor: SHADOW }} stopOpacity={0} />
          </radialGradient>
        </defs>
        <circle cx={C} cy={C} r={spec.radius} fill="url(#daily-scrim)" />
        <g>{ticks}</g>
        {tell && (
          <text
            x={C}
            y={C + 190}
            textAnchor="middle"
            fontSize={34}
            fill={art ? ink : 'var(--face-ink-muted)'}
            style={art ? { paintOrder: 'stroke', stroke: OUTLINE, strokeWidth: 6, strokeOpacity: 0.6 } : undefined}
          >
            {tell}
          </text>
        )}
        <Hands id="daily" shadow="none" hands={hands} />
        {art && <circle cx={C} cy={C} r={dotSpec.outer + 3} fill={OUTLINE} />}
        <circle cx={C} cy={C} r={dotSpec.outer} fill={art ? resolveSpecColor(dotSpec.outerColor ?? spec.face.ink, colors) : ink} />
        <circle cx={C} cy={C} r={dotSpec.inner} fill={resolveSpecColor(dotSpec.innerColor ?? spec.face.background, colors)} />
      </svg>
    </div>
  );
}
