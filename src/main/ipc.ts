import { app, clipboard, dialog, ipcMain, shell } from 'electron';
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import { dirname } from 'node:path';
import { IPC } from '../shared/ipc';
import { MARKDOWN_EXTENSIONS } from '../shared/paths';
import type { TaskToggleResult } from '../shared/types';
import { findAsset } from './assets';
import { isRecord } from './config';
import { copyImage, listSystemFonts } from './desktop';
import { mainMessages } from './messages';
import { PdfService, print } from './pdf';
import { asAbsolutePath } from './profile';
import { openExternal } from './security';
import type { Snippets } from './snippets';
import { asTaskToggleRequest, TaskService } from './tasks';
import type { ReaderWindow, ReaderWindows } from './windows';

function newWindowOption(opts: unknown): boolean | undefined {
  return isRecord(opts) && typeof opts.newWindow === 'boolean' ? opts.newWindow : undefined;
}

function requiredPath(value: unknown): string {
  const path = asAbsolutePath(value);
  if (!path) throw new Error('Expected an absolute local path');
  return path;
}

export function registerIpc(windows: ReaderWindows, snippets: Snippets): void {
  const { profile } = windows;
  const tasks = new TaskService();
  const pdf = new PdfService();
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
    const messages = mainMessages(profile.settings.language);
    const result = await dialog.showOpenDialog(source.window, {
      title: messages.openFile,
      defaultPath: source.target ? dirname(source.target.path) : undefined,
      properties: ['openFile'],
      filters: [
        { name: messages.markdown, extensions: [...MARKDOWN_EXTENSIONS] },
        { name: messages.text, extensions: ['txt'] },
        { name: messages.all, extensions: ['*'] },
      ],
    });
    const path = result.filePaths[0];
    if (!result.canceled && path) await windows.openPath(path, source, newWindowOption(opts));
  });
  handle(IPC.reloadDocument, (source) => windows.reload(source));
  handle(IPC.toggleTask, async (source, raw): Promise<TaskToggleResult> => {
    const request = asTaskToggleRequest(raw);
    const messages = mainMessages(profile.settings.language);
    if (!request || !profile.settings.allowTaskToggle || request.path !== source.target?.doc?.path) {
      return { ok: false, reason: 'io', message: messages.taskUnavailable };
    }
    const result = await tasks.toggle(request);
    if (result.ok) await windows.refreshAfterWrite(source, request.path);
    else if (result.reason === 'conflict') return { ...result, message: messages.taskConflict };
    else if (result.reason === 'readonly') return { ...result, message: messages.taskReadOnly };
    return result;
  });
  handle(IPC.findAsset, (source, docPath, name) => (
    typeof docPath === 'string' && docPath === source.target?.doc?.path && typeof name === 'string'
      ? findAsset(docPath, name) : null
  ));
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
    if (path && (source.target?.path === path || source.previousViewPath === path)) {
      profile.saveViewState(path, state);
    }
  });
  handle(IPC.openExternal, (_source, url) => openExternal(url));
  handle(IPC.clipboardWriteText, (_source, text) => typeof text === 'string' ? clipboard.writeText(text) : undefined);
  handle(IPC.clipboardWriteImage, (_source, src) => (
    copyImage(src, profile.settings.loadRemoteImages, mainMessages(profile.settings.language).imageUnavailable)
  ));
  handle(IPC.listSnippets, () => snippets.refresh());
  handle(IPC.openSnippetsFolder, () => snippets.openFolder());
  handle(IPC.pickPdfPath, (source, name) => pdf.pickPath(source, name, profile.settings.language));
  handle(IPC.printToPdf, (source, path, opts) => pdf.export(source, path, opts, profile.settings.language));
  handle(IPC.print, (source) => print(source.window.webContents));
  handle(IPC.showItemInFolder, (_source, path) => shell.showItemInFolder(requiredPath(path)));
  handle(IPC.listSystemFonts, listSystemFonts);

  on(IPC.windowNew, () => windows.newWindow());
  on(IPC.windowClose, (source) => source.window.close());
  on(IPC.appQuit, () => { app.quit(); });
  on(IPC.windowToggleFullscreen, (source) => source.window.setFullScreen(!source.window.isFullScreen()));
  on(IPC.windowToggleDevTools, (source) => source.window.webContents.toggleDevTools());
}
