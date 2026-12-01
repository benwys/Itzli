import type { AppContext } from '../lib/context';
import { el } from '../lib/dom';
import { setIcon } from '../lib/icons';
import { highlight } from './prism';

export function setupCode(ctx: AppContext, root: HTMLElement): void {
  for (const code of root.querySelectorAll<HTMLElement>('pre > code')) {
    const pre = code.parentElement;
    if (!pre || pre.matches('.mermaid-source')) continue;
    const raw = code.textContent ?? '';
    const button = el('button', { cls: 'copy-code-button', attr: { type: 'button' }, parent: pre });
    let resetTimer = 0;
    const display = (copied: boolean): void => {
      const label = ctx.i18n.t(copied ? 'view.code.copied' : 'view.code.copy');
      button.classList.toggle('is-copied', copied);
      button.setAttribute('aria-label', label);
      ctx.ui.setTooltip(button, label);
      setIcon(button, copied ? 'check' : 'copy');
    };
    display(false);
    button.addEventListener('click', () => {
      void ctx.api
        .clipboardWriteText(raw)
        .then(() => {
          if (!button.isConnected) return;
          display(true);
          window.clearTimeout(resetTimer);
          resetTimer = window.setTimeout(() => {
            if (button.isConnected) display(false);
          }, 1500);
        })
        .catch((error: unknown) => {
          console.error('[itzli] failed to copy code', error);
          ctx.events.emit('notice', { kind: 'error', message: ctx.i18n.t('view.code.copyError') });
        });
    });
    highlight(code, root);
  }
}
