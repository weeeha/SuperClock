export const MIC_STATES = ['idle', 'listening', 'thinking', 'speaking'] as const;
export type MicState = (typeof MIC_STATES)[number];

/** The line under the agent while a voice session is with it. The dot marks a live state. */
export const MIC_STATUS: Record<MicState, string> = {
  idle: ' ',
  listening: '\u25CF  listening\u2026',
  thinking: '\u25CF  thinking\u2026',
  speaking: '\u25CF  speaking',
};
