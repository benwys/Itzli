import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { clipboard, ClipboardItem, nativeImage, net } from 'electron';
import { ASSET_SCHEME } from '../shared/paths';
import { serveAsset } from './assets';

const exec = promisify(execFile);

export async function listSystemFonts(): Promise<string[]> {
  try {
    const { stdout } = await exec('fc-list', ['--format=%{family}\n']);
    const families = new Set(stdout.split(/[\r\n,]+/).map((name) => name.trim()).filter(Boolean));
    return [...families].sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

async function imageData(src: string, allowRemote: boolean): Promise<Blob | null> {
  const url = new URL(src);
  const request = new Request(url);
  let response: Response;
  if (url.protocol === `${ASSET_SCHEME}:`) {
    response = await serveAsset(request);
  } else if (url.protocol === 'data:') {
    response = await fetch(request);
  } else if (allowRemote && (url.protocol === 'http:' || url.protocol === 'https:')) {
    response = await net.fetch(request.url, { credentials: 'omit', signal: AbortSignal.timeout(10000) });
  } else {
    return null;
  }

  if (!response.ok || !response.headers.get('Content-Type')?.toLowerCase().startsWith('image/')) {
    await response.body?.cancel();
    return null;
  }
  return response.blob();
}

export async function copyImage(src: unknown, allowRemote: boolean, message: string): Promise<void> {
  try {
    const data = typeof src === 'string' ? await imageData(src, allowRemote) : null;
    if (!data || !data.size) throw new Error();
    const image = nativeImage.createFromBuffer(Buffer.from(await data.arrayBuffer()));
    const payload = image.isEmpty() ? data : new Blob([new Uint8Array(image.toPNG())], { type: 'image/png' });
    await clipboard.write([new ClipboardItem({ [payload.type]: payload })]);
  } catch {
    throw new Error(message);
  }
}
