import { describe, expect, it } from 'vitest';
import { flameUniforms } from './shader-params';

describe('flameUniforms', () => {
  it('a roaring fire climbs faster and stands taller than a calm one', () => {
    const calm = flameUniforms('calm', 'classic');
    const roaring = flameUniforms('roaring', 'classic');
    expect(roaring.speed).toBeGreaterThan(calm.speed);
    expect(roaring.height).toBeGreaterThan(calm.height);
  });
  it('hue tints the ramp: classic is warm, blue is blue', () => {
    const classic = flameUniforms('medium', 'classic');
    const blue = flameUniforms('medium', 'blue');
    expect(classic.core[0]).toBeGreaterThan(classic.core[2]);
    expect(blue.mid[2]).toBeGreaterThan(blue.mid[0]);
    for (const c of [...classic.core, ...classic.mid, ...classic.tail]) {
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(1);
    }
  });
});
