import type { AppContext } from '../lib/context';

const EXTERNAL = /^(?:https?:\/\/|mailto:)/i;

export function setupLinks(ctx: AppContext, root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('.is-disabled[data-href]').forEach((link) => {
    ctx.ui.setTooltip(
      link,
      link.classList.contains('internal-link') ? ctx.i18n.t('view.link.disabled') : (link.dataset['href'] ?? ''),
    );
  });

  root.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((link) => {
    const href = link.getAttribute('href')?.trim() ?? '';
    if (href.startsWith('#')) return;
    if (EXTERNAL.test(href)) {
      link.classList.add('external-link');
      ctx.ui.setTooltip(link, href);
      return;
    }
    link.classList.add('is-disabled');
    link.setAttribute('aria-disabled', 'true');
    const scheme = /^[a-z][a-z0-9+.-]*:/i.test(href);
    ctx.ui.setTooltip(link, scheme ? href : ctx.i18n.t('view.link.disabled'));
  });

  const follow = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href]');
    if (!link || !root.contains(link)) return;
    event.preventDefault();
    if (event.button > 1 || link.classList.contains('is-disabled')) return;
    if (link.classList.contains('tag')) {
      const tag = link.dataset['tag'];
      ctx.events.emit('search:open', { query: tag ? `#${tag}` : (link.textContent ?? '') });
      return;
    }
    const href = link.getAttribute('href')?.trim() ?? '';
    if (href.startsWith('#')) {
      const found = ctx.view.scrollToAnchor(link.dataset['href'] ?? href, { flash: true });
      if (!found) ctx.events.emit('notice', { kind: 'warning', message: ctx.i18n.t('view.link.missingAnchor') });
    } else if (EXTERNAL.test(href)) {
      void ctx.api.openExternal(href).catch((error: unknown) => {
        console.error('[itzli] failed to open external link', error);
        ctx.events.emit('notice', { kind: 'error', message: ctx.i18n.t('view.link.openError') });
      });
    }
  };
  root.addEventListener('click', follow);
  root.addEventListener('auxclick', follow);
}
