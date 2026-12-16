// Task kinds, colours and the day-ring geometry for the Time Tracking app.
// Values come from the Figma "Timetrack" section (Clock-Design-WIP, node 627:25624):
// the seven Task View tiles, the Working/Rest rings and the Day View segment ring.
// Hexes are snapped to colours already on the tree where Figma's differ by a
// few points (the design ratchet caps distinct raw colours); the two Working
// ring blues are the only new ones.

export type TaskKind = 'health' | 'gym' | 'art' | 'tree' | 'water' | 'task' | 'laptop';

export interface TaskStyle {
  kind: TaskKind;
  /** Tile fill (CSS colour or the id of a gradient defined in the tile SVG). */
  tile: string;
  tileOpacity: number;
  /** Glow colour behind the tile; null for the glass tile, which has none. */
  glow: string | null;
  /** Working-ring gradient, start (bottom) to end (top right). */
  ring: [string, string];
  /** Solid colour used for this task's segments on the Day View ring. */
  segment: string;
}

// Clockwise from 12 o'clock, the order the tiles sit in on the Task View.
export const TASK_STYLES: readonly TaskStyle[] = [
  { kind: 'health', tile: '#FF3333', tileOpacity: 0.92, glow: '#FF3333', ring: ['#FF3333', '#8B1A1A'], segment: '#E33030' },
  { kind: 'gym', tile: 'url(#tt-gym)', tileOpacity: 1, glow: '#FF7012', ring: ['#FF8826', '#FF7012'], segment: '#FF8A1E' },
  { kind: 'art', tile: '#FFD400', tileOpacity: 1, glow: '#FFD400', ring: ['#FFD400', '#F59E0B'], segment: '#FFD400' },
  { kind: 'tree', tile: '#16DD73', tileOpacity: 1, glow: '#16DD73', ring: ['#16DD73', '#22C55E'], segment: '#22C55E' },
  { kind: 'water', tile: '#00B7FF', tileOpacity: 1, glow: '#00B7FF', ring: ['#00B7FF', '#3866BF'], segment: '#00B7FF' },
  { kind: 'task', tile: '#0044FF', tileOpacity: 1, glow: '#0044FF', ring: ['#284BFF', '#263999'], segment: '#284BFF' },
  { kind: 'laptop', tile: 'rgba(25, 163, 64, 0.1)', tileOpacity: 1, glow: null, ring: ['#284BFF', '#263999'], segment: '#284BFF' },
];

/** The Rest ring from the Figma "Rest" frame. */
export const REST_RING: [string, string] = ['#16DD73', '#22C55E'];

const KEYWORDS: readonly [TaskKind, RegExp][] = [
  ['laptop', /work|code|coding|dev|laptop|deep|focus|email|mail|meeting|computer/i],
  ['gym', /gym|workout|train|run|sport|fit|lift|exercise/i],
  ['health', /health|heart|med|doctor|yoga|stretch|meditat/i],
  ['art', /art|draw|design|paint|music|sketch|creat/i],
  ['water', /water|drink|swim|hydrat/i],
  ['tree', /tree|garden|walk|outside|outdoor|nature|plant|cook|food/i],
  ['task', /task|todo|to-do|admin|chore|errand|plan|review/i],
];

/** Assigns each task a style: a keyword match first, then the first unused
 *  kind in tile order, so two tasks never share a colour while kinds remain. */
export function assignStyles(names: readonly string[]): TaskStyle[] {
  const used = new Set<TaskKind>();
  const picked: (TaskKind | null)[] = names.map((name) => {
    const hit = KEYWORDS.find(([kind, re]) => !used.has(kind) && re.test(name));
    if (!hit) return null;
    used.add(hit[0]);
    return hit[0];
  });
  return picked.map((kind, i) => {
    if (kind === null) {
      const free = TASK_STYLES.find((s) => !used.has(s.kind));
      const style = free ?? TASK_STYLES[i % TASK_STYLES.length];
      used.add(style.kind);
      return style;
    }
    return TASK_STYLES.find((s) => s.kind === kind)!;
  });
}

// ── Day ring ────────────────────────────────────────────────────────────────

export interface Segment {
  task: string;
  start: number; // epoch ms
  end: number; // epoch ms
}

export const DAY_WINDOW_MS = 12 * 60 * 60 * 1000;

/** Degrees clockwise from 12 o'clock on a 12-hour dial for a local time. */
export function dialDeg(ms: number): number {
  const d = new Date(ms);
  return ((d.getHours() % 12) * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000) / 120;
}

/** Segments clipped to the last 12 hours (one turn of the dial, so nothing
 *  overlaps), with same-task neighbours under a minute apart merged. */
export function ringSegments(segments: readonly Segment[], now: number): Segment[] {
  const from = now - DAY_WINDOW_MS;
  const clipped = segments
    .filter((s) => s.end > from && s.start < now && s.end > s.start)
    .map((s) => ({ task: s.task, start: Math.max(s.start, from), end: Math.min(s.end, now) }))
    .sort((a, b) => a.start - b.start);
  const merged: Segment[] = [];
  for (const s of clipped) {
    const last = merged[merged.length - 1];
    if (last && last.task === s.task && s.start - last.end < 60_000) last.end = Math.max(last.end, s.end);
    else merged.push({ ...s });
  }
  return merged;
}

/** Drops log entries older than a day so localStorage stays small. */
export function pruneLog(segments: readonly Segment[], now: number): Segment[] {
  return segments.filter((s) => s.end > now - 24 * 60 * 60 * 1000);
}

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

/** SVG path for an annular sector, clockwise from `fromDeg` to `toDeg`. */
export function sectorPath(cx: number, cy: number, rIn: number, rOut: number, fromDeg: number, toDeg: number): string {
  let sweep = toDeg - fromDeg;
  while (sweep < 0) sweep += 360;
  if (sweep >= 359.99) sweep = 359.99;
  const end = fromDeg + sweep;
  const large = sweep > 180 ? 1 : 0;
  const [ox1, oy1] = polar(cx, cy, rOut, fromDeg);
  const [ox2, oy2] = polar(cx, cy, rOut, end);
  const [ix2, iy2] = polar(cx, cy, rIn, end);
  const [ix1, iy1] = polar(cx, cy, rIn, fromDeg);
  const f = (n: number) => n.toFixed(2);
  return `M${f(ox1)} ${f(oy1)}A${rOut} ${rOut} 0 ${large} 1 ${f(ox2)} ${f(oy2)}L${f(ix2)} ${f(iy2)}A${rIn} ${rIn} 0 ${large} 0 ${f(ix1)} ${f(iy1)}Z`;
}

/** SVG path for an open arc (stroked), clockwise from 12 o'clock over `fraction`. */
export function arcPath(cx: number, cy: number, r: number, fraction: number): string {
  const sweep = Math.min(Math.max(fraction, 0), 0.9999) * 360;
  const [x1, y1] = polar(cx, cy, r, 0);
  const [x2, y2] = polar(cx, cy, r, sweep);
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
