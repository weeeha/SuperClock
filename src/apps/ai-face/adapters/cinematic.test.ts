import { describe, it, expect, vi } from 'vitest';
import { startPageLoop } from './page-loop.fixture';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AVATAR_ACTIVITIES, AVATAR_EXPRESSIONS, findDesign } from '../../../shared/ai-face-designs';
import { nativeNames } from './native-names';
import { cinematicAdapter } from './cinematic';

const page = readFileSync(resolve(process.cwd(), 'public/avatars/characters/cinematic-faces/index.js'), 'utf8');
const flock = findDesign('cinematic-faces/eidolon')!;

function fakeWindow(character = 'eidolon', reduce = false) {
  const api = {
    state: { character, playing: true, time: 2.5, mode: 'idle', emotion: 'calm' },
    getState() { return { ...this.state }; },
    setMode: vi.fn(),
    setEmotion: vi.fn(),
    setPaused: vi.fn(),
  };
  const queue: FrameRequestCallback[] = [];
  const raf = vi.fn((cb: FrameRequestCallback) => { queue.push(cb); return queue.length; });
  const win = { cinematicPreview: api, matchMedia: () => ({ matches: reduce }), requestAnimationFrame: raf } as unknown as Window;
  const flush = () => queue.splice(0).forEach((cb) => cb(16));
  return { win, api, raf, flush };
}

describe('cinematic faces adapter', () => {
  it('maps every canonical activity and expression to a name the page knows', () => {
    const modes = nativeNames(page, 'modes');
    const emotions = nativeNames(page, 'emotions');
    expect(modes.length).toBeGreaterThan(12);
    for (const a of AVATAR_ACTIVITIES) expect(modes, a).toContain(cinematicAdapter.activityMap[a]);
    for (const e of AVATAR_EXPRESSIONS) expect(emotions, e).toContain(cinematicAdapter.expressionMap[e]);
  });

  it('builds the page URL with the character parameter', () => {
    expect(cinematicAdapter.pageUrl(flock)).toBe('/avatars/characters/cinematic-faces/index.html?character=eidolon');
  });

  it('returns null until the page API exists or while it shows another character', () => {
    expect(cinematicAdapter.attach({} as Window, flock)).toBeNull();
    expect(cinematicAdapter.attach(fakeWindow('lens').win, flock)).toBeNull();
    expect(cinematicAdapter.attach(fakeWindow().win, flock)).not.toBeNull();
  });

  it('sends the page its own names, and only what changed', () => {
    const { win, api } = fakeWindow();
    const c = cinematicAdapter.attach(win, flock)!;
    c.apply({ activity: 'answering', expression: 'neutral' });
    c.apply({ activity: 'answering', expression: 'concerned' });
    expect(api.setMode).toHaveBeenCalledTimes(1);
    expect(api.setMode).toHaveBeenLastCalledWith('speaking');
    expect(api.setEmotion.mock.calls.map((x) => x[0])).toEqual(['calm', 'worried']);
  });

  it('counts frames the page draws, not wall-clock time, and reports not playing or reduced motion as idle', () => {
    const { win, api, flush } = fakeWindow();
    const c = cinematicAdapter.attach(win, flock)!;
    startPageLoop(win);
    flush(); flush();
    expect(c.sample()).toEqual({ frame: 2, idle: false });
    api.state.playing = false;
    expect(c.sample().idle).toBe(true);
    expect(cinematicAdapter.attach(fakeWindow('eidolon', true).win, flock)!.sample().idle).toBe(true);
  });

  it('pauses through the page and on destroy', () => {
    const { win, api } = fakeWindow();
    const c = cinematicAdapter.attach(win, flock)!;
    c.setPaused(false);
    c.destroy();
    expect(api.setPaused.mock.calls.map((x) => x[0])).toEqual([false, true]);
  });

  it('hides the gallery chrome and fills the square', () => {
    for (const sel of ['.page-nav', '.viz-controls', '100vmin']) expect(cinematicAdapter.kioskCss).toContain(sel);
  });
});
