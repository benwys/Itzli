// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { HeadingInfo, RenderResult } from '../../../src/renderer/core/markdown/types';
import { buildHeadingTree, install as installOutline } from '../../../src/renderer/ui/outline';
import { install as installShell } from '../../../src/renderer/ui/shell';
import { createTestContext, makeDoc } from './test-ctx';

function makeResult(headings: HeadingInfo[]): RenderResult {
  return {
    frontmatter: null,
    sections: [],
    footnotesHtml: null,
    footnotes: {},
    headings,
    stats: { words: 10, characters: 50 },
    features: { math: false, mermaid: false, code: false, tasks: false, embeds: false },
  };
}

describe('Outline sidebar (ui/outline)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('builds a nested heading tree including skipped heading levels', () => {
    const tree = buildHeadingTree([
      { level: 2, text: 'Intro', id: 'intro', line: 0 },
      { level: 1, text: 'Chapter 1', id: 'ch-1', line: 2 },
      { level: 3, text: 'Deep', id: 'deep', line: 4 },
      { level: 2, text: 'Sub', id: 'sub', line: 6 },
      { level: 3, text: 'Sub-deep', id: 'sub-deep', line: 8 },
    ]);

    expect(tree).toHaveLength(2);
    expect(tree[0].heading.id).toBe('intro');
    expect(tree[0].children).toHaveLength(0);
    expect(tree[1].heading.id).toBe('ch-1');
    expect(tree[1].children.map((c) => c.heading.id)).toEqual(['deep', 'sub']);
    expect(tree[1].children[1].children.map((c) => c.heading.id)).toEqual(['sub-deep']);
  });

  it('renders empty state, jumps on click, tracks active heading, and collapses/expands nodes', () => {
    const doc = makeDoc();
    const { ctx, viewMock } = createTestContext({ doc });
    installShell(ctx);
    ctx.view = viewMock;
    installOutline(ctx);

    expect(document.querySelector('.outline-empty')?.textContent).toBe('No headings');
    expect(document.querySelector<HTMLButtonElement>('[data-action="toggle-all"]')?.disabled).toBe(true);

    const headings: HeadingInfo[] = [
      { level: 1, text: 'Overview', id: 'overview', line: 0 },
      { level: 2, text: 'Details', id: 'details', line: 5 },
      { level: 1, text: 'Conclusion', id: 'conclusion', line: 12 },
    ];
    ctx.events.emit('view:rendered', { result: makeResult(headings), reason: 'load' });

    const overviewSelf = document.querySelector<HTMLElement>('[data-heading-id="overview"]')!;
    const detailsSelf = document.querySelector<HTMLElement>('[data-heading-id="details"]')!;
    const overviewItem = overviewSelf.closest<HTMLElement>('.tree-item')!;

    expect(overviewItem.querySelector('.tree-item-children [data-heading-id="details"]')).not.toBeNull();

    // Clicking heading jumps via ViewController with flash (A-09)
    detailsSelf.click();
    expect(viewMock.scrollToHeading).toHaveBeenCalledWith('details', { flash: true });

    // Clicking collapse icon collapses without jumping
    const chevron = overviewSelf.querySelector<HTMLElement>('.tree-item-icon.collapse-icon')!;
    chevron.click();
    expect(overviewItem.classList.contains('is-collapsed')).toBe(true);
    expect(viewMock.scrollToHeading).toHaveBeenCalledTimes(1);

    // Collapsed state preserved across same-document re-render
    ctx.events.emit('view:rendered', { result: makeResult(headings), reason: 'change' });
    expect(
      document.querySelector('[data-heading-id="overview"]')?.closest('.tree-item')?.classList.contains('is-collapsed'),
    ).toBe(true);

    // Expand all restores expanded state
    const toggleAll = document.querySelector<HTMLButtonElement>('[data-action="toggle-all"]')!;
    toggleAll.click();
    expect(
      document.querySelector('[data-heading-id="overview"]')?.closest('.tree-item')?.classList.contains('is-collapsed'),
    ).toBe(false);

    // Active heading highlight
    ctx.events.emit('view:activeHeading', { id: 'conclusion' });
    expect(document.querySelector('[data-heading-id="conclusion"]')?.classList.contains('is-active')).toBe(true);
    expect(document.querySelector('[data-heading-id="conclusion"]')?.getAttribute('aria-current')).toBe('location');
  });

  it('supports keyboard tree navigation and live heading filtering', () => {
    const doc = makeDoc();
    const { ctx, viewMock } = createTestContext({ doc });
    installShell(ctx);
    ctx.view = viewMock;
    installOutline(ctx);

    const headings: HeadingInfo[] = [
      { level: 1, text: 'Alpha', id: 'alpha', line: 0 },
      { level: 2, text: 'Beta Target', id: 'beta', line: 4 },
      { level: 1, text: 'Gamma', id: 'gamma', line: 10 },
    ];
    ctx.events.emit('view:rendered', { result: makeResult(headings), reason: 'load' });

    const alpha = document.querySelector<HTMLElement>('[data-heading-id="alpha"]')!;
    const beta = document.querySelector<HTMLElement>('[data-heading-id="beta"]')!;
    const gamma = document.querySelector<HTMLElement>('[data-heading-id="gamma"]')!;

    alpha.focus();
    alpha.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(beta);

    // ArrowLeft from leaf moves to parent
    beta.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(document.activeElement).toBe(alpha);

    // ArrowLeft on expanded parent collapses it; next ArrowDown skips hidden child to Gamma
    alpha.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(alpha.closest('.tree-item')?.classList.contains('is-collapsed')).toBe(true);
    alpha.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(gamma);

    // Enter jumps to focused heading
    gamma.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(viewMock.scrollToHeading).toHaveBeenCalledWith('gamma', { flash: true });

    // Filter retains matching child and its ancestor
    document.querySelector<HTMLButtonElement>('[data-action="toggle-filter"]')?.click();
    const input = document.querySelector<HTMLInputElement>('.outline-filter-input')!;
    input.value = 'target';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(document.querySelector('[data-heading-id="alpha"]')).not.toBeNull();
    expect(document.querySelector('[data-heading-id="beta"]')).not.toBeNull();
    expect(document.querySelector('[data-heading-id="gamma"]')).toBeNull();

    // No matches message
    input.value = 'nope';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(document.querySelector('.outline-empty')?.textContent).toBe('No matching headings');

    // Escape clears filter
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(input.value).toBe('');
    expect(document.querySelector('[data-heading-id="gamma"]')).not.toBeNull();
  });

  it('uses roving tabindex with role="treeitem" on .tree-item-self and preserves DOM/focus across unrelated settings changes', async () => {
    const doc = makeDoc();
    const { ctx, viewMock } = createTestContext({ doc, locale: 'en-US' });
    installShell(ctx);
    ctx.view = viewMock;
    installOutline(ctx);

    const headings: HeadingInfo[] = [
      { level: 1, text: 'Alpha', id: 'alpha', line: 0 },
      { level: 2, text: 'Beta', id: 'beta', line: 4 },
      { level: 1, text: 'Gamma', id: 'gamma', line: 10 },
    ];
    ctx.events.emit('view:rendered', { result: makeResult(headings), reason: 'load' });

    const alpha = document.querySelector<HTMLElement>('[data-heading-id="alpha"]')!;
    const beta = document.querySelector<HTMLElement>('[data-heading-id="beta"]')!;
    const gamma = document.querySelector<HTMLElement>('[data-heading-id="gamma"]')!;
    const treeEl = document.querySelector<HTMLElement>('.outline-tree')!;

    // role="treeitem" and aria-expanded are on focused .tree-item-self, not wrapper .tree-item
    expect(alpha.getAttribute('role')).toBe('treeitem');
    expect(alpha.getAttribute('aria-expanded')).toBe('true');
    expect(alpha.closest('.tree-item')?.getAttribute('role')).toBe('none');

    // Roving tabindex: only one heading has tabindex="0"
    expect([...treeEl.querySelectorAll('[tabindex="0"]')]).toEqual([alpha]);
    expect(beta.getAttribute('tabindex')).toBe('-1');
    expect(gamma.getAttribute('tabindex')).toBe('-1');

    // Navigating updates roving tabindex
    alpha.focus();
    alpha.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(beta);
    expect([...treeEl.querySelectorAll('[tabindex="0"]')]).toEqual([beta]);

    // Unrelated settings changes (fontSize, theme, outline width) do NOT rebuild tree or drop focus/scroll
    treeEl.scrollTop = 120;
    await ctx.settings.update({ fontSize: 18, theme: 'dark', outline: { width: 320 } });
    expect(document.querySelector('[data-heading-id="beta"]')).toBe(beta);
    expect(document.activeElement).toBe(beta);
    expect(treeEl.scrollTop).toBe(120);

    // Language change updates localized labels in place without rebuilding nodes
    await ctx.settings.update({ language: 'pl' });
    expect(document.querySelector('[data-heading-id="beta"]')).toBe(beta);
    expect(document.querySelector('.outline-title')?.textContent).toBe('Konspekt');
    expect(alpha.querySelector('.collapse-icon')?.getAttribute('aria-label')).toBe('Zwiń lub rozwiń sekcję');

    // Collapsing Alpha while Beta had tabindex="0" moves tabindex="0" onto a visible node
    alpha.querySelector<HTMLElement>('.collapse-icon')?.click();
    expect(alpha.getAttribute('aria-expanded')).toBe('false');
    expect([...treeEl.querySelectorAll('[tabindex="0"]')]).toEqual([alpha]);
  });
});
