import { el } from './dom';
import type { MenuItem, ModalHandle, ModalOptions, NoticeOptions, PromptOptions, UiServices } from './ui-types';

/**
 * PHASE-0 minimal UiServices so every module can be built before W5 delivers the real components.
 * Uses the DOM contract classes (SPEC §7.3.3). W5 replaces it by assigning `ctx.ui` in ui/shell.
 */
export function createFallbackUi(): UiServices {
  const closeMenus = (): void => document.querySelectorAll('.menu').forEach((m) => m.remove());

  const openModal = (opts: ModalOptions): ModalHandle => {
    const container = el('div', { cls: 'modal-container', parent: document.body });
    el('div', { cls: 'modal-bg', parent: container });
    const modalEl = el('div', { cls: ['modal', opts.className ?? ''], parent: container });
    const closeBtn = el('div', { cls: 'modal-close-button', text: '×', parent: modalEl });
    if (opts.title) el('div', { cls: 'modal-title', text: opts.title, parent: modalEl });
    const contentEl = el('div', { cls: 'modal-content', parent: modalEl });
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') handle.close();
    };
    const handle: ModalHandle = {
      modalEl,
      contentEl,
      close() {
        window.removeEventListener('keydown', onKey, true);
        container.remove();
        opts.onClose?.();
      },
    };
    closeBtn.addEventListener('click', () => handle.close());
    window.addEventListener('keydown', onKey, true);
    opts.render(contentEl, handle);
    return handle;
  };

  return {
    notice(opts: NoticeOptions | string) {
      const o = typeof opts === 'string' ? { message: opts } : opts;
      let container = document.querySelector('.notice-container');
      container ??= el('div', { cls: 'notice-container', parent: document.body });
      const n = el('div', { cls: ['notice', o.kind ? `mod-${o.kind}` : ''], text: o.message, parent: container });
      n.addEventListener('click', () => n.remove());
      const timeout = o.timeout ?? (o.kind === 'error' ? 8000 : 4000);
      if (timeout > 0) setTimeout(() => n.remove(), timeout);
    },
    showMenu(items: MenuItem[], at) {
      closeMenus();
      const menu = el('div', { cls: 'menu', parent: document.body });
      for (const item of items) {
        if ('separator' in item) {
          el('div', { cls: 'menu-separator', parent: menu });
          continue;
        }
        const row = el('div', { cls: ['menu-item', item.disabled ? 'is-disabled' : ''], parent: menu });
        el('div', { cls: 'menu-item-title', text: item.title, parent: row });
        row.addEventListener('click', () => {
          closeMenus();
          if (!item.disabled) item.run?.();
        });
      }
      const pos = at instanceof HTMLElement ? at.getBoundingClientRect() : { left: at.x, bottom: at.y };
      menu.style.position = 'fixed';
      menu.style.left = `${pos.left}px`;
      menu.style.top = `${pos.bottom}px`;
      setTimeout(() => document.addEventListener('click', closeMenus, { once: true }));
    },
    closeMenus,
    openModal,
    openPrompt<T>(opts: PromptOptions<T>) {
      return openModal({
        className: 'prompt',
        render(contentEl, handle) {
          const input = el('input', { cls: 'prompt-input', attr: { placeholder: opts.placeholder }, parent: contentEl });
          const results = el('div', { cls: 'prompt-results', parent: contentEl });
          const draw = (): void => {
            results.replaceChildren();
            for (const s of opts.getSuggestions(input.value)) {
              const row = el('div', { cls: 'suggestion-item', text: s.title, parent: results });
              row.addEventListener('click', (e) => {
                handle.close();
                opts.onChoose(s.item, e);
              });
            }
          };
          input.value = opts.initialQuery ?? '';
          input.addEventListener('input', draw);
          draw();
          input.focus();
        },
      });
    },
    setTooltip(target: HTMLElement, text: string | null) {
      if (text) target.setAttribute('aria-label', text);
      else target.removeAttribute('aria-label');
      target.title = text ?? '';
    },
  };
}
