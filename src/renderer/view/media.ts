import { assetPathFromUrl, assetUrl, mediaKind } from '../../shared/paths';
import type { AppContext } from '../lib/context';
import { el } from '../lib/dom';

const REMOTE = /^(?:https?:)?\/\//i;

export function setupMedia(ctx: AppContext, root: HTMLElement, docPath: string): void {
  for (const embed of root.querySelectorAll<HTMLElement>('.internal-embed.mod-unsupported[data-embed-src]')) {
    embed.textContent = ctx.i18n.t('view.media.unsupported', { target: embed.dataset['embedSrc'] ?? '' });
  }
  for (const media of root.querySelectorAll<HTMLImageElement | HTMLMediaElement>(
    'img, .media-embed audio, .media-embed video',
  )) {
    const embed = media.closest<HTMLElement>('.media-embed[data-embed-src]');
    const src = media.getAttribute('src') ?? '';
    const original = embed?.dataset['embedSrc'] ?? media.dataset['src'] ?? src;
    if (!original) continue;
    if (media instanceof HTMLImageElement) media.loading = 'lazy';

    const placeholder = (key: 'missing' | 'remote'): void => {
      const message = ctx.i18n.t(`view.media.${key}`, { target: original });
      const slot = embed ?? el('span', { cls: ['internal-embed', 'media-embed', 'image-embed'] });
      slot.classList.add('mod-empty');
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

    let attemptedLookup = false;
    const onError = async (): Promise<void> => {
      if (!root.contains(media)) return;
      if (!attemptedLookup && embed && !original.includes('/') && assetPathFromUrl(src) && mediaKind(original)) {
        attemptedLookup = true;
        try {
          const path = await ctx.api.findAsset(docPath, original);
          if (!root.isConnected || !root.contains(media)) return;
          if (path && assetUrl(path) !== src) {
            media.src = assetUrl(path);
            return;
          }
        } catch (error) {
          console.error('[itzli] asset lookup failed', error);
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
