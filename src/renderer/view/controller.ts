import type { Settings } from '../../shared/settings';
import type { DocumentPayload, PdfExportOptions, ViewMode, ViewState } from '../../shared/types';
import { renderMarkdown } from '../core/markdown';
import type { HeadingInfo, RenderResult } from '../core/markdown/types';
import type { AppContext, SourceViewApi, ViewController } from '../lib/context';
import { el } from '../lib/dom';
import { hydrateIcons } from '../lib/icons';
import { setupCode } from './code';
import { setupLinks } from './links';
import { setupMedia } from './media';
import { mountProperties, updatePropertiesCollapse } from './properties';
import { TaskCheckboxes } from './tasks';
import { DocumentFolds, type MountedSection } from './folds';
import { capturePosition, sectionAtLine, viewportTop, type ScrollPosition } from './position';

const RENDER_SETTINGS: (keyof Settings)[] = [
  'strictLineBreaks', 'loadRemoteImages', 'allowIframes', 'readableLineLength', 'showInlineTitle',
  'foldHeading', 'foldIndent', 'showIndentationGuides', 'propertiesInDocument',
  'allowTaskToggle', 'language',
];

type JumpOptions = { flash?: boolean };
type RenderReason = 'load' | 'change' | 'settings';

export class ViewControllerImpl implements ViewController {
  private mode: ViewMode;
  private tasks: TaskCheckboxes;
  private doc: DocumentPayload | null = null;
  private result: RenderResult | null = null;
  private readingView: HTMLElement;
  private previewView: HTMLElement | null = null;
  private sourceView: SourceViewApi | null = null;
  private sourceCssClasses: string[] = [];
  private sections: MountedSection[] = [];
  private visibleSections: MountedSection[] = [];
  private sectionIndex = new Map<Element, number>();
  private headings = new Map<string, MountedSection>();
  private folds: DocumentFolds | null = null;
  private activeHeading: string | null = null;
  private pendingSourceLine = 0;
  private scrollFrame = 0;
  private saveTimer = 0;

  constructor(private ctx: AppContext) {
    this.mode = ctx.settings.get().defaultView;
    this.tasks = new TaskCheckboxes(ctx);
    this.readingView = el('div', { cls: 'markdown-reading-view', parent: ctx.layout.readingContainer });
    this.syncMode();
    ctx.layout.sourceContainer.addEventListener('scroll', this.onScroll, { capture: true, passive: true });
    ctx.events.on('doc:loaded', ({ doc, viewState }) => this.render(doc, 'load', viewState));
    ctx.events.on('doc:changed', ({ doc }) => this.render(doc, 'change'));
    ctx.events.on('settings:changed', ({ settings, prev }) => {
      if (this.doc && RENDER_SETTINGS.some((key) => settings[key] !== prev[key])) this.render(this.doc, 'settings');
      else if (this.previewView && settings.propertiesCollapsed !== prev.propertiesCollapsed) {
        updatePropertiesCollapse(this.previewView, settings.propertiesCollapsed);
      }
      if (prev.restoreViewState && !settings.restoreViewState) window.clearTimeout(this.saveTimer);
    });
    window.addEventListener('beforeunload', () => this.saveViewState());
  }

  private render(doc: DocumentPayload, reason: RenderReason, viewState: ViewState | null = null): void {
    const settings = this.ctx.settings.get();
    const sameDocument = this.doc?.path === doc.path;
    const prevMode = this.mode;
    const saved = settings.restoreViewState ? viewState : null;
    const position = sameDocument ? this.getPosition() : {
      line: saved?.scrollLine ?? 0, offset: saved?.scrollOffset ?? 0,
    };
    const savedFolds = sameDocument ? this.folds?.snapshot() ?? [] : [];
    const updateSource = !sameDocument || this.doc?.content !== doc.content;
    window.clearTimeout(this.saveTimer);
    this.doc = doc;
    if (!sameDocument) {
      this.mode = saved?.mode ?? settings.defaultView;
      this.activeHeading = null;
    }

    const result = renderMarkdown(doc.content, {
      strictLineBreaks: settings.strictLineBreaks,
      loadRemoteImages: settings.loadRemoteImages,
      allowIframes: settings.allowIframes,
      docDir: doc.dir,
    });
    this.result = result;
    const preview = el('div', { cls: ['markdown-preview-view', 'markdown-rendered'], attr: { tabindex: 0 } });
    preview.classList.toggle('is-readable-line-width', settings.readableLineLength);
    preview.classList.toggle('allow-fold-headings', settings.foldHeading);
    preview.classList.toggle('allow-fold-lists', settings.foldIndent);
    preview.classList.toggle('show-indentation-guide', settings.showIndentationGuides);
    preview.classList.toggle('show-properties', settings.propertiesInDocument === 'visible');
    preview.classList.add(...this.documentClasses());
    const sizer = el('div', { cls: ['markdown-preview-sizer', 'markdown-preview-section'], parent: preview });
    const header = el('div', { cls: 'mod-header', parent: sizer });
    if (settings.showInlineTitle) {
      el('div', { cls: 'inline-title', text: doc.name, attr: { dir: 'auto' }, parent: header });
    }
    mountProperties(this.ctx, header, result.frontmatter);
    this.headings.clear();
    this.sectionIndex.clear();
    this.sections = result.sections.map((section, index) => {
      const element = el('div', {
        cls: section.className,
        attr: { 'data-line': section.lineStart, 'data-block-id': section.blockId },
        parent: sizer,
      });
      element.innerHTML = section.html;
      const mounted = { element, section };
      this.sectionIndex.set(element, index);
      if (section.headingId) this.headings.set(section.headingId, mounted);
      return mounted;
    });
    const footer = el('div', { cls: 'mod-footer', parent: sizer });
    if (result.footnotesHtml) footer.innerHTML = result.footnotesHtml;

    const hadFocus = this.previewView?.contains(document.activeElement);
    this.readingView.replaceChildren(preview);
    this.previewView = preview;
    preview.addEventListener('scroll', this.onScroll, { passive: true });
    this.folds = new DocumentFolds(this.sections, settings, savedFolds, () => {
      this.visibleSections = this.sections.filter(({ element }) => !element.classList.contains('fold-hidden'));
    });

    this.folds.installControls(this.ctx);
    this.tasks.mount(preview, doc);
    setupLinks(this.ctx, preview);
    setupMedia(this.ctx, preview, doc.path);
    setupCode(this.ctx, preview);
    hydrateIcons(preview);

    this.syncMode();
    if (updateSource) this.sourceView?.setContent(doc.content);
    this.syncSourceClasses();
    this.restorePosition(position);
    if (hadFocus && this.mode === 'reading') preview.focus({ preventScroll: true });
    if (this.mode !== prevMode) this.ctx.events.emit('view:modeChanged', { mode: this.mode });
    this.ctx.events.emit('view:rendered', { result, reason });
    this.reportScroll();
  }

  private documentClasses(): string[] {
    return (this.result?.frontmatter?.cssclasses ?? []).flatMap((value) => value.split(/\s+/)).filter(Boolean);
  }

  private syncSourceClasses(): void {
    const root = this.ctx.layout.sourceContainer.querySelector('.markdown-source-view');
    if (!root) return;
    root.classList.remove(...this.sourceCssClasses);
    this.sourceCssClasses = this.documentClasses().filter((cls) => !root.classList.contains(cls));
    root.classList.add(...this.sourceCssClasses);
  }

  getMode(): ViewMode {
    return this.mode;
  }

  private syncMode(): void {
    const { leafContent, readingContainer, sourceContainer } = this.ctx.layout;
    const reading = this.mode === 'reading';
    leafContent.dataset['mode'] = reading ? 'preview' : 'source';
    readingContainer.hidden = !reading;
    sourceContainer.hidden = reading;
  }

  setMode(mode: ViewMode): void {
    if (mode === this.mode) return;
    const line = this.getTopLine();
    this.mode = mode;
    this.syncMode();
    this.restorePosition({ line, offset: 0 });
    this.ctx.events.emit('view:modeChanged', { mode });
    this.reportScroll();
    this.saveViewState();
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

  private getPosition(): ScrollPosition {
    if (this.mode === 'source') {
      return { line: this.sourceView?.getTopLine() ?? this.pendingSourceLine, offset: 0 };
    }
    return this.previewView ? capturePosition(this.previewView, this.visibleSections) : { line: 0, offset: 0 };
  }

  private restorePosition({ line, offset }: ScrollPosition): void {
    if (this.mode === 'source') {
      this.pendingSourceLine = line;
      this.sourceView?.scrollToLine(line);
      return;
    }
    const preview = this.previewView;
    if (!preview) return;
    const target = sectionAtLine(this.visibleSections, line);
    if (!target || (!line && !offset)) {
      preview.scrollTop = offset;
      return;
    }
    preview.scrollTop += target.element.getBoundingClientRect().top - viewportTop(preview) + offset;
  }

  getTopLine(): number {
    return this.getPosition().line;
  }

  scrollToLine(line: number, opts?: JumpOptions): void {
    if (this.mode === 'source') {
      this.restorePosition({ line, offset: 0 });
      this.reportScroll();
      return;
    }
    const section = sectionAtLine(this.sections, line);
    if (section) this.reveal(section.element, { ...opts, center: false });
  }

  scrollToHeading(id: string, opts?: JumpOptions): boolean {
    const target = this.headings.get(id);
    if (!target) return false;
    if (this.mode === 'source') this.scrollToLine(target.section.lineStart);
    else this.reveal(target.element.querySelector('h1,h2,h3,h4,h5,h6') ?? target.element, { ...opts, center: false });
    return true;
  }

  scrollToAnchor(anchor: string, opts?: JumpOptions): boolean {
    if (!this.previewView) return false;
    let fragment = anchor.replace(/^#/, '');
    try {
      fragment = decodeURIComponent(fragment);
    } catch {
      // A raw heading may contain a literal percent sign.
    }
    if (!fragment) return false;
    if (fragment.startsWith('^')) {
      const target = Array.from(this.previewView.querySelectorAll<HTMLElement>('[data-block-id]'))
        .find((element) => element.dataset['blockId'] === fragment.slice(1));
      return target ? this.jumpToElement(target, opts) : false;
    }
    if (this.scrollToHeading(fragment, opts)) return true;
    const heading = this.headingByText(fragment);
    if (heading && this.scrollToHeading(heading.id, opts)) return true;
    const target = document.getElementById(fragment);
    return target && this.previewView.contains(target) ? this.jumpToElement(target, opts) : false;
  }

  private headingByText(fragment: string): HeadingInfo | undefined {
    const headings = this.result?.headings ?? [];
    const text = fragment.trim().toLowerCase();
    const exact = headings.find((heading) => heading.text.toLowerCase() === text);
    if (exact || !text.includes('#')) return exact;
    const path = text.split('#').map((part) => part.trim());
    const parents: HeadingInfo[] = [];
    for (const heading of headings) {
      while (parents.length && parents[parents.length - 1].level >= heading.level) parents.pop();
      parents.push(heading);
      if (parents.length >= path.length && parents.slice(-path.length).every(
        (part, index) => part.text.toLowerCase() === path[index],
      )) return heading;
    }
  }

  private jumpToElement(target: HTMLElement, opts?: JumpOptions): boolean {
    if (this.mode === 'source') {
      const line = target.closest<HTMLElement>('[data-line]')?.dataset['line'];
      if (line === undefined) return false;
      this.scrollToLine(Number(line));
    } else {
      this.reveal(target, { ...opts, center: false });
    }
    return true;
  }

  reveal(node: Node, opts?: JumpOptions & { center?: boolean }): void {
    const target = node instanceof Element ? node : node.parentElement;
    if (!target || !this.previewView?.contains(target)) return;
    let section: Element | null = target;
    while (section && !this.sectionIndex.has(section)) section = section.parentElement;
    this.folds?.reveal(target, section ? this.sectionIndex.get(section) ?? -1 : -1);
    target.scrollIntoView({ block: opts?.center === false ? 'start' : 'center', inline: 'nearest' });
    this.onScroll();
  }

  foldAll(): void {
    this.folds?.setAll(true);
    this.onScroll();
  }

  unfoldAll(): void {
    this.folds?.setAll(false);
    this.onScroll();
  }

  private onScroll = (): void => {
    if (this.scrollFrame) return;
    this.scrollFrame = window.requestAnimationFrame(() => {
      this.scrollFrame = 0;
      this.reportScroll();
    });
  };

  private reportScroll(): void {
    if (!this.doc) return;
    const topLine = this.getTopLine();
    this.ctx.events.emit('view:scroll', { topLine });
    const headings = this.result?.headings ?? [];
    let lo = 0;
    let hi = headings.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (headings[mid].line <= topLine) lo = mid + 1;
      else hi = mid;
    }
    const id = headings[lo - 1]?.id ?? null;
    if (id !== this.activeHeading) {
      this.activeHeading = id;
      this.ctx.events.emit('view:activeHeading', { id });
    }
    window.clearTimeout(this.saveTimer);
    if (this.ctx.settings.get().restoreViewState) {
      this.saveTimer = window.setTimeout(() => this.saveViewState(), 150);
    }
  }

  private saveViewState(): void {
    window.clearTimeout(this.saveTimer);
    if (!this.doc || !this.ctx.settings.get().restoreViewState) return;
    const { line, offset } = this.getPosition();
    this.ctx.api.saveViewState(this.doc.path, {
      mode: this.mode, scrollLine: line, scrollOffset: offset, updatedAt: Date.now(),
    });
  }

  async prepareForPrint(_opts: PdfExportOptions): Promise<void> {}
  restoreAfterPrint(): void {}

  registerSourceView(view: SourceViewApi): void {
    if (view === this.sourceView) return;
    this.sourceView?.destroy();
    this.sourceView = view;
    this.sourceCssClasses = [];
    view.mount(this.ctx.layout.sourceContainer);
    if (this.doc) {
      view.setContent(this.doc.content);
      this.syncSourceClasses();
      if (this.mode === 'source') view.scrollToLine(this.pendingSourceLine);
    }
  }
}
