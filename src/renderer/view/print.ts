import { el } from '../lib/dom';
import { pendingAssetLookup } from './media';

const IMAGE_WAIT_MS = 4000;

export function enterPrintLayout(preview: HTMLElement, name: string, includeFileName: boolean): () => void {
  const { classList } = document.body;
  const wasLight = classList.contains('theme-light');
  const wasDark = classList.contains('theme-dark');
  classList.remove('theme-dark');
  classList.add('theme-light', 'is-printing');

  const header = preview.querySelector<HTMLElement>(':scope > .markdown-preview-sizer > .mod-header');
  const originalTitle = header?.querySelector<HTMLElement>(':scope > .inline-title');
  const titleWasHidden = originalTitle?.hidden ?? false;
  const insertedTitle =
    header && !originalTitle && includeFileName
      ? el('div', { cls: 'inline-title', text: name, attr: { dir: 'auto' }, parent: header, prepend: true })
      : null;
  if (originalTitle) originalTitle.hidden = !includeFileName;
  const details = Array.from(preview.querySelectorAll<HTMLDetailsElement>('details:not([open])'));
  for (const element of details) element.open = true;
  const images = Array.from(preview.querySelectorAll<HTMLImageElement>('img[loading="lazy"]'));
  for (const image of images) image.loading = 'eager';

  return () => {
    classList.remove('is-printing');
    classList.toggle('theme-light', wasLight);
    classList.toggle('theme-dark', wasDark);
    insertedTitle?.remove();
    if (originalTitle) originalTitle.hidden = titleWasHidden;
    for (const element of details) element.open = false;
    for (const image of images) image.loading = 'lazy';
  };
}

function waitForImageLoad(image: HTMLImageElement, signal: AbortSignal): Promise<void> {
  if (image.complete || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const settle = (): void => {
      image.removeEventListener('load', settle);
      image.removeEventListener('error', settle);
      signal.removeEventListener('abort', settle);
      resolve();
    };
    image.addEventListener('load', settle);
    image.addEventListener('error', settle);
    signal.addEventListener('abort', settle, { once: true });
  });
}

export async function waitForPrintImages(preview: HTMLElement): Promise<void> {
  const images = preview.querySelectorAll<HTMLImageElement>(
    'img[src]:not([src=""]), img[srcset]:not([srcset=""]), picture:has(source[srcset]) img',
  );
  if (!images.length) return;
  const abort = new AbortController();
  const timeout = window.setTimeout(() => abort.abort(), IMAGE_WAIT_MS);
  const deadline = new Promise<void>((resolve) => {
    abort.signal.addEventListener('abort', () => resolve(), { once: true });
  });
  const windowForPrint = window;
  try {
    await Promise.race([
      deadline,
      Promise.all(
        Array.from(images, async (image) => {
          await waitForImageLoad(image, abort.signal);
          const lookup = pendingAssetLookup(image);
          if (lookup) {
            await lookup.catch(() => undefined);
            if (image.isConnected) await waitForImageLoad(image, abort.signal);
          }
          if (!abort.signal.aborted && image.naturalWidth && typeof image.decode === 'function') {
            await image.decode().catch(() => undefined);
          }
        }),
      ),
    ]);
  } finally {
    windowForPrint.clearTimeout(timeout);
    abort.abort();
  }
}
