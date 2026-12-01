// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { el } from '../../../src/renderer/lib/dom';
import { COMMAND_IDS } from '../../../src/renderer/ui/commands';
import { install as installSearch } from '../../../src/renderer/ui/search';
import {
  buildReadingTextIndex,
  createMatchRange,
  findReadingMatches,
} from '../../../src/renderer/ui/search/reading-search';
import { createMockContext } from './test-helpers';

class MockHighlight {
  ranges: AbstractRange[];
  constructor(...ranges: AbstractRange[]) {
    this.ranges = ranges;
  }
}

let mockHighlights: Map<string, MockHighlight>;

function buildSampleReadingDom(parent: HTMLElement): HTMLElement {
  const preview = el('div', { cls: ['markdown-preview-view', 'markdown-rendered'], parent });
  preview.innerHTML = `
    <div class="markdown-preview-sizer markdown-preview-section">
      <div class="mod-header">
        <div class="inline-title">Lorem Title</div>
        <div class="metadata-container">
          <div class="metadata-properties-heading">Properties</div>
          <div class="metadata-content">
            <div class="metadata-properties">
              <div class="metadata-property">
                <div class="metadata-property-key">tags</div>
                <div class="metadata-property-value">
                  <div class="multi-select-pill is-tag">#lorem</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="el-h2" data-line="5">
        <h2><div class="heading-collapse-indicator collapse-indicator">chevron</div>Section Lorem</h2>
      </div>
      <div class="el-p fold-hidden" data-line="6">
        <p>Folded <strong>Lorem</strong> ipsum paragraph.</p>
      </div>
      <div class="el-pre" data-line="8">
        <pre class="language-ts"><code>const x = "LOREM";</code><button class="copy-code-button">Copy lorem</button></pre>
      </div>
      <div class="el-div" data-line="10">
        <div class="callout is-collapsible is-collapsed" data-callout="faq">
          <div class="callout-title"><div class="callout-icon">icon</div><div class="callout-title-inner">Question</div><div class="callout-fold">fold</div></div>
          <div class="callout-content"><p>Hidden callout lorem text</p></div>
        </div>
      </div>
      <div class="mod-footer">
        <section class="footnotes">
          <ol>
            <li id="fn-1"><p>Footnote lorem end</p></li>
          </ol>
        </section>
      </div>
    </div>
  `;
  return preview;
}

describe('reading-search indexing and matching', () => {
  it('indexes inline title, visible properties, cross-inline markup, folded sections, callouts, footnotes while skipping UI', () => {
    document.body.innerHTML = '';
    const preview = buildSampleReadingDom(document.body);
    const index = buildReadingTextIndex(preview, { includeInlineTitle: true, includeProperties: true });

    expect(index.text).toContain('Lorem Title');
    expect(index.text).toContain('#lorem');
    expect(index.text).toContain('Folded Lorem ipsum paragraph.');
    expect(index.text).toContain('Hidden callout lorem text');
    expect(index.text).toContain('Footnote lorem end');

    // UI elements must be skipped.
    expect(index.text).not.toContain('Properties');
    expect(index.text).not.toContain('Copy lorem');
    expect(index.text).not.toContain('chevron');
    expect(index.text).not.toContain('fold');

    // Cross-inline-element match ("Folded Lorem ipsum" spans text + <strong> + text).
    const crossMatches = findReadingMatches(index, 'Folded Lorem ipsum', false);
    expect(crossMatches.length).toBe(1);
    const range = createMatchRange(index, crossMatches[0]);
    expect(range).not.toBeNull();
    expect(range!.toString()).toBe('Folded Lorem ipsum');

    // Case-insensitive vs case-sensitive.
    const ci = findReadingMatches(index, 'lorem', false);
    const cs = findReadingMatches(index, 'LOREM', true);
    expect(ci.length).toBe(7); // Title, #lorem, Section Lorem, Folded Lorem, code LOREM, callout lorem, footnote lorem
    expect(cs.length).toBe(1);
  });

  it('respects includeInlineTitle and includeProperties flags', () => {
    document.body.innerHTML = '';
    const preview = buildSampleReadingDom(document.body);
    const index = buildReadingTextIndex(preview, { includeInlineTitle: false, includeProperties: false });

    expect(index.text).not.toContain('Lorem Title');
    expect(index.text).not.toContain('#lorem');
    expect(findReadingMatches(index, 'lorem', false).length).toBe(5);
  });

  it('maps case-insensitive matches safely across Unicode edge cases (Turkish İ, Greek ΣΟΣ, surrogate pairs, regex chars)', () => {
    document.body.innerHTML = '';
    const preview = el('div', { cls: 'markdown-preview-view', parent: document.body });
    preview.innerHTML = '<div class="el-p"><p>İstanbul target ΣΟΣ σος 𐐀 𐐨 a+b (c) [d] $5</p></div>';
    const index = buildReadingTextIndex(preview, { includeInlineTitle: true, includeProperties: true });

    const targetMatches = findReadingMatches(index, 'target', false);
    expect(targetMatches.length).toBe(1);
    expect(createMatchRange(index, targetMatches[0])?.toString()).toBe('target');

    const greekMatches = findReadingMatches(index, 'ΣΟΣ', false);
    expect(greekMatches.map((m) => createMatchRange(index, m)?.toString())).toEqual(['ΣΟΣ', 'σος']);

    const deseretMatches = findReadingMatches(index, '𐐀', false);
    expect(deseretMatches.map((m) => createMatchRange(index, m)?.toString())).toEqual(['𐐀', '𐐨']);

    const literalMatches = findReadingMatches(index, 'a+b (c) [d] $5', false);
    expect(literalMatches.length).toBe(1);
    expect(createMatchRange(index, literalMatches[0])?.toString()).toBe('a+b (c) [d] $5');
  });
});

describe('ui/search controller', () => {
  beforeEach(() => {
    mockHighlights = new Map();
    Object.defineProperty(globalThis, 'CSS', {
      configurable: true,
      writable: true,
      value: { highlights: mockHighlights },
    });
    Object.defineProperty(globalThis, 'Highlight', {
      configurable: true,
      writable: true,
      value: MockHighlight,
    });
    if (typeof Range !== 'undefined' && typeof Range.prototype.getClientRects !== 'function') {
      Range.prototype.getClientRects = () =>
        ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
    }
    if (typeof Range !== 'undefined' && typeof Range.prototype.getBoundingClientRect !== 'function') {
      Range.prototype.getBoundingClientRect = () =>
        ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    }
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('handles Ctrl+F search, highlights, Enter/Shift+Enter navigation, reveal on folded match, Aa toggle, and Esc clear', async () => {
    const { ctx, setReadingRoot, revealSpy } = createMockContext({ locale: 'pl-PL' });
    const preview = buildSampleReadingDom(ctx.layout.readingContainer);
    setReadingRoot(preview);
    installSearch(ctx);

    const container = ctx.layout.searchSlot.querySelector('.document-search-container') as HTMLElement;
    const input = container.querySelector('.document-search-input') as HTMLInputElement;
    const countEl = container.querySelector('.document-search-count') as HTMLElement;
    const caseBtn = container.querySelector('.mod-case-sensitive') as HTMLButtonElement;

    expect(container.hidden).toBe(true);

    ctx.commands.run(COMMAND_IDS.find);
    await vi.waitFor(() => expect(container.hidden).toBe(false));

    // Type "lorem" -> 7 matches, 1 / 7.
    input.value = 'lorem';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(countEl.textContent).toBe('1 / 7'));

    expect(mockHighlights.get('search-match')?.ranges.length).toBe(6);
    expect(mockHighlights.get('search-match-current')?.ranges.length).toBe(1);
    expect(revealSpy).toHaveBeenCalled();

    // Enter advances through matches (including folded paragraph at index 3).
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    expect(countEl.textContent).toBe('2 / 7');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    expect(countEl.textContent).toBe('3 / 7');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    expect(countEl.textContent).toBe('4 / 7');

    // Last reveal call must have received a node inside .fold-hidden.
    const lastRevealedNode = revealSpy.mock.calls.at(-1)?.[0] as Node;
    const revealedEl = lastRevealedNode instanceof Element ? lastRevealedNode : lastRevealedNode.parentElement;
    expect(revealedEl?.closest('.fold-hidden')).not.toBeNull();

    // Shift+Enter steps backward and wraps from 1 / 7 to 7 / 7.
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, cancelable: true }));
    expect(countEl.textContent).toBe('3 / 7');

    // Case-sensitive toggle ("Aa") with "LOREM" -> 1 / 1.
    caseBtn.click();
    expect(caseBtn.classList.contains('is-active')).toBe(true);
    input.value = 'LOREM';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(countEl.textContent).toBe('1 / 1'));

    // Non-matching query -> localized "Brak wyników".
    input.value = 'not-present-anywhere';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(countEl.textContent).toBe('Brak wyników'));
    expect(mockHighlights.has('search-match')).toBe(false);
    expect(mockHighlights.has('search-match-current')).toBe(false);

    // Escape closes bar and clears highlights.
    input.value = 'LOREM';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(countEl.textContent).toBe('1 / 1'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    expect(container.hidden).toBe(true);
    expect(mockHighlights.size).toBe(0);
  });

  it('opens with query from search:open event and recalculates on view:rendered preserving index', async () => {
    const { ctx, setReadingRoot, revealSpy } = createMockContext();
    const preview = buildSampleReadingDom(ctx.layout.readingContainer);
    setReadingRoot(preview);
    installSearch(ctx);

    const container = ctx.layout.searchSlot.querySelector('.document-search-container') as HTMLElement;
    const input = container.querySelector('.document-search-input') as HTMLInputElement;
    const countEl = container.querySelector('.document-search-count') as HTMLElement;

    // Trigger via tag click event.
    ctx.events.emit('search:open', { query: '#lorem' });
    await vi.waitFor(() => expect(container.hidden).toBe(false));
    expect(input.value).toBe('#lorem');
    expect(countEl.textContent).toBe('1 / 1');

    // Switch to query "lorem" and step to 5 / 7.
    input.value = 'lorem';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(countEl.textContent).toBe('1 / 7'));
    for (let i = 0; i < 4; i++) {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    }
    expect(countEl.textContent).toBe('5 / 7');

    // Simulate document re-render after external change with fewer matches (2 matches).
    revealSpy.mockClear();
    const updated = el('div', { cls: 'markdown-preview-view' });
    updated.innerHTML = '<div class="el-p"><p>lorem one and lorem two</p></div>';
    ctx.layout.readingContainer.replaceChildren(updated);
    setReadingRoot(updated);
    ctx.events.emit('view:rendered', {
      result: {
        frontmatter: null,
        sections: [],
        footnotesHtml: null,
        footnotes: {},
        headings: [],
        stats: { words: 5, characters: 23 },
        features: { math: false, mermaid: false, code: false, tasks: false, embeds: false },
      },
      reason: 'change',
    });

    // Clamps index cleanly to 2 / 2 without stealing scroll via reveal.
    await vi.waitFor(() => expect(countEl.textContent).toBe('2 / 2'));
    expect(revealSpy).not.toHaveBeenCalled();
  });

  it('drives CodeMirror 6 search decorations and navigation in source mode', async () => {
    const { ctx } = createMockContext({ settings: { defaultView: 'source' } });
    const sourceHost = el('div', { cls: ['markdown-source-view', 'mod-cm6'], parent: ctx.layout.sourceContainer });
    const cmView = new EditorView({
      state: EditorState.create({
        doc: '# Heading\n\nAlpha beta alpha\nALPHA gamma\n',
        extensions: [EditorState.readOnly.of(true)],
      }),
      parent: sourceHost,
    });

    try {
      installSearch(ctx);
      const container = ctx.layout.searchSlot.querySelector('.document-search-container') as HTMLElement;
      const input = container.querySelector('.document-search-input') as HTMLInputElement;
      const countEl = container.querySelector('.document-search-count') as HTMLElement;
      const caseBtn = container.querySelector('.mod-case-sensitive') as HTMLButtonElement;

      ctx.events.emit('search:open', { query: 'alpha' });
      await vi.waitFor(() => expect(countEl.textContent).toBe('1 / 3'));

      // CM6 renders cm-searchMatch decorations.
      await vi.waitFor(() => {
        expect(sourceHost.querySelectorAll('.cm-searchMatch').length).toBe(3);
        expect(sourceHost.querySelectorAll('.cm-searchMatch-selected').length).toBe(1);
      });

      // Next match moves counter to 2 / 3.
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
      expect(countEl.textContent).toBe('2 / 3');

      // Case-sensitive toggle narrows to lowercase "alpha" (1 match).
      caseBtn.click();
      await vi.waitFor(() => expect(countEl.textContent).toBe('1 / 1'));

      // Close removes all CM6 match decorations.
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
      await vi.waitFor(() => expect(sourceHost.querySelectorAll('.cm-searchMatch').length).toBe(0));
    } finally {
      cmView.destroy();
    }
  });

  it('pre-fills query from document selection on Ctrl+F and selects input on repeated Ctrl+F', async () => {
    const { ctx, setReadingRoot } = createMockContext();
    const preview = el('div', { cls: 'markdown-preview-view', parent: ctx.layout.readingContainer });
    const p = el('p', { text: 'Hello obsidian world', parent: preview });
    setReadingRoot(preview);
    installSearch(ctx);

    const container = ctx.layout.searchSlot.querySelector('.document-search-container') as HTMLElement;
    const input = container.querySelector('.document-search-input') as HTMLInputElement;
    const countEl = container.querySelector('.document-search-count') as HTMLElement;

    // Select "obsidian" inside the reading view.
    const range = document.createRange();
    range.setStart(p.firstChild!, 6);
    range.setEnd(p.firstChild!, 14);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);

    ctx.commands.run(COMMAND_IDS.find);
    await vi.waitFor(() => expect(container.hidden).toBe(false));
    expect(input.value).toBe('obsidian');
    expect(countEl.textContent).toBe('1 / 1');

    // Clear document selection and press Ctrl+F again: keeps query and selects input text.
    sel.removeAllRanges();
    input.setSelectionRange(0, 0);
    ctx.commands.run(COMMAND_IDS.find);
    await vi.waitFor(() => expect(input.selectionEnd).toBe('obsidian'.length));
    expect(input.selectionStart).toBe(0);
  });

  it('transitions active search seamlessly when toggling between reading and source modes', async () => {
    const { ctx, setReadingRoot } = createMockContext();
    const preview = el('div', { cls: 'markdown-preview-view', parent: ctx.layout.readingContainer });
    preview.innerHTML = '<div class="el-p"><p>needle one and needle two</p></div>';
    setReadingRoot(preview);

    const sourceHost = el('div', { cls: ['markdown-source-view', 'mod-cm6'], parent: ctx.layout.sourceContainer });
    const cmView = new EditorView({
      state: EditorState.create({
        doc: 'needle one\nneedle two\nneedle three\n',
        extensions: [EditorState.readOnly.of(true)],
      }),
      parent: sourceHost,
    });

    try {
      installSearch(ctx);
      const countEl = ctx.layout.searchSlot.querySelector('.document-search-count') as HTMLElement;

      ctx.events.emit('search:open', { query: 'needle' });
      await vi.waitFor(() => expect(countEl.textContent).toBe('1 / 2'));
      expect(mockHighlights.size).toBeGreaterThan(0);

      // Switch to source mode: reading highlights cleared, CM6 finds 3 matches.
      ctx.view.setMode('source');
      await vi.waitFor(() => expect(countEl.textContent).toBe('1 / 3'));
      expect(mockHighlights.size).toBe(0);

      // Switch back to reading mode: CM6 decorations cleared, reading highlights restored.
      ctx.view.setMode('reading');
      await vi.waitFor(() => expect(countEl.textContent).toBe('1 / 2'));
      expect(sourceHost.querySelectorAll('.cm-searchMatch').length).toBe(0);
      expect(mockHighlights.size).toBeGreaterThan(0);
    } finally {
      cmView.destroy();
    }
  });
});
