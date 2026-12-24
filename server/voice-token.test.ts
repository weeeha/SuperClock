import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { buildVoiceToken, signJoinToken } from './voice-token';

const ENV = { LIVEKIT_URL: 'ws://mac.local:7880', LIVEKIT_API_KEY: 'key1', LIVEKIT_API_SECRET: 'sec1' };
const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString());

describe('signJoinToken', () => {
  const token = signJoinToken({ apiKey: 'key1', apiSecret: 'sec1', identity: 'clock-superclock-fast', room: 'clock-superclock-fast-abc123',
    attributes: { 'superclock.agent': 'main', 'superclock.device': 'superclock-fast' }, ttlSeconds: 600, nowSeconds: 1_000 });
  const [h, p, s] = token.split('.');

  it('is an HS256 JWT signed with the secret', () => {
    expect(decode(h)).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(s).toBe(createHmac('sha256', 'sec1').update(`${h}.${p}`).digest('base64url'));
  });
  it('grants one room and carries the agent and device', () => {
    expect(decode(p)).toEqual({
      iss: 'key1', sub: 'clock-superclock-fast', nbf: 1_000, exp: 1_600,
      video: { room: 'clock-superclock-fast-abc123', roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true },
      attributes: { 'superclock.agent': 'main', 'superclock.device': 'superclock-fast' },
    });
  });
});

describe('buildVoiceToken', () => {
  it('answers url, room, identity and activation, and never the secret', () => {
    const r = buildVoiceToken(ENV, undefined, 'superclock-fast', { nowSeconds: 1_000, suffix: 'abc123' });
    expect(r.status).toBe(200);
    if (r.status !== 200) return;
    expect(r.body).toMatchObject({ url: 'ws://mac.local:7880', room: 'clock-superclock-fast-abc123', identity: 'clock-superclock-fast', activation: 'open' });
    expect(JSON.stringify(r.body)).not.toContain('sec1');
    expect(decode(r.body.token.split('.')[1]).attributes['superclock.agent']).toBe('main');
  });
  it('is 503 when any LiveKit value is missing', () => {
    for (const k of ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'] as const) {
      expect(buildVoiceToken({ ...ENV, [k]: '' }, 'main', 'superclock-fast')).toEqual({ status: 503, body: { error: 'voice_not_configured' } });
    }
  });
  it('is 400 for an agent id that is not one of the fifteen', () => {
    expect(buildVoiceToken(ENV, 'main"; drop', 'superclock-fast')).toEqual({ status: 400, body: { error: 'unknown_agent' } });
  });
  it('reads hold activation and falls back to open on anything else', () => {
    const hold = buildVoiceToken({ ...ENV, VOICE_ACTIVATION: 'hold' }, 'main', 'superclock-fast');
    const junk = buildVoiceToken({ ...ENV, VOICE_ACTIVATION: 'loud' }, 'main', 'superclock-fast');
    expect(hold.status === 200 && hold.body.activation).toBe('hold');
    expect(junk.status === 200 && junk.body.activation).toBe('open');
  });
  it('gives every call its own room', () => {
    const a = buildVoiceToken(ENV, 'main', 'superclock-fast');
    const b = buildVoiceToken(ENV, 'main', 'superclock-fast');
    expect(a.status === 200 && b.status === 200 && a.body.room !== b.body.room).toBe(true);
  });
});
