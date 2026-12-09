import { AVATAR_PAGE, type AvatarActivity, type AvatarDesign, type AvatarExpression } from '../../../shared/ai-face-designs';
import type { AvatarState } from '../sources/types';
import { rafTap } from './raf-tap';
import type { FamilyAdapter } from './types';

// Oracle (characters/oracle): one WebGL design with its own preset names,
// window.oraclePreview. getState has no frame counter, and the page keeps its
// animation loop running while paused, so a rafTap counts real frames and
// holds the loop while the face is paused.
interface OracleApi {
  getState(): { paused: boolean; time: number };
  setMode(mode: string): void;
  setEmotion(emotion: string): void;
  setPaused(paused: boolean): void;
}

const activityMap: Record<AvatarActivity, string> = {
  idle: 'resting', starting: 'starting', listening: 'listening', thinking: 'thinking',
  researching: 'researching', working: 'working', answering: 'speaking', waiting: 'waiting',
  'needs-input': 'needs-input', complete: 'complete', error: 'error', sleeping: 'sleeping',
};
const expressionMap: Record<AvatarExpression, string> = {
  neutral: 'neutral', happy: 'happy', curious: 'curious', surprised: 'surprised',
  confused: 'confused', concerned: 'concerned', playful: 'playful',
};

const kioskCss = `
html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: black; }
.page { max-width: none !important; margin: 0 !important; padding: 0 !important; }
.page-nav, .viz-controls, #oracle-status, footer { display: none !important; }
#oracle-alive .oracle-stage { padding: 0 !important; }
#oracle-alive .oracle-face { width: 100vmin !important; height: 100vmin !important; }
`;

export const oracleAdapter: FamilyAdapter = {
  pageUrl: (d: AvatarDesign) => AVATAR_PAGE[d.family],
  kioskCss,
  activityMap,
  expressionMap,
  attach(win) {
    const api = (win as unknown as { oraclePreview?: OracleApi }).oraclePreview;
    if (!api) return null;
    const reduced = () => win.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const tap = rafTap(win);
    let last: AvatarState | null = null;
    return {
      apply(s) {
        if (last?.activity !== s.activity) api.setMode(activityMap[s.activity]);
        if (last?.expression !== s.expression) api.setEmotion(expressionMap[s.expression]);
        last = s;
      },
      setPaused: (p) => {
        api.setPaused(p);
        tap.hold(p);
      },
      setMuted: () => {},
      sample: () => {
        const st = api.getState();
        return { frame: tap.frames(), idle: st.paused || reduced() };
      },
      destroy: () => {
        api.setPaused(true);
        tap.hold(true);
      },
    };
  },
};
