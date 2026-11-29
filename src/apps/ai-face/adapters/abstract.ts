import { AVATAR_PAGE, type AvatarDesign } from '../../../shared/ai-face-designs';
import { engineAdapter } from './engine';

// AI-Avatars' shared abstract engine (assets/abstract-performance.js) behind
// core-eyes, luminous-faces, assistant-iris and fractal-presence.
const kioskCss = `
html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: black; }
.page { max-width: none !important; margin: 0 !important; padding: 0 !important; }
.page-nav, .abstract-controls { display: none !important; }
.abstract-stage { max-width: none !important; width: 100vmin !important; height: 100vmin !important; margin: 0 !important; }
`;

export const abstractAdapter = engineAdapter({
  global: 'abstractPreview',
  pageUrl: (d: AvatarDesign) => `${AVATAR_PAGE[d.family]}?character=${encodeURIComponent(d.character)}`,
  kioskCss,
});
