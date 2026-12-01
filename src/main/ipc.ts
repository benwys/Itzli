import { app, clipboard, dialog, ipcMain } from 'electron';
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import { IPC } from '../shared/ipc';
import { MARKDOWN_EXTENSIONS } from '../shared/paths';
import { isRecord } from './config';
import { asAbsolutePath } from './profile';
import { openExternal } from './security';
import type { ReaderWindow, ReaderWindows } from './windows';

function newWindowOption(opts: unknown): boolean | undefined {
  return isRecord(opts) && typeof opts.newWindow === 'boolean' ? opts.newWindow : undefined;
}

function requiredPath(value: unknown): string {
  const path = asAbsolutePath(value);
  if (!path) throw new Error('Expected an absolute local path');
  return path;
}

export function registerIpc(windows: ReaderWindows): void {
  const { profile } = windows;
  function reader(event: IpcMainEvent | IpcMainInvokeEvent): ReaderWindow | undefined {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) return;
    return windows.get(event.sender);
  }
  function handle(channel: string, run: (source: ReaderWindow, ...args: unknown[]) => unknown): void {
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      const source = reader(event);
      if (!source) throw new Error('Unauthorized IPC sender');
      return run(source, ...args);
    });
  }
  function on(channel: string, run: (source: ReaderWindow, ...args: unknown[]) => void): void {
    ipcMain.on(channel, (event, ...args: unknown[]) => {
      const source = reader(event);
      if (source) run(source, ...args);
    });
  }

  handle(IPC.getInitialState, (source) => windows.getInitialState(source));
  handle(IPC.openPath, (source, path, opts) => windows.openPath(requiredPath(path), source, newWindowOption(opts)));
  handle(IPC.openFileDialog, async (source, opts) => {
    const result = await dialog.showOpenDialog(source.window, {
      properties: ['openFile'],
      filters: [
        { name: 'Markdown', extensions: [...MARKDOWN_EXTENSIONS] },
        { name: 'Text', extensions: ['txt'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });
    const path = result.filePaths[0];
    if (!result.canceled && path) await windows.openPath(path, source, newWindowOption(opts));
  });
  handle(IPC.reloadDocument, (source) => windows.reload(source));
  handle(IPC.getSettings, () => profile.settings);
  handle(IPC.updateSettings, (_source, patch) => {
    const settings = profile.updateSettings(patch);
    windows.broadcast(IPC.settingsChanged, settings);
    return settings;
  });
  handle(IPC.getRecentFiles, () => profile.getRecentFiles());
  handle(IPC.removeRecentFile, (_source, path) => profile.removeRecent(requiredPath(path)));
  handle(IPC.clearRecentFiles, () => profile.clearRecent());
  on(IPC.saveViewState, (source, value, state) => {
    const path = asAbsolutePath(value);
    if (path && source.target?.path === path) profile.saveViewState(path, state);
  });
  handle(IPC.openExternal, (_source, url) => openExternal(url));
  handle(IPC.clipboardWriteText, (_source, text) => {
    if (typeof text === 'string') clipboard.writeText(text);
  });

  // Service channels are present before the media and PDF implementation lands.
  handle(IPC.toggleTask, () => ({ ok: false, reason: 'io', message: 'Task updates are unavailable' }));
  handle(IPC.findAsset, () => null);
  handle(IPC.listSnippets, () => []);
  handle(IPC.openSnippetsFolder, () => undefined);
  handle(IPC.pickPdfPath, () => null);
  handle(IPC.printToPdf, () => ({ ok: false, message: 'PDF export is unavailable' }));
  handle(IPC.print, () => undefined);
  handle(IPC.showItemInFolder, () => undefined);
  handle(IPC.clipboardWriteImage, () => undefined);
  handle(IPC.listSystemFonts, () => []);

  on(IPC.windowNew, () => windows.newWindow());
  on(IPC.windowClose, (source) => source.window.close());
  on(IPC.appQuit, () => { app.quit(); });
  on(IPC.windowToggleFullscreen, (source) => source.window.setFullScreen(!source.window.isFullScreen()));
  on(IPC.windowToggleDevTools, (source) => source.window.webContents.toggleDevTools());
}
