import { Router, type Request, type Response } from 'express';

// Server-side proxy to the agents gateway (spec v1, AGT-2).
//
// The kiosk talks only to /api/agents; the gateway URL and its token come from
// the server's environment (/etc/default/superclock on the Pi), never from a
// VITE_ variable, so the token never reaches the browser. Same shape as the
// GitHub and Claude usage proxies.
//
// Which transport sits behind AGENTS_GATEWAY_URL (the OpenClaw gateway's own
// API, the Telegram bridge or the lifeos MCP) is still Nick's call. Whatever
// it is must answer this small contract, which the route forwards verbatim:
//
//   GET  {base}/agents                    -> [{ id, name, lastMessage: { text, at } | null, unread }]
//   GET  {base}/agents/{id}/messages      -> [{ id, from: 'agent' | 'user', text, at }]
//   POST {base}/agents/{id}/messages      <- { text }  -> 202
//
// Answers: 503 { error: 'agents_not_configured' } with no gateway set, and
// 502 { error: 'agents_unreachable' } when the gateway does not answer in time
// or answers with a server error. The kiosk turns those into honest tells.

const TIMEOUT_MS = 10_000;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MAX_TEXT = 2_000;

type FetchLike = typeof fetch;

export interface AgentsProxyOptions {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: FetchLike;
}

export function agentsRouter({ env = process.env, fetchImpl = fetch }: AgentsProxyOptions = {}): Router {
  const router = Router();

  async function forward(res: Response, path: string, init?: RequestInit): Promise<void> {
    const base = env.AGENTS_GATEWAY_URL?.replace(/\/+$/, '');
    if (!base) {
      res.status(503).json({ error: 'agents_not_configured' });
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const headers: Record<string, string> = { accept: 'application/json' };
      if (init?.body) headers['content-type'] = 'application/json';
      if (env.AGENTS_GATEWAY_TOKEN) headers.authorization = `Bearer ${env.AGENTS_GATEWAY_TOKEN}`;
      const upstream = await fetchImpl(`${base}${path}`, { ...init, headers, signal: ctrl.signal });
      if (upstream.status >= 500) {
        res.status(502).json({ error: 'agents_unreachable' });
        return;
      }
      const text = await upstream.text();
      res.status(upstream.status);
      if (text) res.type('application/json').send(text);
      else res.end();
    } catch {
      res.status(502).json({ error: 'agents_unreachable' });
    } finally {
      clearTimeout(timer);
    }
  }

  router.get('/', (_req: Request, res: Response) => forward(res, '/agents'));

  router.get('/:id/messages', (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!ID.test(id)) return void res.status(400).json({ error: 'bad_agent_id' });
    return forward(res, `/agents/${id}/messages`);
  });

  router.post('/:id/messages', (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!ID.test(id)) return void res.status(400).json({ error: 'bad_agent_id' });
    const text = (req.body as { text?: unknown } | undefined)?.text;
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) {
      return void res.status(400).json({ error: 'bad_text' });
    }
    return forward(res, `/agents/${id}/messages`, { method: 'POST', body: JSON.stringify({ text }) });
  });

  return router;
}
