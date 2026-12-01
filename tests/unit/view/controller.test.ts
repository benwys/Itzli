// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderMarkdown } from '../../../src/renderer/core/markdown';
import type { Section } from '../../../src/renderer/core/markdown/types';
import { documentPayload, renderResult, viewHarness } from './harness';

vi.mock('../../../src/renderer/core/markdown', () => ({ renderMarkdown: vi.fn() }));

function heading(line: number, level: 1 | 2, id: string, text = id): Section {
  return {
    lineStart: line, lineEnd: line, level, headingId: id, kind: `h${level}`, className: `el-h${level}`,
    html: `<h${level} data-heading="${text}" id="${id}" dir="auto">${text}</h${level}>`,
  };
}

function paragraph(line: number, html: string, blockId?: string): Section {
  return { lineStart: line, lineEnd: line, kind: 'p', className: 'el-p', html, blockId };
}

function mockSections(sections: Section[]): void {
  vi.mocked(renderMarkdown).mockReturnValue(renderResult({
    sections,
    headings: sections.flatMap(({ level, headingId, lineStart, html }) => level && headingId
      ? [{ level, id: headingId, line: lineStart, text: html.match(/data-heading="([^"]*)"/)?.[1] ?? '' }]
      : []),
  }));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => window.setTimeout(() => cb(0), 16));
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('reading view controller', () => {
  it('mounts contract wrappers, applies settings and updates source document classes', async () => {
    const { ctx, view } = viewHarness({ readableLineLength: false, foldIndent: false });
    const mount = vi.fn((slot: HTMLElement) => {
      const root = document.createElement('div');
      root.className = 'markdown-source-view mod-cm6';
      slot.append(root);
    });
    const source = {
      mount, setContent: vi.fn(), getTopLine: () => 0, scrollToLine: vi.fn(),
      getScrollContainer: () => ctx.layout.sourceContainer, getEditorView: () => null, destroy: vi.fn(),
    };
    view.registerSourceView(source);
    vi.mocked(renderMarkdown).mockReturnValue(renderResult({
      frontmatter: {
        raw: '', lineStart: 0, lineEnd: 1, format: 'yaml', data: null, error: null,
        properties: [], cssclasses: ['doc-font sample'], tags: [],
      },
      sections: [paragraph(3, '<p>text</p>', 'block')],
      footnotesHtml: '<section class="footnotes"></section>',
    }));
    const doc = documentPayload('source text');
    ctx.events.emit('doc:loaded', { doc, viewState: null });

    const root = view.getReadingRoot()!;
    expect(root.className.split(' ')).toEqual(expect.arrayContaining([
      'markdown-preview-view', 'markdown-rendered', 'allow-fold-headings', 'show-indentation-guide',
      'show-properties', 'doc-font', 'sample',
    ]));
    expect(root.matches('.is-readable-line-width, .allow-fold-lists')).toBe(false);
    expect(root.querySelector('.mod-header .inline-title')?.textContent).toBe('note');
    expect(root.querySelector('.el-p[data-line="3"][data-block-id="block"] p')?.textContent).toBe('text');
    expect(root.querySelector('.mod-footer .footnotes')).toBeTruthy();
    expect(ctx.layout.sourceContainer.querySelector('.mod-cm6.doc-font.sample')).toBeTruthy();
    expect(source.setContent).toHaveBeenCalledWith(doc.content);

    mockSections([]);
    await ctx.settings.update({ showInlineTitle: false });
    expect(view.getReadingRoot()?.querySelector('.inline-title')).toBeNull();
    expect(ctx.layout.sourceContainer.querySelector('.mod-cm6')?.className).toBe('markdown-source-view mod-cm6');
    expect(source.setContent).toHaveBeenCalledTimes(1);
  });

  it('preserves the section and pixel offset when document geometry changes', () => {
    const { ctx, view, saveViewState } = viewHarness();
    mockSections([heading(1, 1, 'intro'), paragraph(6, '<p>body</p>')]);
    let oldPreview: HTMLElement | null = null;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const parent = this.closest<HTMLElement>('.markdown-preview-view');
      const line = Number(this.getAttribute('data-line'));
      const padding = oldPreview && parent !== oldPreview ? 40 : 0;
      const top = this === parent ? 0 : padding + line * 20 - (parent?.scrollTop ?? 0);
      return new DOMRect(0, top, 100, 40);
    });
    const doc = documentPayload();
    ctx.events.emit('doc:loaded', { doc, viewState: null });
    oldPreview = view.getReadingRoot()!;
    oldPreview.scrollTop = 137;
    expect(view.getTopLine()).toBe(6);

    mockSections([heading(1, 1, 'intro'), paragraph(6, '<p>changed body</p>')]);
    ctx.events.emit('doc:changed', { doc: { ...doc, content: 'changed body' } });
    expect(view.getReadingRoot()?.scrollTop).toBe(177);
    vi.advanceTimersByTime(150);
    expect(saveViewState).toHaveBeenCalledWith(doc.path, expect.objectContaining({ scrollLine: 6, scrollOffset: 17 }));

    saveViewState.mockClear();
    view.getReadingRoot()!.scrollTop = 188;
    ctx.events.emit('doc:loaded', {
      doc: documentPayload('', '/docs/other.md'),
      viewState: { scrollLine: 6, scrollOffset: 7, mode: 'reading', updatedAt: 0 },
    });
    expect(saveViewState).toHaveBeenCalledWith(doc.path, expect.objectContaining({ scrollLine: 6, scrollOffset: 28 }));
    expect(view.getReadingRoot()?.scrollTop).toBe(167);
  });

  it('ignores a pending state write or scroll report after view teardown', () => {
    const { ctx, view, saveViewState } = viewHarness();
    mockSections([paragraph(0, '<p>Note</p>')]);
    ctx.events.emit('doc:loaded', { doc: documentPayload(), viewState: null });
    const report = vi.fn();
    ctx.events.on('view:scroll', report);
    view.getReadingRoot()?.dispatchEvent(new Event('scroll'));
    ctx.layout.root.remove();
    vi.advanceTimersByTime(200);
    expect(saveViewState).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();
  });

  it('restores source mode and transfers the visible source line in both directions', () => {
    const { ctx, view } = viewHarness();
    mockSections([heading(0, 1, 'intro'), paragraph(5, '<p>body</p>')]);
    const modes = vi.fn();
    ctx.events.on('view:modeChanged', modes);
    const doc = documentPayload();
    ctx.events.emit('doc:loaded', {
      doc, viewState: { scrollLine: 5, scrollOffset: 0, mode: 'source', updatedAt: 0 },
    });
    const scrollToLine = vi.fn();
    view.registerSourceView({
      mount: vi.fn(), setContent: vi.fn(), getTopLine: () => 5, scrollToLine,
      getScrollContainer: () => ctx.layout.sourceContainer, getEditorView: () => null, destroy: vi.fn(),
    });
    expect(scrollToLine).toHaveBeenCalledWith(5);
    expect(ctx.layout.leafContent.dataset['mode']).toBe('source');
    expect(ctx.layout.readingContainer.hidden).toBe(true);
    expect(modes).toHaveBeenCalledWith({ mode: 'source' });
    vi.spyOn(view.getReadingRoot()!.querySelector('[data-line="5"]')!, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(0, 150, 100, 50));
    view.toggleMode();
    expect(view.getReadingRoot()?.scrollTop).toBe(150);
    expect(ctx.layout.sourceContainer.hidden).toBe(true);
    view.toggleMode();
    expect(scrollToLine).toHaveBeenLastCalledWith(5);
  });

  it('recovers folded headings by title after their lines move and reveals nested targets', () => {
    const { ctx, view } = viewHarness();
    mockSections([
      heading(0, 1, 'top'), heading(1, 2, 'sub'), paragraph(2, '<p>nested</p>', 'block'), heading(4, 1, 'end'),
    ]);
    const doc = documentPayload();
    ctx.events.emit('doc:loaded', { doc, viewState: null });
    view.foldAll();
    const root = view.getReadingRoot()!;
    expect(root.querySelector('[data-line="1"]')?.classList.contains('fold-hidden')).toBe(true);
    expect(root.querySelector('[data-line="4"]')?.classList.contains('fold-hidden')).toBe(false);

    mockSections([
      heading(0, 1, 'new'), heading(3, 1, 'top'), heading(4, 2, 'sub'), paragraph(5, '<p>nested</p>', 'block'),
      heading(7, 1, 'end'),
    ]);
    ctx.events.emit('doc:changed', { doc: { ...doc, content: 'changed' } });
    expect(view.getReadingRoot()?.querySelector('[data-line="0"]')?.classList.contains('is-collapsed')).toBe(false);
    expect(view.getReadingRoot()?.querySelector('[data-block-id="block"]')?.classList.contains('fold-hidden')).toBe(true);
    expect(view.scrollToAnchor('#^block')).toBe(true);
    expect(view.getReadingRoot()?.querySelectorAll('.fold-hidden')).toHaveLength(0);
  });

  it('resolves encoded headings, heading paths, slugs and footnote IDs', () => {
    const { ctx, view } = viewHarness();
    mockSections([
      heading(0, 1, 'nagłówek', 'Nagłówek'), heading(1, 2, 'pytanie', 'Pytanie'),
      heading(2, 1, 'inne', 'Inne'), heading(3, 2, 'pytanie-1', 'Pytanie'),
      paragraph(4, '<sup id="fnref-1">[1]</sup>'),
    ]);
    ctx.events.emit('doc:loaded', { doc: documentPayload(), viewState: null });
    expect(view.scrollToAnchor('#Nag%C5%82%C3%B3wek')).toBe(true);
    expect(view.scrollToAnchor('#Inne#Pytanie')).toBe(true);
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts.at(-1)).toMatchObject({ id: 'pytanie-1' });
    expect(view.scrollToAnchor('#pytanie')).toBe(true);
    expect(view.scrollToAnchor('#fnref-1')).toBe(true);
    expect(view.scrollToAnchor('#absent')).toBe(false);
  });
});
