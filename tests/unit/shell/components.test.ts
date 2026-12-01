// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../../../src/renderer/lib/i18n';
import type { UiServices } from '../../../src/renderer/lib/ui-types';
import { createUiServices } from '../../../src/renderer/ui/components';

describe('UiServices components', () => {
  let ui: UiServices;

  beforeEach(() => {
    document.body.innerHTML = '';
    ui = createUiServices(createI18n('en'));
  });

  afterEach(() => {
    ui.closeMenus();
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  describe('notice', () => {
    it('renders notices with default and error timeouts and supports click dismissal', () => {
      vi.useFakeTimers();
      ui.notice('Saved');
      ui.notice({ message: 'Failed', kind: 'error' });

      const notices = document.querySelectorAll('.notice-container > .notice');
      expect(notices).toHaveLength(2);
      expect(notices[0].textContent).toContain('Saved');
      expect(notices[1].classList.contains('mod-error')).toBe(true);
      expect(notices[1].getAttribute('role')).toBe('alert');

      vi.advanceTimersByTime(4000);
      expect(document.querySelectorAll('.notice')).toHaveLength(1);

      vi.advanceTimersByTime(4000);
      expect(document.querySelectorAll('.notice')).toHaveLength(0);
    });

    it('keeps sticky notices (timeout: 0) until clicked and pauses timer on hover', () => {
      vi.useFakeTimers();
      ui.notice({ message: 'Sticky', timeout: 0 });
      ui.notice({ message: 'Hoverable', timeout: 1000 });

      const [sticky, hoverable] = [...document.querySelectorAll<HTMLElement>('.notice')];
      hoverable.dispatchEvent(new MouseEvent('mouseenter'));

      vi.advanceTimersByTime(5000);
      expect(sticky.isConnected).toBe(true);
      expect(hoverable.isConnected).toBe(true);

      hoverable.dispatchEvent(new MouseEvent('mouseleave'));
      vi.advanceTimersByTime(1000);
      expect(hoverable.isConnected).toBe(false);

      sticky.click();
      expect(sticky.isConnected).toBe(false);
    });

    it('invokes action callback and dismisses the notice', () => {
      const run = vi.fn();
      ui.notice({ message: 'PDF exported', kind: 'success', action: { label: 'Show in folder', run } });

      const btn = document.querySelector<HTMLButtonElement>('.notice .notice-action');
      expect(btn?.textContent).toBe('Show in folder');
      btn?.click();

      expect(run).toHaveBeenCalledTimes(1);
      expect(document.querySelector('.notice')).toBeNull();
    });
  });

  describe('menu', () => {
    it('renders icons, checked state, hotkeys, and normalizes separators', () => {
      const onCopy = vi.fn();
      ui.showMenu(
        [
          { separator: true },
          { id: 'read', title: 'Reading view', icon: 'book-open', checked: true },
          { id: 'plain-check', title: 'Checked plain', checked: true },
          { separator: true },
          { separator: true },
          { id: 'disabled', title: 'Disabled', disabled: true, run: vi.fn() },
          { id: 'copy', title: 'Copy', icon: 'copy', hotkey: 'Ctrl + C', run: onCopy },
          { separator: true },
        ],
        { x: 40, y: 50 },
      );

      const menu = document.querySelector<HTMLElement>('.menu');
      expect(menu).not.toBeNull();
      expect(menu?.querySelectorAll('.menu-separator')).toHaveLength(1);

      const items = menu?.querySelectorAll<HTMLElement>('.menu-item');
      expect(items).toHaveLength(4);
      expect(items?.[0].classList.contains('is-checked')).toBe(true);
      expect(items?.[0].querySelector('.menu-item-icon svg')).not.toBeNull();
      expect(items?.[0].querySelector('.menu-item-check svg')).not.toBeNull();
      expect(items?.[1].querySelector('.menu-item-icon svg')).not.toBeNull();
      expect(items?.[2].classList.contains('is-disabled')).toBe(true);
      expect(items?.[3].querySelector('.menu-item-hotkey')?.textContent).toBe('Ctrl + C');

      // Disabled item ignores click
      items?.[2].click();
      expect(document.querySelector('.menu')).not.toBeNull();

      // Enabled item runs and closes menu
      items?.[3].click();
      expect(onCopy).toHaveBeenCalledTimes(1);
      expect(document.querySelector('.menu')).toBeNull();
    });

    it('supports keyboard navigation (ArrowDown, ArrowUp, Enter, Escape) and skips disabled items', () => {
      const trigger = document.createElement('button');
      document.body.append(trigger);
      trigger.focus();

      const runs = [vi.fn(), vi.fn(), vi.fn()];
      ui.showMenu(
        [
          { title: 'One', run: runs[0] },
          { title: 'Disabled', disabled: true, run: runs[1] },
          { title: 'Three', run: runs[2] },
        ],
        trigger,
      );

      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      const rows = document.querySelectorAll('.menu-item');
      expect(rows[0].classList.contains('selected')).toBe(true);

      // Next ArrowDown skips disabled item and lands on "Three"
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      expect(rows[2].classList.contains('selected')).toBe(true);

      // ArrowUp wraps back to "One"
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      expect(rows[0].classList.contains('selected')).toBe(true);

      // End selects last enabled ("Three") and Enter activates it
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(runs[2]).toHaveBeenCalledTimes(1);
      expect(document.querySelector('.menu')).toBeNull();

      // Escape closes and restores focus to trigger
      trigger.focus();
      ui.showMenu([{ title: 'Only', run: runs[0] }], trigger);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(document.querySelector('.menu')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    });

    it('clamps menu position inside the viewport and closes on outside click', () => {
      Object.defineProperty(window, 'innerWidth', { value: 400, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: 300, configurable: true });

      ui.showMenu([{ title: 'Item' }], { x: 390, y: 290 });
      const menu = document.querySelector<HTMLElement>('.menu')!;
      const left = Number.parseInt(menu.style.left, 10);
      const top = Number.parseInt(menu.style.top, 10);
      expect(left).toBeGreaterThanOrEqual(8);
      expect(left).toBeLessThan(390);
      expect(top).toBeGreaterThanOrEqual(8);
      expect(top).toBeLessThan(290);

      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      expect(document.querySelector('.menu')).toBeNull();
    });

    it('toggles closed when clicking the same anchor element again', () => {
      const btn = document.createElement('button');
      document.body.append(btn);
      btn.addEventListener('click', () => ui.showMenu([{ title: 'Item' }], btn));

      btn.click();
      expect(document.querySelector('.menu')).not.toBeNull();

      // Real browser click sequence: mousedown -> mouseup -> click
      btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      btn.click();
      expect(document.querySelector('.menu')).toBeNull();
    });
  });

  describe('modal', () => {
    it('renders modal DOM contract, traps Tab focus, and restores focus on close', () => {
      const opener = document.createElement('button');
      document.body.append(opener);
      opener.focus();

      const onClose = vi.fn();
      const handle = ui.openModal({
        title: 'Settings',
        className: 'mod-settings',
        onClose,
        render(contentEl) {
          const first = document.createElement('input');
          const second = document.createElement('button');
          second.textContent = 'Save';
          contentEl.append(first, second);
        },
      });

      expect(handle.modalEl.classList.contains('modal')).toBe(true);
      expect(handle.modalEl.classList.contains('mod-settings')).toBe(true);
      expect(handle.modalEl.querySelector('.modal-title')?.textContent).toBe('Settings');

      const closeBtn = handle.modalEl.querySelector<HTMLElement>('.modal-close-button')!;
      const input = handle.contentEl.querySelector<HTMLInputElement>('input')!;
      const saveBtn = handle.contentEl.querySelector<HTMLButtonElement>('button')!;
      expect(document.activeElement).toBe(input);

      // Tab from last element wraps to first focusable (close button)
      saveBtn.focus();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      expect(document.activeElement).toBe(closeBtn);

      // Shift+Tab from first wraps to last (save button)
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
      expect(document.activeElement).toBe(saveBtn);

      // Escape closes and calls onClose once, restoring focus
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(document.querySelector('.modal-container')).toBeNull();
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(opener);

      // Idempotent close
      handle.close();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('closes only the topmost stacked modal on Escape and supports backdrop click', () => {
      const firstClose = vi.fn();
      const secondClose = vi.fn();
      ui.openModal({ title: 'First', render: () => {}, onClose: firstClose });
      ui.openModal({ title: 'Second', render: () => {}, onClose: secondClose });

      expect(document.querySelectorAll('.modal-container')).toHaveLength(2);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(secondClose).toHaveBeenCalledTimes(1);
      expect(firstClose).not.toHaveBeenCalled();
      expect(document.querySelectorAll('.modal-container')).toHaveLength(1);

      document.querySelector<HTMLElement>('.modal-bg')?.click();
      expect(firstClose).toHaveBeenCalledTimes(1);
      expect(document.querySelectorAll('.modal-container')).toHaveLength(0);
    });
  });

  describe('prompt', () => {
    it('highlights matched ranges safely, filters dynamically, navigates with arrows, and chooses on Enter', () => {
      const onChoose = vi.fn();
      const items = [
        { id: 'open', title: 'Open file', hint: 'Ctrl + O' },
        { id: 'disabled', title: 'Open disabled', disabled: true },
        { id: 'source', title: 'Toggle <source>', hint: 'Ctrl + E' },
      ];

      ui.openPrompt({
        placeholder: 'Run a command…',
        emptyText: 'Nothing found',
        instructions: [{ command: '↑↓', purpose: 'navigate' }],
        getSuggestions(query) {
          const q = query.trim().toLowerCase();
          return items
            .filter((i) => !q || i.title.toLowerCase().includes(q))
            .map((i) => ({
              item: i,
              title: i.title,
              hint: i.hint,
              disabled: i.disabled,
              matches: q
                ? [
                    [0, Math.min(q.length + 1, i.title.length)],
                    [1, 3],
                  ]
                : undefined,
            }));
        },
        onChoose,
      });

      const prompt = document.querySelector<HTMLElement>('.modal-container > .prompt')!;
      expect(prompt).not.toBeNull();
      expect(prompt.querySelector('.prompt-instructions')).not.toBeNull();

      const input = prompt.querySelector<HTMLInputElement>('.prompt-input')!;
      expect(document.activeElement).toBe(input);

      // First item selected initially; ArrowDown skips disabled item to index 2
      let rows = prompt.querySelectorAll('.suggestion-item');
      expect(rows[0].classList.contains('is-selected')).toBe(true);
      expect(rows[0].querySelector('kbd.suggestion-hotkey')?.textContent).toBe('Ctrl + O');

      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      expect(rows[2].classList.contains('is-selected')).toBe(true);

      // Filter to "toggle" and verify merged highlight & escaped HTML text
      input.value = 'toggle';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      rows = prompt.querySelectorAll('.suggestion-item');
      expect(rows).toHaveLength(1);
      expect(rows[0].querySelector('.suggestion-highlight')?.textContent).toBe('Toggle ');
      expect(rows[0].querySelector('.suggestion-content')?.textContent).toBe('Toggle <source>');
      expect(rows[0].querySelector('source')).toBeNull();

      // Empty query results
      input.value = 'zzzz';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      expect(prompt.querySelector('.suggestion-empty')?.textContent).toBe('Nothing found');

      // Back to valid query and choose via Enter
      input.value = 'open';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(onChoose).toHaveBeenCalledTimes(1);
      expect(onChoose.mock.calls[0][0]).toEqual(items[0]);
      expect(document.querySelector('.prompt')).toBeNull();
    });
  });

  describe('tooltip', () => {
    it('shows tooltip on hover after delay, hides on mouseout, and preserves text-element aria-label', () => {
      vi.useFakeTimers();

      const iconBtn = document.createElement('button');
      const link = document.createElement('a');
      link.href = 'https://example.com';
      link.textContent = 'Example';
      document.body.append(iconBtn, link);

      ui.setTooltip(iconBtn, 'Toggle outline');
      ui.setTooltip(link, 'https://example.com');

      expect(iconBtn.getAttribute('aria-label')).toBe('Toggle outline');
      expect(link.getAttribute('aria-label')).toBeNull();

      iconBtn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      vi.advanceTimersByTime(299);
      expect(document.querySelector('.tooltip')).toBeNull();

      vi.advanceTimersByTime(1);
      const tip = document.querySelector<HTMLElement>('.tooltip');
      expect(tip?.textContent).toBe('Toggle outline');

      // Live update while visible
      ui.setTooltip(iconBtn, 'Hide outline');
      expect(tip?.textContent).toBe('Hide outline');

      iconBtn.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
      expect(document.querySelector('.tooltip')).toBeNull();

      // Clearing removes managed aria-label
      ui.setTooltip(iconBtn, null);
      expect(iconBtn.getAttribute('aria-label')).toBeNull();
    });
  });
});
