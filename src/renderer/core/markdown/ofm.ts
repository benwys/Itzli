/**
 * markdown-it configured for Obsidian Flavored Markdown (SPEC §5.2): comments, highlights, wikilinks and
 * embeds, tags, math, callouts, tasks, block ids, link classification, Obsidian-style HTML blocks, footnotes.
 */
import MarkdownIt from 'markdown-it';
import type { MarkdownIt as Md, StateBlock, StateCore, StateInline, Token } from 'markdown-it';
import footnotePlugin from 'markdown-it-footnote';
import { assetUrl, basename, mediaKind, resolveDocPath } from '../../../shared/paths';
import { calloutInfo, defaultCalloutTitle } from './callouts';
import { escapeHtml, headingSlug, safeDecode } from './text';
import type { HeadingInfo, HeadingLevel } from './types';

export interface OfmFeatures {
  math: boolean;
  mermaid: boolean;
  code: boolean;
  tasks: boolean;
  embeds: boolean;
}

interface FootnoteEntry {
  label?: string;
  count?: number;
  tokens?: Token[];
  line?: number;
}

export type OfmEnv = {
  docDir: string;
  loadRemoteImages: boolean;
  features: OfmFeatures;
  usedSlugs: Set<string>;
  nextSlugSuffix: Map<string, number>;
  headings: HeadingInfo[];
  footnoteLines: Map<string, number>;
  footnotes?: { refs?: Record<string, number>; list?: FootnoteEntry[] };
};

interface TaskMeta {
  task?: string;
  blockId?: string;
  onlyBlockId?: boolean;
  hasTask?: boolean;
  hasPlain?: boolean;
}
type CalloutMeta = {
  type: string;
  fold: '' | '+' | '-';
  metadata: string | null;
};

const meta = <T>(t: Token): T => {
  if (!t.meta) t.meta = {};
  return t.meta as T;
};

const HIGHLIGHT_COLORS: Record<string, string> = {
  '🔴': 'red',
  '🟠': 'orange',
  '🟡': 'yellow',
  '🟢': 'green',
  '🔵': 'blue',
  '🟣': 'purple',
};
const CALLOUT_RE = /^\[!([^\]|\s]+)(?:\|([^\]]*))?\]([+-]?)(?:\s+(.*))?$/;
const TASK_RE = /^\[([^\]\n])\](?=\s|$)\s*/u;
const BLOCK_ID_RE = /(?:^|\s)\^([A-Za-z0-9-]+)\s*$/;
// eslint-disable-next-line no-misleading-character-class -- ZWJ/VS16/skin tones are valid inside emoji tags
const TAG_RE = /[\p{L}\p{N}\p{M}_\-/\p{Extended_Pictographic}‍️\u{1F3FB}-\u{1F3FF}]+/uy;
const TAG_PREV_RE = /[\s\p{P}\p{S}]/u;
const SIZE_RE = /^(\d+)(?:x(\d+))?$/;
const HTML_BLOCK_TAGS = new Set(
  (
    'address article aside blockquote center details dialog dir div dl fieldset figcaption figure footer header ' +
    'hgroup main menu nav ol p section table ul iframe video audio picture'
  ).split(' '),
);

const isWs = (c: number): boolean => c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d;

/* ------------------------------------------------------------------ block rules */

/** `%%` at a line start opens a block comment that runs to the next `%%` (blank lines included). */
function commentBlock(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  if (state.sCount[startLine]! - state.blkIndent >= 4) return false;
  const src = state.src;
  const pos = state.bMarks[startLine]! + state.tShift[startLine]!;
  if (src.charCodeAt(pos) !== 0x25 || src.charCodeAt(pos + 1) !== 0x25) return false;
  let closeLine = -1;
  let closeEnd = -1;
  for (let line = startLine; line < endLine; line++) {
    const from = line === startLine ? pos + 2 : state.bMarks[line]! + state.tShift[line]!;
    const idx = src.indexOf('%%', from);
    if (idx !== -1 && idx + 2 <= state.eMarks[line]!) {
      closeLine = line;
      closeEnd = idx + 2;
      break;
    }
  }
  if (closeLine === startLine) return false; // one-line `%%…%%` is an inline comment
  if (silent) return true;
  if (closeLine === -1) {
    state.line = endLine; // unclosed: hides the rest
    return true;
  }
  const max = state.eMarks[closeLine]!;
  let p = closeEnd;
  while (p < max && (src.charCodeAt(p) === 0x20 || src.charCodeAt(p) === 0x09)) p++;
  if (p >= max) {
    state.line = closeLine + 1;
  } else {
    // text after the closing `%%` renders normally: restart the line right after the marker
    state.bMarks[closeLine] = closeEnd;
    state.tShift[closeLine] = p - closeEnd;
    state.sCount[closeLine] = state.blkIndent;
    state.line = closeLine;
  }
  return true;
}

/** `$$ … $$` display math (multi-line). */
function mathBlock(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  if (state.sCount[startLine]! - state.blkIndent >= 4) return false;
  const src = state.src;
  const pos = state.bMarks[startLine]! + state.tShift[startLine]!;
  const max = state.eMarks[startLine]!;
  if (src.charCodeAt(pos) !== 0x24 || src.charCodeAt(pos + 1) !== 0x24) return false;
  const first = src.slice(pos + 2, max);
  let content: string;
  let last = startLine;
  const same = first.indexOf('$$');
  if (same !== -1) {
    if (first.slice(same + 2).trim() !== '') return false;
    content = first.slice(0, same);
  } else {
    const parts = [first];
    let found = false;
    for (let line = startLine + 1; line < endLine; line++) {
      if (state.sCount[line]! < state.blkIndent && !state.isEmpty(line)) break;
      const text = state.getLines(line, line + 1, state.blkIndent, false);
      const idx = text.indexOf('$$');
      if (idx !== -1) {
        parts.push(text.slice(0, idx));
        last = line;
        found = true;
        break;
      }
      parts.push(text);
    }
    if (!found) return false;
    content = parts.join('\n');
  }
  if (silent) return true;
  const token = state.push('math_block', 'div', 0);
  token.block = true;
  token.content = content.trim();
  token.markup = '$$';
  token.map = [startLine, last + 1];
  state.line = last + 1;
  return true;
}

/** Obsidian keeps a block-level HTML element together up to its matching end tag, blank lines included. */
function htmlBlock(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  if (state.sCount[startLine]! - state.blkIndent >= 4) return false;
  const src = state.src;
  const pos = state.bMarks[startLine]! + state.tShift[startLine]!;
  const m = /^<([a-zA-Z][a-zA-Z0-9-]*)(?=[\s/>]|$)/.exec(src.slice(pos, state.eMarks[startLine]!));
  if (!m?.[1] || !HTML_BLOCK_TAGS.has(m[1].toLowerCase())) return false;
  const name = m[1].toLowerCase();
  const limit = Math.min(state.eMarks[endLine - 1] ?? src.length, pos + 200_000);
  const re = new RegExp(`<(/?)${name}(?=[\\s/>])[^>]*?(/?)>`, 'gi');
  re.lastIndex = pos;
  let depth = 0;
  let closeIdx = -1;
  for (let mm = re.exec(src); mm && mm.index < limit; mm = re.exec(src)) {
    if (mm[1]) depth--;
    else if (!mm[2]) depth++;
    if (depth <= 0) {
      closeIdx = mm.index + mm[0].length;
      break;
    }
  }
  if (closeIdx < 0) return false;
  let last = startLine;
  while (last < endLine - 1 && state.eMarks[last]! < closeIdx) last++;
  if (last === startLine) return false; // the CommonMark rule handles one-liners the same way
  if (silent) return true;
  const token = state.push('html_block', '', 0);
  token.map = [startLine, last + 1];
  token.content = state.getLines(startLine, last + 1, state.blkIndent, true);
  state.line = last + 1;
  return true;
}

/** `[^label]: text` definitions; continuation blocks indented by ≥ 2 spaces (SPEC §5.2.12). */
function footnoteDef(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  if (state.sCount[startLine]! - state.blkIndent >= 4) return false;
  const start = state.bMarks[startLine]! + state.tShift[startLine]!;
  const m = /^\[\^([^\]\s]+)\]:/.exec(state.src.slice(start, state.eMarks[startLine]!));
  if (!m?.[1]) return false;
  if (silent) return true;
  const label = m[1];
  const env = state.env as unknown as OfmEnv;
  env.footnotes ??= {};
  env.footnotes.refs ??= {};
  if (env.footnotes.refs[`:${label}`] === undefined) env.footnotes.refs[`:${label}`] = -1;
  if (!env.footnoteLines.has(label)) env.footnoteLines.set(label, startLine);

  const open = new state.Token('footnote_reference_open', '', 1);
  open.meta = { label };
  open.level = state.level++;
  state.tokens.push(open);

  const oldB = state.bMarks[startLine]!;
  const oldT = state.tShift[startLine]!;
  const oldS = state.sCount[startLine]!;
  const oldParent = state.parentType;
  const afterColon = start + m[0].length;
  let p = afterColon;
  let cols = 0;
  while (p < state.eMarks[startLine]! && (state.src.charCodeAt(p) === 0x20 || state.src.charCodeAt(p) === 0x09)) {
    cols += state.src.charCodeAt(p) === 0x09 ? 4 - (cols % 4) : 1;
    p++;
  }
  state.bMarks[startLine] = afterColon;
  state.tShift[startLine] = p - afterColon;
  state.blkIndent += 2;
  state.sCount[startLine] = state.blkIndent + cols;
  state.parentType = 'footnote' as typeof state.parentType;
  state.md.block.tokenize(state, startLine, endLine);
  state.parentType = oldParent;
  state.blkIndent -= 2;
  state.bMarks[startLine] = oldB;
  state.tShift[startLine] = oldT;
  state.sCount[startLine] = oldS;
  open.map = [startLine, state.line];

  const close = new state.Token('footnote_reference_close', '', -1);
  close.level = --state.level;
  state.tokens.push(close);
  return true;
}

/* ------------------------------------------------------------------ inline rules */

function commentInline(state: StateInline, silent: boolean): boolean {
  const pos = state.pos;
  if (state.src.charCodeAt(pos) !== 0x25 || state.src.charCodeAt(pos + 1) !== 0x25) return false;
  const end = state.src.indexOf('%%', pos + 2);
  if (end === -1 || end + 2 > state.posMax) return false;
  if (!silent) state.push('ofm_comment', '', 0);
  state.pos = end + 2;
  return true;
}

function highlightTokenize(state: StateInline, silent: boolean): boolean {
  if (silent || state.src.charCodeAt(state.pos) !== 0x3d) return false;
  const scanned = state.scanDelims(state.pos, true);
  let len = scanned.length;
  if (len < 2) return false;
  if (len % 2) {
    state.push('text', '', 0).content = '=';
    len--;
  }
  for (let i = 0; i < len; i += 2) {
    state.push('text', '', 0).content = '==';
    state.delimiters.push({
      marker: 0x3d,
      length: 0,
      token: state.tokens.length - 1,
      end: -1,
      open: scanned.can_open,
      close: scanned.can_close,
    });
  }
  state.pos += scanned.length;
  return true;
}

function highlightPost(state: StateInline, delimiters: StateInline['delimiters']): void {
  for (const d of delimiters) {
    if (d.marker !== 0x3d || d.end === -1) continue;
    const endDelim = delimiters[d.end];
    const open = state.tokens[d.token];
    const close = endDelim ? state.tokens[endDelim.token] : undefined;
    if (!open || !close) continue;
    Object.assign(open, { type: 'mark_open', tag: 'mark', nesting: 1, markup: '==', content: '' });
    Object.assign(close, { type: 'mark_close', tag: 'mark', nesting: -1, markup: '==', content: '' });
    const next = state.tokens[d.token + 1];
    if (next?.type === 'text') {
      const emoji = [...next.content][0] ?? '';
      const color = HIGHLIGHT_COLORS[emoji];
      if (color) {
        next.content = next.content.slice(emoji.length).replace(/^️/, '');
        open.attrSet('class', `highlight-${color}`);
      }
    }
  }
}

function highlightPostProcess(state: StateInline): boolean {
  highlightPost(state, state.delimiters);
  for (const m of state.tokens_meta) {
    const delims = (m as { delimiters?: StateInline['delimiters'] } | null)?.delimiters;
    if (delims) highlightPost(state, delims);
  }
  return false;
}

/** `[[target|alias]]` and `![[target|size]]`. */
function wikilink(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  let start = state.pos;
  const embed = src.charCodeAt(start) === 0x21;
  if (embed) start++;
  if (src.charCodeAt(start) !== 0x5b || src.charCodeAt(start + 1) !== 0x5b) return false;
  const close = src.indexOf(']]', start + 2);
  if (close === -1 || close + 2 > state.posMax) return false;
  const inner = src.slice(start + 2, close);
  if (!inner.trim() || inner.includes('\n') || inner.includes('[')) return false;
  if (!silent) {
    const s = inner.replace(/\\\|/g, '|');
    const bar = s.indexOf('|');
    const token = state.push(embed ? 'ofm_embed' : 'ofm_wikilink', '', 0);
    token.content = (bar === -1 ? s : s.slice(0, bar)).trim();
    token.info = bar === -1 ? '' : s.slice(bar + 1).trim();
    token.meta = { hasAlias: bar !== -1 };
  }
  state.pos = close + 2;
  return true;
}

function tag(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  const pos = state.pos;
  if (src.charCodeAt(pos) !== 0x23) return false;
  if (pos > 0) {
    const prev = src[pos - 1] ?? '';
    if (!TAG_PREV_RE.test(prev) || prev === '#') return false;
    let ws = pos - 1;
    while (ws >= 0 && ws > pos - 300 && !isWs(src.charCodeAt(ws))) ws--;
    const word = src.slice(ws + 1, pos);
    if (word.includes('://') || /^[(<]?www\./i.test(word) || word.includes('@')) return false;
  }
  TAG_RE.lastIndex = pos + 1;
  const m = TAG_RE.exec(src);
  if (!m) return false;
  const name = m[0].slice(0, Math.max(0, state.posMax - pos - 1));
  if (!name || /^\d+$/.test(name) || !/[^\d]/u.test(name)) return false;
  if (!silent) state.push('ofm_tag', '', 0).content = name;
  state.pos = pos + 1 + name.length;
  return true;
}

function mathInline(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  const pos = state.pos;
  if (src.charCodeAt(pos) !== 0x24) return false;
  const max = state.posMax;
  if (src.charCodeAt(pos + 1) === 0x24) {
    let end = src.indexOf('$$', pos + 2);
    while (end !== -1 && src.charCodeAt(end - 1) === 0x5c) end = src.indexOf('$$', end + 1);
    if (end === -1 || end + 2 > max || !src.slice(pos + 2, end).trim()) return false;
    if (!silent) {
      const t = state.push('math_inline_block', 'span', 0);
      t.content = src.slice(pos + 2, end).trim();
      t.markup = '$$';
    }
    state.pos = end + 2;
    return true;
  }
  if (pos + 1 >= max || isWs(src.charCodeAt(pos + 1))) return false;
  for (let i = src.indexOf('$', pos + 1); i !== -1 && i < max; i = src.indexOf('$', i + 1)) {
    if (src.charCodeAt(i - 1) === 0x5c) continue;
    const after = src.charCodeAt(i + 1);
    // the first unescaped `$` must close the formula, so prices like `$5 and $10` never pair up
    if (isWs(src.charCodeAt(i - 1)) || (after >= 0x30 && after <= 0x39)) return false;
    if (!silent) {
      const t = state.push('math_inline', 'span', 0);
      t.content = src.slice(pos + 1, i);
      t.markup = '$';
    }
    state.pos = i + 1;
    return true;
  }
  return false;
}

/* ------------------------------------------------------------------ core rules */

/** Block-level pass (before inline parsing): callouts and task items. */
function blockPass(state: StateCore): void {
  const env = state.env as unknown as OfmEnv;
  const src = state.tokens;
  const out: Token[] = [];
  const quoteStack: ('plain' | 'callout' | 'callout-content')[] = [];
  const listStack: Token[] = [];
  for (let i = 0; i < src.length; i++) {
    const t = src[i]!;
    if (t.type === 'blockquote_open') {
      const p = src[i + 1];
      const inl = src[i + 2];
      const firstLine = inl?.type === 'inline' ? inl.content.split('\n', 1)[0]! : '';
      const m = p?.type === 'paragraph_open' ? CALLOUT_RE.exec(firstLine.trim()) : null;
      if (!m || !inl || !p) {
        quoteStack.push('plain');
        out.push(t);
        continue;
      }
      const rawType = m[1]!;
      const cm: CalloutMeta = {
        type: rawType.toLowerCase(),
        fold: (m[3] ?? '') as CalloutMeta['fold'],
        metadata: m[2] ?? null,
      };
      Object.assign(t, { type: 'callout_open', tag: 'div', meta: cm });
      out.push(t);
      const lvl = t.level + 1;
      const line = p.map?.[0] ?? 0;
      const titleOpen = new state.Token('callout_title_open', 'div', 1);
      titleOpen.meta = cm;
      titleOpen.level = lvl;
      const title = new state.Token('inline', '', 0);
      title.content = (m[4] ?? '').trim() || defaultCalloutTitle(rawType);
      title.map = [line, line + 1];
      title.children = [];
      title.level = lvl + 1;
      const titleClose = new state.Token('callout_title_close', 'div', -1);
      titleClose.meta = cm;
      titleClose.level = lvl;
      out.push(titleOpen, title, titleClose);
      const rest = inl.content.includes('\n') ? inl.content.slice(inl.content.indexOf('\n') + 1) : '';
      const hasMore = rest.trim() !== '' || src[i + 4]?.type !== 'blockquote_close';
      if (hasMore) {
        const co = new state.Token('callout_content_open', 'div', 1);
        co.level = lvl;
        out.push(co);
        if (rest.trim() !== '') {
          inl.content = rest;
          if (inl.map) inl.map = [inl.map[0] + 1, inl.map[1]];
          if (p.map) p.map = [p.map[0] + 1, p.map[1]];
          out.push(p, inl, src[i + 3]!);
        }
      }
      quoteStack.push(hasMore ? 'callout-content' : 'callout');
      i += 3;
      continue;
    }
    if (t.type === 'blockquote_close') {
      const kind = quoteStack.pop();
      if (kind === 'callout-content') {
        const cc = new state.Token('callout_content_close', 'div', -1);
        cc.level = t.level + 1;
        out.push(cc);
      }
      if (kind && kind !== 'plain') Object.assign(t, { type: 'callout_close', tag: 'div' });
      out.push(t);
      continue;
    }
    if (t.type === 'bullet_list_open' || t.type === 'ordered_list_open') listStack.push(t);
    else if (t.type === 'bullet_list_close' || t.type === 'ordered_list_close') listStack.pop();
    else if (t.type === 'list_item_open') {
      const inl = src[i + 2];
      const parent = listStack[listStack.length - 1];
      const m = src[i + 1]?.type === 'paragraph_open' && inl?.type === 'inline' ? TASK_RE.exec(inl.content) : null;
      if (m && inl) {
        meta<TaskMeta>(t).task = m[1] === ' ' ? '' : m[1]!;
        inl.content = inl.content.slice(m[0].length);
        env.features.tasks = true;
        if (parent) meta<TaskMeta>(parent).hasTask = true;
      } else if (parent) meta<TaskMeta>(parent).hasPlain = true;
    }
    out.push(t);
  }
  state.tokens = out;
}

function inlineText(children: Token[] | null): string {
  let s = '';
  for (const c of children ?? []) {
    switch (c.type) {
      case 'text':
      case 'code_inline':
      case 'math_inline':
      case 'math_inline_block':
        s += c.content;
        break;
      case 'softbreak':
      case 'hardbreak':
        s += ' ';
        break;
      case 'ofm_tag':
        s += `#${c.content}`;
        break;
      case 'ofm_wikilink':
        s += wikilinkText(c);
        break;
      case 'image':
        s += inlineText(c.children);
        break;
      default:
        break;
    }
  }
  return s.replace(/\s+/g, ' ').trim();
}

function wikilinkText(t: Token): string {
  if (t.info) return t.info;
  const parts = t.content.split('#').filter(Boolean);
  return parts.join(' > ') || t.content;
}

function classifyLink(t: Token): void {
  const href = String(t.attrGet('href') ?? '');
  const title = t.attrGet('title') as string | null;
  const attrs: [string, string][] = [];
  if (href.startsWith('#')) {
    t.tag = 'a';
    attrs.push(['href', href], ['class', 'internal-link'], ['data-href', safeDecode(href)]);
  } else if (/^(?:https?:|mailto:)/i.test(href)) {
    t.tag = 'a';
    attrs.push(['href', href], ['class', 'external-link'], ['rel', 'noopener nofollow'], ['target', '_blank']);
  } else if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) {
    t.tag = 'span';
    attrs.push(['class', 'external-link is-disabled'], ['data-href', safeDecode(href)]);
  } else {
    t.tag = 'span';
    attrs.push(['class', 'internal-link is-unresolved is-disabled'], ['data-href', safeDecode(href)]);
  }
  if (title) attrs.push(['title', title]);
  t.attrs = attrs;
}

/** GFM autolinks only `www.` hosts and e-mails without a scheme; linkify-it also matches bare `example.com`. */
function unwrapFuzzyLinks(children: Token[]): Token[] {
  if (!children.some((c) => c.type === 'link_open' && c.markup === 'linkify')) return children;
  const out: Token[] = [];
  let skipClose = 0;
  for (let k = 0; k < children.length; k++) {
    const c = children[k]!;
    if (c.type === 'link_open' && c.markup === 'linkify') {
      const text = children[k + 1]?.content ?? '';
      if (!/^(?:[a-z][a-z0-9+.-]*:|www\.)/i.test(text) && !text.includes('@')) {
        skipClose++;
        continue;
      }
    }
    if (c.type === 'link_close' && c.markup === 'linkify' && skipClose > 0) {
      skipClose--;
      continue;
    }
    out.push(c);
  }
  return out;
}

/** Inline-level pass (after inline parsing): headings, links, block ids, footnote lines. */
function inlinePass(state: StateCore): void {
  const env = state.env as unknown as OfmEnv;
  const tokens = state.tokens;
  const items: Token[] = [];
  let top: Token | null = null;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.level === 0 && t.nesting === 1) top = t;
    if (t.type === 'list_item_open') items.push(t);
    else if (t.type === 'list_item_close') items.pop();
    if (t.type === 'heading_open') {
      const text = inlineText(tokens[i + 1]?.children ?? null);
      const id = headingSlug(text, env.usedSlugs, env.nextSlugSuffix);
      t.attrSet('data-heading', text);
      t.attrSet('id', id);
      t.attrSet('dir', 'auto');
      if (t.level === 0) {
        const level = Number(t.tag.slice(1)) as HeadingLevel;
        env.headings.push({ level, text, id, line: t.map?.[0] ?? 0 });
      }
    }
    if (t.type !== 'inline' || !t.children) continue;
    const children = unwrapFuzzyLinks(t.children);
    t.children = children;
    const linkStack: Token[] = [];
    for (const c of children) {
      if (c.type === 'link_open') {
        classifyLink(c);
        linkStack.push(c);
      } else if (c.type === 'link_close') {
        c.tag = linkStack.pop()?.tag ?? 'a';
      } else if (c.type === 'footnote_ref' && t.map) {
        const entry = env.footnotes?.list?.[(c.meta as { id: number }).id];
        if (entry && entry.line === undefined && !entry.label) entry.line = t.map[0];
      }
    }
    const parent = tokens[i - 1];
    if (parent?.type !== 'paragraph_open') continue;
    const last = children[children.length - 1];
    const m = last?.type === 'text' && last.content.includes('^') ? BLOCK_ID_RE.exec(last.content) : null;
    if (!m || !last) continue;
    last.content = last.content.slice(0, m.index);
    while (children.length) {
      const tail = children[children.length - 1]!;
      if (tail.type === 'softbreak' || tail.type === 'hardbreak' || (tail.type === 'text' && !tail.content.trim())) {
        children.pop();
      } else break;
    }
    const id = m[1]!;
    const item = items[items.length - 1];
    if (item && item.level === parent.level - 1) item.attrSet('data-block-id', id);
    else if (top) meta<TaskMeta>(top).blockId ??= id;
    if (!children.length && parent.level === 0) meta<TaskMeta>(parent).onlyBlockId = true;
  }
}

/* ------------------------------------------------------------------ renderer */

function installRenderer(md: Md): void {
  const r = md.renderer.rules;
  const self = (tokens: Token[], idx: number, options: Md['options']): string =>
    md.renderer.renderToken(tokens, idx, options);
  const envOf = (env: unknown): OfmEnv => env as OfmEnv;

  r.paragraph_open = (tokens, idx, options) => {
    tokens[idx]!.attrSet('dir', 'auto');
    return self(tokens, idx, options);
  };
  r.bullet_list_open = (tokens, idx, options) => {
    const t = tokens[idx]!;
    const m = meta<TaskMeta>(t);
    if (m.hasPlain) t.attrJoin('class', 'has-list-bullet');
    if (m.hasTask) t.attrJoin('class', 'contains-task-list');
    return self(tokens, idx, options);
  };
  r.ordered_list_open = (tokens, idx, options) => {
    const t = tokens[idx]!;
    if (meta<TaskMeta>(t).hasTask) t.attrJoin('class', 'contains-task-list');
    return self(tokens, idx, options);
  };
  r.list_item_open = (tokens, idx, options) => {
    const t = tokens[idx]!;
    const line = t.map?.[0] ?? 0;
    const task = meta<TaskMeta>(t).task;
    if (task !== undefined) {
      t.attrJoin('class', 'task-list-item');
      if (task) t.attrJoin('class', 'is-checked');
      t.attrSet('data-task', task);
    }
    t.attrSet('data-line', String(line));
    t.attrSet('dir', 'auto');
    const open = self(tokens, idx, options).replace(/\n$/, '');
    if (task !== undefined) {
      return `${open}<input type="checkbox" class="task-list-item-checkbox" data-line="${line}"${task ? ' checked' : ''}>`;
    }
    return /[-*+]/.test(t.markup) ? `${open}<span class="list-bullet"></span>` : open;
  };
  r.fence = (tokens, idx, _o, env) => {
    const t = tokens[idx]!;
    const lang = (md.utils.unescapeAll(t.info).trim().split(/\s+/)[0] ?? '').toLowerCase().replace(/[^\w+#.-]/g, '');
    const code = escapeHtml(t.content.replace(/\n$/, ''));
    if (lang === 'mermaid') {
      envOf(env).features.mermaid = true;
      return `<div class="block-language-mermaid"><pre class="mermaid-source"><code>${code}</code></pre></div>\n`;
    }
    envOf(env).features.code = true;
    if (!lang) return `<pre><code>${code}</code></pre>\n`;
    return `<pre class="language-${lang}"><code class="language-${lang}">${code}</code></pre>\n`;
  };
  r.code_block = (tokens, idx, _o, env) => {
    envOf(env).features.code = true;
    return `<pre><code>${escapeHtml(tokens[idx]!.content.replace(/\n$/, ''))}</code></pre>\n`;
  };
  r.math_block = (tokens, idx, _o, env) => {
    envOf(env).features.math = true;
    return `<div class="math math-block">${escapeHtml(tokens[idx]!.content)}</div>\n`;
  };
  r.math_inline = (tokens, idx, _o, env) => {
    envOf(env).features.math = true;
    return `<span class="math math-inline">${escapeHtml(tokens[idx]!.content)}</span>`;
  };
  r.math_inline_block = (tokens, idx, _o, env) => {
    envOf(env).features.math = true;
    return `<span class="math math-block">${escapeHtml(tokens[idx]!.content)}</span>`;
  };
  r.ofm_comment = () => '';
  // SPEC §5.2.3: ~~strikethrough~~ → <del> (markdown-it emits <s>)
  r.s_open = () => '<del>';
  r.s_close = () => '</del>';
  r.ofm_tag = (tokens, idx) => {
    const name = escapeHtml(tokens[idx]!.content);
    return `<a href="#${name}" class="tag" data-tag="${name}">#${name}</a>`;
  };
  r.ofm_wikilink = (tokens, idx) => {
    const t = tokens[idx]!;
    const text = escapeHtml(wikilinkText(t));
    const target = escapeHtml(t.content);
    if (t.content.startsWith('#')) return `<a href="${target}" class="internal-link" data-href="${target}">${text}</a>`;
    return `<span class="internal-link is-unresolved is-disabled" data-href="${target}">${text}</span>`;
  };
  r.ofm_embed = (tokens, idx, _o, env) => renderEmbed(tokens[idx]!, envOf(env));
  r.image = (tokens, idx, _o, env) => renderImage(md, tokens[idx]!, envOf(env));
  r.callout_open = (tokens, idx) => {
    const m = tokens[idx]!.meta as CalloutMeta;
    const cls = ['callout'];
    if (m.fold) cls.push('is-collapsible');
    if (m.fold === '-') cls.push('is-collapsed');
    const metaAttr = m.metadata !== null ? ` data-callout-metadata="${escapeHtml(m.metadata)}"` : '';
    return `<div class="${cls.join(' ')}" data-callout="${escapeHtml(m.type)}" data-callout-fold="${m.fold}"${metaAttr}>`;
  };
  r.callout_close = () => '</div>\n';
  r.callout_title_open = (tokens, idx) => {
    const m = tokens[idx]!.meta as CalloutMeta;
    return `<div class="callout-title" dir="auto"><div class="callout-icon" data-icon="${calloutInfo(m.type).icon}"></div><div class="callout-title-inner">`;
  };
  r.callout_title_close = (tokens, idx) => {
    const m = tokens[idx]!.meta as CalloutMeta;
    return `</div>${m.fold ? '<div class="callout-fold" data-icon="chevron-down"></div>' : ''}</div>`;
  };
  r.callout_content_open = () => '<div class="callout-content">\n';
  r.callout_content_close = () => '</div>';

  // footnotes (SPEC §7.3.1)
  const fnNum = (t: Token): number => (t.meta as { id: number }).id + 1;
  const refId = (t: Token): string => {
    const sub = (t.meta as { subId?: number }).subId ?? 0;
    return sub > 0 ? `fnref-${fnNum(t)}-${sub + 1}` : `fnref-${fnNum(t)}`;
  };
  r.footnote_ref = (tokens, idx) => {
    const t = tokens[idx]!;
    const n = fnNum(t);
    return `<sup class="footnote-ref" id="${refId(t)}" data-footnote-id="${n}"><a href="#fn-${n}" class="footnote-link">[${n}]</a></sup>`;
  };
  r.footnote_block_open = () => '<section class="footnotes"><hr class="footnotes-sep">\n<ol>\n';
  r.footnote_block_close = () => '</ol>\n</section>\n';
  r.footnote_open = (tokens, idx, _o, env) => {
    const t = tokens[idx]!;
    const e = envOf(env);
    const entry = e.footnotes?.list?.[(t.meta as { id: number }).id];
    const line = entry?.label !== undefined ? e.footnoteLines.get(entry.label) : entry?.line;
    return `<li id="fn-${fnNum(t)}" class="footnote-item"${line !== undefined ? ` data-line="${line}"` : ''}>`;
  };
  r.footnote_close = () => '</li>\n';
  r.footnote_anchor = (tokens, idx) =>
    ` <a href="#${refId(tokens[idx]!)}" class="footnote-backref footnote-link">↩︎</a>`;
}

function sizeAttrs(w: string | undefined, h: string | undefined): string {
  return `${w ? ` width="${w}"` : ''}${h ? ` height="${h}"` : ''}`;
}

function mediaHtml(
  kind: 'image' | 'audio' | 'video',
  url: string,
  original: string,
  alt: string,
  size: string,
): string {
  const ds = escapeHtml(original);
  const src = escapeHtml(url);
  if (kind === 'audio') return `<audio controls src="${src}" data-src="${ds}"></audio>`;
  if (kind === 'video') return `<video controls src="${src}" data-src="${ds}"${size}></video>`;
  return `<img src="${src}" alt="${escapeHtml(alt)}"${size} data-src="${ds}" loading="lazy">`;
}

function renderEmbed(t: Token, env: OfmEnv): string {
  env.features.embeds = true;
  const target = t.content;
  const path = target.split('#')[0] ?? '';
  const kind = path ? mediaKind(path) : null;
  const abs = kind ? resolveDocPath(env.docDir, path) : null;
  if (!kind || !abs) {
    return `<span class="internal-embed file-embed mod-unsupported" data-embed-src="${escapeHtml(target)}"></span>`;
  }
  const size = SIZE_RE.exec(t.info);
  const alt = t.info && !size ? t.info : basename(path);
  return (
    `<span class="internal-embed media-embed ${kind}-embed" data-embed-src="${escapeHtml(path)}">` +
    `${mediaHtml(kind, assetUrl(abs), path, alt, sizeAttrs(size?.[1], size?.[2]))}</span>`
  );
}

function renderImage(md: Md, t: Token, env: OfmEnv): string {
  env.features.embeds = true;
  const src = String(t.attrGet('src') ?? '');
  let alt = md.renderer.renderInlineAsText(t.children ?? [], md.options, env);
  let w: string | undefined;
  let h: string | undefined;
  const sized =
    /^(.*?)\|\s*(\d+)(?:x(\d+))?\s*$/.exec(alt) ??
    (SIZE_RE.test(alt.trim()) ? /^()(\d+)(?:x(\d+))?$/.exec(alt.trim()) : null);
  if (sized) {
    alt = sized[1] ?? '';
    w = sized[2];
    h = sized[3];
  }
  const title = t.attrGet('title') as string | null;
  const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
  const original = md.normalizeLinkText(src);
  if (/^https?:\/\//i.test(src)) {
    // loadRemoteImages = false: same shape as blocked raw-HTML images — no src, URL kept in data-src (W3 shows a placeholder)
    const srcAttr = env.loadRemoteImages ? `src="${escapeHtml(src)}" ` : '';
    const cls = env.loadRemoteImages ? '' : ' class="is-remote-blocked"';
    return `<img ${srcAttr}alt="${escapeHtml(alt)}"${sizeAttrs(w, h)}${titleAttr}${cls} data-src="${escapeHtml(src)}" loading="lazy">`;
  }
  if (/^data:/i.test(src))
    return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${sizeAttrs(w, h)} loading="lazy">`;
  const abs = resolveDocPath(env.docDir, src);
  const kind = abs ? (mediaKind(abs) ?? 'image') : 'image';
  const url = abs ? assetUrl(abs) : '';
  const html = mediaHtml(kind, url, original, alt, sizeAttrs(w, h));
  return titleAttr && kind === 'image' ? html.replace('<img ', `<img${titleAttr} `) : html;
}

/* ------------------------------------------------------------------ factory */

export function createMarkdown(): Md {
  const md = new MarkdownIt({ html: true, linkify: true, typographer: false, breaks: true, xhtmlOut: false });
  md.linkify.set({ fuzzyLink: true, fuzzyEmail: true });
  md.validateLink = (url: string): boolean => {
    const s = url.trim().toLowerCase();
    if (/^(?:javascript|vbscript):/.test(s)) return false;
    if (s.startsWith('data:')) return /^data:image\/(?:gif|png|jpeg|webp);/.test(s);
    return true;
  };
  md.use(footnotePlugin as unknown as (m: Md) => void);
  const terminate = { alt: ['paragraph', 'reference', 'blockquote', 'list'] };
  md.block.ruler.at('footnote_def', footnoteDef, { alt: ['paragraph', 'reference'] });
  md.block.ruler.before('table', 'ofm_comment', commentBlock, terminate);
  md.block.ruler.before('fence', 'ofm_math', mathBlock, terminate);
  md.block.ruler.before('html_block', 'ofm_html', htmlBlock, { alt: ['paragraph', 'reference', 'blockquote'] });
  md.inline.ruler.before('emphasis', 'ofm_comment', commentInline);
  md.inline.ruler.before('emphasis', 'ofm_highlight', highlightTokenize);
  md.inline.ruler2.after('strikethrough', 'ofm_highlight', highlightPostProcess);
  md.inline.ruler.before('link', 'ofm_wikilink', wikilink);
  md.inline.ruler.before('emphasis', 'ofm_tag', tag);
  md.inline.ruler.before('emphasis', 'ofm_math', mathInline);
  md.core.ruler.after('block', 'ofm_blocks', blockPass);
  md.core.ruler.push('ofm_inline', inlinePass);
  installRenderer(md);
  return md;
}

export type { TaskMeta as OfmTokenMeta };
