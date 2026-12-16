import type { CommandHandler } from './types';

// The clock.* RPC handlers the voice agent calls (src/shared/voice-commands.json
// is the manifest both sides are tested against). An app registers the handlers
// it owns from its own folder (timer, todo); the core ones (open an app, go
// home, end the session) are built here and registered by wire.ts. Every
// handler answers { ok: true, ... } or { ok: false, reason }, and never throws
// across the RPC boundary.

const registry = new Map<string, CommandHandler>();

export function registerVoiceCommand(rpc: string, handler: CommandHandler): void {
  registry.set(rpc, handler);
}

/** A throw, or a rejected promise, becomes { ok: false, reason: 'failed' }. */
export function safe(handler: CommandHandler): CommandHandler {
  return async (params) => {
    try {
      return await handler(params);
    } catch {
      return { ok: false, reason: 'failed' };
    }
  };
}

export function voiceCommands(): Record<string, CommandHandler> {
  return Object.fromEntries([...registry].map(([rpc, h]) => [rpc, safe(h)]));
}

export interface CoreCommandDeps {
  appOrder(): string[];
  switchToApp(id: string): void;
  panicHome(): void;
  noteUserGesture(): void;
  endSession(): void;
}

/** How long the session stays up after `end_session` is answered: long enough
 *  for the answer to reach the agent and its "Okay." to be heard. */
export const END_SESSION_DELAY_MS = 1_500;

export function createCoreCommands(deps: CoreCommandDeps): Record<string, CommandHandler> {
  return {
    'clock.open_app': (params) => {
      const app = typeof params.app === 'string' ? params.app : undefined;
      if (app === undefined) return { ok: false, reason: 'app_not_enabled' };
      if (!deps.appOrder().includes(app)) return { ok: false, reason: 'app_not_enabled', app };
      deps.switchToApp(app);
      deps.noteUserGesture();
      return { ok: true, app };
    },
    'clock.go_home': () => {
      deps.panicHome();
      return { ok: true };
    },
    'clock.end_session': () => {
      setTimeout(() => deps.endSession(), END_SESSION_DELAY_MS);
      return { ok: true };
    },
  };
}
