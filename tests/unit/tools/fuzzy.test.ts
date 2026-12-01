import { describe, expect, it } from 'vitest';
import { fuzzyMatch } from '../../../src/renderer/ui/palette/fuzzy';

function highlightPreview(text: string, ranges: [number, number][]): string {
  let out = '';
  let last = 0;
  for (const [start, end] of ranges) {
    out += text.slice(last, start);
    out += `[${text.slice(start, end)}]`;
    last = end;
  }
  out += text.slice(last);
  return out;
}

describe('fuzzyMatch', () => {
  it('matches empty or whitespace query with zero score and empty ranges', () => {
    expect(fuzzyMatch('', 'Toggle view')).toEqual({ score: 0, matches: [] });
    expect(fuzzyMatch('   ', 'Toggle view')).toEqual({ score: 0, matches: [] });
  });

  it('returns null when characters do not match', () => {
    expect(fuzzyMatch('xyz', 'Open file')).toBeNull();
    expect(fuzzyMatch('longer than target', 'short')).toBeNull();
  });

  it('matches Polish diacritics including ł/Ł both with and without diacritics', () => {
    const title = 'Przełącz widok czytania / źródła';
    const plain = fuzzyMatch('przelacz widok', title);
    expect(plain).not.toBeNull();
    expect(highlightPreview(title, plain!.matches)).toBe('[Przełącz widok] czytania / źródła');

    const accented = fuzzyMatch('Przełącz widok', title);
    expect(accented).not.toBeNull();
    expect(highlightPreview(title, accented!.matches)).toBe('[Przełącz widok] czytania / źródła');
    expect(accented!.score).toBeGreaterThanOrEqual(plain!.score);

    const zwin = fuzzyMatch('zwin', 'Zwiń wszystko');
    expect(zwin).not.toBeNull();
    expect(highlightPreview('Zwiń wszystko', zwin!.matches)).toBe('[Zwiń] wszystko');
  });

  it('prefers contiguous word-boundary matches over scattered letters', () => {
    const target = 'Toggle reading / source view';
    const m = fuzzyMatch('view', target);
    expect(m).not.toBeNull();
    expect(highlightPreview(target, m!.matches)).toBe('Toggle reading / source [view]');

    const exactPrefix = fuzzyMatch('open', 'Open file…')!;
    const midWord = fuzzyMatch('open', 'Reopen recent file')!;
    expect(exactPrefix.score).toBeGreaterThan(midWord.score);
  });

  it('supports out-of-order multi-word queries while scoring in-order higher', () => {
    const title = 'Export to PDF…';
    const inOrder = fuzzyMatch('export pdf', title);
    const reversed = fuzzyMatch('pdf export', title);
    expect(inOrder).not.toBeNull();
    expect(reversed).not.toBeNull();
    expect(inOrder!.score).toBeGreaterThan(reversed!.score);
    expect(highlightPreview(title, reversed!.matches)).toBe('[Export] to [PDF]…');
  });

  it('handles CamelCase boundaries cleanly', () => {
    const m = fuzzyMatch('rc', 'readConfig');
    expect(m).not.toBeNull();
    expect(highlightPreview('readConfig', m!.matches)).toBe('[r]ead[C]onfig');
  });
});
