import type { AiFaceAppConfig } from '../../../shared/schemas/app.ai-face';
import { createDemoSource } from './demo';
import { createFixedSource } from './fixed';
import { createMainAgentSource } from './main-agent';
import { useVoice } from '../../../core/voice/voice-store';
import type { AvatarStateSource } from './types';

export type { AvatarState, AvatarStateSource } from './types';
export { applyNight } from './night';
export { toExternalStore } from './store';

export function sourceFor(cfg: Pick<AiFaceAppConfig, 'source' | 'activity' | 'expression'>): AvatarStateSource {
  if (cfg.source === 'fixed') return createFixedSource({ activity: cfg.activity, expression: cfg.expression });
  if (cfg.source === 'main-agent') return createMainAgentSource(useVoice);
  return createDemoSource();
}
