import type { AppContext } from '../lib/context';
import { el } from '../lib/dom';
import { hydrateIcons } from '../lib/icons';
import { setupCode } from './code';
import { setupLinks } from './links';
import { MathFormulas } from './math';
import { setupMedia } from './media';

const REF = 'sup.footnote-ref[data-footnote-id]';
const POPOVER_ID = 'itzli-footnote-popover';

export function setupFootnotes(
  ctx: AppContext,
  root: HTMLElement,
  footnotes: Record<string, string>,
  docPath: string,
): () => void {
  if (!Object.keys(footnotes).length) return () => {};
  const viewWindow = window;
  let target: HTMLElement | null = null;
  let popover: HTMLElement | null = null;
  let formulas: MathFormulas | null = null;
  let describedLink: HTMLElement | null = null;
  let startTimer = 0;
  let closeTimer = 0;

  const close = (): void => {
    viewWindow.clearTimeout(startTimer);
    viewWindow.clearTimeout(closeTimer);
    viewWindow.removeEventListener('keydown', escape, true);
    describedLink?.removeAttribute('aria-describedby');
    describedLink = null;
    formulas?.dispose();
    formulas = null;
    popover?.remove();
    popover = null;
    target = null;
  };

  const leave = (event: MouseEvent | FocusEvent): void => {
    const next = event.relatedTarget;
    if (next instanceof Node && (target?.contains(next) || popover?.contains(next))) return;
    viewWindow.clearTimeout(closeTimer);
    closeTimer = viewWindow.setTimeout(close, 100);
  };

  const escape = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && target) {
      const wasOpen = Boolean(popover);
      close();
      if (wasOpen) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
  };

  const show = (reference: HTMLElement, html: string): void => {
    if (target !== reference || !root.isConnected) return;
    const overlay = el('div', {
      cls: ['popover', 'hover-popover', 'footnote-popover'],
      attr: { id: POPOVER_ID, role: 'tooltip' },
      parent: document.body,
    });
    popover = overlay;
    const content = el('div', { cls: ['markdown-preview-view', 'markdown-rendered'], parent: overlay });
    content.innerHTML = html;
    setupLinks(ctx, content);
    setupMedia(ctx, content, docPath);
    setupCode(ctx, content);
    hydrateIcons(content);
    overlay.addEventListener('mouseover', () => viewWindow.clearTimeout(closeTimer));
    overlay.addEventListener('mouseout', leave);
    overlay.addEventListener('focusin', () => viewWindow.clearTimeout(closeTimer));
    overlay.addEventListener('focusout', leave);
    overlay.addEventListener('click', (event) => {
      if (event.target instanceof Element && event.target.closest('a[href]')) close();
    });

    const link = reference.querySelector<HTMLElement>('.footnote-link');
    if (link && !link.hasAttribute('aria-describedby')) {
      describedLink = link;
      link.setAttribute('aria-describedby', POPOVER_ID);
    }

    const position = (): void => {
      if (popover !== overlay) return;
      const anchor = reference.getBoundingClientRect();
      const bounds = overlay.getBoundingClientRect();
      const margin = 8;
      const below = anchor.bottom + margin;
      const top =
        below + bounds.height <= viewWindow.innerHeight - margin ? below : anchor.top - bounds.height - margin;
      const maxLeft = viewWindow.innerWidth - bounds.width - margin;
      overlay.style.left = `${Math.max(margin, Math.min(anchor.left, maxLeft))}px`;
      overlay.style.top = `${Math.max(margin, top)}px`;
    };
    position();
    if (content.querySelector('.math')) {
      formulas = new MathFormulas(ctx, content);
      void formulas.typesetAll().then(position);
    }
  };

  const enter = (event: Event): void => {
    const reference = event.target instanceof Element ? event.target.closest<HTMLElement>(REF) : null;
    if (!reference || !root.contains(reference)) return;
    viewWindow.clearTimeout(closeTimer);
    if (target === reference) return;
    close();
    const id = reference.dataset['footnoteId'];
    if (!id || !Object.hasOwn(footnotes, id)) return;
    target = reference;
    viewWindow.addEventListener('keydown', escape, true);
    startTimer = viewWindow.setTimeout(() => show(reference, footnotes[id]), 300);
  };

  root.addEventListener('mouseover', enter);
  root.addEventListener('mouseout', (event) => {
    if (event.target instanceof Element && target?.contains(event.target)) leave(event);
  });
  root.addEventListener('focusin', enter);
  root.addEventListener('focusout', (event) => {
    if (event.target instanceof Element && target?.contains(event.target)) leave(event);
  });
  root.addEventListener('click', close);
  root.addEventListener('scroll', close, { passive: true });
  return close;
}
