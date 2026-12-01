/** Core commands and default hotkeys (SPEC §5.9). Owner: W6 / agy-c. */
import {
  DEFAULT_SETTINGS,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  ZOOM_MAX,
  ZOOM_MIN,
  type Settings,
} from '../../../shared/settings';
import type { AppContext } from '../../lib/context';

export const ZOOM_STEP = 0.5;

export const COMMAND_IDS = {
  openFile: 'file:open',
  recentFiles: 'file:recent',
  reload: 'file:reload',
  showInFolder: 'file:show-in-folder',
  copyPath: 'file:copy-path',
  exportPdf: 'file:export-pdf',
  print: 'file:print',
  newWindow: 'window:new',
  closeWindow: 'window:close',
  quit: 'app:quit',
  toggleFullscreen: 'window:toggle-fullscreen',
  toggleDevTools: 'window:toggle-devtools',
  toggleMode: 'view:toggle-mode',
  foldAll: 'view:fold-all',
  unfoldAll: 'view:unfold-all',
  toggleOutline: 'outline:toggle',
  toggleReadableWidth: 'view:toggle-readable-width',
  toggleStrictLineBreaks: 'view:toggle-strict-line-breaks',
  zoomIn: 'view:zoom-in',
  zoomOut: 'view:zoom-out',
  zoomReset: 'view:zoom-reset',
  fontIncrease: 'view:font-increase',
  fontDecrease: 'view:font-decrease',
  fontReset: 'view:font-reset',
  find: 'search:open',
  commandPalette: 'palette:open',
  toggleTheme: 'theme:toggle',
  openSettings: 'settings:open',
  openSnippetsFolder: 'snippets:open-folder',
  reloadSnippets: 'snippets:reload',
  about: 'app:about',
} as const;

function clampZoom(level: number): number {
  const stepped = Math.round(level * 2) / 2;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, stepped));
}

function clampFontSize(size: number): number {
  return Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, Math.round(size)));
}

function isDarkThemeActive(theme: Settings['theme']): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  if (typeof document !== 'undefined' && document.body.classList.contains('theme-dark')) return true;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

export function install(ctx: AppContext): void {
  const t = (key: string, vars?: Record<string, string | number>): string => ctx.i18n.t(key, vars);
  const hasDoc = (): boolean => Boolean(ctx.doc.current());
  const isReadingDoc = (): boolean => Boolean(ctx.doc.current()) && ctx.view.getMode() === 'reading';

  const applyZoom = async (target: number): Promise<void> => {
    const next = clampZoom(target);
    ctx.api.window.setZoomLevel(next);
    await ctx.settings.update({ zoomLevel: next });
  };

  const applyFontSize = async (target: number): Promise<void> => {
    const next = clampFontSize(target);
    await ctx.settings.update({ fontSize: next });
  };

  ctx.commands.register({
    id: COMMAND_IDS.openFile,
    name: () => t('commands.cmd.openFile'),
    icon: 'folder-open',
    hotkeys: [{ key: 'o', mod: true }],
    run: () => ctx.api.openFileDialog(),
  });

  ctx.commands.register({
    id: COMMAND_IDS.newWindow,
    name: () => t('commands.cmd.newWindow'),
    icon: 'plus',
    hotkeys: [{ key: 'n', mod: true }],
    run: () => ctx.api.window.newWindow(),
  });

  ctx.commands.register({
    id: COMMAND_IDS.closeWindow,
    name: () => t('commands.cmd.closeWindow'),
    icon: 'x',
    hotkeys: [{ key: 'w', mod: true }],
    run: () => ctx.api.window.close(),
  });

  ctx.commands.register({
    id: COMMAND_IDS.quit,
    name: () => t('commands.cmd.quit'),
    hotkeys: [{ key: 'q', mod: true }],
    run: () => ctx.api.window.quit(),
  });

  ctx.commands.register({
    id: COMMAND_IDS.toggleMode,
    name: () => t('commands.cmd.toggleMode'),
    icon: 'book-open',
    hotkeys: [{ key: 'e', mod: true }],
    when: hasDoc,
    run: () => ctx.view.toggleMode(),
  });

  ctx.commands.register({
    id: COMMAND_IDS.reload,
    name: () => t('commands.cmd.reload'),
    icon: 'rotate-cw',
    hotkeys: [{ key: 'r', mod: true }, { key: 'F5' }],
    when: hasDoc,
    run: () => ctx.api.reloadDocument(),
  });

  ctx.commands.register({
    id: COMMAND_IDS.toggleFullscreen,
    name: () => t('commands.cmd.toggleFullscreen'),
    hotkeys: [{ key: 'F11' }],
    run: () => ctx.api.window.toggleFullscreen(),
  });

  ctx.commands.register({
    id: COMMAND_IDS.toggleDevTools,
    name: () => t('commands.cmd.toggleDevTools'),
    icon: 'code-xml',
    hotkeys: [{ key: 'i', mod: true, shift: true }],
    run: () => ctx.api.window.toggleDevTools(),
  });

  ctx.commands.register({
    id: COMMAND_IDS.zoomIn,
    name: () => t('commands.cmd.zoomIn'),
    icon: 'plus',
    hotkeys: [
      { key: '=', mod: true },
      { key: '+', mod: true },
      { key: '+', mod: true, shift: true },
    ],
    run: () => applyZoom(ctx.settings.get().zoomLevel + ZOOM_STEP),
  });

  ctx.commands.register({
    id: COMMAND_IDS.zoomOut,
    name: () => t('commands.cmd.zoomOut'),
    icon: 'minus',
    hotkeys: [
      { key: '-', mod: true },
      { key: '_', mod: true, shift: true },
    ],
    run: () => applyZoom(ctx.settings.get().zoomLevel - ZOOM_STEP),
  });

  ctx.commands.register({
    id: COMMAND_IDS.zoomReset,
    name: () => t('commands.cmd.zoomReset'),
    hotkeys: [{ key: '0', mod: true }],
    run: () => applyZoom(DEFAULT_SETTINGS.zoomLevel),
  });

  ctx.commands.register({
    id: COMMAND_IDS.fontIncrease,
    name: () => t('commands.cmd.fontIncrease'),
    icon: 'plus',
    run: () => applyFontSize(ctx.settings.get().fontSize + 1),
  });

  ctx.commands.register({
    id: COMMAND_IDS.fontDecrease,
    name: () => t('commands.cmd.fontDecrease'),
    icon: 'minus',
    run: () => applyFontSize(ctx.settings.get().fontSize - 1),
  });

  ctx.commands.register({
    id: COMMAND_IDS.fontReset,
    name: () => t('commands.cmd.fontReset'),
    run: () => applyFontSize(DEFAULT_SETTINGS.fontSize),
  });

  ctx.commands.register({
    id: COMMAND_IDS.foldAll,
    name: () => t('commands.cmd.foldAll'),
    icon: 'chevron-right',
    when: isReadingDoc,
    run: () => ctx.view.foldAll(),
  });

  ctx.commands.register({
    id: COMMAND_IDS.unfoldAll,
    name: () => t('commands.cmd.unfoldAll'),
    icon: 'chevron-down',
    when: isReadingDoc,
    run: () => ctx.view.unfoldAll(),
  });

  ctx.commands.register({
    id: COMMAND_IDS.toggleOutline,
    name: () => t('commands.cmd.toggleOutline'),
    icon: 'list-tree',
    when: hasDoc,
    run: async () => {
      const s = ctx.settings.get();
      await ctx.settings.update({ outline: { visible: !s.outline.visible } });
    },
  });

  ctx.commands.register({
    id: COMMAND_IDS.toggleTheme,
    name: () => t('commands.cmd.toggleTheme'),
    icon: 'moon',
    run: async () => {
      const dark = isDarkThemeActive(ctx.settings.get().theme);
      await ctx.settings.update({ theme: dark ? 'light' : 'dark' });
    },
  });

  ctx.commands.register({
    id: COMMAND_IDS.toggleReadableWidth,
    name: () => t('commands.cmd.toggleReadableWidth'),
    run: async () => {
      const s = ctx.settings.get();
      await ctx.settings.update({ readableLineLength: !s.readableLineLength });
    },
  });

  ctx.commands.register({
    id: COMMAND_IDS.toggleStrictLineBreaks,
    name: () => t('commands.cmd.toggleStrictLineBreaks'),
    run: async () => {
      const s = ctx.settings.get();
      await ctx.settings.update({ strictLineBreaks: !s.strictLineBreaks });
    },
  });

  ctx.commands.register({
    id: COMMAND_IDS.showInFolder,
    name: () => t('commands.cmd.showInFolder'),
    icon: 'folder-open',
    when: hasDoc,
    run: async () => {
      const doc = ctx.doc.current();
      if (doc) await ctx.api.showItemInFolder(doc.path);
    },
  });

  ctx.commands.register({
    id: COMMAND_IDS.copyPath,
    name: () => t('commands.cmd.copyPath'),
    icon: 'copy',
    when: hasDoc,
    run: async () => {
      const doc = ctx.doc.current();
      if (!doc) return;
      await ctx.api.clipboardWriteText(doc.path);
      ctx.events.emit('notice', { message: t('commands.notice.pathCopied'), kind: 'success' });
    },
  });

  ctx.commands.register({
    id: COMMAND_IDS.openSnippetsFolder,
    name: () => t('commands.cmd.openSnippetsFolder'),
    icon: 'paintbrush',
    run: () => ctx.api.openSnippetsFolder(),
  });

  ctx.commands.register({
    id: COMMAND_IDS.reloadSnippets,
    name: () => t('commands.cmd.reloadSnippets'),
    icon: 'rotate-cw',
    run: async () => {
      const snippets = await ctx.api.listSnippets();
      ctx.events.emit('notice', {
        message: t('commands.notice.snippetsReloaded', { count: snippets.length }),
        kind: 'info',
      });
    },
  });
}
