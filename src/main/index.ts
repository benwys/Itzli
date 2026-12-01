/**
 * PHASE-0 SCAFFOLD (owner: W2 / chatgpt-a). Minimal but working main process:
 * opens one window per CLI path, serves the document and settings, validates external URLs.
 * Everything marked TODO(W2) is specified in SPEC.md §4, §5.1, §5.10–5.12 and must be implemented by W2.
 */
import { app, BrowserWindow, clipboard, ipcMain, shell } from 'electron';
import { readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { IPC } from '../shared/ipc';
import { DEFAULT_SETTINGS, applySettingsPatch, type Settings, type SettingsPatch } from '../shared/settings';
import { basename, dirname, stem } from '../shared/paths';
import type { DocumentPayload, InitialState } from '../shared/types';

// E2E/test isolation: a throwaway profile directory (SPEC §9).
if (process.env['ITZLI_USER_DATA']) app.setPath('userData', process.env['ITZLI_USER_DATA']);

let settings: Settings = { ...DEFAULT_SETTINGS }; // TODO(W2): persist in userData/settings.json
const docs = new Map<number, string | null>();

function readDocument(path: string): DocumentPayload {
  const buf = readFileSync(path);
  let text = buf.toString('utf8');
  const hasBom = text.charCodeAt(0) === 0xfeff;
  if (hasBom) text = text.slice(1);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const st = statSync(path);
  return {
    path,
    fileName: basename(path),
    name: stem(path),
    dir: dirname(path),
    content: text.replace(/\r\n?/g, '\n'),
    eol,
    hasBom,
    mtimeMs: st.mtimeMs,
    size: st.size,
  };
}

function createWindow(path: string | null): BrowserWindow {
  const win = new BrowserWindow({
    width: 1100,
    height: 800,
    show: false,
    autoHideMenuBar: true,
    title: path ? `${stem(path)} — Itzli` : 'Itzli',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.setMenu(null);
  docs.set(win.webContents.id, path);
  win.once('ready-to-show', () => win.show());
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  if (process.env['ELECTRON_RENDERER_URL']) void win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  else void win.loadFile(join(__dirname, '../renderer/index.html'));
  return win;
}

function pathsFromArgv(argv: string[], cwd: string): string[] {
  const args = argv.slice(app.isPackaged ? 1 : 2);
  return args.filter((a) => !a.startsWith('-')).map((a) => resolve(cwd, a));
}

function registerIpc(): void {
  ipcMain.handle(IPC.getInitialState, (e): InitialState => {
    const path = docs.get(e.sender.id) ?? null;
    let doc: DocumentPayload | null = null;
    let error: InitialState['error'] = null;
    if (path) {
      try {
        doc = readDocument(path);
      } catch (err) {
        error = { path, message: err instanceof Error ? err.message : String(err) };
      }
    }
    return {
      windowId: e.sender.id,
      doc,
      viewState: null,
      error,
      settings,
      locale: app.getLocale(),
      platform: process.platform,
      versions: {
        app: app.getVersion(),
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
      },
      snippetsDir: join(app.getPath('userData'), 'snippets'),
    };
  });
  ipcMain.handle(IPC.getSettings, () => settings);
  ipcMain.handle(IPC.updateSettings, (_e, patch: SettingsPatch) => {
    settings = applySettingsPatch(settings, patch);
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send(IPC.settingsChanged, settings);
    return settings;
  });
  ipcMain.handle(IPC.openExternal, async (_e, url: string) => {
    if (typeof url !== 'string' || !/^(https?:|mailto:)/i.test(url)) return false;
    await shell.openExternal(url);
    return true;
  });
  ipcMain.handle(IPC.clipboardWriteText, (_e, text: string) => clipboard.writeText(String(text)));
  ipcMain.handle(IPC.getRecentFiles, () => []); // TODO(W2)
  ipcMain.handle(IPC.listSnippets, () => []); // TODO(W2)
  ipcMain.handle(IPC.listSystemFonts, () => []); // TODO(W2)
  ipcMain.on(IPC.windowNew, () => createWindow(null));
  ipcMain.on(IPC.windowClose, (e) => BrowserWindow.fromWebContents(e.sender)?.close());
  ipcMain.on(IPC.appQuit, () => app.quit());
  ipcMain.on(IPC.windowToggleFullscreen, (e) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    if (w) w.setFullScreen(!w.isFullScreen());
  });
  ipcMain.on(IPC.windowToggleDevTools, (e) => e.sender.toggleDevTools());
  ipcMain.on(IPC.saveViewState, () => undefined); // TODO(W2)
  // TODO(W2): openFileDialog, openPath, reloadDocument, toggleTask, findAsset, recent files, snippets,
  // pickPdfPath, printToPdf, print, showItemInFolder, clipboardWriteImage, file watching, itzli-asset protocol,
  // single instance, window state, view state, CSP/permission hardening.
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv, cwd) => {
    for (const p of pathsFromArgv(argv, cwd)) createWindow(p);
  });
  void app.whenReady().then(() => {
    registerIpc();
    const paths = pathsFromArgv(process.argv, process.cwd());
    if (paths.length === 0) createWindow(null);
    else for (const p of paths) createWindow(p);
  });
  app.on('window-all-closed', () => app.quit());
}
