import type { VoiceError } from './types';

// What the clock says on screen when voice cannot do its job (spec 2026-11-14,
// section 5.3). Sentence case, no dashes.
export const VOICE_TELLS: Record<VoiceError, string> = {
  not_configured: 'Voice is not set up on this clock',
  unreachable: 'Lifey is not answering',
  mic_blocked: 'The microphone is blocked',
  brain: "Lifey's model is offline. Clock commands still work",
  no_agent: 'This agent is not set up for voice',
};
