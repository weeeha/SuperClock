import express, { Router, type RequestHandler } from 'express';
import { randomBytes } from 'node:crypto';
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { adminTokenMiddleware } from './admin-token';

// Photos reach a clock from the admin, not with a deploy (spec v1, Photos).
//   POST   /api/device/photos         { name, image: base64 } under PHOTO_MEDIA_TYPE, admin-token gated
//   DELETE /api/device/photos/:name   admin-token gated
// The admin resizes to 1080 px before it sends (PHO-3), so the Pi only writes
// bytes. Files land in the same photos/ folder that /api/photos lists and the
// static server already serves, so the Photos app needs no change to read them.

export const PHOTO_MEDIA_TYPE = 'application/vnd.superclock.photo+json';
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,95}\.(jpe?g|png|webp)$/i;

/** A name that is safe as a single file in photos/: no path, no dot-files. */
export function isSafePhotoName(name: unknown): name is string {
  return typeof name === 'string' && NAME.test(name) && !name.includes('..');
}

/** JPEG, PNG or WebP by their magic bytes; anything else is refused. */
export function sniffImage(bytes: Buffer): 'jpeg' | 'png' | 'webp' | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

export type PhotoWriteResult = { status: 201 | 204 | 400 | 404; error?: string };

/** Validate and store one photo; the shared half of the device route and the
 *  admin's write to its own photos/. */
export async function savePhoto(photosDir: string, name: unknown, image: unknown): Promise<PhotoWriteResult> {
  if (!isSafePhotoName(name) || typeof image !== 'string') {
    return { status: 400, error: 'expected { name: "<file>.jpg|png|webp", image: base64 }' };
  }
  const bytes = Buffer.from(image, 'base64');
  if (bytes.length === 0 || bytes.length > MAX_PHOTO_BYTES || !sniffImage(bytes)) {
    return { status: 400, error: 'not a JPEG, PNG or WebP under 4 MB' };
  }
  await mkdir(photosDir, { recursive: true });
  // Write beside, then rename: a kiosk listing mid-write never sees half a file.
  const tmp = join(photosDir, `.upload-${randomBytes(6).toString('hex')}`);
  await writeFile(tmp, bytes);
  await rename(tmp, join(photosDir, name));
  return { status: 201 };
}

export async function deletePhoto(photosDir: string, name: unknown): Promise<PhotoWriteResult> {
  if (!isSafePhotoName(name)) return { status: 400, error: 'bad photo name' };
  try {
    await unlink(join(photosDir, name));
    return { status: 204 };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { status: 404, error: 'not found' };
    throw err;
  }
}

function send(res: express.Response, r: PhotoWriteResult): void {
  if (r.error) res.status(r.status).json({ error: r.error });
  else if (r.status === 201) res.status(201).json({ ok: true });
  else res.status(r.status).end();
}

export const PHOTO_BODY_LIMIT = Math.ceil((MAX_PHOTO_BYTES * 4) / 3) + 4096;

export function photoRouter(photosDir: string, guard: RequestHandler = adminTokenMiddleware): Router {
  const router = Router();
  const limit = PHOTO_BODY_LIMIT;

  router.post('/', guard, express.json({ type: PHOTO_MEDIA_TYPE, limit }), async (req, res) => {
    const body = (req.body ?? {}) as { name?: unknown; image?: unknown };
    send(res, await savePhoto(photosDir, body.name, body.image));
  });

  router.delete('/:name', guard, async (req, res) => {
    send(res, await deletePhoto(photosDir, req.params.name));
  });

  return router;
}

export { send as sendPhotoResult };
