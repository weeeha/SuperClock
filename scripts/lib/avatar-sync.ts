// What SuperClock vendors from weeeha/AI-Avatars, derived from the design
// registry so a new design cannot ship without its files (and vice versa).
// Anything else that appears upstream in a watched directory fails the sync:
// a new asset is a conscious decision, not a silent payload increase.
import { AVATAR_DESIGNS, type AvatarDesign, type AvatarFamily } from '../../src/shared/ai-face-designs';

const SHARED = ['assets/preview.css', 'assets/preview-state.js'];
const ABSTRACT_ENGINE = ['assets/abstract-performance.css', 'assets/abstract-performance.js'];

const pageTriple = (dir: string, name = 'index') => ['html', 'css', 'js'].map((x) => `${dir}/${name}.${x}`);

// The four families on the shared abstract engine: their page triple, the
// engine, and one thumbnail per character.
const abstractFamily = (f: AvatarFamily) => ({
  pages: [...pageTriple(`characters/${f}`), ...ABSTRACT_ENGINE],
  assets: (d: AvatarDesign) => [`assets/abstract/${d.character}.png`],
});

/** Per family: the files its page needs (pages[0] is the page itself) and
 *  the files each of its designs adds. A new family is one entry here. */
export const FAMILY_FILES: Record<AvatarFamily, { pages: string[]; assets: (d: AvatarDesign) => string[] }> = {
  'core-eyes': abstractFamily('core-eyes'),
  'luminous-faces': abstractFamily('luminous-faces'),
  'assistant-iris': abstractFamily('assistant-iris'),
  'fractal-presence': abstractFamily('fractal-presence'),
  'prismatic-lenses': {
    pages: [...pageTriple('characters/prismatic-lenses'), 'assets/lens-performance.css', 'assets/lens-performance.js'],
    assets: () => [],
  },
  'cinematic-faces': { pages: pageTriple('characters/cinematic-faces'), assets: () => [] },
  oracle: { pages: [...pageTriple('characters/oracle'), 'characters/oracle/assets/oracle-source.jpg'], assets: () => [] },
};

const families = [...new Set(AVATAR_DESIGNS.map((d) => d.family))];
const dirOf = (path: string) => path.slice(0, path.lastIndexOf('/'));

export const ALLOWLIST: string[] = [
  ...new Set([
    ...SHARED,
    ...families.flatMap((f) => FAMILY_FILES[f].pages),
    ...AVATAR_DESIGNS.flatMap((d) => FAMILY_FILES[d.family].assets(d)),
  ]),
];

// Every directory a vendored file lives in, below characters/ or assets/
// (but not assets/ itself, which holds unrelated upstream files).
export const WATCHED_DIRS: string[] = [
  ...new Set(ALLOWLIST.map(dirOf).filter((d) => d !== 'assets')),
];

const IGNORED = [
  // lens-motion-ideas lives beside the prismatic lens upstream; not vendored
  // until its page can select one idea without a click (plan Task 3).
  /^characters\/prismatic-lenses\/ideas\./,
  // Oracle's design notes and concept art: not loaded by its page.
  /^characters\/oracle\/(character\.json|provenance\/|assets\/concept-sheet\.png$)/,
  /\.gif$/,
  /(^|\/)README\.md$/,
  /\/(sources|concepts|frames|animation-sources)\//,
];

export function planSync(watchedFiles: string[], allowlist: string[]) {
  const present = new Set(watchedFiles);
  const allowed = new Set(allowlist);
  return {
    copy: allowlist.filter((f) => present.has(f)),
    unknown: watchedFiles.filter((f) => !allowed.has(f) && !IGNORED.some((re) => re.test(f))),
    missing: allowlist.filter((f) => !present.has(f)),
  };
}
