import { mkdir, open, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { dailyFaceRecordSchema, ISO_DATE, type DailyFaceRecord } from '../src/shared/daily-face/record';

// On-disk home of the daily face on each clock. The Mac pushes one image and
// its record a day; this keeps the last KEEP_DAYS and always serves the newest
// COMPLETE one. Fail-safe by construction:
//   - a push is validated (magic bytes, zod record) before anything is written;
//   - image then record are each written to a temp file, fsynced and renamed,
//     record LAST, so a crash between the two leaves an image with no record,
//     which getCurrent() never sees;
//   - an unreadable record on disk is skipped and the day before is served.
// So a failed generation, a dead Mac or a bad push all leave the last good
// face on the glass.

export const KEEP_DAYS = 7;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

type Ext = 'jpg' | 'png';
const CONTENT_TYPE: Record<Ext, string> = { jpg: 'image/jpeg', png: 'image/png' };

export function sniffImage(bytes: Buffer): Ext | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return 'png';
  return null;
}

async function writeAtomic(path: string, data: Buffer | string): Promise<void> {
  const tmp = join(path, '..', `.${path.split('/').pop()}.tmp`);
  const fh = await open(tmp, 'w');
  try {
    await fh.writeFile(data);
    await fh.sync();
  } finally {
    await fh.close();
  }
  await rename(tmp, path);
}

export interface DailyFaceEntry {
  record: DailyFaceRecord;
  contentType: string;
}

export function createDailyFaceStore(dir: string) {
  async function imageFor(date: string): Promise<{ ext: Ext; path: string } | null> {
    for (const ext of ['jpg', 'png'] as const) {
      const path = join(dir, `${date}.${ext}`);
      try {
        if ((await stat(path)).isFile()) return { ext, path };
      } catch {
        // try the next format
      }
    }
    return null;
  }

  async function datesOnDisk(): Promise<string[]> {
    let names: string[];
    try {
      names = await readdir(dir);
    } catch {
      return [];
    }
    return names
      .filter((n) => n.endsWith('.json') && ISO_DATE.test(n.slice(0, -5)))
      .map((n) => n.slice(0, -5))
      .sort()
      .reverse();
  }

  async function readRecord(date: string): Promise<DailyFaceRecord | null> {
    try {
      const parsed = dailyFaceRecordSchema.safeParse(JSON.parse(await readFile(join(dir, `${date}.json`), 'utf8')));
      return parsed.success && parsed.data.date === date ? parsed.data : null;
    } catch {
      return null;
    }
  }

  return {
    async put(record: unknown, bytes: Buffer): Promise<DailyFaceRecord> {
      const parsed = dailyFaceRecordSchema.safeParse(record);
      if (!parsed.success) throw new Error(`invalid record: ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`);
      const ext = sniffImage(bytes);
      if (!ext) throw new Error('image is not a JPEG or PNG');
      if (bytes.length > MAX_IMAGE_BYTES) throw new Error('image too large');
      const { date } = parsed.data;
      await mkdir(dir, { recursive: true });
      await writeAtomic(join(dir, `${date}.${ext}`), bytes);
      await writeAtomic(join(dir, `${date}.json`), JSON.stringify(parsed.data, null, 2));
      // A day re-pushed in the other format must not leave the old image behind.
      await rm(join(dir, `${date}.${ext === 'jpg' ? 'png' : 'jpg'}`), { force: true });
      for (const old of (await datesOnDisk()).slice(KEEP_DAYS)) {
        for (const suffix of ['json', 'jpg', 'png']) await rm(join(dir, `${old}.${suffix}`), { force: true });
      }
      return parsed.data;
    },

    async getCurrent(): Promise<DailyFaceEntry | null> {
      for (const date of await datesOnDisk()) {
        const record = await readRecord(date);
        const image = record && (await imageFor(date));
        if (record && image) return { record, contentType: CONTENT_TYPE[image.ext] };
      }
      return null;
    },

    async getImage(date: string): Promise<{ bytes: Buffer; contentType: string } | null> {
      if (!ISO_DATE.test(date)) return null;
      const image = await imageFor(date);
      if (!image) return null;
      return { bytes: await readFile(image.path), contentType: CONTENT_TYPE[image.ext] };
    },
  };
}

export type DailyFaceStore = ReturnType<typeof createDailyFaceStore>;
