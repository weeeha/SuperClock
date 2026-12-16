import express, { Router } from 'express';
import { adminTokenMiddleware, getAdminToken } from './admin-token';
import { classifyPush } from './device-push';
import { resolveDeviceId } from './resolve-device';
import { listPhotos } from './handlers';
import { deletePhoto, isSafePhotoName, PHOTO_BODY_LIMIT, PHOTO_MEDIA_TYPE, savePhoto, sendPhotoResult } from './photo-routes';
import { STATIC_DEVICE_INFO } from '../src/shared/capabilities';
import { ALL_DEVICE_IDS, type DeviceId } from '../src/shared/types';

// The admin's Photos manager (spec v1, Photos): list, upload and delete each
// clock's photos from one place. Mounted at /api/admin/fleet/:deviceId/photos.
// The admin host's own photos/ is written directly; every other clock gets the
// same request on its token-gated /api/device/photos. Writes to other clocks
// from a dev server are suppressed like config pushes (classifyPush), so
// `npm run dev` never edits a real clock's library by accident.

const TIMEOUT_MS = 15_000;

function deviceBase(id: DeviceId): string {
  return `http://${STATIC_DEVICE_INFO[id].host}:${process.env.PORT || '3000'}`;
}

async function authHeaders(): Promise<Record<string, string>> {
  const token = await getAdminToken();
  return token && token !== 'unavailable' ? { authorization: `Bearer ${token}` } : {};
}

export function adminPhotoRouter(ownPhotosDir: string): Router {
  const router = Router({ mergeParams: true });
  router.use(adminTokenMiddleware);

  router.use((req, res, next) => {
    const id = (req.params as { deviceId?: string }).deviceId ?? '';
    if (!(ALL_DEVICE_IDS as readonly string[]).includes(id)) {
      res.status(404).json({ error: 'unknown device' });
      return;
    }
    if (STATIC_DEVICE_INFO[id as DeviceId].readOnly) {
      res.status(405).json({ error: 'device has no photo app' });
      return;
    }
    res.locals.deviceId = id;
    next();
  });

  const isOwn = (id: DeviceId) => id === resolveDeviceId();
  const writeVerdict = (id: DeviceId) =>
    classifyPush(id, resolveDeviceId(), process.env.NODE_ENV, process.env.ADMIN_ALLOW_REMOTE_WRITES === '1');

  router.get('/', async (_req, res) => {
    const id = res.locals.deviceId as DeviceId;
    if (isOwn(id)) {
      const names = await listPhotos(ownPhotosDir);
      res.json({ photos: names.map((name) => ({ name, url: `/photos/${encodeURIComponent(name)}` })) });
      return;
    }
    try {
      const upstream = await fetch(`${deviceBase(id)}/api/photos`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!upstream.ok) throw new Error(String(upstream.status));
      const names = (await upstream.json()) as string[];
      res.json({ photos: names.map((name) => ({ name, url: `${deviceBase(id)}/photos/${encodeURIComponent(name)}` })) });
    } catch {
      res.status(502).json({ error: 'clock unreachable' });
    }
  });

  router.post('/', express.json({ type: PHOTO_MEDIA_TYPE, limit: PHOTO_BODY_LIMIT }), async (req, res) => {
    const id = res.locals.deviceId as DeviceId;
    const body = (req.body ?? {}) as { name?: unknown; image?: unknown };
    if (isOwn(id)) {
      sendPhotoResult(res, await savePhoto(ownPhotosDir, body.name, body.image));
      return;
    }
    if (writeVerdict(id) === 'suppress') {
      res.status(409).json({ error: 'dev server: writes to other clocks are suppressed' });
      return;
    }
    try {
      const upstream = await fetch(`${deviceBase(id)}/api/device/photos`, {
        method: 'POST',
        headers: { 'content-type': PHOTO_MEDIA_TYPE, ...(await authHeaders()) },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      res.status(upstream.status).type('application/json').send((await upstream.text()) || '{}');
    } catch {
      res.status(502).json({ error: 'clock unreachable' });
    }
  });

  router.delete('/:name', async (req, res) => {
    const id = res.locals.deviceId as DeviceId;
    const name = req.params.name;
    if (isOwn(id)) {
      sendPhotoResult(res, await deletePhoto(ownPhotosDir, name));
      return;
    }
    if (!isSafePhotoName(name)) {
      res.status(400).json({ error: 'bad photo name' });
      return;
    }
    if (writeVerdict(id) === 'suppress') {
      res.status(409).json({ error: 'dev server: writes to other clocks are suppressed' });
      return;
    }
    try {
      const upstream = await fetch(`${deviceBase(id)}/api/device/photos/${encodeURIComponent(name)}`, {
        method: 'DELETE',
        headers: await authHeaders(),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      res.status(upstream.status).end();
    } catch {
      res.status(502).json({ error: 'clock unreachable' });
    }
  });

  return router;
}
