import DOMPurify from 'dompurify';
import type * as Mermaid from 'mermaid';
import type { AppContext } from '../lib/context';
import { el } from '../lib/dom';

type Theme = 'default' | 'dark';

let configuredTheme: Theme | undefined;
let queue = Promise.resolve();
let library: Promise<typeof Mermaid> | undefined;

export function errorMessage(error: unknown): string {
  if (typeof error === 'object' && error && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }
  return String(error);
}

export class MermaidDiagrams {
  private roots: { element: HTMLElement; source: string }[];
  private observer: MutationObserver | undefined;
  private theme: Theme | undefined;
  private job = Promise.resolve();
  private print = false;
  private disposed = false;

  constructor(
    private ctx: AppContext,
    root: HTMLElement,
  ) {
    this.roots = Array.from(root.querySelectorAll<HTMLElement>('.block-language-mermaid')).flatMap((element) => {
      const code = element.querySelector('.mermaid-source > code');
      return code ? [{ element, source: code.textContent ?? '' }] : [];
    });
    if (!this.roots.length) return;
    this.observer = new MutationObserver(() => void this.render());
    this.observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    void this.render();
  }

  setPrintMode(print: boolean): Promise<void> {
    this.print = print;
    return this.render();
  }

  dispose(): void {
    this.disposed = true;
    this.observer?.disconnect();
  }

  private render(): Promise<void> {
    if (!this.roots.length || this.disposed) return Promise.resolve();
    const theme: Theme = this.print || !document.body.classList.contains('theme-dark') ? 'default' : 'dark';
    if (this.theme === theme) return this.job;
    this.theme = theme;

    const job = queue.then(async () => {
      if (!current()) return;
      for (const { element, source } of this.roots) {
        try {
          library ??= import('mermaid');
          const { default: mermaid } = await library;
          if (!current()) return;
          if (configuredTheme !== theme) {
            mermaid.initialize({
              startOnLoad: false,
              securityLevel: 'strict',
              htmlLabels: false,
              suppressErrorRendering: true,
              theme,
              secure: [
                ...new Set([
                  ...(mermaid.mermaidAPI.getSiteConfig().secure ?? []),
                  'theme',
                  'htmlLabels',
                  'dompurifyConfig',
                  'suppressErrorRendering',
                ]),
              ],
            });
            configuredTheme = theme;
          }
          const id = `itzli-diagram-${crypto.randomUUID()}`;
          const { svg } = await mermaid.render(id, source);
          if (!current()) return;
          const output = DOMPurify.sanitize(svg, {
            USE_PROFILES: { svg: true, svgFilters: true },
            FORBID_TAGS: ['a', 'foreignObject'],
            RETURN_DOM_FRAGMENT: true,
          });
          const diagram = el('div', { cls: 'mermaid' });
          diagram.append(output);
          element.replaceChildren(diagram);
        } catch (error) {
          if (!current()) return;
          element.replaceChildren(
            el('div', {
              cls: 'mermaid-error',
              text: this.ctx.i18n.t('view.diagram.error', { message: errorMessage(error) }),
            }),
          );
        }
      }
    });
    const current = (): boolean => !this.disposed && this.job === job;
    this.job = job;
    // Mermaid's site configuration is global. A second theme cannot initialize during a render.
    queue = job;
    return job;
  }
}
