import { el } from '../../lib/dom';
import { setIcon } from '../../lib/icons';
import type { MenuItem } from '../../lib/ui-types';

const VIEWPORT_MARGIN = 8;

interface ActiveMenu {
  menuEl: HTMLElement;
  anchorEl: HTMLElement | null;
  cleanup: () => void;
  restoreFocus: () => void;
}

let activeMenu: ActiveMenu | null = null;
let suppressNextAnchor: HTMLElement | null = null;

function normalizeItems(items: MenuItem[]): MenuItem[] {
  const result: MenuItem[] = [];
  for (const item of items) {
    if ('separator' in item) {
      if (result.length === 0) continue;
      if ('separator' in result[result.length - 1]) continue;
      result.push(item);
    } else {
      result.push(item);
    }
  }
  while (result.length > 0 && 'separator' in result[result.length - 1]) {
    result.pop();
  }
  return result;
}

function positionMenu(menuEl: HTMLElement, at: { x: number; y: number } | HTMLElement): void {
  const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
  const vh = window.innerHeight || document.documentElement.clientHeight || 768;

  menuEl.style.position = 'fixed';
  menuEl.style.maxHeight = `${Math.max(120, vh - VIEWPORT_MARGIN * 2)}px`;
  menuEl.style.left = '0px';
  menuEl.style.top = '0px';

  const rect = menuEl.getBoundingClientRect();
  const menuW = rect.width || menuEl.offsetWidth || 200;
  const menuH = rect.height || menuEl.offsetHeight || 160;

  let x: number;
  let y: number;

  if (at instanceof HTMLElement) {
    const anchor = at.getBoundingClientRect();
    x = anchor.left + menuW <= vw - VIEWPORT_MARGIN ? anchor.left : anchor.right - menuW;
    if (anchor.bottom + 4 + menuH <= vh - VIEWPORT_MARGIN) {
      y = anchor.bottom + 4;
    } else if (anchor.top - 4 - menuH >= VIEWPORT_MARGIN) {
      y = anchor.top - 4 - menuH;
    } else {
      y = vh - menuH - VIEWPORT_MARGIN;
    }
  } else {
    x = at.x + menuW <= vw - VIEWPORT_MARGIN ? at.x : at.x - menuW;
    y = at.y + menuH <= vh - VIEWPORT_MARGIN ? at.y : at.y - menuH;
  }

  x = Math.max(VIEWPORT_MARGIN, Math.min(x, Math.max(VIEWPORT_MARGIN, vw - menuW - VIEWPORT_MARGIN)));
  y = Math.max(VIEWPORT_MARGIN, Math.min(y, Math.max(VIEWPORT_MARGIN, vh - menuH - VIEWPORT_MARGIN)));

  menuEl.style.left = `${Math.round(x)}px`;
  menuEl.style.top = `${Math.round(y)}px`;
}

export function closeMenus(restoreFocus = false): void {
  if (!activeMenu) {
    document.querySelectorAll('.menu').forEach((m) => m.remove());
    return;
  }
  const current = activeMenu;
  activeMenu = null;
  current.cleanup();
  current.menuEl.remove();
  if (restoreFocus) current.restoreFocus();
}

export function showMenu(items: MenuItem[], at: { x: number; y: number } | HTMLElement): void {
  if (at instanceof HTMLElement && suppressNextAnchor === at) {
    suppressNextAnchor = null;
    closeMenus(false);
    return;
  }
  suppressNextAnchor = null;
  closeMenus(false);
  const normalized = normalizeItems(items);
  if (normalized.length === 0) return;

  const anchorEl = at instanceof HTMLElement ? at : null;
  const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const menuEl = el('div', {
    cls: 'menu',
    attr: { role: 'menu', tabindex: '-1' },
    parent: document.body,
  });

  interface RowEntry {
    el: HTMLElement;
    item: Extract<MenuItem, { title: string }>;
  }
  const enabledRows: RowEntry[] = [];
  let selectedIdx = -1;

  const setSelected = (idx: number): void => {
    if (selectedIdx >= 0 && selectedIdx < enabledRows.length) {
      enabledRows[selectedIdx].el.classList.remove('selected');
    }
    selectedIdx = idx;
    if (selectedIdx >= 0 && selectedIdx < enabledRows.length) {
      const row = enabledRows[selectedIdx].el;
      row.classList.add('selected');
      row.focus({ preventScroll: true });
      row.scrollIntoView?.({ block: 'nearest' });
    }
  };

  const activate = (entry: RowEntry): void => {
    closeMenus(false);
    entry.item.run?.();
  };

  for (const item of normalized) {
    if ('separator' in item) {
      el('div', { cls: 'menu-separator', attr: { role: 'separator' }, parent: menuEl });
      continue;
    }

    const isCheckable = item.checked !== undefined;
    const row = el('div', {
      cls: ['menu-item', item.disabled ? 'is-disabled' : '', item.checked ? 'is-checked' : ''],
      attr: {
        role: isCheckable ? 'menuitemcheckbox' : 'menuitem',
        tabindex: '-1',
        'aria-disabled': item.disabled ? 'true' : null,
        'aria-checked': isCheckable ? String(item.checked) : null,
        'data-menu-item-id': item.id ?? null,
      },
      parent: menuEl,
    });

    const iconEl = el('div', { cls: 'menu-item-icon', parent: row });
    if (item.icon) {
      setIcon(iconEl, item.icon);
    } else if (item.checked) {
      setIcon(iconEl, 'check');
    }

    el('div', { cls: 'menu-item-title', text: item.title, parent: row });

    if (item.hotkey) {
      el('kbd', { cls: 'menu-item-hotkey', text: item.hotkey, parent: row });
    }

    if (item.icon && item.checked) {
      const checkEl = el('div', { cls: 'menu-item-check', parent: row });
      setIcon(checkEl, 'check');
    }

    if (!item.disabled) {
      const entry: RowEntry = { el: row, item };
      const idx = enabledRows.push(entry) - 1;
      row.addEventListener('mouseenter', () => setSelected(idx));
      row.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        activate(entry);
      });
    } else {
      row.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
    }
  }

  positionMenu(menuEl, at);

  const onKeyDown = (e: KeyboardEvent): void => {
    if (!menuEl.isConnected) {
      closeMenus(false);
      return;
    }
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        e.stopPropagation();
        if (enabledRows.length > 0) {
          setSelected(selectedIdx < 0 ? 0 : (selectedIdx + 1) % enabledRows.length);
        }
        break;
      case 'ArrowUp':
        e.preventDefault();
        e.stopPropagation();
        if (enabledRows.length > 0) {
          setSelected(selectedIdx <= 0 ? enabledRows.length - 1 : selectedIdx - 1);
        }
        break;
      case 'Home':
        e.preventDefault();
        e.stopPropagation();
        if (enabledRows.length > 0) setSelected(0);
        break;
      case 'End':
        e.preventDefault();
        e.stopPropagation();
        if (enabledRows.length > 0) setSelected(enabledRows.length - 1);
        break;
      case 'Enter':
      case ' ':
        if (selectedIdx >= 0 && selectedIdx < enabledRows.length) {
          e.preventDefault();
          e.stopPropagation();
          activate(enabledRows[selectedIdx]);
        }
        break;
      case 'Escape':
      case 'Tab':
        e.preventDefault();
        e.stopPropagation();
        closeMenus(true);
        break;
    }
  };

  const onOutsidePointer = (e: Event): void => {
    const target = e.target;
    if (target instanceof Node && menuEl.contains(target)) return;
    if (e.type === 'mousedown' && anchorEl && target instanceof Node && anchorEl.contains(target)) {
      suppressNextAnchor = anchorEl;
      window.addEventListener(
        'mouseup',
        () => {
          setTimeout(() => {
            if (suppressNextAnchor === anchorEl) suppressNextAnchor = null;
          }, 0);
        },
        { once: true, capture: true },
      );
    }
    closeMenus(false);
  };

  const onScroll = (e: Event): void => {
    const target = e.target;
    if (target instanceof Node && menuEl.contains(target)) return;
    closeMenus(false);
  };

  const onWindowChange = (): void => closeMenus(false);

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('mousedown', onOutsidePointer, true);
  window.addEventListener('click', onOutsidePointer, true);
  window.addEventListener('contextmenu', onOutsidePointer, true);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onWindowChange);
  window.addEventListener('blur', onWindowChange);

  activeMenu = {
    menuEl,
    anchorEl,
    cleanup() {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onOutsidePointer, true);
      window.removeEventListener('click', onOutsidePointer, true);
      window.removeEventListener('contextmenu', onOutsidePointer, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onWindowChange);
      window.removeEventListener('blur', onWindowChange);
    },
    restoreFocus() {
      if (previouslyFocused?.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    },
  };

  menuEl.focus({ preventScroll: true });
}
