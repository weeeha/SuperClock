import { describe, it, expect, vi } from 'vitest';
import { fetchVoiceToken, parseAgentError } from './transport';

const ok = (status: number, body: unknown) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

describe('fetchVoiceToken', () => {
  it('maps a 200 to the url, token and activation', async () => {
    const f = ok(200, { url: 'ws://mac:7880', token: 'jwt', room: 'r', identity: 'i', activation: 'hold' });
    expect(await fetchVoiceToken('main', f)).toEqual({ ok: true, url: 'ws://mac:7880', token: 'jwt', activation: 'hold' });
    expect(f).toHaveBeenCalledWith('/api/voice/token?agent=main', expect.anything());
  });

  it('encodes the agent id', async () => {
    const f = ok(200, { url: 'ws://x', token: 't', activation: 'open' });
    await fetchVoiceToken('a b&c', f);
    expect(f.mock.calls[0][0]).toBe('/api/voice/token?agent=a%20b%26c');
  });

  it('is not_configured on 503', async () => {
    expect(await fetchVoiceToken('main', ok(503, { error: 'voice_not_configured' }))).toEqual({ ok: false, error: 'not_configured' });
  });

  it('is unreachable on a 500, a bad body or a failed fetch', async () => {
    expect(await fetchVoiceToken('main', ok(500, {}))).toEqual({ ok: false, error: 'unreachable' });
    expect(await fetchVoiceToken('main', ok(200, { nope: 1 }))).toEqual({ ok: false, error: 'unreachable' });
    const down = vi.fn<typeof fetch>(async () => { throw new TypeError('Failed to fetch'); });
    expect(await fetchVoiceToken('main', down)).toEqual({ ok: false, error: 'unreachable' });
  });
});

describe('parseAgentError', () => {
  it('reads the agent error attribute', () => {
    expect(parseAgentError({ 'superclock.voice.error': 'brain' })).toBe('brain');
    expect(parseAgentError({ 'superclock.voice.error': 'no_agent' })).toBe('no_agent');
    expect(parseAgentError({ 'superclock.voice.error': '' })).toBeNull();
    expect(parseAgentError({})).toBeNull();
    expect(parseAgentError({ 'superclock.voice.error': 'other' })).toBeNull();
  });
});
