/**
 * Reading-view text indexing and CSS Custom Highlight API renderer (SPEC §5.7).
 * Owner: W6 / agy-c.
 */

export interface TextSegment {
  node: Text;
  start: number;
  end: number;
}

export interface ReadingTextIndex {
  text: string;
  segments: TextSegment[];
}

export interface ReadingMatch {
  start: number;
  end: number;
}

export interface ReadingIndexOptions {
  includeInlineTitle: boolean;
  includeProperties: boolean;
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'BUTTON', 'MJX-ASSISTIVE-MML']);

const SKIP_CLASSES = [
  'collapse-indicator',
  'collapse-icon',
  'callout-fold',
  'callout-icon',
  'copy-code-button',
  'metadata-properties-heading',
  'metadata-property-icon',
  'list-bullet',
  'frontmatter-source',
];

const BLOCK_TAGS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DD',
  'DETAILS',
  'DIV',
  'DL',
  'DT',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'SUMMARY',
  'TABLE',
  'TBODY',
  'TD',
  'TFOOT',
  'TH',
  'THEAD',
  'TR',
  'UL',
]);

const HIGHLIGHT_ALL = 'search-match';
const HIGHLIGHT_CURRENT = 'search-match-current';
const MAX_HIGHLIGHT_RANGES = 2000;

interface HighlightRegistryLike {
  set(name: string, highlight: unknown): void;
  delete(name: string): boolean;
}

type HighlightCtorLike = new (...ranges: AbstractRange[]) => unknown;

function getCssHighlightApi(): { registry: HighlightRegistryLike; HighlightCtor: HighlightCtorLike } | null {
  const cssObj = typeof CSS !== 'undefined' ? (CSS as unknown as { highlights?: HighlightRegistryLike }) : undefined;
  const HighlightCtor = (globalThis as unknown as { Highlight?: HighlightCtorLike }).Highlight;
  if (!cssObj?.highlights || !HighlightCtor) return null;
  return { registry: cssObj.highlights, HighlightCtor };
}

function shouldSkipElement(element: Element, opts: ReadingIndexOptions): boolean {
  if (SKIP_TAGS.has(element.tagName.toUpperCase())) return true;
  for (const cls of SKIP_CLASSES) {
    if (element.classList.contains(cls)) return true;
  }
  if (!opts.includeInlineTitle && element.classList.contains('inline-title')) return true;
  if (!opts.includeProperties && element.classList.contains('metadata-container')) return true;
  if (
    element.hasAttribute('hidden') &&
    !element.classList.contains('fold-hidden') &&
    !element.closest('.is-collapsed')
  ) {
    return true;
  }
  return false;
}

/**
 * Builds a flat text index across the reading view DOM, including folded sections/lists/callouts,
 * skipping UI chrome (fold indicators, copy buttons, icons, assistive math, hidden settings panels).
 */
export function buildReadingTextIndex(root: HTMLElement, opts: ReadingIndexOptions): ReadingTextIndex {
  const parts: string[] = [];
  const segments: TextSegment[] = [];
  let offset = 0;
  let needsBreak = false;

  const pushBreak = (): void => {
    if (offset > 0 && !needsBreak) {
      needsBreak = true;
    }
  };

  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const value = node.nodeValue ?? '';
      if (!value) return;
      if (needsBreak) {
        parts.push('\n');
        offset += 1;
        needsBreak = false;
      }
      const start = offset;
      parts.push(value);
      offset += value.length;
      segments.push({ node: node as Text, start, end: offset });
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    if (element !== root && shouldSkipElement(element, opts)) return;

    const tag = element.tagName.toUpperCase();
    if (tag === 'BR') {
      pushBreak();
      return;
    }

    const isBlock = element !== root && BLOCK_TAGS.has(tag);
    if (isBlock) pushBreak();

    for (let child = element.firstChild; child; child = child.nextSibling) {
      walk(child);
    }

    if (isBlock) pushBreak();
  };

  walk(root);

  return {
    text: parts.join(''),
    segments,
  };
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildCaseInsensitiveRegex(query: string): RegExp {
  const pattern = escapeRegExp(query);
  try {
    return new RegExp(pattern, 'giu');
  } catch {
    return new RegExp(pattern, 'gi');
  }
}

export function findReadingMatches(index: ReadingTextIndex, query: string, caseSensitive: boolean): ReadingMatch[] {
  if (!query || index.text.length === 0) return [];

  const matches: ReadingMatch[] = [];
  const { text } = index;
  if (caseSensitive) {
    const qLen = query.length;
    let pos = 0;
    while (pos <= text.length - qLen) {
      const found = text.indexOf(query, pos);
      if (found === -1) break;
      matches.push({ start: found, end: found + qLen });
      pos = found + qLen;
    }
    return matches;
  }

  const re = buildCaseInsensitiveRegex(query);
  for (const m of text.matchAll(re)) {
    const matchText = m[0];
    if (!matchText || m.index === undefined) continue;
    matches.push({ start: m.index, end: m.index + matchText.length });
  }
  return matches;
}

function locateStart(segments: readonly TextSegment[], offset: number): { node: Text; offset: number } | null {
  let lo = 0;
  let hi = segments.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const seg = segments[mid];
    if (offset < seg.start) hi = mid - 1;
    else if (offset >= seg.end) lo = mid + 1;
    else return { node: seg.node, offset: offset - seg.start };
  }
  // If offset landed on a synthetic '\n' separator, snap forward to the next text segment.
  if (lo < segments.length) {
    return { node: segments[lo].node, offset: 0 };
  }
  return null;
}

function locateEnd(segments: readonly TextSegment[], offset: number): { node: Text; offset: number } | null {
  let lo = 0;
  let hi = segments.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const seg = segments[mid];
    if (offset <= seg.start) hi = mid - 1;
    else if (offset > seg.end) lo = mid + 1;
    else return { node: seg.node, offset: offset - seg.start };
  }
  // If offset landed on a synthetic '\n' separator, snap backward to the end of the previous text segment.
  if (hi >= 0) {
    const prev = segments[hi];
    return { node: prev.node, offset: prev.end - prev.start };
  }
  return null;
}

export function createMatchRange(index: ReadingTextIndex, match: ReadingMatch): Range | null {
  if (index.segments.length === 0) return null;
  const startPos = locateStart(index.segments, match.start);
  const endPos = locateEnd(index.segments, match.end);
  if (!startPos || !endPos) return null;
  if (!startPos.node.isConnected || !endPos.node.isConnected) return null;
  const range = document.createRange();
  range.setStart(startPos.node, startPos.offset);
  range.setEnd(endPos.node, endPos.offset);
  return range;
}

export function clearReadingHighlights(): void {
  const api = getCssHighlightApi();
  if (!api) return;
  api.registry.delete(HIGHLIGHT_ALL);
  api.registry.delete(HIGHLIGHT_CURRENT);
}

export function applyReadingHighlights(
  index: ReadingTextIndex,
  matches: readonly ReadingMatch[],
  currentIndex: number,
): Range | null {
  const api = getCssHighlightApi();
  const currentMatch = currentIndex >= 0 && currentIndex < matches.length ? matches[currentIndex] : null;
  const currentRange = currentMatch ? createMatchRange(index, currentMatch) : null;

  if (!api) return currentRange;

  if (matches.length === 0) {
    api.registry.delete(HIGHLIGHT_ALL);
    api.registry.delete(HIGHLIGHT_CURRENT);
    return null;
  }

  let winStart = 0;
  let winEnd = matches.length;
  if (matches.length > MAX_HIGHLIGHT_RANGES) {
    const anchor = currentIndex >= 0 ? currentIndex : 0;
    winStart = Math.max(0, anchor - Math.floor(MAX_HIGHLIGHT_RANGES / 2));
    winEnd = Math.min(matches.length, winStart + MAX_HIGHLIGHT_RANGES);
    if (winEnd - winStart < MAX_HIGHLIGHT_RANGES) {
      winStart = Math.max(0, winEnd - MAX_HIGHLIGHT_RANGES);
    }
  }

  const otherRanges: Range[] = [];
  for (let i = winStart; i < winEnd; i++) {
    if (i === currentIndex) continue;
    const range = createMatchRange(index, matches[i]);
    if (range) otherRanges.push(range);
  }

  if (otherRanges.length > 0) {
    api.registry.set(HIGHLIGHT_ALL, new api.HighlightCtor(...otherRanges));
  } else {
    api.registry.delete(HIGHLIGHT_ALL);
  }

  if (currentRange) {
    api.registry.set(HIGHLIGHT_CURRENT, new api.HighlightCtor(currentRange));
  } else {
    api.registry.delete(HIGHLIGHT_CURRENT);
  }

  return currentRange;
}
