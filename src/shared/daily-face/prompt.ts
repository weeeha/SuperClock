import type { DailyFaceInputs } from './record';

// The day -> prompt function for the daily face. Pure, so the archive can say
// exactly why a day looked the way it did, and so it is tested.
//
// House constraints come from the first three generations (2026-12-07,
// docs/drafts/daily-face/): one model drew its own circle on cream paper,
// another put a landmark in a corner the round mask crops. Both are named
// in the prompt now.

export const HOUSE_RULES =
  'Square 1:1 artwork for a round watch dial: it will be shown through a circular window that crops the four corners. ' +
  'Fill the whole square edge to edge; do not draw a circle, ring, vignette, frame or border. ' +
  'Put the richest detail in a ring around the outside, but keep every landmark, figure or building well inside the circle, away from the corners. ' +
  'Keep the centre third calm, soft and low in detail so white clock hands stay readable over it. ' +
  'No text, no numbers, no letters, no clock hands, no watch, no bezel.';

/** A fixed rotation, so the archive grid varies day to day. Order matters: it is the seed's index. */
export const STYLES: readonly string[] = [
  'matte gouache on paper with visible brush texture',
  'Japanese woodblock print (shin-hanga), flat layered colour, fine woodgrain texture',
  'two-colour risograph print with grain and slight misregistration',
  'cut-paper collage with layered torn edges and soft shadows',
  'loose watercolour on cold-press paper, granulating pigment, white paper showing through',
  'linocut print in three inks, bold carved shapes',
  'soft pastel on toned paper, smudged edges',
  'mid-century modern screen print, limited flat palette, geometric simplification',
  'oil painting with thick impasto, palette knife marks',
  'stained glass with lead lines and light glowing through',
  'embroidered textile, visible thread and stitch texture',
  'ink and wash in the sumi-e manner, a few confident strokes',
];

/** Days since 1970-01-01 for an ISO date, computed in UTC so it never depends on the host's zone. */
function dayNumber(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function styleFor(isoDate: string): string {
  const n = dayNumber(isoDate);
  return STYLES[((n % STYLES.length) + STYLES.length) % STYLES.length];
}

/** Northern-hemisphere meteorological seasons (the fleet is in Montreal). */
export function seasonFor(isoDate: string): DailyFaceInputs['season'] {
  const month = Number(isoDate.slice(5, 7));
  if (month === 12 || month <= 2) return 'winter';
  if (month <= 5) return 'spring';
  if (month <= 8) return 'summer';
  return 'autumn';
}

const SEASON_MOTIFS: Record<DailyFaceInputs['season'], string> = {
  winter: 'bare branches, snow or frost, low cold light',
  spring: 'buds and new leaves, meltwater, pale fresh light',
  summer: 'full green canopy, long warm light',
  autumn: 'turning maple leaves in red and amber, crisp slanting light',
};

function longDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

function weatherLine(w: NonNullable<DailyFaceInputs['weather']>): string {
  const parts = [`${w.condition.toLowerCase()}, high ${Math.round(w.high)}C, low ${Math.round(w.low)}C`];
  if (w.sunset) parts.push(`sunset at ${w.sunset}`);
  return `Weather: ${parts.join(', ')}. Let the weather set the light and the sky.`;
}

function calendarLine(c: NonNullable<DailyFaceInputs['calendar']>): string {
  if (c.events === 0) return 'The calendar is empty: an open, unhurried day, so leave plenty of quiet space.';
  const busy = c.events >= 5 ? 'a busy day' : c.events >= 2 ? 'a fairly full day' : 'a quiet day';
  const when = c.busiest ? `, most of it in the ${c.busiest}` : '';
  const count = c.events === 1 ? 'one event' : `${c.events} events`;
  return `Calendar: ${busy} with ${count}${when}. Let the amount of activity in the scene echo that, without showing people at desks or screens.`;
}

export function buildPrompt(inputs: DailyFaceInputs): { prompt: string; style: string } {
  const style = styleFor(inputs.date);
  const lines = [
    HOUSE_RULES,
    `Theme: ${inputs.weekday} ${longDate(inputs.date)} in ${inputs.place}, ${inputs.season}. Seasonal motifs: ${SEASON_MOTIFS[inputs.season]}.`,
  ];
  if (inputs.weather) lines.push(weatherLine(inputs.weather));
  if (inputs.calendar) lines.push(calendarLine(inputs.calendar));
  lines.push(`Medium: ${style}.`);
  return { prompt: lines.join(' '), style };
}
