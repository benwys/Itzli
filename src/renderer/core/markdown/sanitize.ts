/** DOMPurify configuration of the OFM core (SPEC §4.3). Uses `globalThis.window` (renderer or jsdom). */
import DOMPurify from 'dompurify';
import { assetUrl, resolveDocPath } from '../../../shared/paths';

export interface SanitizeOptions {
  allowIframes: boolean;
  loadRemoteImages: boolean;
  docDir: string;
}

export interface SanitizedSection {
  html: string;
  text: string;
}

type Purifier = ReturnType<typeof DOMPurify>;

const IFRAME_SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-presentation';
const FORBID_TAGS = [
  'script',
  'style',
  'object',
  'embed',
  'form',
  'link',
  'meta',
  'base',
  'noscript',
  'frame',
  'frameset',
];
const URI_RE = /^(?:(?:https?|mailto|tel|itzli-asset):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i;
/** Elements whose `id` may clobber `document` properties — keep DOMPurify's protection for them. */
const CLOBBER_TAGS = new Set(['FORM', 'IMG', 'OBJECT', 'EMBED', 'IFRAME', 'INPUT', 'SELECT', 'TEXTAREA', 'BUTTON']);
const MEDIA_TAGS = new Set(['IMG', 'AUDIO', 'VIDEO', 'SOURCE']);
const MARK = 'data-itzli-s';

let purifier: Purifier | null = null;
let purifierWindow: unknown = null;
let current: SanitizeOptions = { allowIframes: false, loadRemoteImages: true, docDir: '' };
const blockedPictureSources = new WeakMap<Element, string>();

function isHttp(url: string): boolean {
  return /^https?:\/\//i.test(url) || url.startsWith('//');
}

/**
 * Applies the src rules to every `srcset` candidate (img, picture > source): local paths → itzli-asset URLs,
 * remote candidates dropped when `loadRemoteImages` is off. Returns the first blocked remote URL, if any.
 */
function rewriteSrcset(node: Element): string | null {
  const srcset = node.getAttribute('srcset');
  if (srcset === null) return null;
  let blocked: string | null = null;
  const kept: string[] = [];
  // URLs can contain commas (e.g. data URLs). Only trailing commas or commas after descriptors end a candidate.
  const urls = /[,\t\n\f\r ]*([^\t\n\f\r ]+)/y;
  const descriptors = /(?:[^,(]|\([^)]*(?:\)|$))*/y;
  for (let match = urls.exec(srcset); match; match = urls.exec(srcset)) {
    let url = match[1]!;
    let suffix = '';
    if (url.endsWith(',')) {
      url = url.replace(/,+$/, '');
    } else {
      descriptors.lastIndex = urls.lastIndex;
      suffix = descriptors.exec(srcset)?.[0] ?? '';
      urls.lastIndex = descriptors.lastIndex;
    }
    if (/^(?:itzli-asset|data|blob):/i.test(url)) {
      kept.push(url + suffix);
    } else if (isHttp(url)) {
      if (current.loadRemoteImages) kept.push(url + suffix);
      else blocked ??= url;
    } else {
      const abs = resolveDocPath(current.docDir, url);
      if (abs) kept.push(assetUrl(abs) + suffix);
    }
  }
  if (kept.length) node.setAttribute('srcset', kept.join(', '));
  else node.removeAttribute('srcset');
  return blocked;
}

function sanitizeImageSources(node: Element, blockedSrc: string | null): void {
  const blockedCandidate = rewriteSrcset(node);
  let blocked = blockedSrc ?? blockedCandidate;
  if (node.nodeName === 'SOURCE') {
    if (blocked) blockedPictureSources.set(node, blocked);
    return;
  }
  if (node.hasAttribute('src') || node.hasAttribute('srcset')) return;

  if (node.parentElement?.nodeName === 'PICTURE') {
    for (let source = node.previousElementSibling; source; source = source.previousElementSibling) {
      if (source.nodeName !== 'SOURCE') continue;
      if (source.hasAttribute('srcset')) return;
      blocked ??= blockedPictureSources.get(source) ?? null;
    }
  }
  if (blocked) {
    if (!node.hasAttribute('data-src')) node.setAttribute('data-src', blocked);
    node.classList.add('is-remote-blocked');
  }
}

function afterAttributes(node: Element): void {
  const tag = node.nodeName;
  if (tag === 'IFRAME') {
    const src = node.getAttribute('src') ?? '';
    if (!current.allowIframes || !/^https:\/\//i.test(src)) {
      node.remove();
      return;
    }
    node.removeAttribute('srcdoc');
    node.setAttribute('sandbox', IFRAME_SANDBOX);
    return;
  }
  if (MEDIA_TAGS.has(tag)) {
    const src = node.getAttribute('src');
    let blockedSrc: string | null = null;
    if (src && !/^(?:itzli-asset|data|blob):/i.test(src)) {
      if (isHttp(src)) {
        if (!current.loadRemoteImages && tag === 'IMG') {
          node.removeAttribute('src');
          blockedSrc = src;
        }
      } else {
        const abs = resolveDocPath(current.docDir, src);
        if (!node.hasAttribute('data-src')) node.setAttribute('data-src', src);
        if (abs) node.setAttribute('src', assetUrl(abs));
        else node.removeAttribute('src');
      }
    }
    if (tag === 'IMG' || (tag === 'SOURCE' && node.parentElement?.nodeName === 'PICTURE')) {
      sanitizeImageSources(node, blockedSrc);
    }
    if (tag === 'IMG' && !node.hasAttribute('loading')) node.setAttribute('loading', 'lazy');
    return;
  }
  if (tag === 'A') {
    const href = node.getAttribute('href') ?? '';
    const cls = node.classList;
    if (
      /^(?:https?:|mailto:)/i.test(href) &&
      !cls.contains('external-link') &&
      !cls.contains('internal-link') &&
      !cls.contains('tag')
    ) {
      cls.add('external-link');
      node.setAttribute('rel', 'noopener nofollow');
      node.setAttribute('target', '_blank');
    }
  }
}

function getPurifier(): Purifier {
  const win = (globalThis as { window?: unknown }).window;
  if (!win) throw new Error('renderMarkdown() needs a DOM window for sanitization');
  if (purifier && purifierWindow === win) return purifier;
  const p = DOMPurify(win as Parameters<typeof DOMPurify>[0]);
  p.addHook('uponSanitizeAttribute', (node, data) => {
    if (data.attrName === 'id' && !CLOBBER_TAGS.has(node.nodeName)) data.forceKeepAttr = true;
  });
  p.addHook('afterSanitizeAttributes', (node) => afterAttributes(node as Element));
  purifier = p;
  purifierWindow = win;
  return p;
}

function config(): Parameters<Purifier['sanitize']>[1] {
  return {
    FORBID_TAGS,
    ADD_TAGS: current.allowIframes ? ['iframe'] : [],
    ADD_ATTR: ['target', 'loading', 'allow', 'allowfullscreen', 'frameborder', 'controls', 'start', 'datetime'],
    ADD_URI_SAFE_ATTR: ['srcset'], // Each candidate is checked after attribute sanitization.
    FORBID_ATTR: ['srcdoc'],
    ALLOWED_URI_REGEXP: URI_RE,
  };
}

function sanitizeToBody(html: string): HTMLElement {
  return getPurifier().sanitize(html, { ...config(), RETURN_DOM: true }) as HTMLElement;
}

/** Sanitizes one HTML fragment to a string. */
export function sanitizeHtml(html: string, opts: SanitizeOptions): string {
  current = opts;
  return sanitizeToBody(html).innerHTML;
}

/**
 * Sanitizes many section fragments. Fragments without raw HTML are balanced, so they are sanitized in
 * one batch (one parse); fragments with raw HTML are isolated so stray end tags cannot leak.
 */
export function sanitizeSections(htmls: string[], isolated: boolean[], opts: SanitizeOptions): SanitizedSection[] {
  current = opts;
  const out: (SanitizedSection | null)[] = htmls.map(() => null);
  const batch: number[] = [];
  htmls.forEach((_, i) => {
    if (!isolated[i]) batch.push(i);
  });
  if (batch.length) {
    const body = sanitizeToBody(batch.map((i) => `<div ${MARK}="${i}">${htmls[i]}</div>`).join(''));
    const kids = body.children;
    const ok = kids.length === batch.length && batch.every((i, k) => kids[k]?.getAttribute(MARK) === String(i));
    if (ok) {
      batch.forEach((i, k) => {
        const kid = kids[k] as HTMLElement;
        out[i] = { html: kid.innerHTML, text: kid.textContent ?? '' };
      });
    }
  }
  return out.map((s, i) => {
    if (s) return s;
    const body = sanitizeToBody(htmls[i] ?? '');
    return { html: body.innerHTML, text: body.textContent ?? '' };
  });
}

export interface SanitizedFootnotes {
  html: string;
  /** Footnote id ('1', '2', …) → content without back-references (popovers) and its visible text. */
  items: { id: string; html: string; text: string }[];
}

/**
 * Sanitizes the footnote section once and derives each popover from the same DOM.
 * Raw HTML definitions are rendered separately by the caller so the parser cannot cross item boundaries.
 */
export function sanitizeFootnotes(html: string, opts: SanitizeOptions): SanitizedFootnotes {
  current = opts;
  const body = sanitizeToBody(html);
  const footerHtml = body.innerHTML.trim();
  const entries = Array.from(body.querySelector('.footnotes > ol')?.children ?? []);
  const items: SanitizedFootnotes['items'] = [];
  for (const li of entries) {
    const id = /^fn-(\d+)$/.exec(li.id)?.[1];
    if (!id) continue;
    for (const backref of li.querySelectorAll('a.footnote-backref')) {
      const prev = backref.previousSibling;
      if (prev?.nodeType === 3 && prev.textContent) prev.textContent = prev.textContent.replace(/\s+$/, '');
      backref.remove();
    }
    items.push({ id, html: li.innerHTML.trim(), text: li.textContent ?? '' });
  }
  return { html: footerHtml, items };
}
