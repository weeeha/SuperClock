import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import type { Server } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDailyFaceStore } from './daily-face-store';
import { mountDailyFace, PUSH_MEDIA_TYPE } from './daily-face-routes';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const record = (date: string) => ({
  date,
  prompt: 'p',
  style: 's',
  inputs: { date, weekday: 'Monday', season: 'winter', place: 'Montreal', weather: null, calendar: null },
  generator: 'codex-image',
  createdAt: `${date}T09:30:00Z`,
});

let dir: string;
let server: Server;
let base: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'daily-face-routes-'));
  const app = express();
  app.use(express.json());
  mountDailyFace(app, createDailyFaceStore(dir));
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
});
afterEach(async () => {
  await new Promise((r) => server.close(r));
  await rm(dir, { recursive: true, force: true });
});

const get = (path: string) => fetch(base + path);
function push(body: unknown) {
  return fetch(`${base}/api/device/daily-face`, {
    method: 'POST',
    headers: { 'Content-Type': PUSH_MEDIA_TYPE },
    body: JSON.stringify(body),
  });
}

describe('daily face routes', () => {
  it('404s with a named error before the first push', async () => {
    const res = await get('/api/daily-face');
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: string }).error).toBe('no_daily_face');
  });

  it('accepts a push and serves it back, image included', async () => {
    expect((await push({ record: record('2026-12-07'), image: JPEG.toString('base64') })).status).toBe(200);
    const cur = (await (await get('/api/daily-face')).json()) as { date: string; imageUrl: string };
    expect(cur.date).toBe('2026-12-07');
    const img = await get(cur.imageUrl);
    expect(img.headers.get('content-type')).toBe('image/jpeg');
    expect(Buffer.from(await img.arrayBuffer()).equals(JPEG)).toBe(true);
  });

  it('a bad push is a 400 and the last good face is still served', async () => {
    await push({ record: record('2026-12-06'), image: JPEG.toString('base64') });
    const bad = await push({ record: record('2026-12-07'), image: Buffer.from('oops').toString('base64') });
    expect(bad.status).toBe(400);
    expect(((await (await get('/api/daily-face')).json()) as { date: string }).date).toBe('2026-12-06');
  });

  it('takes a real-size image (past the app-wide 100 KB JSON limit)', async () => {
    const big = Buffer.concat([JPEG, Buffer.alloc(600 * 1024, 7)]);
    expect((await push({ record: record('2026-12-07'), image: big.toString('base64') })).status).toBe(200);
  });
});
