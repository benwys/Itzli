import { el } from '../../lib/dom';
import { setIcon } from '../../lib/icons';
import type { ModalHandle, ModalOptions } from '../../lib/ui-types';
import { closeMenus } from './menu';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

interface ModalStackEntry {
  dialogEl: HTMLElement;
  close: () => void;
}

const modalStack: ModalStackEntry[] = [];
let nextModalId = 1;

export function getFocusableElements(root: HTMLElement): HTMLElement[] {
  const candidates = root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
  const out: HTMLElement[] = [];
  for (const node of candidates) {
    if (node.hasAttribute('hidden') || node.closest('[hidden]')) continue;
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    out.push(node);
  }
  return out;
}

function pruneDisconnectedModals(): void {
  for (let i = modalStack.length - 1; i >= 0; i--) {
    if (!modalStack[i].dialogEl.isConnected) {
      modalStack.splice(i, 1);
    }
  }
}

function isTopModal(entry: ModalStackEntry): boolean {
  pruneDisconnectedModals();
  return modalStack.length > 0 && modalStack[modalStack.length - 1] === entry;
}

export interface DialogFrameOptions {
  dialogEl: HTMLElement;
  containerEl: HTMLElement;
  bgEl: HTMLElement;
  onClose?: () => void;
}

/**
 * Wires stack tracking, Escape/backdrop closing, focus trap, and focus restoration
 * for both regular modals (.modal) and prompt modals (.prompt).
 */
export function attachDialogBehavior(opts: DialogFrameOptions): () => void {
  closeMenus(false);
  const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  let closed = false;

  const onKeyDown = (e: KeyboardEvent): void => {
    if (!isTopModal(entry)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === 'Tab') {
      const focusables = getFocusableElements(opts.dialogEl);
      if (focusables.length === 0) {
        e.preventDefault();
        opts.dialogEl.focus({ preventScroll: true });
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !(active instanceof Node) || !opts.dialogEl.contains(active)) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (active === last || !(active instanceof Node) || !opts.dialogEl.contains(active)) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
    }
  };

  const onFocusIn = (e: FocusEvent): void => {
    if (!isTopModal(entry)) return;
    const target = e.target;
    if (target instanceof Node && opts.dialogEl.contains(target)) return;
    const focusables = getFocusableElements(opts.dialogEl);
    (focusables[0] ?? opts.dialogEl).focus({ preventScroll: true });
  };

  const close = (): void => {
    if (closed) return;
    closed = true;
    const idx = modalStack.indexOf(entry);
    if (idx >= 0) modalStack.splice(idx, 1);
    window.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('focusin', onFocusIn, true);
    opts.containerEl.remove();
    opts.onClose?.();
    if (modalStack.length === 0 && previouslyFocused?.isConnected) {
      previouslyFocused.focus({ preventScroll: true });
    } else if (modalStack.length > 0) {
      const top = modalStack[modalStack.length - 1].dialogEl;
      const focusables = getFocusableElements(top);
      (focusables[0] ?? top).focus({ preventScroll: true });
    }
  };

  pruneDisconnectedModals();
  const entry: ModalStackEntry = { dialogEl: opts.dialogEl, close };
  modalStack.push(entry);

  opts.bgEl.addEventListener('click', close);
  window.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('focusin', onFocusIn, true);

  return close;
}

export function openModal(opts: ModalOptions, getCloseLabel?: () => string): ModalHandle {
  const containerEl = el('div', { cls: 'modal-container', parent: document.body });
  const bgEl = el('div', { cls: 'modal-bg', parent: containerEl });
  const extraClasses = opts.className ? opts.className.split(/\s+/).filter(Boolean) : [];
  const modalEl = el('div', {
    cls: ['modal', ...extraClasses],
    attr: { role: 'dialog', 'aria-modal': 'true', tabindex: '-1' },
    parent: containerEl,
  });

  const closeBtn = el('div', {
    cls: 'modal-close-button',
    attr: { role: 'button', tabindex: '0', 'aria-label': getCloseLabel ? getCloseLabel() : 'Close' },
    parent: modalEl,
  });
  setIcon(closeBtn, 'x');

  if (opts.title) {
    const titleId = `itzli-modal-title-${nextModalId++}`;
    el('div', { cls: 'modal-title', text: opts.title, attr: { id: titleId }, parent: modalEl });
    modalEl.setAttribute('aria-labelledby', titleId);
  }

  const contentEl = el('div', { cls: 'modal-content', parent: modalEl });

  const close = attachDialogBehavior({
    dialogEl: modalEl,
    containerEl,
    bgEl,
    onClose: opts.onClose,
  });

  const handle: ModalHandle = { modalEl, contentEl, close };

  closeBtn.addEventListener('click', close);
  closeBtn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      close();
    }
  });

  opts.render(contentEl, handle);

  const active = document.activeElement;
  if (!(active instanceof Node) || !modalEl.contains(active)) {
    const contentFocusables = getFocusableElements(contentEl);
    (contentFocusables[0] ?? modalEl).focus({ preventScroll: true });
  }

  return handle;
}
