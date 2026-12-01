import { assetPathFromUrl, assetUrl, basename, mediaKind } from '../../shared/paths';
import type { AppContext } from '../lib/context';
import { el } from '../lib/dom';

const REMOTE = /^(?:https?:)?\/\//i;
const pendingLookups = new WeakMap<HTMLImageElement | HTMLMediaElement, Promise<string | null>>();

export function pendingAssetLookup(media: HTMLImageElement): Promise<string | null> | undefined {
  return pendingLookups.get(media);
}

export function setupMedia(ctx: AppContext, root: HTMLElement, docPath: string): void {
  for (const blocked of root.querySelectorAll<HTMLElement>('.image-embed.is-remote-blocked:not(img)')) {
    const target = blocked.dataset['src'] ?? blocked.textContent ?? '';
    blocked.classList.add('mod-empty');
    blocked.textContent = ctx.i18n.t('view.media.remote', { target });
  }
  for (const embed of root.querySelectorAll<HTMLElement>('.internal-embed.mod-unsupported[data-embed-src]')) {
    embed.textContent = ctx.i18n.t('view.media.unsupported', { target: embed.dataset['embedSrc'] ?? '' });
  }
  for (const media of root.querySelectorAll<HTMLImageElement | HTMLMediaElement>(
    'img, audio[data-src], video[data-src], .media-embed audio, .media-embed video',
  )) {
    const embed = media.closest<HTMLElement>('.media-embed[data-embed-src]');
    const src = media.getAttribute('src') ?? '';
    const original = embed?.dataset['embedSrc'] ?? media.dataset['src'] ?? src;
    if (!original) continue;
    if (media instanceof HTMLImageElement) media.loading = 'lazy';

    const placeholder = (key: 'missing' | 'remote'): void => {
      const message = ctx.i18n.t(`view.media.${key}`, { target: original });
      const kind = media instanceof HTMLImageElement ? 'image' : media.tagName.toLowerCase();
      const slot = embed ?? el('span', { cls: ['internal-embed', 'media-embed', `${kind}-embed`] });
      slot.classList.add('mod-empty');
      slot.classList.toggle('is-remote-blocked', key === 'remote');
      if (!embed) media.replaceWith(slot);
      slot.textContent = message;
      slot.title = original;
    };

    if (
      media instanceof HTMLImageElement &&
      !ctx.settings.get().loadRemoteImages &&
      (REMOTE.test(src) || REMOTE.test(original))
    ) {
      placeholder('remote');
      continue;
    }

    let lookup = 'available';
    const localPath = assetPathFromUrl(src);
    const onError = async (): Promise<void> => {
      if (!root.contains(media) || lookup === 'pending') return;
      if (lookup === 'available' && embed && !/\/|%2f/i.test(original) && localPath && mediaKind(localPath)) {
        lookup = 'pending';
        try {
          const pending = ctx.api.findAsset(docPath, basename(localPath));
          pendingLookups.set(media, pending);
          const path = await pending;
          if (!root.isConnected || !root.contains(media)) return;
          if (path && assetUrl(path) !== src) {
            media.src = assetUrl(path);
            return;
          }
        } catch (error) {
          console.error('[itzli] asset lookup failed', error);
        } finally {
          lookup = 'used';
          pendingLookups.delete(media);
        }
      }
      if (root.contains(media)) placeholder('missing');
    };

    if (!src && media instanceof HTMLImageElement) {
      placeholder('missing');
      continue;
    }
    media.addEventListener('error', () => void onError());
  }
}
