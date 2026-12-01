// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RenderResult } from '../../../src/renderer/core/markdown/types';
import { createI18n } from '../../../src/renderer/lib/i18n';
import { install as installShell } from '../../../src/renderer/ui/shell';
import { formatWordCount, install as installStatusBar } from '../../../src/renderer/ui/statusbar';
import { createTestContext, makeDoc } from './test-ctx';

function makeResult(words: number, characters: number): RenderResult {
  return {
    frontmatter: null,
    sections: [],
    footnotesHtml: null,
    footnotes: {},
    headings: [],
    stats: { words, characters },
    features: { math: false, mermaid: false, code: false, tasks: false, embeds: false },
  };
}

describe('Status bar (ui/statusbar)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('formats English and Polish plural forms accurately (SPEC §5.8)', () => {
    const en = createI18n('en');
    expect(formatWordCount(en, { words: 1, characters: 1 })).toBe('1 word · 1 character');
    expect(formatWordCount(en, { words: 0, characters: 0 })).toBe('0 words · 0 characters');
    expect(formatWordCount(en, { words: 12, characters: 85 })).toBe('12 words · 85 characters');

    const pl = createI18n('pl');
    expect(formatWordCount(pl, { words: 1, characters: 1 })).toBe('1 słowo · 1 znak');
    expect(formatWordCount(pl, { words: 2, characters: 3 })).toBe('2 słowa · 3 znaki');
    expect(formatWordCount(pl, { words: 4, characters: 24 })).toBe('4 słowa · 24 znaki');
    expect(formatWordCount(pl, { words: 5, characters: 12 })).toBe('5 słów · 12 znaków');
    expect(formatWordCount(pl, { words: 0, characters: 0 })).toBe('0 słów · 0 znaków');
  });

  it('displays document counts, switches to selection counts, and updates on language change', async () => {
    const doc = makeDoc();
    const { ctx } = createTestContext({ doc, locale: 'en-US' });
    installShell(ctx);
    installStatusBar(ctx);

    const item = document.querySelector<HTMLElement>('.status-bar > .status-bar-item.plugin-word-count')!;
    expect(item).not.toBeNull();

    ctx.events.emit('view:rendered', { result: makeResult(42, 250), reason: 'load' });
    expect(item.textContent).toBe('42 words · 250 characters');
    expect(item.classList.contains('is-selection')).toBe(false);

    // Selection overrides with selection counts
    ctx.events.emit('selection:changed', { text: 'hello world' });
    expect(item.textContent).toBe('2 words · 11 characters');
    expect(item.classList.contains('is-selection')).toBe(true);
    expect(item.dataset['selection']).toBe('true');

    // Language switch to Polish updates live
    await ctx.settings.update({ language: 'pl' });
    expect(item.textContent).toBe('2 słowa · 11 znaków');

    // Clearing selection restores document counts
    ctx.events.emit('selection:changed', { text: '' });
    expect(item.textContent).toBe('42 słowa · 250 znaków');
    expect(item.classList.contains('is-selection')).toBe(false);
  });
});
