import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDailyFaceStore } from './daily-face-store';
import type { DailyFaceRecord } from '../src/shared/daily-face/record';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9]);

function record(date: string): DailyFaceRecord {
  return {
    date,
    prompt: `art for ${date}`,
    style: 'gouache',
    inputs: { date, weekday: 'Monday', season: 'winter', place: 'Montreal', weather: null, calendar: null },
    generator: 'codex-image',
    createdAt: `${date}T09:30:00Z`,
  };
}

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'daily-face-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('daily face store', () => {
  it('has nothing before the first push', async () => {
    expect(await createDailyFaceStore(dir).getCurrent()).toBeNull();
  });

  it('serves the newest pushed day', async () => {
    const store = createDailyFaceStore(dir);
    await store.put(record('2026-12-06'), JPEG);
    await store.put(record('2026-12-07'), PNG);
    const cur = await store.getCurrent();
    expect(cur?.record.date).toBe('2026-12-07');
    expect(cur?.contentType).toBe('image/png');
    expect((await store.getImage('2026-12-07'))?.bytes.equals(PNG)).toBe(true);
  });

  describe('fallback: the last good face survives every failure', () => {
    it('a push that is not an image is refused and changes nothing', async () => {
      const store = createDailyFaceStore(dir);
      await store.put(record('2026-12-06'), JPEG);
      await expect(store.put(record('2026-12-07'), Buffer.from('<html>login</html>'))).rejects.toThrow(/not a JPEG or PNG/);
      expect((await store.getCurrent())?.record.date).toBe('2026-12-06');
    });

    it('a push with a malformed record is refused and changes nothing', async () => {
      const store = createDailyFaceStore(dir);
      await store.put(record('2026-12-06'), JPEG);
      const bad = { ...record('2026-12-07'), date: 'today' };
      await expect(store.put(bad, JPEG)).rejects.toThrow(/invalid record/);
      expect((await store.getCurrent())?.record.date).toBe('2026-12-06');
    });

    it('an interrupted write (image on disk, no record) is invisible', async () => {
      const store = createDailyFaceStore(dir);
      await store.put(record('2026-12-06'), JPEG);
      // What a power cut between the image rename and the record rename leaves.
      await writeFile(join(dir, '2026-12-07.jpg'), JPEG);
      await writeFile(join(dir, '.2026-12-07.json.tmp'), '{"half":');
      expect((await store.getCurrent())?.record.date).toBe('2026-12-06');
    });

    it('a corrupt record file on disk is skipped, the day before is served', async () => {
      const store = createDailyFaceStore(dir);
      await store.put(record('2026-12-06'), JPEG);
      await writeFile(join(dir, '2026-12-07.json'), 'not json');
      await writeFile(join(dir, '2026-12-07.jpg'), JPEG);
      expect((await store.getCurrent())?.record.date).toBe('2026-12-06');
    });
  });

  it('keeps the last seven days and prunes older ones', async () => {
    const store = createDailyFaceStore(dir);
    for (let d = 1; d <= 9; d++) await store.put(record(`2026-12-0${d}`), JPEG);
    const files = (await readdir(dir)).filter((f) => f.endsWith('.json')).sort();
    expect(files).toHaveLength(7);
    expect(files[0]).toBe('2026-12-03.json');
  });

  it('replacing a day with a different format leaves one image for it', async () => {
    const store = createDailyFaceStore(dir);
    await store.put(record('2026-12-07'), JPEG);
    await store.put(record('2026-12-07'), PNG);
    const imgs = (await readdir(dir)).filter((f) => f.startsWith('2026-12-07.') && !f.endsWith('.json'));
    expect(imgs).toEqual(['2026-12-07.png']);
  });

  it('refuses a date that is not a date (no path tricks)', async () => {
    const store = createDailyFaceStore(dir);
    expect(await store.getImage('../config/admin')).toBeNull();
  });
});
