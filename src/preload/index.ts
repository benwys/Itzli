import { contextBridge, ipcRenderer, webFrame, webUtils } from 'electron';
import type { ItzliApi } from '../shared/api';
import { IPC } from '../shared/ipc';
import type { DocumentEvent } from '../shared/types';
import type { Settings } from '../shared/settings';
import type { SnippetInfo } from '../shared/types';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: Electron.IpcRendererEvent, payload: T): void => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: ItzliApi = {
  getInitialState: () => ipcRenderer.invoke(IPC.getInitialState),
  onDocument: (cb) => subscribe<DocumentEvent>(IPC.document, cb),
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
    setZoomLevel: (level) => webFrame.setZoomLevel(level),
    getZoomLevel: () => webFrame.getZoomLevel(),
  },
};

contextBridge.exposeInMainWorld('itzli', api);
