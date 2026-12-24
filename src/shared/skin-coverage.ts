import type { SkinId } from './skins';

// Which kiosk apps draw themselves in each skin. Any other app keeps today's
// look when a clock picks that skin. Held to the Fields*.tsx files, in both
// directions, by skin-coverage.test.ts, and shown in docs/health.md.
export const SKIN_COVERAGE: Record<SkinId, readonly string[]> = {
  fields: ['calendar', 'countdown', 'timer', 'weather'],
};
