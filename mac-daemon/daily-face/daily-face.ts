// The daily face job: build today's prompt from the day, generate the dial
// art on the Mac through codex-image (Codex on the ChatGPT plan; the only
// machine that holds that login), archive it, and push it to every clock.
//
//   npx tsx mac-daemon/daily-face/daily-face.ts [--date YYYY-MM-DD] [--dry-run] [--no-push] [--force]
//
// --dry-run  build and print the inputs and prompt; generate nothing.
// --no-push  generate and archive, push to no clock.
// --force    regenerate a day that is already archived.
// Without --force, a day already archived is not regenerated, only re-pushed
// to clocks that do not have it; so the LaunchAgent can fire it several times
// a morning and the later runs are retries for whatever failed.
//
// Config (optional): ~/.config/superclock/daily-face.json, or the file DAILY_FACE_CONFIG names
//   { "place", "latitude", "longitude", "clocks": ["http://fastclock:3000", ...],
//     "calendarFrom": "http://fastclock:3000", "archiveDir", "token" }
// token is the clocks' admin bearer token (config/admin.json on the Pis), if they have one.

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { buildPrompt, seasonFor } from '../../src/shared/daily-face/prompt';
import { calendarShape, type EventTimes } from '../../src/shared/daily-face/calendar-shape';
import { dailyFaceRecordSchema, type DailyFaceInputs, type DailyFaceRecord } from '../../src/shared/daily-face/record';
import { conditionLabel } from '../../src/apps/weather/weather-utils';

const run = promisify(execFile);

interface Config {
  place: string;
  latitude: number;
  longitude: number;
  clocks: string[];
  calendarFrom: string | null;
  archiveDir: string;
  token?: string;
}

const DEFAULTS: Config = {
  place: 'Montreal',
  latitude: 45.5,
  longitude: -73.57,
  clocks: ['http://fastclock:3000', 'http://smallclock:3000', 'http://squareclock:3000'],
  calendarFrom: 'http://fastclock:3000',
  archiveDir: join(homedir(), 'ClaudeCode Projects', 'SuperClock Daily Faces'),
};

const CODEX_IMAGE = join(homedir(), '.claude', 'skills', 'codex-image', 'scripts', 'codex-image.sh');
const PUSH_MEDIA_TYPE = 'application/vnd.superclock.daily-face+json';

function log(msg: string): void {
  console.log(`[daily-face ${new Date().toISOString()}] ${msg}`);
}

async function loadConfig(): Promise<Config> {
  const path = process.env.DAILY_FACE_CONFIG ?? join(homedir(), '.config', 'superclock', 'daily-face.json');
  if (!existsSync(path)) return DEFAULTS;
  return { ...DEFAULTS, ...(JSON.parse(await readFile(path, 'utf8')) as Partial<Config>) };
}

function localIsoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function fetchJson(url: string, timeoutMs = 15_000): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

async function weatherFor(cfg: Config, date: string): Promise<DailyFaceInputs['weather']> {
  const params = new URLSearchParams({
    latitude: String(cfg.latitude),
    longitude: String(cfg.longitude),
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunset',
    timezone: 'auto',
    start_date: date,
    end_date: date,
  });
  try {
    const j = (await fetchJson(`https://api.open-meteo.com/v1/forecast?${params}`)) as {
      daily: { weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; sunset: string[] };
    };
    return {
      condition: conditionLabel(j.daily.weather_code[0]),
      high: j.daily.temperature_2m_max[0],
      low: j.daily.temperature_2m_min[0],
      sunset: j.daily.sunset[0]?.slice(11, 16),
    };
  } catch (err) {
    log(`weather unavailable: ${(err as Error).message}`);
    return null;
  }
}

async function calendarFor(cfg: Config, date: string): Promise<DailyFaceInputs['calendar']> {
  if (!cfg.calendarFrom) return null;
  const [y, m, d] = date.split('-').map(Number);
  const from = new Date(y, m - 1, d).toISOString();
  const to = new Date(y, m - 1, d + 1).toISOString();
  try {
    const events = (await fetchJson(`${cfg.calendarFrom}/api/calendar?from=${from}&to=${to}`)) as EventTimes[];
    // Only start, end and allDay go on; titles stay on the clock.
    return calendarShape(events.map(({ start, end, allDay }) => ({ start, end, allDay })));
  } catch (err) {
    log(`calendar unavailable: ${(err as Error).message}`);
    return null;
  }
}

async function gatherInputs(cfg: Config, date: string): Promise<DailyFaceInputs> {
  const [y, m, d] = date.split('-').map(Number);
  return {
    date,
    weekday: new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'long' }),
    season: seasonFor(date),
    place: cfg.place,
    weather: await weatherFor(cfg, date),
    calendar: await calendarFor(cfg, date),
  };
}

async function generate(prompt: string, dayDir: string): Promise<{ tokens: string | null }> {
  const tmpPng = join(dayDir, '.original.png.tmp.png');
  const logPath = join(dayDir, 'generate.log');
  try {
    const { stdout, stderr } = await run('bash', [CODEX_IMAGE, '-o', tmpPng, '-s', 'square', prompt], {
      timeout: 6 * 60_000,
      maxBuffer: 16 * 1024 * 1024,
    });
    await writeFile(logPath, stderr);
    if (!existsSync(tmpPng)) throw new Error(`codex-image wrote no image (${stdout.trim()})`);
  } catch (err) {
    const e = err as Error & { stderr?: string };
    if (e.stderr) await writeFile(logPath, e.stderr);
    throw new Error(`generation failed: ${e.message.split('\n')[0]}`);
  }
  // The token count is the line after "tokens used" in codex's stderr.
  const lines = (await readFile(logPath, 'utf8')).split('\n');
  const i = lines.findIndex((l) => l.trim() === 'tokens used');
  const tokens = i >= 0 ? (lines[i + 1]?.trim() ?? null) : null;
  await rename(tmpPng, join(dayDir, 'original.png'));
  await run('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '84', '-Z', '1080', join(dayDir, 'original.png'), '--out', join(dayDir, 'dial.jpg')]);
  return { tokens };
}

async function updateIndex(archiveDir: string, record: DailyFaceRecord): Promise<void> {
  const path = join(archiveDir, 'index.json');
  let index: { date: string; style: string; path: string }[] = [];
  try {
    index = JSON.parse(await readFile(path, 'utf8'));
  } catch {
    // first day, or a damaged index: rebuilt from this day onward
  }
  index = index.filter((e) => e.date !== record.date);
  index.push({ date: record.date, style: record.style, path: `${record.date.slice(0, 4)}/${record.date}` });
  index.sort((a, b) => a.date.localeCompare(b.date));
  await writeFile(path, JSON.stringify(index, null, 2) + '\n');
}

async function push(cfg: Config, record: DailyFaceRecord, jpg: Buffer): Promise<string[]> {
  const failed: string[] = [];
  const body = JSON.stringify({ record, image: jpg.toString('base64') });
  for (const clock of cfg.clocks) {
    try {
      const res = await fetch(`${clock}/api/device/daily-face`, {
        method: 'POST',
        headers: {
          'Content-Type': PUSH_MEDIA_TYPE,
          ...(cfg.token ? { authorization: `Bearer ${cfg.token}` } : {}),
        },
        body,
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${await res.text()}`);
      log(`pushed ${record.date} to ${clock}`);
    } catch (err) {
      log(`push to ${clock} failed: ${(err as Error).message}`);
      failed.push(clock);
    }
  }
  return failed;
}

async function clockHas(clock: string, date: string): Promise<boolean> {
  try {
    const cur = (await fetchJson(`${clock}/api/daily-face`, 8_000)) as { date?: string };
    return cur.date === date;
  } catch {
    return false;
  }
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const flag = (f: string) => args.includes(f);
  const dateArg = args[args.indexOf('--date') + 1];
  const date = args.includes('--date') ? dateArg : localIsoDate(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) {
    console.error('usage: daily-face.ts [--date YYYY-MM-DD] [--dry-run] [--no-push] [--force]');
    return 2;
  }
  const cfg = await loadConfig();
  const dayDir = join(cfg.archiveDir, date.slice(0, 4), date);
  const metaPath = join(dayDir, 'meta.json');

  let record: DailyFaceRecord;
  if (existsSync(metaPath) && existsSync(join(dayDir, 'dial.jpg')) && !flag('--force')) {
    record = dailyFaceRecordSchema.parse(JSON.parse(await readFile(metaPath, 'utf8')));
    log(`${date} already archived; checking clocks only`);
  } else {
    const inputs = await gatherInputs(cfg, date);
    const { prompt, style } = buildPrompt(inputs);
    if (flag('--dry-run')) {
      console.log(JSON.stringify({ inputs, style, prompt }, null, 2));
      return 0;
    }
    await mkdir(dayDir, { recursive: true });
    log(`generating ${date} (${style})`);
    const { tokens } = await generate(prompt, dayDir);
    record = {
      date,
      prompt,
      style,
      inputs,
      generator: tokens ? `codex-image (ChatGPT plan, ${tokens} tokens)` : 'codex-image (ChatGPT plan)',
      createdAt: new Date().toISOString(),
    };
    // meta.json last: a day is archived only once its image is.
    await writeFile(metaPath + '.tmp', JSON.stringify(record, null, 2) + '\n');
    await rename(metaPath + '.tmp', metaPath);
    await rm(join(dayDir, '.original.png.tmp.png'), { force: true });
    await updateIndex(cfg.archiveDir, record);
    log(`archived ${dayDir}`);
  }

  if (flag('--no-push')) return 0;
  const jpg = await readFile(join(dayDir, 'dial.jpg'));
  const targets = [];
  for (const clock of cfg.clocks) if (flag('--force') || !(await clockHas(clock, date))) targets.push(clock);
  if (targets.length === 0) {
    log('every clock already has it');
    return 0;
  }
  const failed = await push({ ...cfg, clocks: targets }, record, jpg);
  // Non-zero so the log shows the run as incomplete; the next scheduled run retries.
  return failed.length ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    log(`failed: ${(err as Error).message}`);
    process.exit(1);
  },
);
