/** Shrink a photo in the admin's browser before it goes to a clock (PHO-3):
 *  the short side to at most 1080 px, re-encoded as JPEG. The Pi then only
 *  writes bytes. Returns base64 without the data: prefix. */
export async function resizeForClock(file: Blob, maxShort = 1080, quality = 0.86): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxShort / Math.min(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

/** A safe single-file name for photos/: the original base name, lowercased,
 *  reduced to letters, digits and hyphens, always .jpg (we re-encode). */
export function clockPhotoName(original: string): string {
  const file = original.split(/[\\/]/).pop() ?? '';
  const base = file.replace(/\.[^.]*$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${(base || 'photo').slice(0, 80)}.jpg`;
}
