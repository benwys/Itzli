// @vitest-environment jsdom
import { HighlightStyle, syntaxTree } from '@codemirror/language';
import { highlightTree, tags } from '@lezer/highlight';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import sourceCss from '../../../src/renderer/styles/modules/source.css?raw';
import { install as installContextMenu, selectAllInDocument } from '../../../src/renderer/ui/contextmenu';
import { install as installShell } from '../../../src/renderer/ui/shell';
import { createSourceView, install as installSourceView } from '../../../src/renderer/ui/source';
import { hasClosingFrontmatter } from '../../../src/renderer/ui/source/frontmatter';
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

  it('selects and copies the entire CodeMirror document in source mode via Select all and context menu', async () => {
    const lines = Array.from({ length: 120 }, (_, i) => `Line ${i + 1} content`).join('\n');
    const doc = makeDoc({ content: lines });
    const { ctx, mock } = createTestContext({ doc, settings: { defaultView: 'source' } });
    installShell(ctx);
    installView(ctx);
    installSourceView(ctx);
    installContextMenu(ctx);
    ctx.start();

    await waitForEditor(ctx.layout.sourceContainer);

    // Select all in source mode selects the full CM6 document even if DOM selection is cleared/truncated
    selectAllInDocument(ctx);
    document.getSelection()?.removeAllRanges();

    // Right-clicking (button=2 mousedown + contextmenu) preserves full CM6 selection and Copy writes full doc
    const cmContent = ctx.layout.sourceContainer.querySelector<HTMLElement>('.cm-content')!;
    cmContent.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 2 }));
    cmContent.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }),
    );

    const copyItem = document.querySelector<HTMLElement>('[data-menu-item-id="context:copy"]');
    expect(copyItem).not.toBeNull();
    copyItem?.click();
    expect(mock.api.clipboardWriteText).toHaveBeenCalledWith(lines);

    // Native copy event writes full document text to clipboardData
    const setData = vi.fn();
    const copyEvt = new Event('copy', { bubbles: true, cancelable: true });
    Object.defineProperty(copyEvt, 'clipboardData', { value: { setData } });
    document.dispatchEvent(copyEvt);
    expect(copyEvt.defaultPrevented).toBe(true);
    expect(setData).toHaveBeenCalledWith('text/plain', lines);

    // Left click clears full-doc selection
    cmContent.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    cmContent.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }),
    );
    expect(document.querySelector('[data-menu-item-id="context:copy"]')).toBeNull();

    // Clean up
    ctx.view.setMode('reading');
    const cleanup = createSourceView(ctx);
    ctx.view.registerSourceView(cleanup);
    cleanup.destroy();
  });

  it('enables text selection on .cm-content even when body sets user-select: none (#92)', async () => {
    const styleEl = document.createElement('style');
    styleEl.textContent = `body { user-select: none; }\n${sourceCss}`;
    document.head.append(styleEl);

    const doc = makeDoc({ content: '# Selectable\n\nSome text here.\n' });
    const { ctx } = createTestContext({ doc, settings: { defaultView: 'source' } });
    installShell(ctx);
    installView(ctx);
    installSourceView(ctx);
    ctx.start();

    await waitForEditor(ctx.layout.sourceContainer);
    const cmContent = ctx.layout.sourceContainer.querySelector<HTMLElement>('.cm-content')!;
    expect(window.getComputedStyle(document.body).userSelect).toBe('none');
    expect(window.getComputedStyle(cmContent).userSelect).toBe('text');

    styleEl.remove();
    ctx.view.setMode('reading');
    const cleanup = createSourceView(ctx);
    ctx.view.registerSourceView(cleanup);
    cleanup.destroy();
  });

  it('highlights YAML frontmatter keys, values, lists, and comments without misparsing [a, b] as a Markdown link (#155)', async () => {
    expect(hasClosingFrontmatter('---\ntitle: ok\n---\n')).toBe(true);
    expect(hasClosingFrontmatter('---\ntitle: ok\n...\n')).toBe(true);
    expect(hasClosingFrontmatter('---\n---\n')).toBe(true);
    expect(hasClosingFrontmatter('---\n# Only a horizontal rule\n')).toBe(false);
    expect(hasClosingFrontmatter('\n---\ntitle: not-first-line\n---\n')).toBe(false);

    const content = [
      '---',
      '# Frontmatter comment',
      'title: Itzli showcase',
      'tags:',
      '  - demo',
      '  - nested/tag',
      'aliases: [Showcase, Pokaz]',
      'rating: 4.5',
      'published: true',
      'created: 2026-12-01',
      'updated: 2026-12-01T18:30:00',
      'source: https://help.obsidian.md',
      'empty:',
      '---',
      '',
      '# Real Heading',
      '',
      '[Real Link](https://example.com)',
      '',
    ].join('\n');

    const doc = makeDoc({ content });
    const { ctx, viewMock } = createTestContext({ doc, settings: { defaultView: 'source' } });
    installShell(ctx);
    ctx.view = viewMock;

    const sourceView = createSourceView(ctx);
    sourceView.mount(ctx.layout.sourceContainer);
    sourceView.setContent(content);
    const view = await sourceView.whenReady();
    expect(view).not.toBeNull();

    const tree = syntaxTree(view!.state);
    const probeStyle = HighlightStyle.define([
      { tag: tags.processingInstruction, class: 'tok-fm-mark' },
      { tag: tags.comment, class: 'tok-comment' },
      { tag: tags.propertyName, class: 'tok-key' },
      { tag: tags.punctuation, class: 'tok-punct' },
      { tag: tags.string, class: 'tok-str' },
      { tag: tags.number, class: 'tok-num' },
      { tag: tags.bool, class: 'tok-bool' },
      { tag: tags.atom, class: 'tok-atom' },
      { tag: tags.url, class: 'tok-url' },
      { tag: tags.list, class: 'tok-list' },
      { tag: tags.link, class: 'tok-link' },
      { tag: tags.heading1, class: 'tok-h1' },
    ]);

    const tokens: [string, string][] = [];
    highlightTree(tree, probeStyle, (from, to, cls) => {
      tokens.push([cls, content.slice(from, to)]);
    });

    // YAML keys, values, lists, dates, booleans, numbers, comments, URLs highlighted cleanly
    expect(tokens).toContainEqual(['tok-fm-mark', '---']);
    expect(tokens).toContainEqual(['tok-comment', '# Frontmatter comment']);
    expect(tokens).toContainEqual(['tok-key', 'title']);
    expect(tokens).toContainEqual(['tok-str', 'Itzli showcase']);
    expect(tokens).toContainEqual(['tok-key', 'tags']);
    expect(tokens).toContainEqual(['tok-list', '-']);
    expect(tokens).toContainEqual(['tok-str', 'demo']);
    expect(tokens).toContainEqual(['tok-key', 'aliases']);
    expect(tokens).toContainEqual(['tok-str', 'Showcase']);
    expect(tokens).toContainEqual(['tok-str', 'Pokaz']);
    expect(tokens).toContainEqual(['tok-num', '4.5']);
    expect(tokens).toContainEqual(['tok-bool', 'true']);
    expect(tokens).toContainEqual(['tok-atom', '2026-12-01']);
    expect(tokens).toContainEqual(['tok-atom', '2026-12-01T18:30:00']);
    expect(tokens).toContainEqual(['tok-url', 'https://help.obsidian.md']);
    expect(tokens).toContainEqual(['tok-key', 'empty']);

    // '[Showcase, Pokaz]' is NOT parsed as a Markdown Link and closing '---' is NOT a SetextHeading
    const fmNodes: string[] = [];
    const fmEnd = content.indexOf('\n---\n') + 4;
    tree.iterate({
      from: 0,
      to: fmEnd,
      enter: (n) => {
        fmNodes.push(n.name);
      },
    });
    expect(fmNodes).toContain('Frontmatter');
    expect(fmNodes).not.toContain('Link');
    expect(fmNodes).not.toContain('SetextHeading2');
    expect(tokens.some(([cls, txt]) => cls.includes('tok-link') && txt.includes('Showcase'))).toBe(false);

    // Body Markdown after frontmatter still parses normally
    expect(tokens.some(([cls, txt]) => cls.includes('tok-h1') && txt.includes('Real Heading'))).toBe(true);
    expect(tokens.some(([cls, txt]) => cls.includes('tok-link') && txt.includes('Real Link'))).toBe(true);

    // Switching content via setContent to an unclosed '---' parses as HorizontalRule, not Frontmatter
    sourceView.setContent('---\n\n# Heading after HR\n');
    const hrNodes: string[] = [];
    syntaxTree(view!.state).iterate({
      enter: (n) => {
        hrNodes.push(n.name);
      },
    });
    expect(hrNodes).toContain('HorizontalRule');
    expect(hrNodes).not.toContain('Frontmatter');

    sourceView.destroy();
  });
});
