import { contextBridge, ipcRenderer, webFrame, webUtils } from 'electron';
import type { ItzliApi } from '../shared/api';
import { IPC } from '../shared/ipc';
import { ZOOM_MAX, ZOOM_MIN } from '../shared/settings';
import type { Settings } from '../shared/settings';
import type { DocumentEvent, SnippetInfo } from '../shared/types';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: Electron.IpcRendererEvent, payload: T): void => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

// The first document update can arrive between the initial snapshot and ctx.start().
const pendingDocuments: DocumentEvent[] = [];
let stopBuffering: (() => void) | null = subscribe<DocumentEvent>(IPC.document, (event) => {
  pendingDocuments.push(event);
});

const api: ItzliApi = {
  getInitialState: () => ipcRenderer.invoke(IPC.getInitialState),
  onDocument: (cb) => {
    stopBuffering?.();
    stopBuffering = null;
    const pending = pendingDocuments.splice(0);
    const unsubscribe = subscribe<DocumentEvent>(IPC.document, cb);
    let active = true;
    queueMicrotask(() => {
      for (const event of pending) {
        if (active) cb(event);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  },
  openFileDialog: (opts) => ipcRenderer.invoke(IPC.openFileDialog, opts ?? {}),
  openPath: (path, opts) => ipcRenderer.invoke(IPC.openPath, path, opts ?? {}),
  reloadDocument: () => ipcRenderer.invoke(IPC.reloadDocument),
  toggleTask: (req) => ipcRenderer.invoke(IPC.toggleTask, req),
  findAsset: (docPath, name) => ipcRenderer.invoke(IPC.findAsset, docPath, name),
  getRecentFiles: () => ipcRenderer.invoke(IPC.getRecentFiles),
  removeRecentFile: (path) => ipcRenderer.invoke(IPC.removeRecentFile, path),
  clearRecentFiles: () => ipcRenderer.invoke(IPC.clearRecentFiles),
  getSettings: () => ipcRenderer.invoke(IPC.getSettings),
  updateSettings: (patch) => ipcRenderer.invoke(IPC.updateSettings, patch),
  onSettingsChanged: (cb) => subscribe<Settings>(IPC.settingsChanged, cb),
  saveViewState: (path, state) => ipcRenderer.send(IPC.saveViewState, path, state),
  listSnippets: () => ipcRenderer.invoke(IPC.listSnippets),
  onSnippetsChanged: (cb) => subscribe<SnippetInfo[]>(IPC.snippetsChanged, cb),
  openSnippetsFolder: () => ipcRenderer.invoke(IPC.openSnippetsFolder),
  pickPdfPath: (defaultName) => ipcRenderer.invoke(IPC.pickPdfPath, defaultName),
  printToPdf: (path, opts) => ipcRenderer.invoke(IPC.printToPdf, path, opts),
  print: () => ipcRenderer.invoke(IPC.print),
  openExternal: (url) => ipcRenderer.invoke(IPC.openExternal, url),
  showItemInFolder: (path) => ipcRenderer.invoke(IPC.showItemInFolder, path),
  clipboardWriteText: (text) => ipcRenderer.invoke(IPC.clipboardWriteText, text),
  clipboardWriteImage: (src) => ipcRenderer.invoke(IPC.clipboardWriteImage, src),
  listSystemFonts: () => ipcRenderer.invoke(IPC.listSystemFonts),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  window: {
    newWindow: () => ipcRenderer.send(IPC.windowNew),
    close: () => ipcRenderer.send(IPC.windowClose),
    quit: () => ipcRenderer.send(IPC.appQuit),
    toggleFullscreen: () => ipcRenderer.send(IPC.windowToggleFullscreen),
    toggleDevTools: () => ipcRenderer.send(IPC.windowToggleDevTools),
    setZoomLevel: (level) => {
      if (Number.isFinite(level)) webFrame.setZoomLevel(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, level)));
    },
    getZoomLevel: () => webFrame.getZoomLevel(),
  },
};

contextBridge.exposeInMainWorld('itzli', api);
