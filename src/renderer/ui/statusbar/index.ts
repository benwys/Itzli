/**
 * Floating status bar with word/character counts (owner: W5 / agy-b). SPEC §5.8, §7.3.3.
 * Supports Polish/English plural rules and live selection counts.
 */
import { countWords } from '../../core/markdown';
import type { AppContext } from '../../lib/context';
import { el } from '../../lib/dom';
import { getSourceSelectionText } from '../source/selection';

export interface WordStats {
  words: number;
  characters: number;
}

export function formatWordCount(i18n: AppContext['i18n'], stats: WordStats): string {
  const words = i18n.t('shell.statusbar.words', { count: stats.words });
  const chars = i18n.t('shell.statusbar.chars', { count: stats.characters });
  return `${words} · ${chars}`;
}

export function install(ctx: AppContext): void {
  const statusBar = ctx.layout.statusBar;
  statusBar.replaceChildren();

  const itemEl = el('div', {
    cls: ['status-bar-item', 'plugin-word-count'],
    attr: { 'aria-live': 'polite' },
    parent: statusBar,
  });

  let docStats: WordStats = ctx.view?.getRenderResult()?.stats ?? { words: 0, characters: 0 };
  let selectionText = '';

  const render = (): void => {
    const isSelection = selectionText.length > 0;
    const stats = isSelection ? countWords(selectionText) : docStats;
    itemEl.textContent = formatWordCount(ctx.i18n, stats);
    itemEl.classList.toggle('is-selection', isSelection);
    if (isSelection) {
      itemEl.dataset['selection'] = 'true';
    } else {
      delete itemEl.dataset['selection'];
    }
    ctx.ui.setTooltip(
      itemEl,
      isSelection ? ctx.i18n.t('shell.statusbar.selectionTooltip') : ctx.i18n.t('shell.statusbar.documentTooltip'),
    );
  };

  const isNodeInDocumentView = (node: Node | null): boolean => {
    if (!node) return false;
    return ctx.layout.readingContainer.contains(node) || ctx.layout.sourceContainer.contains(node);
  };

  document.addEventListener('selectionchange', () => {
    if (!statusBar.isConnected) return;
    if (ctx.view?.getMode() === 'source') {
      const sourceText = getSourceSelectionText(ctx.layout.sourceContainer);
      if (sourceText) {
        if (sourceText !== selectionText) {
          selectionText = sourceText;
          render();
        }
        return;
      }
    }
    const sel = document.getSelection();
    if (!sel || sel.isCollapsed || !isNodeInDocumentView(sel.anchorNode)) {
      if (selectionText) {
        selectionText = '';
        render();
      }
      return;
    }
    const text = sel.toString();
    if (text !== selectionText) {
      selectionText = text;
      render();
    }
  });

  ctx.events.on('doc:loaded', () => {
    selectionText = '';
  });

  ctx.events.on('view:modeChanged', () => {
    if (selectionText) {
      selectionText = '';
      render();
    }
  });

  ctx.events.on('view:rendered', ({ result }) => {
    docStats = result.stats;
    render();
  });

  ctx.events.on('selection:changed', ({ text }) => {
    if (text !== selectionText) {
      selectionText = text;
      render();
    }
  });

  ctx.events.on('settings:changed', () => {
    render();
  });

  render();
}
