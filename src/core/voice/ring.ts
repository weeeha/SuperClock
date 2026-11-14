// The ring the voice layer draws over other apps. It lives in the Agents app
// (its colour is that app's), and src/core is a semantic-token zone, so the
// app registers it here: the pattern src/core/alerts/views.ts uses.
import type { ComponentType } from 'react';

export type RingState = 'idle' | 'listening' | 'thinking' | 'speaking';

let ring: ComponentType<{ state: RingState }> | null = null;

export function registerVoiceRing(c: ComponentType<{ state: RingState }>): void {
  ring = c;
}

export function getVoiceRing(): ComponentType<{ state: RingState }> | null {
  return ring;
}
