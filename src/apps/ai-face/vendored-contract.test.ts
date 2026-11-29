import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ALLOWLIST } from '../../../scripts/lib/avatar-sync';

// No test runs the vendored engine, so a re-sync that renames the page API is
// otherwise caught only in a browser. This reads the shipped file as text and
// holds the surface the abstract adapter drives.
const AVATARS = resolve(process.cwd(), 'public/avatars');
const engine = readFileSync(resolve(AVATARS, 'assets/abstract-performance.js'), 'utf8');

describe('vendored abstract engine contract', () => {
  it('assigns window.abstractPreview', () => {
    expect(engine).toMatch(/window\.abstractPreview\s*=\s*api\b/);
  });

  it('exposes getState, setState, setEmotion and setPaused on the api object', () => {
    expect(engine).toMatch(/const api=\{getState:[\s\S]*?\}\),setState,setEmotion,setPaused[,}]/);
  });

  it('returns character, paused, reducedMotion and frame from getState', () => {
    const body = engine.match(/const api=\{getState:\(\)=>\(\{([\s\S]*?)\}\),setState,setEmotion,setPaused/)?.[1] ?? '';
    for (const key of ['character', 'paused', 'reducedMotion', 'frame']) {
      expect(body, `getState() should return ${key}`).toMatch(new RegExp(`(^|,)${key}(:|,|$)`));
    }
  });
});

describe('vendored lens engine contract (prismatic-lenses)', () => {
  const lens = readFileSync(resolve(AVATARS, 'assets/lens-performance.js'), 'utf8');
  const page = readFileSync(resolve(AVATARS, 'characters/prismatic-lenses/index.js'), 'utf8');

  it('prismatic-lenses assigns window.prismaticPreview with the methods the adapter calls', () => {
    expect(page).toMatch(/window\.prismaticPreview\s*=\s*api\b/);
    expect(lens).toMatch(/getState:\(\)=>\(\{character:[\s\S]*?\}\),setState,setEmotion,setPaused[,}]/);
  });

  it('returns character, paused, reducedMotion and frame from getState', () => {
    const body = lens.match(/getState:\(\)=>\(\{([\s\S]*?)\}\),setState/)?.[1] ?? '';
    for (const key of ['character', 'paused', 'reducedMotion', 'frame']) {
      expect(body, `getState() should return ${key}`).toMatch(new RegExp(`(^|,)${key}(:|,|$)`));
    }
  });
});

describe('vendored cinematic page contract', () => {
  const page = readFileSync(resolve(AVATARS, 'characters/cinematic-faces/index.js'), 'utf8');

  it('assigns window.cinematicPreview with setMode, setEmotion, setPaused and getState', () => {
    const api = page.slice(page.indexOf('window.cinematicPreview={'));
    for (const m of ['setMode(', 'setEmotion(', 'setPaused(', 'getState(']) expect(api).toContain(m);
  });

  it('returns character, playing and time from getState', () => {
    const body = page.match(/getState\(\)\{return\{([^}]*)\}/)?.[1] ?? '';
    for (const key of ['character', 'playing', 'time']) expect(body).toMatch(new RegExp(`(^|,)${key}(:|,|$)`));
  });

  it('takes the character from ?character=', () => {
    expect(page).toMatch(/new URLSearchParams\(location\.search\)\.get\('character'\)/);
  });
});

describe('vendored oracle page contract', () => {
  const page = readFileSync(resolve(AVATARS, 'characters/oracle/index.js'), 'utf8');

  it('assigns window.oraclePreview with setMode, setEmotion, setPaused and getState', () => {
    expect(page).toMatch(/window\.oraclePreview=\{setMode,setEmotion,setPaused,react,/);
    expect(page).toContain('getState:()=>({');
  });

  it('returns paused and time from getState', () => {
    const body = page.match(/getState:\(\)=>\(\{([^}]*)\}\)/)?.[1] ?? '';
    for (const key of ['paused', 'time']) expect(body).toMatch(new RegExp(`(^|,)${key}(:|,|$)`));
  });
});

describe('vendored files', () => {
  it('has every file the sync allowlist names under public/avatars', () => {
    const missing = ALLOWLIST.filter((f) => !existsSync(resolve(AVATARS, f)));
    expect(missing).toEqual([]);
  });
});
