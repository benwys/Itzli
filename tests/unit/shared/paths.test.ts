import { describe, expect, it } from 'vitest';
import { assetPathFromUrl, assetUrl, mediaKind, normalizePath, resolveDocPath, stem } from '../../../src/shared/paths';

describe('paths', () => {
  it('normalizes', () => {
    expect(normalizePath('/a/./b/../c//d')).toBe('/a/c/d');
    expect(normalizePath('../x')).toBe('../x');
  });
  it('resolves document-relative targets', () => {
    expect(resolveDocPath('/docs', 'img/a%20b.png')).toBe('/docs/img/a b.png');
    expect(resolveDocPath('/docs', '../x.png')).toBe('/x.png');
    expect(resolveDocPath('/docs', '/abs/y.png')).toBe('/abs/y.png');
    expect(resolveDocPath('/docs', 'file:///tmp/z.png')).toBe('/tmp/z.png');
    expect(resolveDocPath('/docs', 'https://x.org/a.png')).toBeNull();
    expect(resolveDocPath('/docs', '#heading')).toBeNull();
  });
  it('round-trips asset urls', () => {
    const url = assetUrl('/home/u/a b#1.png');
    expect(assetPathFromUrl(url)).toBe('/home/u/a b#1.png');
    expect(assetPathFromUrl('https://x')).toBeNull();
  });
  it('classifies media', () => {
    expect(mediaKind('a.PNG')).toBe('image');
    expect(mediaKind('a.mp3')).toBe('audio');
    expect(mediaKind('a.webm')).toBe('video');
    expect(mediaKind('a.md')).toBeNull();
    expect(stem('/x/notes.v2.md')).toBe('notes.v2');
  });
});
