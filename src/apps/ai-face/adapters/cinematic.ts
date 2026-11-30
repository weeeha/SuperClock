import { AVATAR_PAGE, type AvatarActivity, type AvatarDesign, type AvatarExpression } from '../../../shared/ai-face-designs';
import type { AvatarState } from '../sources/types';
import { rafTap } from './raf-tap';
import type { FamilyAdapter } from './types';

// Dot flock and Red eye (characters/cinematic-faces): canvas2d, its own
// vocabulary, window.cinematicPreview. The page draws only the selected
// character and reads ?character=. getState has no frame counter, so a
// rafTap counts the frames the page really draws; `playing` stands in for paused.
interface CinematicApi {
  getState(): { character: string; playing: boolean; time: number };
  setMode(mode: string): void;
  setEmotion(emotion: string): void;
  setPaused(paused: boolean): void;
}

const activityMap: Record<AvatarActivity, string> = {
  idle: 'idle', starting: 'waking', listening: 'listening', thinking: 'thinking',
  researching: 'searching', working: 'working', answering: 'speaking', waiting: 'waiting',
  'needs-input': 'needs-input', complete: 'success', error: 'error', sleeping: 'sleeping',
};
const expressionMap: Record<AvatarExpression, string> = {
  neutral: 'calm', happy: 'happy', curious: 'curious', surprised: 'surprised',
  confused: 'confused', concerned: 'worried', playful: 'playful',
};

const kioskCss = `
html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: black; }
.page { max-width: none !important; margin: 0 !important; padding: 0 !important; }
.page-nav, .viz-controls, #cinema-caption, footer { display: none !important; }
.character-stage { background: black !important; padding: 0 !important; margin: 0 !important; }
.cinema-stage, .cinema-display { max-width: none !important; width: 100vmin !important; height: 100vmin !important; margin: 0 !important; box-shadow: none !important; border: 0 !important; }
`;

export const cinematicAdapter: FamilyAdapter = {
  pageUrl: (d: AvatarDesign) => `${AVATAR_PAGE[d.family]}?character=${encodeURIComponent(d.character)}`,
  kioskCss,
  activityMap,
  expressionMap,
  attach(win, design) {
    const api = (win as unknown as { cinematicPreview?: CinematicApi }).cinematicPreview;
    if (!api || api.getState().character !== design.character) return null;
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
        return { frame: tap.frames(), idle: !st.playing || reduced() };
      },
      destroy: () => {
        api.setPaused(true);
        tap.hold(true);
      },
    };
  },
};
