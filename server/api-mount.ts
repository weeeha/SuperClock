import express, { type Express } from 'express';
import { join } from 'node:path';
import { getCalendarEvents, listPhotos } from './handlers';
import { claudeUsageHandler } from './claude-usage-proxy';
import { githubContributionsHandler } from './github-proxy';
import { voiceTokenHandler } from './voice-token';
import { agentsRouter } from './agents-proxy';
import { photoRouter } from './photo-routes';
import { adminPhotoRouter } from './admin-photo-routes';
import deviceRoutes from './device-routes';
import adminRoutes from './admin-routes';
import radarRoutes from './radar/routes';
import { initRadarService } from './radar/service';
import { getOccupancySummary, initOccupancyService } from './occupancy/service';
import { startPushRetryLoop } from './device-push';
import { getBuildInfo } from './build-info';
import { mountDailyFace } from './daily-face-routes';

interface MountOptions {
  publicRoot: string; // for /api/photos directory lookup
  adminHost: boolean; // when true, mount /api/admin/* routes
}

// Builds an Express app that handles the /api/* surface.
// Used as Connect middleware in dev (vite.config.ts) and mounted on the
// main Express server in prod (server.ts). When used as middleware,
// unmatched requests fall through via next() — Express's default 404 only
// fires when an app is the top-level handler via .listen().
export function buildApiApp(opts: MountOptions): Express {
  const app: Express = express();

  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    // `build` is the deploy-verification anchor: deploy.sh compares
    // build.commit against the commit it shipped. null = running from
    // source (dev) or a pre-stamp bundle.
    res.json({ ok: true, uptime: process.uptime(), build: getBuildInfo() });
  });

  app.get('/api/calendar', async (req, res) => {
    const now = new Date();
    const fromParam = typeof req.query.from === 'string' ? new Date(req.query.from) : null;
    const toParam = typeof req.query.to === 'string' ? new Date(req.query.to) : null;
    const from = fromParam && !Number.isNaN(fromParam.getTime()) ? fromParam : now;
    const to =
      toParam && !Number.isNaN(toParam.getTime())
        ? toParam
        : new Date(now.getTime() + 31 * 24 * 60 * 60 * 1000);
    // Distinct failure statuses so the kiosk renders honest tells: a missing
    // ICS URL is "not configured" (503), an unreachable/unparseable upstream
    // is "offline · cached" (502) — neither may masquerade as an empty
    // calendar (200 []).
    const icsUrl = process.env.CALENDAR_ICS_URL;
    if (!icsUrl) {
      res.status(503).json({ error: 'calendar_not_configured' });
      return;
    }
    try {
      const events = await getCalendarEvents(icsUrl, from, to);
      res.json(events);
    } catch (err) {
      console.warn('[api] calendar upstream failed:', (err as Error).message);
      res.status(502).json({ error: 'calendar_upstream_failed' });
    }
  });

  app.get('/api/photos', async (_req, res) => {
    const photos = await listPhotos(join(opts.publicRoot, 'photos'));
    res.json(photos);
  });

  app.get('/api/claude-usage', claudeUsageHandler);

  app.get('/api/github/contributions', githubContributionsHandler);

  // Agents gateway proxy: 503 until AGENTS_GATEWAY_URL is set (agents-proxy.ts).
  app.use('/api/agents', agentsRouter());

  // Before deviceRoutes: its own body parser and token gate (daily-face-routes.ts).
  mountDailyFace(app);
  // Live voice: a LiveKit join token for this clock (secret stays here).
  app.get('/api/voice/token', voiceTokenHandler);

  // Before deviceRoutes, like the daily face: its own media type and token gate.
  app.use('/api/device/photos', photoRouter(join(opts.publicRoot, 'photos')));

  app.use('/api/device', deviceRoutes);

  // A121 mmWave radar (presence / breathing). Service self-starts here so
  // both the dev middleware and the prod server get it without extra wiring;
  // it no-ops into "unavailable" when no sensor is attached.
  initRadarService();
  app.use('/api/radar', radarRoutes);

  // Desk-occupancy log derived from radar presence (Time Tracking app).
  initOccupancyService();
  app.get('/api/occupancy', (_req, res) => {
    res.json(getOccupancySummary());
  });

  if (opts.adminHost) {
    app.use('/api/admin/fleet/:deviceId/photos', adminPhotoRouter(join(opts.publicRoot, 'photos')));
    app.use('/api/admin', adminRoutes);
    // Only the admin host pushes config to other devices; drain failed pushes.
    startPushRetryLoop();
  }

  // Unmatched /api/* must 404 as JSON here — falling through to the SPA
  // fallback returns 200 text/html and clients report a misleading
  // "Unexpected token '<'" instead of a real error.
  app.all('/api/{*splat}', (_req, res) => {
    res.status(404).json({ error: 'not found' });
  });

  return app;
}
