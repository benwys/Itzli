import { el } from '../../lib/dom';
import type { ModalHandle, PromptOptions, Suggestion } from '../../lib/ui-types';
import { attachDialogBehavior } from './modal';

let nextPromptId = 1;

function mergeRanges(ranges: [number, number][], maxLen: number): [number, number][] {
  const valid: [number, number][] = [];
  for (const [rawStart, rawEnd] of ranges) {
    const start = Math.max(0, Math.min(maxLen, rawStart));
    const end = Math.max(0, Math.min(maxLen, rawEnd));
    if (end > start) valid.push([start, end]);
  }
  valid.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: [number, number][] = [];
  for (const r of valid) {
    const prev = merged[merged.length - 1];
    if (prev && r[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], r[1]);
    } else {
      merged.push([r[0], r[1]]);
    }
  }
  return merged;
}

function appendHighlightedTitle(parent: HTMLElement, title: string, matches?: [number, number][]): void {
  if (!matches || matches.length === 0) {
    parent.textContent = title;
    return;
  }
  const merged = mergeRanges(matches, title.length);
  if (merged.length === 0) {
    parent.textContent = title;
    return;
  }
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) {
      parent.append(document.createTextNode(title.slice(cursor, start)));
    }
    el('span', { cls: 'suggestion-highlight', text: title.slice(start, end), parent });
    cursor = end;
  }
  if (cursor < title.length) {
    parent.append(document.createTextNode(title.slice(cursor)));
  }
}

export function openPrompt<T>(opts: PromptOptions<T>, getDefaultEmptyText?: () => string): ModalHandle {
  const promptId = nextPromptId++;
  const listboxId = `itzli-prompt-results-${promptId}`;

  const containerEl = el('div', { cls: 'modal-container', parent: document.body });
  const bgEl = el('div', { cls: 'modal-bg', parent: containerEl });
  const promptEl = el('div', {
    cls: 'prompt',
    attr: { role: 'dialog', 'aria-modal': 'true', tabindex: '-1' },
    parent: containerEl,
  });

  const inputContainer = el('div', { cls: 'prompt-input-container', parent: promptEl });
  const input = el('input', {
    cls: 'prompt-input',
    attr: {
      type: 'text',
      placeholder: opts.placeholder,
      autocomplete: 'off',
      spellcheck: 'false',
      role: 'combobox',
      'aria-expanded': 'true',
      'aria-autocomplete': 'list',
      'aria-controls': listboxId,
    },
    parent: inputContainer,
  });

  const resultsEl = el('div', {
    cls: 'prompt-results',
    attr: { id: listboxId, role: 'listbox' },
    parent: promptEl,
  });

  if (opts.instructions && opts.instructions.length > 0) {
    const instrBar = el('div', { cls: 'prompt-instructions', parent: promptEl });
    for (const instr of opts.instructions) {
      const item = el('div', { cls: 'prompt-instruction', parent: instrBar });
      el('span', { cls: 'prompt-instruction-command', text: instr.command, parent: item });
      el('span', { text: instr.purpose, parent: item });
    }
  }

  const close = attachDialogBehavior({
    dialogEl: promptEl,
    containerEl,
    bgEl,
  });

  const handle: ModalHandle = { modalEl: promptEl, contentEl: resultsEl, close };

  let suggestions: Suggestion<T>[] = [];
  let rowEls: HTMLElement[] = [];
  let selectedIdx = -1;

  const findNextEnabled = (from: number, delta: 1 | -1): number => {
    const n = suggestions.length;
    if (n === 0) return -1;
    let idx = from;
    for (let step = 0; step < n; step++) {
      idx = (idx + delta + n) % n;
      if (!suggestions[idx].disabled) return idx;
    }
    return -1;
  };

  const applySelection = (nextIdx: number, scroll = true): void => {
    if (selectedIdx >= 0 && selectedIdx < rowEls.length) {
      rowEls[selectedIdx].classList.remove('is-selected');
      rowEls[selectedIdx].setAttribute('aria-selected', 'false');
    }
    selectedIdx = nextIdx;
    if (selectedIdx >= 0 && selectedIdx < rowEls.length) {
      const row = rowEls[selectedIdx];
      row.classList.add('is-selected');
      row.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', row.id);
      if (scroll) row.scrollIntoView?.({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  };

  const choose = (idx: number, evt: KeyboardEvent | MouseEvent): void => {
    const s = suggestions[idx];
    if (!s || s.disabled) return;
    close();
    opts.onChoose(s.item, evt);
  };

  const renderResults = (): void => {
    suggestions = opts.getSuggestions(input.value);
    rowEls = [];
    selectedIdx = -1;
    resultsEl.replaceChildren();

    if (suggestions.length === 0) {
      el('div', {
        cls: 'suggestion-empty',
        text: opts.emptyText ?? (getDefaultEmptyText ? getDefaultEmptyText() : 'No results'),
        parent: resultsEl,
      });
      input.removeAttribute('aria-activedescendant');
      return;
    }

    suggestions.forEach((s, idx) => {
      const row = el('div', {
        cls: ['suggestion-item', s.disabled ? 'is-disabled' : ''],
        attr: {
          id: `itzli-suggestion-${promptId}-${idx}`,
          role: 'option',
          'aria-selected': 'false',
          'aria-disabled': s.disabled ? 'true' : null,
        },
        parent: resultsEl,
      });

      const titleEl = el('div', { cls: 'suggestion-content', parent: row });
      appendHighlightedTitle(titleEl, s.title, s.matches);

      if (s.hint) {
        el('kbd', { cls: 'suggestion-hotkey', text: s.hint, parent: row });
      }

      row.addEventListener('mousedown', (e) => {
        e.preventDefault();
      });

      if (!s.disabled) {
        row.addEventListener('mousemove', () => {
          if (selectedIdx !== idx) applySelection(idx, false);
        });
        row.addEventListener('click', (e) => {
          e.preventDefault();
          choose(idx, e);
        });
      }

      rowEls.push(row);
    });

    const firstEnabled = suggestions.findIndex((s) => !s.disabled);
    if (firstEnabled >= 0) applySelection(firstEnabled, false);
  };

  input.addEventListener('input', renderResults);
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault();
        const next = findNextEnabled(selectedIdx, 1);
        if (next >= 0) applySelection(next);
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        const prev = selectedIdx < 0 ? findNextEnabled(0, -1) : findNextEnabled(selectedIdx, -1);
        if (prev >= 0) applySelection(prev);
        break;
      }
      case 'PageDown': {
        e.preventDefault();
        const target = Math.min(suggestions.length - 1, Math.max(0, selectedIdx) + 5);
        for (let i = target; i >= 0; i--) {
          if (!suggestions[i].disabled) {
            applySelection(i);
            break;
          }
        }
        break;
      }
      case 'PageUp': {
        e.preventDefault();
        const target = Math.max(0, (selectedIdx < 0 ? 0 : selectedIdx) - 5);
        for (let i = target; i < suggestions.length; i++) {
          if (!suggestions[i].disabled) {
            applySelection(i);
            break;
          }
        }
        break;
      }
      case 'Enter': {
        e.preventDefault();
        if (selectedIdx >= 0) choose(selectedIdx, e);
        break;
      }
    }
  });

  if (opts.initialQuery) {
    input.value = opts.initialQuery;
  }
  renderResults();
  input.focus({ preventScroll: true });
  if (opts.initialQuery) input.select();

  return handle;
}
