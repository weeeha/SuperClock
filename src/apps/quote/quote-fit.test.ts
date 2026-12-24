import { describe, expect, it } from 'vitest';
import { quoteFontVmin } from './quote-fit';
import { quotes } from './quotes';

describe('quoteFontVmin', () => {
  it('caps short lines and never goes below 44 px on the 1080 px panel', () => {
    expect(quoteFontVmin(10)).toBe(8.4);
    expect(quoteFontVmin(10_000)).toBe(4.1);
  });
  it('shrinks as the quote grows, and every bundled quote sits in range', () => {
    expect(quoteFontVmin(140)).toBeLessThan(quoteFontVmin(60));
    for (const q of quotes) {
      const s = quoteFontVmin(q.text.length);
      expect(s).toBeGreaterThanOrEqual(4.1);
      expect(s).toBeLessThanOrEqual(8.4);
    }
  });
});
