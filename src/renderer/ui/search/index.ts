/** Find in document bar for reading and source views (SPEC §5.7, §7.3.3). Owner: W6 / agy-c. */
import type { AppContext } from '../../lib/context';
import { el } from '../../lib/dom';
import { setIcon } from '../../lib/icons';
import { COMMAND_IDS } from '../commands';
import {
  applyReadingHighlights,
  buildReadingTextIndex,
  clearReadingHighlights,
  findReadingMatches,
  type ReadingMatch,
  type ReadingTextIndex,
} from './reading-search';
import { SourceSearchController } from './source-search';

function getSingleLineSelection(text: string | null): string | null {
  if (!text) return null;
  if (/[\r\n]/.test(text)) return null;
  return text.trim().length > 0 ? text : null;
}

export function install(ctx: AppContext): void {
  const t = (key: string): string => ctx.i18n.t(key);

  const container = el('div', {
    cls: 'document-search-container',
    attr: { hidden: true },
    parent: ctx.layout.searchSlot,
  });
  const bar = el('div', {
    cls: 'document-search',
    attr: { role: 'search' },
    parent: container,
  });
  const input = el('input', {
    cls: 'document-search-input',
    attr: { type: 'text', spellcheck: 'false', autocomplete: 'off' },
    parent: bar,
  });
  const countEl = el('div', {
    cls: 'document-search-count',
    attr: { 'aria-live': 'polite' },
    parent: bar,
  });
  const buttons = el('div', { cls: 'document-search-buttons', parent: bar });

  const caseBtn = el('button', {
    cls: ['document-search-button', 'mod-case-sensitive'],
    attr: { type: 'button', 'aria-pressed': 'false' },
    parent: buttons,
  });
  setIcon(caseBtn, 'case-sensitive');

  const prevBtn = el('button', {
    cls: ['document-search-button', 'mod-prev'],
    attr: { type: 'button', disabled: true },
    parent: buttons,
  });
  setIcon(prevBtn, 'arrow-up');

  const nextBtn = el('button', {
    cls: ['document-search-button', 'mod-next'],
    attr: { type: 'button', disabled: true },
    parent: buttons,
  });
  setIcon(nextBtn, 'arrow-down');

  const closeBtn = el('button', {
    cls: ['document-search-button', 'mod-close'],
    attr: { type: 'button' },
    parent: buttons,
  });
  setIcon(closeBtn, 'x');

  const sourceSearch = new SourceSearchController();

  let isOpen = false;
  let caseSensitive = false;
  let readingIndex: ReadingTextIndex | null = null;
  let readingMatches: ReadingMatch[] = [];
  let totalMatches = 0;
  let currentIndex = -1;
  let searchSeq = 0;
  let lastDocPath: string | null = ctx.doc.current()?.path ?? null;
  let sourceMountObserver: MutationObserver | null = null;

  const stopObservingSource = (): void => {
    sourceMountObserver?.disconnect();
    sourceMountObserver = null;
  };

  const applyTranslations = (): void => {
    const placeholder = t('commands.search.placeholder');
    input.placeholder = placeholder;
    input.setAttribute('aria-label', placeholder);
    ctx.ui.setTooltip(caseBtn, t('commands.search.caseSensitive'));
    ctx.ui.setTooltip(prevBtn, t('commands.search.previous'));
    ctx.ui.setTooltip(nextBtn, t('commands.search.next'));
    ctx.ui.setTooltip(closeBtn, t('commands.search.close'));
    updateCountDisplay();
  };

  const updateCountDisplay = (): void => {
    const hasQuery = input.value.length > 0;
    const noMatches = hasQuery && totalMatches === 0;
    countEl.classList.toggle('mod-no-matches', noMatches);
    input.classList.toggle('is-empty-match', noMatches);
    prevBtn.disabled = totalMatches === 0;
    nextBtn.disabled = totalMatches === 0;

    if (!hasQuery) {
      countEl.textContent = '';
    } else if (totalMatches === 0) {
      countEl.textContent = t('commands.search.noMatches');
    } else {
      countEl.textContent = `${currentIndex + 1} / ${totalMatches}`;
    }
  };

  const ensureReadingIndex = (): ReadingTextIndex | null => {
    const root = ctx.view.getReadingRoot();
    if (!root) return null;
    if (!readingIndex) {
      const s = ctx.settings.get();
      readingIndex = buildReadingTextIndex(root, {
        includeInlineTitle: s.showInlineTitle,
        includeProperties: s.propertiesInDocument === 'visible',
      });
    }
    return readingIndex;
  };

  const scrollRangeToCenter = (range: Range): void => {
    const scroller = ctx.view.getScrollContainer();
    if (!scroller || typeof range.getBoundingClientRect !== 'function') return;
    const rect = range.getBoundingClientRect();
    if (rect.height <= 0 && rect.width <= 0) return;
    const sRect = scroller.getBoundingClientRect();
    const targetTop = scroller.scrollTop + (rect.top - sRect.top) - sRect.height / 2 + rect.height / 2;
    scroller.scrollTo({ top: Math.max(0, targetTop) });
  };

  const revealReadingCurrent = (scroll: boolean): void => {
    if (!readingIndex) return;
    const range = applyReadingHighlights(readingIndex, readingMatches, currentIndex);
    if (!scroll || !range) return;
    ctx.view.reveal(range.startContainer, { center: true });
    scrollRangeToCenter(range);
  };

  const watchForSourceEditor = (preserveIndex: boolean, scroll: boolean): void => {
    stopObservingSource();
    if (typeof MutationObserver === 'undefined') return;
    sourceMountObserver = new MutationObserver(() => {
      if (ctx.layout.sourceContainer.querySelector('.cm-editor')) {
        stopObservingSource();
        if (isOpen && ctx.view.getMode() === 'source') {
          void runSearch({ preserveIndex, scroll });
        }
      }
    });
    sourceMountObserver.observe(ctx.layout.sourceContainer, { childList: true, subtree: true });
  };

  const runSearch = async (opts: { preserveIndex: boolean; scroll: boolean }): Promise<void> => {
    const seq = ++searchSeq;
    const query = input.value;
    const mode = ctx.view.getMode();

    if (mode === 'source') {
      clearReadingHighlights();
      const res = await sourceSearch.search(ctx.layout.sourceContainer, query, caseSensitive);
      if (seq !== searchSeq || !isOpen || ctx.view.getMode() !== 'source') return;

      if (!res.ready) {
        totalMatches = 0;
        currentIndex = -1;
        updateCountDisplay();
        if (query) watchForSourceEditor(opts.preserveIndex, opts.scroll);
        return;
      }

      stopObservingSource();
      totalMatches = res.count;
      if (totalMatches === 0) {
        currentIndex = -1;
      } else if (opts.preserveIndex && currentIndex >= 0) {
        currentIndex = Math.min(currentIndex, totalMatches - 1);
      } else {
        currentIndex = 0;
      }
      updateCountDisplay();
      await sourceSearch.highlightAndScroll(ctx.layout.sourceContainer, currentIndex, opts.scroll && totalMatches > 0);
      return;
    }

    // Reading mode.
    stopObservingSource();
    sourceSearch.clear(ctx.layout.sourceContainer);
    const index = ensureReadingIndex();
    if (!index || !query) {
      readingMatches = [];
      totalMatches = 0;
      currentIndex = -1;
      clearReadingHighlights();
      updateCountDisplay();
      return;
    }

    readingMatches = findReadingMatches(index, query, caseSensitive);
    totalMatches = readingMatches.length;
    if (totalMatches === 0) {
      currentIndex = -1;
    } else if (opts.preserveIndex && currentIndex >= 0) {
      currentIndex = Math.min(currentIndex, totalMatches - 1);
    } else {
      currentIndex = 0;
    }
    updateCountDisplay();
    revealReadingCurrent(opts.scroll && totalMatches > 0);
  };

  const stepMatch = (delta: 1 | -1): void => {
    if (totalMatches === 0) return;
    currentIndex = (currentIndex + delta + totalMatches) % totalMatches;
    updateCountDisplay();
    if (ctx.view.getMode() === 'source') {
      void sourceSearch.highlightAndScroll(ctx.layout.sourceContainer, currentIndex, true);
    } else {
      revealReadingCurrent(true);
    }
  };

  const getDocumentSelectionText = (): string | null => {
    if (ctx.view.getMode() === 'source') {
      const cmSel = sourceSearch.getSelectedTextSync(ctx.layout.sourceContainer);
      if (cmSel !== null) return getSingleLineSelection(cmSel);
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const anchorNode = sel.anchorNode;
    if (anchorNode && container.contains(anchorNode)) return null;
    const readingRoot = ctx.view.getReadingRoot();
    const inDoc =
      (readingRoot && anchorNode && readingRoot.contains(anchorNode)) ||
      (anchorNode && ctx.layout.sourceContainer.contains(anchorNode));
    if (!inDoc) return null;
    return getSingleLineSelection(sel.toString());
  };

  const openSearch = (explicitQuery?: string): void => {
    if (!ctx.doc.current()) return;

    const wasOpen = isOpen;
    const nextQuery = explicitQuery !== undefined ? explicitQuery : getDocumentSelectionText();

    isOpen = true;
    container.hidden = false;

    if (nextQuery !== null) {
      input.value = nextQuery;
    }

    input.focus();
    input.select();

    if (nextQuery !== null || !wasOpen) {
      void runSearch({ preserveIndex: false, scroll: true });
    }
  };

  const closeSearch = (): void => {
    if (!isOpen) return;
    isOpen = false;
    searchSeq++;
    stopObservingSource();
    container.hidden = true;
    readingIndex = null;
    readingMatches = [];
    totalMatches = 0;
    currentIndex = -1;
    clearReadingHighlights();
    sourceSearch.clear(ctx.layout.sourceContainer);
    updateCountDisplay();
    ctx.view.getScrollContainer()?.focus({ preventScroll: true });
  };

  input.addEventListener('input', () => {
    void runSearch({ preserveIndex: false, scroll: true });
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      stepMatch(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeSearch();
    } else if (e.key === 'F3') {
      e.preventDefault();
      stepMatch(e.shiftKey ? -1 : 1);
    }
  });

  caseBtn.addEventListener('click', () => {
    caseSensitive = !caseSensitive;
    caseBtn.classList.toggle('is-active', caseSensitive);
    caseBtn.setAttribute('aria-pressed', String(caseSensitive));
    void runSearch({ preserveIndex: false, scroll: true });
    input.focus();
  });

  prevBtn.addEventListener('click', () => {
    stepMatch(-1);
    input.focus();
  });

  nextBtn.addEventListener('click', () => {
    stepMatch(1);
    input.focus();
  });

  closeBtn.addEventListener('click', () => closeSearch());

  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || !isOpen) return;
    if (e.key === 'Escape' && !document.querySelector('.modal-container, .menu')) {
      e.preventDefault();
      closeSearch();
    }
  });

  ctx.events.on('search:open', ({ query }) => openSearch(query));

  ctx.events.on('doc:loaded', ({ doc }) => {
    const switchedFile = lastDocPath !== null && lastDocPath !== doc.path;
    lastDocPath = doc.path;
    readingIndex = null;
    if (switchedFile && isOpen) closeSearch();
  });

  ctx.events.on('doc:changed', () => {
    if (isOpen && ctx.view.getMode() === 'source') {
      queueMicrotask(() => {
        if (isOpen && ctx.view.getMode() === 'source') {
          void runSearch({ preserveIndex: true, scroll: false });
        }
      });
    }
  });

  ctx.events.on('view:rendered', ({ reason }) => {
    readingIndex = null;
    if (isOpen && ctx.view.getMode() === 'reading') {
      void runSearch({ preserveIndex: reason !== 'load', scroll: false });
    }
  });

  ctx.events.on('view:modeChanged', () => {
    if (!isOpen) return;
    readingIndex = null;
    void runSearch({ preserveIndex: false, scroll: true });
  });

  ctx.events.on('settings:changed', () => {
    applyTranslations();
  });

  ctx.commands.register({
    id: COMMAND_IDS.find,
    name: () => t('commands.cmd.find'),
    icon: 'search',
    hotkeys: [{ key: 'f', mod: true }],
    when: () => Boolean(ctx.doc.current()),
    run: () => openSearch(),
  });

  applyTranslations();
}
