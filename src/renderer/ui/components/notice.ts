import { el } from '../../lib/dom';
import type { NoticeOptions } from '../../lib/ui-types';

const DEFAULT_TIMEOUT = 4000;
const ERROR_TIMEOUT = 8000;

function getNoticeContainer(): HTMLElement {
  const existing = document.body.querySelector(':scope > .notice-container');
  if (existing instanceof HTMLElement) return existing;
  return el('div', {
    cls: 'notice-container',
    attr: { role: 'region', 'aria-live': 'polite' },
    parent: document.body,
  });
}

export function showNotice(opts: NoticeOptions | string): HTMLElement {
  const o: NoticeOptions = typeof opts === 'string' ? { message: opts } : opts;
  const container = getNoticeContainer();
  const kindClass = o.kind ? `mod-${o.kind}` : '';
  const notice = el('div', {
    cls: ['notice', kindClass],
    attr: { role: o.kind === 'error' ? 'alert' : 'status' },
    parent: container,
  });

  el('div', { cls: 'notice-message', text: o.message, parent: notice });

  let timer: ReturnType<typeof setTimeout> | null = null;
  let dismissed = false;

  const dismiss = (): void => {
    if (dismissed) return;
    dismissed = true;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    notice.remove();
  };

  if (o.action) {
    const action = o.action;
    const btn = el('button', {
      cls: 'notice-action',
      text: action.label,
      attr: { type: 'button' },
      parent: notice,
    });
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      dismiss();
      action.run();
    });
  }

  notice.addEventListener('click', dismiss);

  const timeout = o.timeout ?? (o.kind === 'error' ? ERROR_TIMEOUT : DEFAULT_TIMEOUT);
  const startTimer = (): void => {
    if (timeout <= 0 || dismissed) return;
    timer = setTimeout(dismiss, timeout);
  };
  const pauseTimer = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  notice.addEventListener('mouseenter', pauseTimer);
  notice.addEventListener('mouseleave', startTimer);
  startTimer();

  return notice;
}
