import type { AvatarActivity } from '../../../shared/ai-face-designs';
import type { VoiceError, VoiceStatus } from '../../../core/voice/types';
import type { AvatarStateSource } from './types';

// The main agent's face (spec SP4's reserved source): it follows the live
// voice session, so the face listens, thinks and answers when Lifey does.

const BY_STATUS: Record<VoiceStatus, AvatarActivity> = {
  off: 'idle',
  connecting: 'starting',
  listening: 'listening',
  thinking: 'thinking',
  speaking: 'answering',
};

export function activityFor(status: VoiceStatus, error: VoiceError | null): AvatarActivity {
  return error !== null ? 'error' : BY_STATUS[status];
}

interface VoiceLike {
  getState(): { status: VoiceStatus; error: VoiceError | null };
  subscribe(listener: (s: { status: VoiceStatus; error: VoiceError | null }) => void): () => void;
}

export function createMainAgentSource(voice: VoiceLike): AvatarStateSource {
  const now = voice.getState();
  return {
    initial: { activity: activityFor(now.status, now.error), expression: 'neutral' },
    subscribe(cb) {
      return voice.subscribe((s) => cb({ activity: activityFor(s.status, s.error), expression: 'neutral' }));
    },
  };
}
