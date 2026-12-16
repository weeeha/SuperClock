import { describe, it, expect } from 'vitest';
import { voiceCapable } from './capability';

describe('voiceCapable', () => {
  it('is true only for a clock with both a speaker and a mic', () => {
    expect(voiceCapable('superclock-fast')).toBe(true);
    for (const id of ['superclock-small', 'superclock-square', 'superclock-slow', undefined, 'nope']) {
      expect(voiceCapable(id)).toBe(false);
    }
  });
});
