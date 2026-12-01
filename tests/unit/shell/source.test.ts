// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { install as installShell } from '../../../src/renderer/ui/shell';
import { createSourceView, install as installSourceView } from '../../../src/renderer/ui/source';
import { SourceSearchController } from '../../../src/renderer/ui/search/source-search';
import { install as installView } from '../../../src/renderer/view';
import { createTestContext, makeDoc } from './test-ctx';

beforeAll(() => {
  if (typeof Range !== 'undefined' && !Range.prototype.getClientRects) {
    Range.prototype.getClientRects = () =>
      ({
        length: 0,
        item: () => null,
        [Symbol.iterator]: function* () {},
      }) as DOMRectList;
  }
  if (typeof Range !== 'undefined' && !Range.prototype.getBoundingClientRect) {
    Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
  }
});

async function waitForEditor(sourceContainer: HTMLElement, timeoutMs = 2000): Promise<HTMLElement> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const cm = sourceContainer.querySelector<HTMLElement>('.cm-editor');
    if (cm) return cm;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error('Timed out waiting for CodeMirror .cm-editor to mount');
}

describe('CodeMirror 6 read-only source view (ui/source)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('mounts .markdown-source-view immediately without eagerly loading CM6 in reading mode, and queues scrollToLine', async () => {
    const doc = makeDoc({ content: '# Heading\n\nLine 2\nLine 3\nLine 4\n' });
    const { ctx, viewMock } = createTestContext({ doc, settings: { defaultView: 'reading' } });
    installShell(ctx);
    ctx.view = viewMock;

    const sourceView = createSourceView(ctx);
    sourceView.mount(ctx.layout.sourceContainer);
    ctx.layout.sourceContainer.hidden = true;
    sourceView.setContent(doc.content);

    // Immediate DOM contract without CM6 loaded yet
    const root = ctx.layout.sourceContainer.querySelector<HTMLElement>('.markdown-source-view.mod-cm6');
    expect(root).not.toBeNull();
    expect(root?.classList.contains('is-readable-line-width')).toBe(true);
    expect(sourceView.getEditorView()).toBeNull();
    expect(ctx.layout.sourceContainer.querySelector('.cm-editor')).toBeNull();

    // Synchronous scroll queue before CM6 init
    sourceView.scrollToLine(3);
    expect(sourceView.getTopLine()).toBe(3);

    // Out-of-range line clamps cleanly
    sourceView.scrollToLine(999);
    expect(sourceView.getTopLine()).toBe(5);

    sourceView.destroy();
    expect(ctx.layout.sourceContainer.querySelector('.markdown-source-view')).toBeNull();
  });

  it('loads CM6 read-only lazily in source mode, updates content, and toggles line numbers and readable width live', async () => {
    const doc = makeDoc({
      content: '# Title\n\nSome **bold** and `code` text.\n\n- item 1\n- item 2\n',
    });
    const { ctx, viewMock } = createTestContext({
      doc,
      settings: { defaultView: 'source', showLineNumbers: false, readableLineLength: true },
    });
    installShell(ctx);
    ctx.view = viewMock;

    const sourceView = createSourceView(ctx);
    sourceView.mount(ctx.layout.sourceContainer);
    sourceView.setContent(doc.content);

    const view = await sourceView.whenReady();
    expect(view).not.toBeNull();
    expect(sourceView.getEditorView()).toBe(view);
    expect(view?.state.readOnly).toBe(true);
    expect(view?.contentDOM.getAttribute('contenteditable')).not.toBe('true');
    expect(view?.state.doc.toString()).toBe(doc.content);

    // Scroll container is CM6 scrollDOM and focusable
    expect(sourceView.getScrollContainer()).toBe(view?.scrollDOM);
    expect(view?.scrollDOM.tabIndex).toBe(0);

    // Line numbers off by default, toggled on/off live via settings
    expect(ctx.layout.sourceContainer.querySelector('.cm-lineNumbers')).toBeNull();
    await ctx.settings.update({ showLineNumbers: true });
    expect(ctx.layout.sourceContainer.querySelector('.cm-lineNumbers')).not.toBeNull();
    expect(
      ctx.layout.sourceContainer.querySelector('.markdown-source-view')?.classList.contains('show-line-numbers'),
    ).toBe(true);

    await ctx.settings.update({ showLineNumbers: false, readableLineLength: false });
    expect(ctx.layout.sourceContainer.querySelector('.cm-lineNumbers')).toBeNull();
    expect(
      ctx.layout.sourceContainer.querySelector('.markdown-source-view')?.classList.contains('is-readable-line-width'),
    ).toBe(false);

    // Updating content while read-only works seamlessly
    sourceView.setContent('# Updated\n\nNew body\n');
    expect(view?.state.doc.toString()).toBe('# Updated\n\nNew body\n');

    // Selection in CM6 emits selection:changed
    let lastSelection = '';
    ctx.events.on('selection:changed', ({ text }) => {
      lastSelection = text;
    });
    view?.dispatch({ selection: { anchor: 2, head: 9 } });
    expect(lastSelection).toBe('Updated');

    sourceView.destroy();
    expect(sourceView.getEditorView()).toBeNull();
  });

  it('integrates with ViewControllerImpl (cssclasses, mode sync A-08) and W6 SourceSearchController (§5.7)', async () => {
    const doc = makeDoc({
      content:
        '---\ncssclasses:\n  - custom-src\n---\n# Section One\n\nFind this needle here.\n\n## Section Two\n\nAnother needle.\n',
    });
    const { ctx } = createTestContext({ doc, settings: { defaultView: 'reading' } });
    installShell(ctx);
    installView(ctx);
    installSourceView(ctx);
    ctx.start();

    // Still in reading mode: cssclasses applied to .markdown-source-view, CM6 not mounted yet
    const sourceRoot = ctx.layout.sourceContainer.querySelector<HTMLElement>('.markdown-source-view.mod-cm6')!;
    expect(sourceRoot).not.toBeNull();
    expect(sourceRoot.classList.contains('custom-src')).toBe(true);
    expect(ctx.layout.sourceContainer.querySelector('.cm-editor')).toBeNull();

    // Switch to source mode (Ctrl+E flow / A-08) -> CM6 mounts lazily
    ctx.view.setMode('source');
    const cmEditor = await waitForEditor(ctx.layout.sourceContainer);
    expect(cmEditor).not.toBeNull();
    expect(ctx.layout.leafContent.dataset['mode']).toBe('source');

    // Scroll to heading line in source mode & round-trip getTopLine
    ctx.view.scrollToLine(8);
    expect(ctx.view.getTopLine()).toBe(8);

    // W6 SourceSearchController finds and highlights matches in our CM6 editor via EditorView.findFromDOM
    const search = new SourceSearchController();
    const res = await search.search(ctx.layout.sourceContainer, 'needle', false);
    expect(res).toEqual({ ready: true, count: 2 });
    const highlighted = await search.highlightAndScroll(ctx.layout.sourceContainer, 0, true);
    expect(highlighted).toBe(true);
    expect(ctx.layout.sourceContainer.querySelectorAll('.cm-searchMatch').length).toBeGreaterThanOrEqual(1);
    expect(ctx.layout.sourceContainer.querySelector('.cm-searchMatch-selected')).not.toBeNull();

    search.clear(ctx.layout.sourceContainer);
    expect(ctx.layout.sourceContainer.querySelectorAll('.cm-searchMatch')).toHaveLength(0);

    // Switch back to reading mode (A-08 round-trip) and clean up CM6 view
    ctx.view.setMode('reading');
    expect(ctx.layout.leafContent.dataset['mode']).toBe('preview');
    const cleanup = createSourceView(ctx);
    ctx.view.registerSourceView(cleanup);
    cleanup.destroy();
  });
});
