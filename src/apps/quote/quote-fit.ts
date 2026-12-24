/** Fit the quote to the circle's inscribed text box (QUO-1): the font size
 *  that lets `len` characters of the serif fill about 64 x 46 vmin, capped
 *  for short lines and floored at 44 px on the 1080 px panel (4.1 vmin). */
export function quoteFontVmin(len: number): number {
  const fit = Math.sqrt(4000 / Math.max(len, 1));
  return Math.round(Math.min(8.4, Math.max(4.1, fit)) * 10) / 10;
}
