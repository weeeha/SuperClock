// The agents proxy: honest answers with no gateway or a dead one, the token
// added server-side only, and ids and text checked before they go upstream.

import { afterEach, describe, expect, it } from 'vitest';
import express from 'express';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { agentsRouter, type AgentsProxyOptions } from './agents-proxy';

let server: Server | null = null;
afterEach(() => {
  server?.close();
  server = null;
});

async function start(opts: AgentsProxyOptions): Promise<string> {
  const app = express();
  app.use(express.json());
  app.use('/api/agents', agentsRouter(opts));
  server = app.listen(0);
  await new Promise((r) => server!.once('listening', r));
  return `http://127.0.0.1:${(server!.address() as AddressInfo).port}/api/agents`;
}

describe('agents proxy', () => {
  it('answers 503 agents_not_configured with no gateway set', async () => {
    const base = await start({ env: {} });
    const res = await fetch(base);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'agents_not_configured' });
  });

  it('forwards the list with the bearer token added on the server', async () => {
    const calls: { url: string; auth?: string }[] = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      calls.push({ url, auth: (init?.headers as Record<string, string>)?.authorization });
      return new Response(JSON.stringify([{ id: 'main', name: 'Lifey', lastMessage: null, unread: 0 }]), { status: 200 });
    }) as unknown as typeof fetch;
    const base = await start({ env: { AGENTS_GATEWAY_URL: 'http://gw.local/', AGENTS_GATEWAY_TOKEN: 't0k' }, fetchImpl });
    const res = await fetch(base);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { name: string }[])[0].name).toBe('Lifey');
    expect(calls).toEqual([{ url: 'http://gw.local/agents', auth: 'Bearer t0k' }]);
  });

  it('turns a gateway failure into 502 agents_unreachable', async () => {
    const fetchImpl = (async () => {
      throw new Error('ECONNREFUSED');
    }) as unknown as typeof fetch;
    const base = await start({ env: { AGENTS_GATEWAY_URL: 'http://gw.local' }, fetchImpl });
    const res = await fetch(`${base}/main/messages`);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'agents_unreachable' });
  });

  it('refuses a bad id or empty text before anything goes upstream', async () => {
    let called = false;
    const fetchImpl = (async () => {
      called = true;
      return new Response('', { status: 202 });
    }) as unknown as typeof fetch;
    const base = await start({ env: { AGENTS_GATEWAY_URL: 'http://gw.local' }, fetchImpl });
    expect((await fetch(`${base}/..%2Fetc/messages`)).status).toBe(400);
    const post = (body: unknown) =>
      fetch(`${base}/main/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    expect((await post({ text: '  ' })).status).toBe(400);
    expect(called).toBe(false);
    expect((await post({ text: 'Hey Lifey' })).status).toBe(202);
    expect(called).toBe(true);
  });
});
