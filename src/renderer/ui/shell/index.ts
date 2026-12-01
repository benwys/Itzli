/**
 * Application window shell (owner: W5 / agy-b).
 * Builds the workspace layout (SPEC §5.13, §7.3.3), installs real UiServices, header actions,
 * deleted/error banners (SPEC §5.1 F-07/F-10/F-12), and the resizable outline sidebar (SPEC §5.6).
 */
import { basename, dirname, stem } from '../../../shared/paths';
import { OUTLINE_WIDTH_MAX, OUTLINE_WIDTH_MIN } from '../../../shared/settings';
import type { ViewMode } from '../../../shared/types';
import { formatHotkey } from '../../lib/commands';
import type { AppContext, Layout } from '../../lib/context';
import { el } from '../../lib/dom';
import { setIcon } from '../../lib/icons';
import type { MenuItem } from '../../lib/ui-types';
import { createUiServices } from '../components';

const LARGE_FILE_BYTES = 5 * 1024 * 1024;
const KEYBOARD_RESIZE_STEP = 16;

type BannerState = { kind: 'deleted'; path: string } | { kind: 'error'; path: string; message: string } | null;

function clampOutlineWidth(width: number): number {
  return Math.round(Math.min(OUTLINE_WIDTH_MAX, Math.max(OUTLINE_WIDTH_MIN, width)));
}

function commandHotkey(ctx: AppContext, id: string): string | undefined {
  const h = ctx.commands.get(id)?.hotkeys?.[0];
  return h ? formatHotkey(h) : undefined;
}

function runCommandOrFallback(ctx: AppContext, id: string, fallback: () => void): void {
  if (!ctx.commands.run(id)) {
    fallback();
  }
}

export function install(ctx: AppContext): void {
  ctx.ui = createUiServices(ctx.i18n);

  document.body.classList.add(`is-${ctx.initial.platform}`);
  const syncFocus = (focused: boolean): void => {
    document.body.classList.toggle('is-focused', focused);
  };
  syncFocus(document.hasFocus());
  window.addEventListener('focus', () => syncFocus(true));
  window.addEventListener('blur', () => syncFocus(false));

  const initialMode: ViewMode = ctx.settings.get().defaultView;

  const root = el('div', { cls: 'app-container', parent: document.body });
  const workspace = el('div', { cls: 'workspace', parent: root });
  const rootSplit = el('div', { cls: ['workspace-split', 'mod-root'], parent: workspace });
  const leaf = el('div', { cls: ['workspace-leaf', 'mod-active'], parent: rootSplit });
  const leafContent = el('div', {
    cls: 'workspace-leaf-content',
    attr: { 'data-type': 'markdown', 'data-mode': initialMode === 'source' ? 'source' : 'preview' },
    parent: leaf,
  });

  // View header (SPEC §5.13, §7.3.3)
  const header = el('div', { cls: 'view-header', parent: leafContent });
  el('div', { cls: 'view-header-left', parent: header });

  const titleContainer = el('div', { cls: 'view-header-title-container', parent: header });
  const titleParent = el('div', { cls: 'view-header-title-parent', parent: titleContainer });
  const breadcrumbSep = el('span', {
    cls: 'view-header-breadcrumb-separator',
    text: '/',
    attr: { 'aria-hidden': 'true' },
    parent: titleContainer,
  });
  const titleEl = el('div', { cls: 'view-header-title', parent: titleContainer });
  titleParent.hidden = true;
  breadcrumbSep.hidden = true;

  const headerActions = el('div', { cls: 'view-actions', parent: header });

  const viewToggleBtn = el('button', {
    cls: ['clickable-icon', 'view-action'],
    attr: { type: 'button', 'data-action': 'toggle-view' },
    parent: headerActions,
  });
  const outlineToggleBtn = el('button', {
    cls: ['clickable-icon', 'view-action'],
    attr: { type: 'button', 'data-action': 'toggle-outline' },
    parent: headerActions,
  });
  setIcon(outlineToggleBtn, 'list-tree');

  const moreBtn = el('button', {
    cls: ['clickable-icon', 'view-action'],
    attr: { type: 'button', 'data-action': 'more-options', 'aria-haspopup': 'menu' },
    parent: headerActions,
  });
  setIcon(moreBtn, 'ellipsis');

  // View content slots
  const content = el('div', { cls: 'view-content', parent: leafContent });
  const bannerSlot = el('div', { cls: 'view-banner-slot', parent: content });
  bannerSlot.hidden = true;
  const searchSlot = el('div', { cls: 'view-search-slot', parent: content });
  const readingContainer = el('div', { cls: 'view-reading-slot', parent: content });
  const sourceContainer = el('div', { cls: 'view-source-slot', parent: content });

  // Welcome slot
  const welcome = el('div', { cls: 'welcome-slot', parent: rootSplit });

  // Right sidebar (SPEC §7.3.3: div.workspace-split.mod-right-split > div.workspace-leaf-resize-handle + div.outline)
  const rightSplit = el('div', { cls: ['workspace-split', 'mod-right-split'], parent: workspace });
  const resizeHandle = el('div', {
    cls: 'workspace-leaf-resize-handle',
    attr: {
      role: 'separator',
      'aria-orientation': 'vertical',
      'aria-valuemin': OUTLINE_WIDTH_MIN,
      'aria-valuemax': OUTLINE_WIDTH_MAX,
      tabindex: '0',
    },
    parent: rightSplit,
  });
  const rightSidebar = el('div', { cls: 'outline', parent: rightSplit });

  // Status bar
  const statusBar = el('div', { cls: 'status-bar', parent: root });

  let docVisible = Boolean(ctx.initial.doc || ctx.initial.error);
  let currentMode: ViewMode = initialMode;
  let activeBanner: BannerState = null;

  const getMode = (): ViewMode => ctx.view?.getMode() ?? currentMode;

  const syncOutlineLayout = (): void => {
    const { outline, showStatusBar } = ctx.settings.get();
    const width = clampOutlineWidth(outline.width);
    rightSplit.style.width = `${width}px`;
    resizeHandle.setAttribute('aria-valuenow', String(width));
    rightSplit.hidden = !docVisible || !outline.visible;
    statusBar.hidden = !docVisible || !showStatusBar;
    outlineToggleBtn.classList.toggle('is-active', outline.visible);
    outlineToggleBtn.setAttribute('aria-pressed', String(outline.visible));
  };

  const syncHeaderLabels = (): void => {
    const mode = getMode();
    const switchLabel =
      mode === 'reading' ? ctx.i18n.t('shell.header.switchToSource') : ctx.i18n.t('shell.header.switchToReading');
    setIcon(viewToggleBtn, mode === 'reading' ? 'code-xml' : 'book-open');
    ctx.ui.setTooltip(viewToggleBtn, switchLabel);

    ctx.ui.setTooltip(outlineToggleBtn, ctx.i18n.t('shell.header.toggleOutline'));
    ctx.ui.setTooltip(moreBtn, ctx.i18n.t('shell.header.moreOptions'));
    resizeHandle.setAttribute('aria-label', ctx.i18n.t('shell.sidebar.resizeHandle'));
  };

  const setHeaderPath = (filePath: string, docName?: string, docDir?: string): void => {
    const name = docName ?? (filePath ? stem(filePath) : '');
    const dir = docDir ?? (filePath ? dirname(filePath) : '');
    const parentLabel = dir === '/' ? '/' : dir && dir !== '.' ? basename(dir) : '';

    if (parentLabel) {
      titleParent.textContent = parentLabel;
      titleParent.hidden = false;
      breadcrumbSep.hidden = false;
    } else {
      titleParent.textContent = '';
      titleParent.hidden = true;
      breadcrumbSep.hidden = true;
    }

    titleEl.textContent = name;
    ctx.ui.setTooltip(titleContainer, filePath || null);
    document.title = name ? `${name} — Itzli` : 'Itzli';
  };

  const renderBanner = (): void => {
    bannerSlot.replaceChildren();
    if (!activeBanner) {
      bannerSlot.hidden = true;
      return;
    }
    bannerSlot.hidden = false;

    const isError = activeBanner.kind === 'error';
    const banner = el('div', {
      cls: ['file-banner', isError ? 'mod-error' : 'mod-warning'],
      attr: { role: 'alert' },
      parent: bannerSlot,
    });

    const contentWrap = el('div', { cls: 'file-banner-content', parent: banner });
    const iconEl = el('span', { cls: 'file-banner-icon', attr: { 'aria-hidden': 'true' }, parent: contentWrap });
    setIcon(iconEl, isError ? 'circle-alert' : 'triangle-alert');

    const messageText =
      activeBanner.kind === 'error'
        ? ctx.i18n.t('shell.banner.readError', { path: activeBanner.path, message: activeBanner.message })
        : ctx.i18n.t('shell.banner.deleted');
    el('span', { cls: 'file-banner-message', text: messageText, parent: contentWrap });

    const actions = el('div', { cls: 'file-banner-actions', parent: banner });

    if (isError) {
      const retryBtn = el('button', {
        cls: ['file-banner-button', 'mod-cta'],
        text: ctx.i18n.t('shell.banner.retry'),
        attr: { type: 'button', 'data-action': 'retry' },
        parent: actions,
      });
      retryBtn.addEventListener('click', () => {
        runCommandOrFallback(ctx, 'file:reload', () => {
          void ctx.api.reloadDocument();
        });
      });
    }

    const openBtn = el('button', {
      cls: 'file-banner-button',
      text: ctx.i18n.t('shell.banner.openOther'),
      attr: { type: 'button', 'data-action': 'open-other' },
      parent: actions,
    });
    openBtn.addEventListener('click', () => {
      void ctx.api.openFileDialog({ newWindow: false });
    });

    const closeBtn = el('button', {
      cls: 'file-banner-button',
      text: ctx.i18n.t('shell.banner.closeWindow'),
      attr: { type: 'button', 'data-action': 'close-window' },
      parent: actions,
    });
    closeBtn.addEventListener('click', () => {
      runCommandOrFallback(ctx, 'window:close', () => {
        ctx.api.window.close();
      });
    });
  };

  const buildMoreMenuItems = (): MenuItem[] => {
    const doc = ctx.doc.current();
    const hasDoc = Boolean(doc);
    const mode = getMode();

    const switchModeTo = (target: ViewMode): void => {
      if (getMode() === target) return;
      runCommandOrFallback(ctx, 'view:toggle-mode', () => ctx.view?.setMode(target));
    };

    const isCmdDisabled = (id: string, defaultDisabled: boolean): boolean => {
      const cmd = ctx.commands.get(id);
      return cmd ? !ctx.commands.isAvailable(cmd) : defaultDisabled;
    };

    return [
      {
        id: 'view:reading',
        title: ctx.i18n.t('shell.menu.readingView'),
        icon: 'book-open',
        checked: mode === 'reading',
        disabled: !hasDoc,
        hotkey: mode === 'source' ? commandHotkey(ctx, 'view:toggle-mode') : undefined,
        run: () => switchModeTo('reading'),
      },
      {
        id: 'view:source',
        title: ctx.i18n.t('shell.menu.sourceView'),
        icon: 'code-xml',
        checked: mode === 'source',
        disabled: !hasDoc,
        hotkey: mode === 'reading' ? commandHotkey(ctx, 'view:toggle-mode') : undefined,
        run: () => switchModeTo('source'),
      },
      { separator: true },
      {
        id: 'search:open',
        title: ctx.i18n.t('shell.menu.find'),
        icon: 'search',
        disabled: isCmdDisabled('search:open', !hasDoc),
        hotkey: commandHotkey(ctx, 'search:open'),
        run: () => runCommandOrFallback(ctx, 'search:open', () => ctx.events.emit('search:open', {})),
      },
      {
        id: 'file:export-pdf',
        title: ctx.i18n.t('shell.menu.exportPdf'),
        icon: 'file-down',
        disabled: isCmdDisabled('file:export-pdf', !hasDoc),
        hotkey: commandHotkey(ctx, 'file:export-pdf'),
        run: () => {
          ctx.commands.run('file:export-pdf');
        },
      },
      {
        id: 'file:reload',
        title: ctx.i18n.t('shell.menu.reload'),
        icon: 'rotate-cw',
        disabled: isCmdDisabled('file:reload', !hasDoc),
        hotkey: commandHotkey(ctx, 'file:reload'),
        run: () => runCommandOrFallback(ctx, 'file:reload', () => void ctx.api.reloadDocument()),
      },
      { separator: true },
      {
        id: 'view:fold-all',
        title: ctx.i18n.t('shell.menu.foldAll'),
        icon: 'minus',
        disabled: isCmdDisabled('view:fold-all', !hasDoc || mode !== 'reading'),
        hotkey: commandHotkey(ctx, 'view:fold-all'),
        run: () => runCommandOrFallback(ctx, 'view:fold-all', () => ctx.view?.foldAll()),
      },
      {
        id: 'view:unfold-all',
        title: ctx.i18n.t('shell.menu.unfoldAll'),
        icon: 'plus',
        disabled: isCmdDisabled('view:unfold-all', !hasDoc || mode !== 'reading'),
        hotkey: commandHotkey(ctx, 'view:unfold-all'),
        run: () => runCommandOrFallback(ctx, 'view:unfold-all', () => ctx.view?.unfoldAll()),
      },
      { separator: true },
      {
        id: 'file:show-in-folder',
        title: ctx.i18n.t('shell.menu.showInFolder'),
        icon: 'folder-open',
        disabled: isCmdDisabled('file:show-in-folder', !hasDoc),
        hotkey: commandHotkey(ctx, 'file:show-in-folder'),
        run: () =>
          runCommandOrFallback(ctx, 'file:show-in-folder', () => {
            if (doc) void ctx.api.showItemInFolder(doc.path);
          }),
      },
      {
        id: 'file:copy-path',
        title: ctx.i18n.t('shell.menu.copyPath'),
        icon: 'copy',
        disabled: isCmdDisabled('file:copy-path', !hasDoc),
        hotkey: commandHotkey(ctx, 'file:copy-path'),
        run: () =>
          runCommandOrFallback(ctx, 'file:copy-path', () => {
            if (!doc) return;
            void ctx.api.clipboardWriteText(doc.path).then(() => {
              ctx.ui.notice({ message: ctx.i18n.t('shell.notice.pathCopied'), kind: 'info' });
            });
          }),
      },
      { separator: true },
      {
        id: 'settings:open',
        title: ctx.i18n.t('shell.menu.settings'),
        icon: 'settings',
        disabled: isCmdDisabled('settings:open', false),
        hotkey: commandHotkey(ctx, 'settings:open'),
        run: () => {
          ctx.commands.run('settings:open');
        },
      },
    ];
  };

  viewToggleBtn.addEventListener('click', () => {
    runCommandOrFallback(ctx, 'view:toggle-mode', () => ctx.view?.toggleMode());
  });

  outlineToggleBtn.addEventListener('click', () => {
    runCommandOrFallback(ctx, 'outline:toggle', () => {
      const visible = !ctx.settings.get().outline.visible;
      void ctx.settings.update({ outline: { visible } });
    });
  });

  moreBtn.addEventListener('click', () => {
    ctx.ui.showMenu(buildMoreMenuItems(), moreBtn);
  });

  // Resizing right sidebar via pointer drag & keyboard
  const applyLiveWidth = (width: number): number => {
    const clamped = clampOutlineWidth(width);
    rightSplit.style.width = `${clamped}px`;
    resizeHandle.setAttribute('aria-valuenow', String(clamped));
    return clamped;
  };

  resizeHandle.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = clampOutlineWidth(ctx.settings.get().outline.width);
    let latestWidth = startWidth;

    rightSplit.classList.add('is-resizing');
    document.body.classList.add('is-resizing-sidebar');

    const onMove = (moveEvt: MouseEvent): void => {
      latestWidth = applyLiveWidth(startWidth + (startX - moveEvt.clientX));
    };

    const onUp = (): void => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      rightSplit.classList.remove('is-resizing');
      document.body.classList.remove('is-resizing-sidebar');
      if (latestWidth !== ctx.settings.get().outline.width) {
        void ctx.settings.update({ outline: { width: latestWidth } });
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });

  resizeHandle.addEventListener('keydown', (e) => {
    const current = clampOutlineWidth(ctx.settings.get().outline.width);
    let next: number | null = null;
    if (e.key === 'ArrowLeft') next = clampOutlineWidth(current + KEYBOARD_RESIZE_STEP);
    else if (e.key === 'ArrowRight') next = clampOutlineWidth(current - KEYBOARD_RESIZE_STEP);
    else if (e.key === 'Home') next = OUTLINE_WIDTH_MIN;
    else if (e.key === 'End') next = OUTLINE_WIDTH_MAX;
    if (next === null) return;
    e.preventDefault();
    applyLiveWidth(next);
    if (next !== current) {
      void ctx.settings.update({ outline: { width: next } });
    }
  });

  const layout: Layout = {
    root,
    leafContent,
    header,
    headerActions,
    content,
    bannerSlot,
    searchSlot,
    readingContainer,
    sourceContainer,
    rightSidebar,
    statusBar,
    welcome,
    setDocumentVisible(visible) {
      docVisible = visible;
      leaf.hidden = !visible;
      welcome.hidden = visible;
      syncOutlineLayout();
      if (!visible) {
        document.title = 'Itzli';
      }
    },
  };

  ctx.layout = layout;
  layout.setDocumentVisible(docVisible);
  syncHeaderLabels();

  // Document & view events
  ctx.events.on('doc:loaded', ({ doc }) => {
    activeBanner = null;
    renderBanner();
    setHeaderPath(doc.path, doc.name, doc.dir);
    layout.setDocumentVisible(true);
    if (doc.size > LARGE_FILE_BYTES) {
      const sizeMb = (doc.size / (1024 * 1024)).toFixed(1);
      ctx.ui.notice({
        message: ctx.i18n.t('shell.notice.largeFile', { size: sizeMb }),
        kind: 'warning',
      });
    }
  });

  ctx.events.on('doc:changed', ({ doc }) => {
    activeBanner = null;
    renderBanner();
    setHeaderPath(doc.path, doc.name, doc.dir);
    layout.setDocumentVisible(true);
  });

  ctx.events.on('doc:deleted', ({ path }) => {
    activeBanner = { kind: 'deleted', path };
    renderBanner();
  });

  ctx.events.on('doc:error', ({ path, message }) => {
    activeBanner = { kind: 'error', path, message };
    if (!ctx.doc.current()) {
      setHeaderPath(path);
      layout.setDocumentVisible(true);
    }
    renderBanner();
  });

  ctx.events.on('view:modeChanged', ({ mode }) => {
    currentMode = mode;
    leafContent.dataset['mode'] = mode === 'source' ? 'source' : 'preview';
    syncHeaderLabels();
  });

  ctx.events.on('settings:changed', () => {
    syncOutlineLayout();
    syncHeaderLabels();
    if (activeBanner) renderBanner();
  });
}
