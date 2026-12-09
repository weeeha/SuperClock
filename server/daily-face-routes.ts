import express, { Router, type RequestHandler } from 'express';
import { join } from 'node:path';
import { createDailyFaceStore, MAX_IMAGE_BYTES, type DailyFaceStore } from './daily-face-store';
import { adminTokenMiddleware } from './admin-token';
import type { DailyFaceCurrent } from '../src/shared/daily-face/record';

// The daily face's HTTP surface on every clock.
//   GET  /api/daily-face               newest complete record + its image URL; 404 when none yet
//   GET  /api/daily-face/image/:date   the image bytes (immutable per date+version query)
//   POST /api/device/daily-face        the Mac's push, admin-token gated like POST /api/device/config
// The push body is JSON with the image as base64, under its own media type so
// the app-wide express.json() (100 KB, application/json only) leaves it alone.

export const PUSH_MEDIA_TYPE = 'application/vnd.superclock.daily-face+json';

export function defaultDailyFaceDir(): string {
  return process.env.DAILY_FACE_DIR ?? join(process.cwd(), 'data', 'daily-face');
}

export function dailyFaceRouter(store: DailyFaceStore): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const cur = await store.getCurrent();
    if (!cur) {
      res.status(404).json({ error: 'no_daily_face' });
      return;
    }
    // createdAt versions the URL, so a re-pushed day is never served from cache.
    const body: DailyFaceCurrent = {
      ...cur.record,
      imageUrl: `/api/daily-face/image/${cur.record.date}?v=${encodeURIComponent(cur.record.createdAt)}`,
    };
    res.set('Cache-Control', 'no-store').json(body);
  });

  router.get('/image/:date', async (req, res) => {
    const img = await store.getImage(req.params.date);
    if (!img) {
      res.status(404).json({ error: 'not found' });
      return;
    }
    res.set('Content-Type', img.contentType).set('Cache-Control', 'public, max-age=31536000, immutable').send(img.bytes);
  });

  return router;
}

export function dailyFacePushHandlers(store: DailyFaceStore): RequestHandler[] {
  const handler: RequestHandler = async (req, res) => {
    const body = req.body as { record?: unknown; image?: unknown } | undefined;
    if (!body || typeof body.image !== 'string') {
      res.status(400).json({ error: 'expected { record, image: base64 }' });
      return;
    }
    try {
      const saved = await store.put(body.record, Buffer.from(body.image, 'base64'));
      res.json({ ok: true, date: saved.date });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  };
  // base64 grows bytes by 4/3; leave room for the record.
  const limit = Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 256 * 1024;
  return [adminTokenMiddleware, express.json({ type: PUSH_MEDIA_TYPE, limit }), handler];
}

export function mountDailyFace(app: express.Express, store = createDailyFaceStore(defaultDailyFaceDir())): void {
  app.post('/api/device/daily-face', ...dailyFacePushHandlers(store));
  app.use('/api/daily-face', dailyFaceRouter(store));
}
