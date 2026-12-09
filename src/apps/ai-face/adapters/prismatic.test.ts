import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AVATAR_ACTIVITIES, AVATAR_EXPRESSIONS, findDesign } from '../../../shared/ai-face-designs';
import { nativeNames } from './native-names';
import { prismaticAdapter } from './prismatic';

const lens = findDesign('prismatic-lenses/prismatic-lens')!;
const engine = readFileSync(resolve(process.cwd(), 'public/avatars/assets/lens-performance.js'), 'utf8');

function fakeWindow(character = 'prismatic-lens') {
  const api = {
    state: { character, paused: false, reducedMotion: false, frame: 4 },
    getState() { return { ...this.state }; },
    setState: vi.fn(),
    setEmotion: vi.fn(),
    setPaused: vi.fn(),
  };
  return { win: { prismaticPreview: api } as unknown as Window, api };
}

describe('prismatic lens adapter', () => {
  it('maps every canonical activity and expression to a name the page knows', () => {
    const acts = nativeNames(engine, 'activities');
    const emos = nativeNames(engine, 'emotions');
    expect(acts).toHaveLength(12);
    for (const a of AVATAR_ACTIVITIES) expect(acts).toContain(prismaticAdapter.activityMap[a]);
    for (const e of AVATAR_EXPRESSIONS) expect(emos).toContain(prismaticAdapter.expressionMap[e]);
  });

  it('builds the page URL with the character parameter', () => {
    expect(prismaticAdapter.pageUrl(lens)).toBe('/avatars/characters/prismatic-lenses/index.html?character=prismatic-lens');
  });

  it('returns null until window.prismaticPreview exists', () => {
    expect(prismaticAdapter.attach({} as Window, lens)).toBeNull();
    expect(prismaticAdapter.attach(fakeWindow().win, lens)).not.toBeNull();
  });

  it('applies only what changed', () => {
    const { win, api } = fakeWindow();
    const c = prismaticAdapter.attach(win, lens)!;
    c.apply({ activity: 'listening', expression: 'happy' });
    c.apply({ activity: 'listening', expression: 'curious' });
    expect(api.setState).toHaveBeenCalledTimes(1);
    expect(api.setState).toHaveBeenLastCalledWith('listening');
    expect(api.setEmotion).toHaveBeenLastCalledWith('curious');
  });

  it('hides the lens controls and page nav and fills the square', () => {
    expect(prismaticAdapter.kioskCss).toContain('.lens-controls');
    expect(prismaticAdapter.kioskCss).toContain('.page-nav');
    expect(prismaticAdapter.kioskCss).toContain('100vmin');
  });
});
