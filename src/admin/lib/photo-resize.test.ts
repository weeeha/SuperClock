import { describe, expect, it } from 'vitest';
import { clockPhotoName } from './photo-resize';

describe('clockPhotoName', () => {
  it('makes a safe .jpg name from any file name', () => {
    expect(clockPhotoName('IMG 2041 (copy).HEIC')).toBe('img-2041-copy.jpg');
    expect(clockPhotoName('../../etc/passwd')).toBe('passwd.jpg');
    expect(clockPhotoName('...')).toBe('photo.jpg');
  });
});
