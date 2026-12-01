/**
 * OFM core (owner: W1). Markdown → sanitized top-level sections + metadata (SPEC §5.2, §5.4, §7.2, §7.3).
 * Pure and synchronous; the only DOM use is DOMPurify on `globalThis.window`.
 */
import type { MarkdownIt, Token } from 'markdown-it';
import { parseFrontmatter } from './frontmatter';
import { createMarkdown, type OfmEnv, type OfmTokenMeta } from './ofm';
import { sanitizeSections } from './sanitize';
import { countWords } from './text';
import type { HeadingLevel, RenderOptions, RenderResult, Section } from './types';

export type * from './types';
export { countWords, headingSlug } from './text';
export { calloutInfo, CALLOUT_NAMES } from './callouts';

let md: MarkdownIt | null = null;

interface Group {
  tokens: Token[];
  kind: string;
  className: string;
  level?: HeadingLevel;
  headingId?: string;
  blockId?: string;
  lineStart: number;
  lineEnd: number;
  rawHtml: boolean;
}

function describe(t: Token): Pick<Group, 'kind' | 'className' | 'level' | 'headingId'> {
  switch (t.type) {
    case 'paragraph_open':
      return { kind: 'p', className: 'el-p' };
    case 'heading_open': {
      const level = Number(t.tag.slice(1)) as HeadingLevel;
      return { kind: t.tag, className: `el-${t.tag}`, level, headingId: String(t.attrGet('id') ?? '') || undefined };
    }
    case 'bullet_list_open':
      return { kind: 'ul', className: 'el-ul' };
    case 'ordered_list_open':
      return { kind: 'ol', className: 'el-ol' };
    case 'blockquote_open':
      return { kind: 'blockquote', className: 'el-blockquote' };
    case 'callout_open':
      return { kind: 'callout', className: 'el-div' };
    case 'fence':
      return /^\s*mermaid(?:\s|$)/i.test(t.info)
        ? { kind: 'mermaid', className: 'el-pre' }
        : { kind: 'pre', className: 'el-pre' };
    case 'code_block':
      return { kind: 'pre', className: 'el-pre' };
    case 'table_open':
      return { kind: 'table', className: 'el-table' };
    case 'hr':
      return { kind: 'hr', className: 'el-hr' };
    case 'html_block':
      return { kind: 'html', className: 'el-div' };
    case 'math_block':
      return { kind: 'math', className: 'el-div' };
    default:
      return { kind: t.type.replace(/_open$/, ''), className: 'el-div' };
  }
}

function hasRawHtml(tokens: Token[]): boolean {
  return tokens.some((t) => t.type === 'html_block' || (t.children?.some((c) => c.type === 'html_inline') ?? false));
}

function splitSections(tokens: Token[], lines: string[]): { groups: Group[]; footnotes: Token[] } {
  const groups: Group[] = [];
  let i = 0;
  let prevEnd = 0;
  while (i < tokens.length) {
    const t = tokens[i]!;
    if (t.type === 'footnote_block_open') return { groups, footnotes: tokens.slice(i) };
    let j = i;
    if (t.nesting === 1) {
      j = i + 1;
      while (j < tokens.length && !(tokens[j]!.level === t.level && tokens[j]!.nesting === -1)) j++;
    }
    const slice = tokens.slice(i, j + 1);
    i = j + 1;
    const m = (t.meta ?? {}) as OfmTokenMeta;
    const lineStart = t.map?.[0] ?? prevEnd;
    let lineEnd = Math.max(lineStart, (t.map?.[1] ?? lineStart + 1) - 1);
    while (lineEnd > lineStart && !lines[lineEnd]?.trim()) lineEnd--;
    prevEnd = lineEnd + 1;
    if (m.onlyBlockId) {
      // `^id` on its own line names the previous block
      const prev = groups[groups.length - 1];
      const id = (t.meta as OfmTokenMeta).blockId;
      if (prev && id) prev.blockId = id;
      continue;
    }
    groups.push({ tokens: slice, ...describe(t), blockId: m.blockId, lineStart, lineEnd, rawHtml: hasRawHtml(slice) });
  }
  return { groups, footnotes: [] };
}

/** Renders a Markdown document (EOL already normalized to `\n`, BOM stripped) to sections + metadata. */
export function renderMarkdown(source: string, opts: RenderOptions): RenderResult {
  md ??= createMarkdown();
  md.set({ breaks: !opts.strictLineBreaks });
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  const frontmatter = parseFrontmatter(lines);
  // Blank the frontmatter instead of cutting it, so token maps are absolute source lines.
  const body = frontmatter
    ? '\n'.repeat(frontmatter.lineEnd + 1) + lines.slice(frontmatter.lineEnd + 1).join('\n')
    : text;

  const env: OfmEnv = {
    docDir: opts.docDir,
    loadRemoteImages: opts.loadRemoteImages,
    features: { math: false, mermaid: false, code: false, tasks: false, embeds: false },
    usedSlugs: new Set(),
    headings: [],
    footnoteLines: {},
  };
  const tokens = md.parse(body, env);
  const { groups, footnotes: fnTokens } = splitSections(tokens, lines);

  // footnotes: whole section + per-footnote content (without back-references) for popovers
  const fnHtml: string[] = [];
  const fnIds: string[] = [];
  if (fnTokens.length) {
    for (let i = 0; i < fnTokens.length; i++) {
      if (fnTokens[i]!.type !== 'footnote_open') continue;
      let j = i + 1;
      const inner: Token[] = [];
      for (; j < fnTokens.length && fnTokens[j]!.type !== 'footnote_close'; j++) {
        if (fnTokens[j]!.type !== 'footnote_anchor') inner.push(fnTokens[j]!);
      }
      fnIds.push(String((fnTokens[i]!.meta as { id: number }).id + 1));
      fnHtml.push(md.renderer.render(inner, md.options, env));
      i = j;
    }
  }

  const htmls = groups.map((g) => md!.renderer.render(g.tokens, md!.options, env));
  const isolated = groups.map((g) => g.rawHtml);
  if (fnTokens.length) {
    htmls.push(md.renderer.render(fnTokens, md.options, env), ...fnHtml);
    isolated.push(false, ...fnHtml.map(() => false));
  }
  const clean = sanitizeSections(htmls, isolated, {
    allowIframes: opts.allowIframes,
    loadRemoteImages: opts.loadRemoteImages,
    docDir: opts.docDir,
  });

  const sections: Section[] = [];
  const texts: string[] = [];
  groups.forEach((g, k) => {
    const s = clean[k]!;
    const html = s.html.trim();
    if (!html || (g.kind === 'p' && /^<p[^>]*>\s*<\/p>$/.test(html))) return;
    const section: Section = { kind: g.kind, className: g.className, lineStart: g.lineStart, lineEnd: g.lineEnd, html };
    if (g.level) section.level = g.level;
    if (g.headingId) section.headingId = g.headingId;
    if (g.blockId) section.blockId = g.blockId;
    sections.push(section);
    texts.push(s.text);
  });

  const footnotes: Record<string, string> = {};
  let footnotesHtml: string | null = null;
  if (fnTokens.length) {
    footnotesHtml = clean[groups.length]!.html.trim();
    fnIds.forEach((id, k) => {
      const c = clean[groups.length + 1 + k]!;
      footnotes[id] = c.html.trim();
      texts.push(c.text);
    });
  }

  return {
    frontmatter,
    sections,
    footnotesHtml,
    footnotes,
    headings: env.headings,
    stats: countWords(texts.join('\n')),
    features: env.features,
  };
}
