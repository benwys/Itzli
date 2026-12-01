/** Pure POSIX path helpers usable in every process (the renderer has no node:path). */

export const MARKDOWN_EXTENSIONS = ['md', 'markdown', 'mdown', 'mkd', 'mkdn', 'mdwn', 'mdtxt', 'mdtext'] as const;
export const IMAGE_EXTENSIONS = ['avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp'] as const;
export const AUDIO_EXTENSIONS = ['flac', 'm4a', 'mp3', 'ogg', 'wav', '3gp'] as const;
export const VIDEO_EXTENSIONS = ['mkv', 'mov', 'mp4', 'ogv', 'webm'] as const;

export const ASSET_SCHEME = 'itzli-asset';
const ASSET_PREFIX = `${ASSET_SCHEME}://local/`;

export type MediaKind = 'image' | 'audio' | 'video';

export function extname(p: string): string {
  const base = basename(p);
  const i = base.lastIndexOf('.');
  return i > 0 ? base.slice(i + 1).toLowerCase() : '';
}

export function mediaKind(p: string): MediaKind | null {
  const ext = extname(p);
  if ((IMAGE_EXTENSIONS as readonly string[]).includes(ext)) return 'image';
  if ((AUDIO_EXTENSIONS as readonly string[]).includes(ext)) return 'audio';
  if ((VIDEO_EXTENSIONS as readonly string[]).includes(ext)) return 'video';
  return null;
}

export function isMarkdownPath(p: string): boolean {
  return (MARKDOWN_EXTENSIONS as readonly string[]).includes(extname(p));
}

export function basename(p: string): string {
  const trimmed = p.replace(/\/+$/, '');
  const i = trimmed.lastIndexOf('/');
  return i >= 0 ? trimmed.slice(i + 1) : trimmed;
}

export function dirname(p: string): string {
  const trimmed = p.replace(/\/+$/, '');
  const i = trimmed.lastIndexOf('/');
  if (i < 0) return '.';
  return i === 0 ? '/' : trimmed.slice(0, i);
}

/** File name without its last extension. */
export function stem(p: string): string {
  const base = basename(p);
  const i = base.lastIndexOf('.');
  return i > 0 ? base.slice(0, i) : base;
}

export function isAbsolutePath(p: string): boolean {
  return p.startsWith('/');
}

/** Normalizes `.`/`..` segments and duplicate slashes. Keeps the result absolute if the input was. */
export function normalizePath(p: string): string {
  const abs = isAbsolutePath(p);
  const out: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (out.length && out[out.length - 1] !== '..') out.pop();
      else if (!abs) out.push('..');
      continue;
    }
    out.push(seg);
  }
  const joined = out.join('/');
  return abs ? `/${joined}` : joined || '.';
}

export function joinPath(...parts: string[]): string {
  return normalizePath(parts.filter(Boolean).join('/'));
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * Resolves a link/embed target from a document to an absolute local path.
 * Returns null for URLs with a scheme other than file:, for anchors and for empty targets.
 */
export function resolveDocPath(docDir: string, ref: string): string | null {
  let target = ref.trim();
  if (!target || target.startsWith('#')) return null;
  if (/^file:\/\//i.test(target)) target = target.replace(/^file:\/\//i, '');
  else if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return null;
  target = target.replace(/[?#].*$/, '');
  target = safeDecode(target);
  if (!target) return null;
  return isAbsolutePath(target) ? normalizePath(target) : joinPath(docDir, target);
}

export function assetUrl(absPath: string): string {
  return ASSET_PREFIX + encodeURIComponent(absPath);
}

export function assetPathFromUrl(url: string): string | null {
  if (!url.startsWith(ASSET_PREFIX)) return null;
  const decoded = safeDecode(url.slice(ASSET_PREFIX.length));
  return isAbsolutePath(decoded) ? normalizePath(decoded) : null;
}
