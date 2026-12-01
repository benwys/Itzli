/**
 * Welcome screen with Open File action and recent files list (owner: W5 / agy-b).
 * SPEC §5.1 F-05, F-06, §7.3.3, A-18.
 */
import type { RecentFile } from '../../../shared/types';
import { formatHotkey } from '../../lib/commands';
import type { AppContext } from '../../lib/context';
import { el } from '../../lib/dom';
import { setIcon } from '../../lib/icons';

function detectHomeDir(snippetsDir?: string): string | null {
  if (snippetsDir) {
    const configIdx = snippetsDir.indexOf('/.config/');
    if (configIdx > 0) return snippetsDir.slice(0, configIdx);
    const match = /^(\/(?:home|Users)\/[^/]+)/.exec(snippetsDir);
    if (match) return match[1];
  }
  return null;
}

/** Replaces the user's home directory prefix with `~` for display (SPEC §5.1 F-05). */
export function shortenHomeDir(dir: string, snippetsDir?: string): string {
  if (!dir) return '';
  const home = detectHomeDir(snippetsDir);
  if (home) {
    if (dir === home) return '~';
    if (dir.startsWith(`${home}/`)) return `~${dir.slice(home.length)}`;
  }
  return dir.replace(/^\/(?:home|Users)\/[^/]+(?=\/|$)/, '~');
}

export function install(ctx: AppContext): void {
  const host = ctx.layout.welcome;
  host.replaceChildren();

  const screen = el('div', { cls: 'welcome-screen', parent: host });
  const inner = el('div', { cls: 'welcome-content', parent: screen });

  // Brand header
  const brand = el('div', { cls: 'welcome-brand', parent: inner });
  const logoEl = el('div', { cls: 'welcome-logo', attr: { 'aria-hidden': 'true' }, parent: brand });
  setIcon(logoEl, 'book-open');
  el('h1', { cls: 'welcome-title', text: 'Itzli', parent: brand });
  const subtitleEl = el('p', { cls: 'welcome-subtitle', parent: brand });

  // Primary action button
  const actionsWrap = el('div', { cls: 'welcome-actions', parent: inner });
  const openBtn = el('button', {
    cls: ['welcome-open-button', 'mod-cta'],
    attr: { type: 'button', 'data-action': 'open-file' },
    parent: actionsWrap,
  });
  const openIcon = el('span', { cls: 'welcome-open-icon', attr: { 'aria-hidden': 'true' }, parent: openBtn });
  setIcon(openIcon, 'folder-open');
  const openLabel = el('span', { cls: 'welcome-open-label', parent: openBtn });
  const openHotkeyEl = el('kbd', { cls: 'welcome-open-hotkey', parent: openBtn });

  openBtn.addEventListener('click', () => {
    if (!ctx.commands.run('file:open')) {
      void ctx.api.openFileDialog({ newWindow: false });
    }
  });

  // Recent files section
  const recentSection = el('section', { cls: 'welcome-recent', parent: inner });
  const recentHeader = el('div', { cls: 'welcome-recent-header', parent: recentSection });
  const recentTitleEl = el('h2', { cls: 'welcome-recent-title', parent: recentHeader });
  const clearBtn = el('button', {
    cls: 'welcome-clear-button',
    attr: { type: 'button', 'data-action': 'clear-recent' },
    parent: recentHeader,
  });
  const recentList = el('div', { cls: 'welcome-recent-list', attr: { role: 'list' }, parent: recentSection });

  // Drag & drop hint
  const dropHintEl = el('p', { cls: 'welcome-drop-hint', parent: inner });

  let recentFiles: RecentFile[] = [];
  let loadSeq = 0;

  const syncStaticLabels = (): void => {
    subtitleEl.textContent = ctx.i18n.t('shell.welcome.subtitle');
    openLabel.textContent = ctx.i18n.t('shell.welcome.openFile');
    const openHotkey = ctx.commands.get('file:open')?.hotkeys?.[0] ?? { key: 'o', mod: true };
    openHotkeyEl.textContent = formatHotkey(openHotkey);
    recentTitleEl.textContent = ctx.i18n.t('shell.welcome.recentTitle');
    clearBtn.textContent = ctx.i18n.t('shell.welcome.clearRecent');
    dropHintEl.textContent = ctx.i18n.t('shell.welcome.dropHint');
  };

  const renderRecent = (): void => {
    recentList.replaceChildren();
    clearBtn.hidden = recentFiles.length === 0;

    if (recentFiles.length === 0) {
      el('div', {
        cls: 'welcome-recent-empty',
        text: ctx.i18n.t('shell.welcome.recentEmpty'),
        parent: recentList,
      });
      return;
    }

    for (const item of recentFiles) {
      const missing = !item.exists;
      const row = el('div', {
        cls: ['welcome-recent-item', missing ? 'is-missing' : ''],
        attr: {
          role: 'listitem',
          tabindex: missing ? '-1' : '0',
          'aria-disabled': missing ? 'true' : null,
          'data-path': item.path,
        },
        parent: recentList,
      });

      const fileIcon = el('span', { cls: 'welcome-recent-icon', attr: { 'aria-hidden': 'true' }, parent: row });
      setIcon(fileIcon, 'file-text');

      const info = el('div', { cls: 'welcome-recent-info', parent: row });
      el('div', { cls: 'welcome-recent-name', text: item.name, parent: info });
      el('div', {
        cls: 'welcome-recent-dir',
        text: shortenHomeDir(item.dir, ctx.initial.snippetsDir),
        parent: info,
      });

      if (missing) {
        ctx.ui.setTooltip(row, `${ctx.i18n.t('shell.welcome.missingFile')}: ${item.path}`);
      } else {
        ctx.ui.setTooltip(row, item.path);
      }

      const removeBtn = el('button', {
        cls: ['clickable-icon', 'welcome-recent-remove'],
        attr: {
          type: 'button',
          'data-action': 'remove-recent',
          'aria-label': ctx.i18n.t('shell.welcome.removeRecent'),
        },
        parent: row,
      });
      setIcon(removeBtn, 'x');
      ctx.ui.setTooltip(removeBtn, ctx.i18n.t('shell.welcome.removeRecent'));

      removeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        recentFiles = recentFiles.filter((r) => r.path !== item.path);
        renderRecent();
        void ctx.api.removeRecentFile(item.path).then(() => loadRecent());
      });

      if (!missing) {
        const openItem = (newWindow: boolean): void => {
          void ctx.api.openPath(item.path, { newWindow });
        };
        row.addEventListener('click', (e) => {
          openItem(e.ctrlKey || e.metaKey);
        });
        row.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openItem(e.ctrlKey || e.metaKey);
          }
        });
      }
    }
  };

  const loadRecent = async (): Promise<void> => {
    const seq = ++loadSeq;
    try {
      const list = await ctx.api.getRecentFiles();
      if (seq !== loadSeq) return;
      recentFiles = list;
      renderRecent();
    } catch (err) {
      console.error('[itzli] failed to load recent files', err);
    }
  };

  clearBtn.addEventListener('click', () => {
    recentFiles = [];
    renderRecent();
    void ctx.api.clearRecentFiles();
  });

  window.addEventListener('focus', () => {
    if (host.isConnected && !host.hidden) void loadRecent();
  });

  ctx.events.on('settings:changed', () => {
    syncStaticLabels();
    renderRecent();
  });

  syncStaticLabels();
  renderRecent();
  if (!host.hidden) {
    void loadRecent();
  }
}
