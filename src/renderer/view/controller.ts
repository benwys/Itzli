/**
 * PHASE-0 STUB (owner: W3 / chatgpt-b). Mounts the sections returned by core/markdown into the reading
 * container following the DOM contract (SPEC §7.3). W3 implements the full controller: post-processors,
 * folding, scroll anchoring on re-render, source view switching, print preparation (SPEC §4.2, §5.3, §7.4).
 */
import type { PdfExportOptions, ViewMode } from '../../shared/types';
import { renderMarkdown } from '../core/markdown';
import type { RenderResult } from '../core/markdown/types';
import type { AppContext, SourceViewApi, ViewController } from '../lib/context';
import { el } from '../lib/dom';

export class ViewControllerImpl implements ViewController {
  private mode: ViewMode;
  private result: RenderResult | null = null;
  private readingView: HTMLElement | null = null;
  private previewView: HTMLElement | null = null;
  private sourceView: SourceViewApi | null = null;

  constructor(private ctx: AppContext) {
    this.mode = ctx.settings.get().defaultView;
    ctx.events.on('doc:loaded', ({ doc }) => this.render(doc.content, doc.name, doc.dir, 'load'));
    ctx.events.on('doc:changed', ({ doc }) => this.render(doc.content, doc.name, doc.dir, 'change'));
  }

  private render(content: string, name: string, dir: string, reason: 'load' | 'change' | 'settings'): void {
    const s = this.ctx.settings.get();
    const result = renderMarkdown(content, {
      strictLineBreaks: s.strictLineBreaks,
      loadRemoteImages: s.loadRemoteImages,
      allowIframes: s.allowIframes,
      docDir: dir,
    });
    this.result = result;
    if (!this.readingView) {
      this.readingView = el('div', { cls: 'markdown-reading-view', parent: this.ctx.layout.readingContainer });
    }
    const preview = el('div', { cls: ['markdown-preview-view', 'markdown-rendered', 'is-readable-line-width'] });
    const sizer = el('div', { cls: ['markdown-preview-sizer', 'markdown-preview-section'], parent: preview });
    const header = el('div', { cls: 'mod-header', parent: sizer });
    if (s.showInlineTitle) el('div', { cls: 'inline-title', text: name, attr: { dir: 'auto' }, parent: header });
    for (const section of result.sections) {
      const wrapper = el('div', { cls: section.className, attr: { 'data-line': section.lineStart }, parent: sizer });
      wrapper.innerHTML = section.html;
    }
    const footer = el('div', { cls: 'mod-footer', parent: sizer });
    if (result.footnotesHtml) footer.innerHTML = result.footnotesHtml;
    this.readingView.replaceChildren(preview);
    this.previewView = preview;
    this.sourceView?.setContent(content);
    this.ctx.events.emit('view:rendered', { result, reason });
  }

  getMode(): ViewMode {
    return this.mode;
  }
  setMode(mode: ViewMode): void {
    this.mode = mode;
    this.ctx.layout.leafContent.dataset['mode'] = mode === 'reading' ? 'preview' : 'source';
    this.ctx.events.emit('view:modeChanged', { mode });
  }
  toggleMode(): void {
    this.setMode(this.mode === 'reading' ? 'source' : 'reading');
  }
  getRenderResult(): RenderResult | null {
    return this.result;
  }
  getReadingRoot(): HTMLElement | null {
    return this.previewView;
  }
  getScrollContainer(): HTMLElement | null {
    return this.mode === 'source' ? (this.sourceView?.getScrollContainer() ?? null) : this.previewView;
  }
  getTopLine(): number {
    return 0;
  }
  scrollToLine(_line: number): void {}
  scrollToHeading(_id: string): boolean {
    return false;
  }
  scrollToAnchor(_anchor: string): boolean {
    return false;
  }
  reveal(node: Node): void {
    (node instanceof Element ? node : node.parentElement)?.scrollIntoView({ block: 'center' });
  }
  foldAll(): void {}
  unfoldAll(): void {}
  async prepareForPrint(_opts: PdfExportOptions): Promise<void> {}
  restoreAfterPrint(): void {}
  registerSourceView(view: SourceViewApi): void {
    this.sourceView = view;
    view.mount(this.ctx.layout.sourceContainer);
  }
}
