import type { AppContext } from '../lib/context';
import { el } from '../lib/dom';
import { hydrateIcons } from '../lib/icons';
import { setupLinks } from './links';

const REF = 'sup.footnote-ref[data-footnote-id]';
const POPOVER_ID = 'itzli-footnote-popover';

export function setupFootnotes(ctx: AppContext, root: HTMLElement, footnotes: Record<string, string>): () => void {
  let target: HTMLElement | null = null;
  let popover: HTMLElement | null = null;
  let describedLink: HTMLElement | null = null;
  let startTimer = 0;
  let closeTimer = 0;

  const close = (): void => {
    window.clearTimeout(startTimer);
    window.clearTimeout(closeTimer);
    describedLink?.removeAttribute('aria-describedby');
    describedLink = null;
    popover?.remove();
    popover = null;
    target = null;
  };
  if (!Object.keys(footnotes).length) return close;

  const leave = (event: MouseEvent | FocusEvent): void => {
    const next = event.relatedTarget;
    if (next instanceof Node && (target?.contains(next) || popover?.contains(next))) return;
    window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(close, 100);
  };

  const escape = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && target) {
      close();
      event.preventDefault();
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
    hydrateIcons(content);
    overlay.addEventListener('mouseover', () => window.clearTimeout(closeTimer));
    overlay.addEventListener('mouseout', leave);
    overlay.addEventListener('focusin', () => window.clearTimeout(closeTimer));
    overlay.addEventListener('focusout', leave);
    overlay.addEventListener('keydown', escape);
    overlay.addEventListener('click', close);

    const link = reference.querySelector<HTMLElement>('.footnote-link');
    if (link && !link.hasAttribute('aria-describedby')) {
      describedLink = link;
      link.setAttribute('aria-describedby', POPOVER_ID);
    }

    const anchor = reference.getBoundingClientRect();
    const bounds = overlay.getBoundingClientRect();
    const margin = 8;
    const below = anchor.bottom + margin;
    const top = below + bounds.height <= window.innerHeight - margin ? below : anchor.top - bounds.height - margin;
    const maxLeft = window.innerWidth - bounds.width - margin;
    overlay.style.left = `${Math.max(margin, Math.min(anchor.left, maxLeft))}px`;
    overlay.style.top = `${Math.max(margin, top)}px`;
  };

  const enter = (event: Event): void => {
    const reference = event.target instanceof Element ? event.target.closest<HTMLElement>(REF) : null;
    if (!reference || !root.contains(reference)) return;
    window.clearTimeout(closeTimer);
    if (target === reference) return;
    close();
    const id = reference.dataset['footnoteId'];
    if (!id || !Object.hasOwn(footnotes, id)) return;
    target = reference;
    startTimer = window.setTimeout(() => show(reference, footnotes[id]), 300);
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
  root.addEventListener('keydown', escape);
  root.addEventListener('scroll', close, { passive: true });
  return close;
}
