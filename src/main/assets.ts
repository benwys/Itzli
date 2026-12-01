import { constants } from 'node:fs';
import { open, opendir, realpath, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { ASSET_SCHEME, extname, mediaKind } from '../shared/paths';
import { asAbsolutePath } from './profile';

const ASSET_PREFIX = `${ASSET_SCHEME}://local/`;
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  avif: 'image/avif',
  bmp: 'image/bmp',
  gif: 'image/gif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  '3gp': 'audio/3gpp',
  mkv: 'video/x-matroska',
  mov: 'video/quicktime',
  mp4: 'video/mp4',
  ogv: 'video/ogg',
  webm: 'video/webm',
};

export function parseAssetPath(url: string): string | null {
  if (!url.startsWith(ASSET_PREFIX)) return null;
  const encoded = url.slice(ASSET_PREFIX.length);
  if (/[/?#]/.test(encoded)) return null;
  try {
    const path = asAbsolutePath(decodeURIComponent(encoded));
    return path && mediaKind(path) ? path : null;
  } catch {
    return null;
  }
}

async function resolveMediaPath(path: string): Promise<string | null> {
  if (!mediaKind(path)) return null;
  const resolved = await realpath(path).catch(() => null);
  return resolved && mediaKind(resolved) ? resolved : null;
}

async function isMediaFile(path: string): Promise<boolean> {
  const resolved = await resolveMediaPath(path);
  return Boolean(resolved && await stat(resolved).then((entry) => entry.isFile(), () => false));
}

export async function findAsset(docPath: string, name: string): Promise<string | null> {
  if (name !== basename(name) || name.includes('/') || name.includes('\0') || !mediaKind(name)) return null;
  const root = dirname(docPath);
  const local = join(root, name);
  if (await isMediaFile(local)) return local;

  const folders = [{ path: root, depth: 0 }];
  let remaining = 5000;
  for (const { path, depth } of folders) {
    const directory = await opendir(path).catch(() => null);
    if (!directory) continue;
    for await (const entry of directory) {
      if (--remaining < 0) return null;
      const childPath = join(path, entry.name);
      if (depth > 0 && entry.name === name && await isMediaFile(childPath)) return childPath;
      if (entry.isDirectory() && depth < 3) folders.push({ path: childPath, depth: depth + 1 });
    }
  }
  return null;
}

function parseRange(value: string, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value.trim());
  if (!match || (!match[1] && !match[2]) || size === 0) return null;
  if (!match[1]) {
    const length = Number(match[2]);
    return length > 0 ? { start: Math.max(0, size - length), end: size - 1 } : null;
  }
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start <= end ? { start, end } : null;
}

export async function serveAsset(request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const path = parseAssetPath(request.url);
  const resolved = path && await resolveMediaPath(path);
  if (!resolved) return new Response(null, { status: 404 });

  const file = await open(resolved, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW).catch(() => null);
  if (!file) return new Response(null, { status: 404 });
  let streaming = false;
  try {
    const info = await file.stat();
    if (!info.isFile()) return new Response(null, { status: 404 });
    const headers = new Headers({
      'Accept-Ranges': 'bytes',
      'Content-Length': String(info.size),
      'Content-Type': CONTENT_TYPES[extname(resolved)],
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'X-Content-Type-Options': 'nosniff',
    });
    const range = request.headers.get('Range');
    const slice = range !== null ? parseRange(range, info.size) : null;
    if (range !== null && !slice) {
      headers.set('Content-Range', `bytes */${info.size}`);
      headers.set('Content-Length', '0');
      return new Response(null, { status: 416, headers });
    }
    if (slice) {
      headers.set('Content-Range', `bytes ${slice.start}-${slice.end}/${info.size}`);
      headers.set('Content-Length', String(slice.end - slice.start + 1));
    }
    const status = slice ? 206 : 200;
    if (request.method === 'HEAD' || info.size === 0) return new Response(null, { status, headers });

    const body = Readable.toWeb(file.createReadStream(slice ?? { end: info.size - 1 }), {
      strategy: { highWaterMark: 1 },
    });
    streaming = true;
    return new Response(body, { status, headers });
  } catch {
    return new Response(null, { status: 404 });
  } finally {
    if (!streaming) await file.close();
  }
}
