import { app, BrowserWindow, screen } from 'electron';
import type { Rectangle, WebContents } from 'electron';
import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { IPC } from '../shared/ipc';
import { stem } from '../shared/paths';
import type { DocumentEvent, DocumentPayload, InitialState } from '../shared/types';
import { errorMessage, isMissing, readDocument, watchDocument } from './document';
import type { Profile } from './profile';
import { hardenContents } from './security';

interface Target {
  path: string;
  identity: string;
  doc: DocumentPayload | null;
  error: InitialState['error'];
  deleted: boolean;
  revision: number;
  ready: Promise<void>;
  stopWatching: () => void;
}

export interface ReaderWindow {
  window: BrowserWindow;
  target: Target | null;
  previousViewPath: string | null;
  initialRequested: boolean;
}

export class ReaderWindows {
  private readonly windows = new Map<number, ReaderWindow>();

  constructor(readonly profile: Profile) {}

  get(contents: WebContents): ReaderWindow | undefined {
    return this.windows.get(contents.id);
  }

  broadcast(channel: string, value: unknown): void {
    for (const { window } of this.windows.values()) {
      if (!window.isDestroyed()) window.webContents.send(channel, value);
    }
  }

  newWindow(): ReaderWindow {
    return this.create(null);
  }

  async openPath(path: string, source?: ReaderWindow, newWindow?: boolean): Promise<void> {
    const identity = await realpath(path).catch(() => path);
    let welcome: ReaderWindow | undefined;
    for (const reader of this.windows.values()) {
      if (reader.target?.identity === identity || reader.target?.path === path) {
        this.focus(reader);
        return;
      }
      if (!reader.target) welcome = reader;
    }

    const sourceAvailable = source && !source.window.isDestroyed() ? source : undefined;
    const reusable = newWindow === true ? undefined
      : newWindow === false && sourceAvailable ? sourceAvailable
      : sourceAvailable && !sourceAvailable.target ? sourceAvailable : welcome;
    const reader = reusable ?? this.create(path);
    await this.setTarget(reader, path, identity);
    if (reusable && !reader.window.isDestroyed()) this.focus(reader);
  }

  focusLastWindow(): void {
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows().at(-1);
    const reader = win && this.get(win.webContents);
    if (reader) this.focus(reader);
    else this.newWindow();
  }

  async getInitialState(reader: ReaderWindow): Promise<InitialState> {
    while (reader.target) {
      const current = reader.target;
      await current.ready;
      if (current === reader.target) break;
    }
    reader.initialRequested = true;
    const doc = reader.target?.doc ?? null;
    return {
      windowId: reader.window.id,
      doc,
      viewState: doc ? this.profile.getViewState(doc.path) : null,
      error: reader.target?.error ?? null,
      settings: this.profile.settings,
      locale: app.getLocale(),
      platform: process.platform,
      versions: {
        app: app.getVersion(),
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
      },
      snippetsDir: this.profile.snippetsDir,
    };
  }

  async reload(reader: ReaderWindow): Promise<void> {
    const target = reader.target;
    if (target) await this.refresh(reader, target, 'reload');
  }

  async refreshAfterWrite(reader: ReaderWindow, path: string): Promise<void> {
    const target = reader.target;
    if (target?.path === path) await this.refresh(reader, target, 'watch');
  }

  private focus({ window }: ReaderWindow): void {
    if (window.isMinimized()) window.restore();
    window.focus();
  }

  private bounds(): Rectangle {
    const last = this.profile.windowState;
    const base = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows().at(-1);
    const normal = base?.getNormalBounds() ?? last;
    const area = normal ? screen.getDisplayMatching(normal).workArea : screen.getPrimaryDisplay().workArea;
    const width = Math.min(normal?.width ?? 1100, area.width);
    const height = Math.min(normal?.height ?? 800, area.height);
    const offset = base ? 24 : 0;
    const x = (normal?.x ?? area.x + Math.round((area.width - width) / 2)) + offset;
    const y = (normal?.y ?? area.y + Math.round((area.height - height) / 2)) + offset;
    return {
      width, height,
      x: Math.max(area.x, Math.min(x, area.x + area.width - width)),
      y: Math.max(area.y, Math.min(y, area.y + area.height - height)),
    };
  }

  private create(path: string | null): ReaderWindow {
    const window = new BrowserWindow({
      ...this.bounds(),
      title: path ? `${stem(path)} — Itzli` : 'Itzli',
      show: false,
      autoHideMenuBar: true,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        webviewTag: false,
      },
    });
    const id = window.webContents.id;
    const reader: ReaderWindow = { window, target: null, previousViewPath: null, initialRequested: false };
    this.windows.set(id, reader);

    const maximize = this.windows.size === 1 && this.profile.windowState?.maximized;
    window.setMenu(null);
    window.once('ready-to-show', () => {
      if (maximize) window.maximize();
      window.show();
    });
    window.on('close', () => {
      this.profile.saveWindowState({ ...window.getNormalBounds(), maximized: window.isMaximized() });
    });
    window.on('closed', () => {
      reader.target?.stopWatching();
      reader.target = null;
      this.windows.delete(id);
    });
    window.on('page-title-updated', (event) => event.preventDefault());
    hardenContents(window.webContents);

    const devUrl = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
    const load = devUrl ? window.loadURL(devUrl) : window.loadFile(join(__dirname, '../renderer/index.html'));
    void load.catch((error: unknown) => console.error('Could not load the reader window', error));
    return reader;
  }

  private setTarget(reader: ReaderWindow, path: string, identity: string): Promise<void> {
    reader.previousViewPath = reader.target?.doc?.path ?? reader.previousViewPath;
    reader.target?.stopWatching();
    reader.window.setTitle(`${stem(path)} — Itzli`);
    const target: Target = {
      path, identity, doc: null, error: null, deleted: false, revision: 0,
      ready: Promise.resolve(),
      stopWatching: () => undefined,
    };
    reader.target = target;
    target.ready = this.refresh(reader, target, 'open');
    target.stopWatching = watchDocument(path, (allowDeletion) => {
      void target.ready.then(() => this.refresh(reader, target, allowDeletion ? 'unlink' : 'watch'));
    });
    return target.ready;
  }

  private emit(reader: ReaderWindow, event: DocumentEvent): void {
    if (reader.initialRequested && !reader.window.isDestroyed()) {
      reader.window.webContents.send(IPC.document, event);
    }
  }

  private async refresh(
    reader: ReaderWindow,
    target: Target,
    reason: 'open' | 'reload' | 'watch' | 'unlink',
  ): Promise<void> {
    if (reader.target !== target) return;
    const revision = ++target.revision;
    try {
      const doc = await readDocument(target.path);
      if (reader.target !== target || revision !== target.revision) return;
      const previous = target.doc;
      const wasUnavailable = target.error !== null || target.deleted;
      target.doc = doc;
      target.error = null;
      target.deleted = false;
      if (!previous) {
        try {
          this.profile.recordRecent(doc.path);
        } catch (error) {
          console.error('Could not record the recent file', error);
        }
        this.emit(reader, { type: 'loaded', doc, viewState: this.profile.getViewState(doc.path) });
      } else if (
        wasUnavailable || reason === 'reload' || previous.mtimeMs !== doc.mtimeMs ||
        previous.content !== doc.content || previous.size !== doc.size
      ) {
        this.emit(reader, { type: 'changed', doc });
      }
    } catch (error) {
      if (reader.target !== target || revision !== target.revision) return;
      if (target.doc && isMissing(error) && reason !== 'reload') {
        if (reason === 'unlink' && !target.deleted) {
          target.deleted = true;
          this.emit(reader, { type: 'deleted', path: target.path });
        }
        return;
      }
      const message = errorMessage(error);
      if (reason === 'watch' && target.error?.message === message) return;
      target.error = { path: target.path, message };
      this.emit(reader, { type: 'error', ...target.error });
    }
  }
}
