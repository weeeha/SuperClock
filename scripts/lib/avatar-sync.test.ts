import { describe, it, expect } from 'vitest';
import { ALLOWLIST, FAMILY_FILES, WATCHED_DIRS, planSync } from './avatar-sync';
import { AVATAR_DESIGNS } from '../../src/shared/ai-face-designs';

describe('avatar sync planner', () => {
  it('allowlists the shared assets, every family page triple and every design thumbnail', () => {
    expect(ALLOWLIST).toContain('assets/abstract-performance.js');
    expect(ALLOWLIST).toContain('assets/preview.css');
    expect(ALLOWLIST).toContain('characters/core-eyes/index.html');
    for (const d of AVATAR_DESIGNS) for (const f of FAMILY_FILES[d.family].assets(d)) expect(ALLOWLIST).toContain(f);
  });

  it('copies allowlisted files and ignores known non-runtime files', () => {
    const plan = planSync(
      [...ALLOWLIST, 'characters/core-eyes/README.md', 'characters/core-eyes/clip.gif', 'characters/core-eyes/sources/a.png'],
      ALLOWLIST,
    );
    expect(plan.copy.sort()).toEqual([...ALLOWLIST].sort());
    expect(plan.unknown).toEqual([]);
    expect(plan.missing).toEqual([]);
  });

  it('reports a new upstream file in a watched directory as unknown', () => {
    const plan = planSync([...ALLOWLIST, 'characters/core-eyes/new-thing.js'], ALLOWLIST);
    expect(plan.unknown).toEqual(['characters/core-eyes/new-thing.js']);
  });

  it('reports an allowlisted file absent upstream as missing', () => {
    const plan = planSync(ALLOWLIST.filter((f) => f !== 'assets/preview.css'), ALLOWLIST);
    expect(plan.missing).toEqual(['assets/preview.css']);
  });

  it('watches each vendored family directory and the thumbnail directory', () => {
    expect(WATCHED_DIRS).toEqual(expect.arrayContaining(['characters/core-eyes', 'assets/abstract']));
  });

  // SP1's list, written out: Task 1 of the SP2 plan moves the derivation to a
  // per-family table and must not change a single entry.
  const SP1_FAMILIES = ['core-eyes', 'luminous-faces', 'assistant-iris', 'fractal-presence'];
  const SP1_CHARACTERS = [
    'wheatley', 'space', 'rick', 'fact', 'morality', 'curiosity', 'intelligence', 'anger',
    'paranoia', 'optimism', 'nihilism', 'priority', 'orbit', 'signal', 'gear', 'aperture',
    'constellation', 'halo', 'prism', 'knot', 'portal', 'sun', 'pulse', 'assistant-iris', 'fractal-presence',
  ];
  const SP1_ALLOWLIST = [
    'assets/preview.css', 'assets/preview-state.js', 'assets/abstract-performance.css', 'assets/abstract-performance.js',
    ...SP1_FAMILIES.flatMap((f) => ['html', 'css', 'js'].map((x) => `characters/${f}/index.${x}`)),
    ...SP1_CHARACTERS.map((c) => `assets/abstract/${c}.png`),
  ];

  it('keeps every SP1 entry as families are added', () => {
    for (const f of SP1_ALLOWLIST) expect(ALLOWLIST).toContain(f);
  });

  it('watches the directory of every family page', () => {
    for (const d of AVATAR_DESIGNS) {
      const page = FAMILY_FILES[d.family].pages[0];
      expect(WATCHED_DIRS).toContain(page.slice(0, page.lastIndexOf('/')));
    }
  });
});
