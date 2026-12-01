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

function isHttp(url: string): boolean {
  return /^https?:\/\//i.test(url) || url.startsWith('//');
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
    if (src && !/^(?:itzli-asset|data|blob):/i.test(src)) {
      if (isHttp(src)) {
        if (!current.loadRemoteImages && tag === 'IMG') {
          node.removeAttribute('src');
          if (!node.hasAttribute('data-src')) node.setAttribute('data-src', src);
          node.classList.add('is-remote-blocked');
        }
      } else {
        const abs = resolveDocPath(current.docDir, src);
        if (!node.hasAttribute('data-src')) node.setAttribute('data-src', src);
        if (abs) node.setAttribute('src', assetUrl(abs));
        else node.removeAttribute('src');
      }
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
