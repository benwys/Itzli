import DOMPurify from 'dompurify';
import type { AppContext } from '../lib/context';
import { el } from '../lib/dom';
import { errorMessage } from './diagrams';
import type * as MathJax from './mathjax';

let library: Promise<typeof MathJax> | undefined;

export class MathFormulas {
  private observer?: IntersectionObserver;
  private pending = new Map<Element, Promise<void> | null>();
  private disposed = false;

  constructor(
    private ctx: AppContext,
    root: HTMLElement,
  ) {
    for (const formula of root.querySelectorAll('.math:is(.math-inline, .math-block)')) {
      this.pending.set(formula, null);
    }
    if (!this.pending.size) return;
    if (typeof IntersectionObserver === 'undefined') {
      void this.typesetAll();
      return;
    }
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) void this.typeset(entry.target);
        }
      },
      { root, rootMargin: '200px 0px' },
    );
    for (const formula of this.pending.keys()) this.observer.observe(formula);
  }

  private typeset(formula: Element): Promise<void> {
    const pending = this.pending.get(formula);
    if (pending) return pending;
    if (this.disposed || !this.pending.has(formula)) return Promise.resolve();
    this.observer?.unobserve(formula);
    library ??= import('./mathjax');
    const task = library
      .then(({ mathSvg }) => {
        if (this.disposed) return;
        const source = formula.textContent ?? '';
        const display = formula.classList.contains('math-block');
        const svg = DOMPurify.sanitize(mathSvg(source, display), {
          USE_PROFILES: { svg: true },
          RETURN_DOM_FRAGMENT: true,
        });
        const container = document.createElement('mjx-container');
        container.setAttribute('role', 'img');
        container.setAttribute('aria-label', source);
        if (display) container.setAttribute('display', 'true');
        container.append(svg);
        formula.replaceChildren(container);
        formula.classList.add('is-loaded');
      })
      .catch((error: unknown) => {
        if (this.disposed) return;
        formula.classList.add('math-error', 'is-loaded');
        formula.append(
          ' ',
          el('span', {
            cls: 'math-error-message',
            text: this.ctx.i18n.t('view.math.error', { message: errorMessage(error) }),
          }),
        );
      })
      .finally(() => this.pending.delete(formula));
    this.pending.set(formula, task);
    return task;
  }

  async typesetAll(): Promise<void> {
    await Promise.all(Array.from(this.pending.keys(), (formula) => this.typeset(formula)));
  }

  dispose(): void {
    this.disposed = true;
    this.observer?.disconnect();
    this.pending.clear();
  }
}
