import { createHmac, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { isAgentId } from '../src/shared/agent-ids';
import { resolveDeviceId } from './resolve-device';

// GET /api/voice/token?agent=<id>: a LiveKit join token for this clock.
//
// Signed here for the GitHub proxy's reason: the LiveKit API secret must never
// reach the browser. A VITE_ value is inlined into the public bundle; on the
// server the secret comes from the environment (/etc/default/superclock on the
// Pi) and rotating it is a service restart. The token is an HS256 JWT made with
// node:crypto, so the server gains no dependency and the Pi needs no npm ci.
// The claim layout (iss, sub, nbf, exp, video grant, attributes) follows
// LiveKit's AccessToken and is confirmed by a real join against livekit-server
// (docs/agent-log.md, the live voice Phase C entry).
//
// The room is new on every call, so every session is a fresh agent job; the
// agent reads which OpenClaw agent to be from the participant attributes.

export interface VoiceEnv {
  LIVEKIT_URL?: string;
  LIVEKIT_API_KEY?: string;
  LIVEKIT_API_SECRET?: string;
  VOICE_ACTIVATION?: string;
}

export interface VoiceTokenBody {
  url: string;
  token: string;
  room: string;
  identity: string;
  activation: 'open' | 'hold';
}

export const TOKEN_TTL_SECONDS = 600;

const b64url = (v: unknown): string => Buffer.from(JSON.stringify(v)).toString('base64url');

export function signJoinToken(o: {
  apiKey: string;
  apiSecret: string;
  identity: string;
  room: string;
  attributes: Record<string, string>;
  ttlSeconds: number;
  nowSeconds: number;
}): string {
  const header = b64url({ alg: 'HS256', typ: 'JWT' });
  const payload = b64url({
    iss: o.apiKey,
    sub: o.identity,
    nbf: o.nowSeconds,
    exp: o.nowSeconds + o.ttlSeconds,
    video: { room: o.room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true },
    attributes: o.attributes,
  });
  const signature = createHmac('sha256', o.apiSecret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${signature}`;
}

export function buildVoiceToken(
  env: VoiceEnv,
  agent: string | undefined,
  deviceId: string,
  o: { nowSeconds?: number; suffix?: string } = {},
):
  | { status: 200; body: VoiceTokenBody }
  | { status: 400 | 503; body: { error: 'unknown_agent' | 'voice_not_configured' } } {
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: apiKey, LIVEKIT_API_SECRET: apiSecret } = env;
  if (!url || !apiKey || !apiSecret) return { status: 503, body: { error: 'voice_not_configured' } };
  const agentId = agent ?? 'main';
  if (!isAgentId(agentId)) return { status: 400, body: { error: 'unknown_agent' } };
  const suffix = o.suffix ?? randomBytes(4).toString('hex').slice(0, 6);
  const room = `clock-${deviceId}-${suffix}`;
  const identity = `clock-${deviceId}`;
  const token = signJoinToken({
    apiKey,
    apiSecret,
    identity,
    room,
    attributes: { 'superclock.agent': agentId, 'superclock.device': deviceId },
    ttlSeconds: TOKEN_TTL_SECONDS,
    nowSeconds: o.nowSeconds ?? Math.floor(Date.now() / 1000),
  });
  const activation = env.VOICE_ACTIVATION === 'hold' ? 'hold' : 'open';
  return { status: 200, body: { url, token, room, identity, activation } };
}

export function voiceTokenHandler(req: Request, res: Response): void {
  const agent = typeof req.query.agent === 'string' ? req.query.agent : undefined;
  const r = buildVoiceToken(process.env, agent, resolveDeviceId());
  res.set('Cache-Control', 'no-store');
  res.status(r.status).json(r.body);
}
