import type { AvatarActivity, AvatarDesign, AvatarExpression } from '../../../shared/ai-face-designs';
import type { AvatarState } from '../sources/types';
import type { FamilyAdapter } from './types';

// AI-Avatars has two shared engines with the same surface and the canonical
// vocabulary built in: assets/abstract-performance.js (window.abstractPreview)
// and assets/lens-performance.js (each lens page names its own global). Both
// maps are identities, written out so the coverage tests can hold them.
interface EngineApi {
  getState(): { character: string; paused: boolean; reducedMotion: boolean; frame: number };
  setState(activity: string): void;
  setEmotion(emotion: string): void;
  setPaused(paused: boolean): void;
}

export const identityActivities: Record<AvatarActivity, string> = {
  idle: 'idle', starting: 'starting', listening: 'listening', thinking: 'thinking',
  researching: 'researching', working: 'working', answering: 'answering', waiting: 'waiting',
  'needs-input': 'needs-input', complete: 'complete', error: 'error', sleeping: 'sleeping',
};
export const identityExpressions: Record<AvatarExpression, string> = {
  neutral: 'neutral', happy: 'happy', curious: 'curious', surprised: 'surprised',
  confused: 'confused', concerned: 'concerned', playful: 'playful',
};

export function engineAdapter(opts: {
  global: string;
  pageUrl: (d: AvatarDesign) => string;
  kioskCss: string;
}): FamilyAdapter {
  const activityMap = identityActivities;
  const expressionMap = identityExpressions;
  return {
    pageUrl: opts.pageUrl,
    kioskCss: opts.kioskCss,
    activityMap,
    expressionMap,
    attach(win, design) {
      const api = (win as unknown as Record<string, EngineApi | undefined>)[opts.global];
      if (!api || api.getState().character !== design.character) return null;
      let last: AvatarState | null = null;
      return {
        apply(s) {
          if (last?.activity !== s.activity) api.setState(activityMap[s.activity]);
          if (last?.expression !== s.expression) api.setEmotion(expressionMap[s.expression]);
          last = s;
        },
        setPaused: (p) => api.setPaused(p),
        setMuted: () => {},
        sample: () => {
          const st = api.getState();
          return { frame: st.frame, idle: st.paused || st.reducedMotion };
        },
        destroy: () => api.setPaused(true),
      };
    },
  };
}
