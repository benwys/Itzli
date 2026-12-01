/**
 * PHASE-0 STUB (owner: W1 / claude-a). Renders the raw document as one <pre> so the app runs end to end.
 * Replace with the full OFM pipeline (SPEC §5.2, §7.2, §7.3). Keep the exported signatures.
 */
import type { RenderOptions, RenderResult } from './types';

export type * from './types';

const escape = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function countWords(text: string): { words: number; characters: number } {
  const words = text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
  return { words, characters: text.replace(/\n/g, '').length };
}

export function headingSlug(text: string, used: Set<string>): string {
  const base =
    text
      .toLowerCase()
      .trim()
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .replace(/\s+/g, '-') || 'heading';
  let slug = base;
  for (let i = 1; used.has(slug); i++) slug = `${base}-${i}`;
  used.add(slug);
  return slug;
}

export function renderMarkdown(source: string, _opts: RenderOptions): RenderResult {
  const lines = source.split('\n').length;
  return {
    frontmatter: null,
    sections: [{ kind: 'pre', className: 'el-pre', lineStart: 0, lineEnd: lines - 1, html: `<pre><code>${escape(source)}</code></pre>` }],
    footnotesHtml: null,
    footnotes: {},
    headings: [],
    stats: countWords(source),
    features: { math: false, mermaid: false, code: false, tasks: false, embeds: false },
  };
}
