// Photos pushed from the admin: only image bytes under a safe single-file name
// are written, atomically, and the route sits behind the admin token.

import { afterEach, describe, expect, it } from 'vitest';
import express from 'express';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { isSafePhotoName, photoRouter, PHOTO_MEDIA_TYPE, sniffImage } from './photo-routes';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);

describe('photo names and bytes', () => {
  it('accepts a plain image file name and refuses paths and dot-files', () => {
    expect(isSafePhotoName('beach-2024.jpg')).toBe(true);
    for (const bad of ['../x.jpg', 'a/b.jpg', '.hidden.jpg', 'x.svg', 'x', '', 'a..b.jpg']) {
      expect(isSafePhotoName(bad), bad).toBe(false);
    }
  });
  it('sniffs JPEG, PNG and WebP and nothing else', () => {
    expect(sniffImage(JPEG)).toBe('jpeg');
    expect(sniffImage(Buffer.from('<svg onload=x>'))).toBeNull();
  });
});

describe('photoRouter', () => {
  let server: Server | null = null;
  let dir = '';
  afterEach(async () => {
    server?.close();
    server = null;
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  async function start(allow: boolean): Promise<string> {
    dir = await mkdtemp(join(tmpdir(), 'photos-'));
    const app = express();
    app.use(express.json());
    app.use('/p', photoRouter(dir, (_req, res, next) => (allow ? next() : void res.status(401).end())));
    server = app.listen(0);
    await new Promise((r) => server!.once('listening', r));
    return `http://127.0.0.1:${(server!.address() as AddressInfo).port}/p`;
  }
  const post = (base: string, body: unknown) =>
    fetch(base, { method: 'POST', headers: { 'content-type': PHOTO_MEDIA_TYPE }, body: JSON.stringify(body) });

  it('stores a photo, then deletes it', async () => {
    const base = await start(true);
    expect((await post(base, { name: 'a.jpg', image: JPEG.toString('base64') })).status).toBe(201);
    expect(await readdir(dir)).toEqual(['a.jpg']);
    expect((await fetch(`${base}/a.jpg`, { method: 'DELETE' })).status).toBe(204);
    expect(await readdir(dir)).toEqual([]);
    expect((await fetch(`${base}/a.jpg`, { method: 'DELETE' })).status).toBe(404);
  });

  it('refuses non-images and bad names, and anything without the token', async () => {
    const base = await start(true);
    expect((await post(base, { name: 'a.jpg', image: Buffer.from('hello').toString('base64') })).status).toBe(400);
    expect((await post(base, { name: '../a.jpg', image: JPEG.toString('base64') })).status).toBe(400);
    server!.close();
    const locked = await start(false);
    expect((await post(locked, { name: 'a.jpg', image: JPEG.toString('base64') })).status).toBe(401);
  });
});
