import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AVATAR_ACTIVITIES, AVATAR_EXPRESSIONS, findDesign } from '../../../shared/ai-face-designs';
import { nativeNames } from './native-names';
import { oracleAdapter } from './oracle';

const page = readFileSync(resolve(process.cwd(), 'public/avatars/characters/oracle/index.js'), 'utf8');
const oracle = findDesign('oracle/oracle')!;

// The page builds its mode list from one literal plus Object.assign blocks.
const modes = [
  ...nativeNames(page, 'presets'),
  ...page.split('Object.assign(presets,').slice(1).flatMap((b) => nativeNames(`const presets=${b}`, 'presets')),
];
// setEmotion accepts 'neutral' and the emotionIds list.
const emotions = ['neutral', ...nativeNames(page, 'emotionIds')];

function fakeWindow(reduce = false) {
  const api = {
    state: { paused: false, time: 1.5, ready: true },
    getState() { return { ...this.state }; },
    setMode: vi.fn(),
    setEmotion: vi.fn(),
    setPaused: vi.fn(),
  };
  return { win: { oraclePreview: api, matchMedia: () => ({ matches: reduce }) } as unknown as Window, api };
}

describe('oracle adapter', () => {
  it('maps every canonical activity and expression to a name the page knows', () => {
    expect(modes.length).toBeGreaterThan(20);
    for (const a of AVATAR_ACTIVITIES) expect(modes, a).toContain(oracleAdapter.activityMap[a]);
    for (const e of AVATAR_EXPRESSIONS) expect(emotions, e).toContain(oracleAdapter.expressionMap[e]);
  });

  it('opens the oracle page', () => {
    expect(oracleAdapter.pageUrl(oracle)).toBe('/avatars/characters/oracle/index.html');
  });

  it('returns null until window.oraclePreview exists', () => {
    expect(oracleAdapter.attach({} as Window, oracle)).toBeNull();
    expect(oracleAdapter.attach(fakeWindow().win, oracle)).not.toBeNull();
  });

  it('sends the page its own names, and only what changed', () => {
    const { win, api } = fakeWindow();
    const c = oracleAdapter.attach(win, oracle)!;
    c.apply({ activity: 'idle', expression: 'happy' });
    c.apply({ activity: 'idle', expression: 'concerned' });
    expect(api.setMode).toHaveBeenCalledTimes(1);
    expect(api.setMode).toHaveBeenLastCalledWith('resting');
    expect(api.setEmotion.mock.calls.map((x) => x[0])).toEqual(['happy', 'concerned']);
  });

  it('samples time as frames and reports paused or reduced motion as idle', () => {
    const { win, api } = fakeWindow();
    const c = oracleAdapter.attach(win, oracle)!;
    expect(c.sample()).toEqual({ frame: 90, idle: false });
    api.state.paused = true;
    expect(c.sample().idle).toBe(true);
    expect(oracleAdapter.attach(fakeWindow(true).win, oracle)!.sample().idle).toBe(true);
  });

  it('hides the controls and status line and fills the square', () => {
    for (const sel of ['.page-nav', '.viz-controls', '#oracle-status', '100vmin']) expect(oracleAdapter.kioskCss).toContain(sel);
  });
});
