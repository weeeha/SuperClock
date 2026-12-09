import { AVATAR_PAGE, type AvatarDesign } from '../../../shared/ai-face-designs';
import { engineAdapter } from './engine';

// Prismatic lens: one WebGL design on AI-Avatars' lens engine
// (assets/lens-performance.js), exposed by its page as window.prismaticPreview.
export const lensKioskCss = `
html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: black; }
.page { max-width: none !important; margin: 0 !important; padding: 0 !important; }
.page-nav, .lens-controls { display: none !important; }
.lens-stage { max-width: none !important; width: 100vmin !important; height: 100vmin !important; margin: 0 !important; }
`;

export const prismaticAdapter = engineAdapter({
  global: 'prismaticPreview',
  pageUrl: (d: AvatarDesign) => `${AVATAR_PAGE[d.family]}?character=${encodeURIComponent(d.character)}`,
  kioskCss: lensKioskCss,
});
