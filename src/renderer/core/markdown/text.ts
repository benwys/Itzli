/** Text helpers of the OFM core: word counting (SPEC §5.8) and heading slugs (SPEC §5.2.2, §5.2.10). */

const CJK = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}';
/** A word: letters/digits/marks with apostrophes or hyphens inside (`don't`, `well-known`). */
const WORD_RE = /[\p{L}\p{N}\p{M}]+(?:['’\-‐][\p{L}\p{N}\p{M}]+)*/gu;
const HAS_CJK_RE = new RegExp(`[${CJK}]`, 'u');
const CJK_G_RE = new RegExp(`[${CJK}]`, 'gu');
const RUN_RE = /[\p{L}\p{N}]+/gu;

/**
 * Counts words and characters like Obsidian's status bar: a word is a run of Unicode letters/digits
 * (with inner apostrophes and hyphens); every CJK character counts as a word; characters are all
 * UTF-16 units except line breaks.
 */
export function countWords(text: string): { words: number; characters: number } {
  let words = 0;
  for (const m of text.matchAll(WORD_RE)) {
    const w = m[0];
    if (!HAS_CJK_RE.test(w)) {
      words++;
      continue;
    }
    const cjk = w.match(CJK_G_RE)?.length ?? 0;
    const rest = w.replace(CJK_G_RE, ' ').match(RUN_RE)?.length ?? 0;
    words += cjk + rest;
  }
  let characters = text.length;
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) characters--;
  for (let i = text.indexOf('\r'); i !== -1; i = text.indexOf('\r', i + 1)) characters--;
  return { words, characters };
}

/**
 * GitHub-style slug: lower case, punctuation removed (letters, marks, digits, `_`, `-` and spaces kept),
 * every space becomes `-`. Duplicates get `-1`, `-2`, … (skipping suffixes taken by literal headings).
 * The slug is added to `used`. When `used` only grows, `nextSuffix` can cache where to resume for each base.
 */
export function headingSlug(text: string, used: Set<string>, nextSuffix?: Map<string, number>): string {
  const base =
    text
      .trim()
      .toLowerCase()
      .replace(/\s/g, ' ')
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
      .replace(/ /g, '-') || 'heading';
  let slug = base;
  if (used.has(slug)) {
    let suffix = nextSuffix?.get(base) ?? 1;
    do {
      slug = `${base}-${suffix++}`;
    } while (used.has(slug));
    nextSuffix?.set(base, suffix);
  }
  used.add(slug);
  return slug;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'));
}

export function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
