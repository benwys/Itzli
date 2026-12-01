import { vi } from 'vitest';
import type { ItzliApi } from '../../../src/shared/api';
import { applySettingsPatch, DEFAULT_SETTINGS, type Settings, type SettingsPatch } from '../../../src/shared/settings';
import type { DocumentEvent, DocumentPayload, InitialState, ViewMode, ViewState } from '../../../src/shared/types';
import { createContext, type AppContext, type ViewController } from '../../../src/renderer/lib/context';

export interface MockApiBundle {
  api: ItzliApi;
  emitDocument: (e: DocumentEvent) => void;
  emitSettings: (s: Settings) => void;
  getSettings: () => Settings;
}

export function createMockApi(initialSettings: Settings = DEFAULT_SETTINGS): MockApiBundle {
  let settings = initialSettings;
  const docListeners = new Set<(e: DocumentEvent) => void>();
  const settingsListeners = new Set<(s: Settings) => void>();

  const api: ItzliApi = {
    getInitialState: vi.fn(),
    onDocument: vi.fn((cb) => {
      docListeners.add(cb);
      return () => docListeners.delete(cb);
    }),
    openFileDialog: vi.fn(async () => {}),
    openPath: vi.fn(async () => {}),
    reloadDocument: vi.fn(async () => {}),
    toggleTask: vi.fn(async () => ({ ok: true as const, mtimeMs: 1 })),
    findAsset: vi.fn(async () => null),
    getRecentFiles: vi.fn(async () => []),
    removeRecentFile: vi.fn(async () => {}),
    clearRecentFiles: vi.fn(async () => {}),
    getSettings: vi.fn(async () => settings),
    updateSettings: vi.fn(async (patch: SettingsPatch) => {
      settings = applySettingsPatch(settings, patch);
      return settings;
    }),
    onSettingsChanged: vi.fn((cb) => {
      settingsListeners.add(cb);
      return () => settingsListeners.delete(cb);
    }),
    saveViewState: vi.fn(),
    listSnippets: vi.fn(async () => []),
    onSnippetsChanged: vi.fn(() => () => {}),
    openSnippetsFolder: vi.fn(async () => {}),
    pickPdfPath: vi.fn(async () => null),
    printToPdf: vi.fn(async () => ({ ok: true as const })),
    print: vi.fn(async () => {}),
    openExternal: vi.fn(async () => true),
    showItemInFolder: vi.fn(async () => {}),
    clipboardWriteText: vi.fn(async () => {}),
    clipboardWriteImage: vi.fn(async () => {}),
    listSystemFonts: vi.fn(async () => []),
    getPathForFile: vi.fn(() => ''),
    window: {
      newWindow: vi.fn(),
      close: vi.fn(),
      quit: vi.fn(),
      toggleFullscreen: vi.fn(),
      toggleDevTools: vi.fn(),
      setZoomLevel: vi.fn(),
      getZoomLevel: vi.fn(() => 0),
    },
  };

  return {
    api,
    emitDocument(e) {
      for (const cb of docListeners) cb(e);
    },
    emitSettings(s) {
      settings = s;
      for (const cb of settingsListeners) cb(s);
    },
    getSettings: () => settings,
  };
}

export function makeDoc(overrides: Partial<DocumentPayload> = {}): DocumentPayload {
  return {
    path: '/home/user/notes/hello.md',
    fileName: 'hello.md',
    name: 'hello',
    dir: '/home/user/notes',
    content: '# Hello\n\nWorld\n',
    eol: '\n',
    hasBom: false,
    mtimeMs: 1000,
    size: 16,
    ...overrides,
  };
}

export function createTestContext(
  opts: {
    doc?: DocumentPayload | null;
    viewState?: ViewState | null;
    error?: { path: string; message: string } | null;
    settings?: SettingsPatch;
    locale?: string;
    platform?: string;
  } = {},
): { ctx: AppContext; mock: MockApiBundle; viewMock: ViewController } {
  const settings = opts.settings ? applySettingsPatch(DEFAULT_SETTINGS, opts.settings) : DEFAULT_SETTINGS;
  const mock = createMockApi(settings);
  const initial: InitialState = {
    windowId: 1,
    doc: opts.doc ?? null,
    viewState: opts.viewState ?? null,
    error: opts.error ?? null,
    settings,
    locale: opts.locale ?? 'en-US',
    platform: opts.platform ?? 'linux',
    versions: { app: '0.1.0', electron: '45.0.0', chrome: '130.0.0', node: '26.0.0' },
    snippetsDir: '/home/user/.config/Itzli/snippets',
  };
  const ctx = createContext(mock.api, initial);

  let mode: ViewMode = settings.defaultView;
  const viewMock: ViewController = {
    getMode: vi.fn(() => mode),
    setMode: vi.fn((next: ViewMode) => {
      mode = next;
      ctx.events.emit('view:modeChanged', { mode });
    }),
    toggleMode: vi.fn(() => {
      mode = mode === 'reading' ? 'source' : 'reading';
      ctx.events.emit('view:modeChanged', { mode });
    }),
    getRenderResult: vi.fn(() => null),
    getReadingRoot: vi.fn(() => null),
    getScrollContainer: vi.fn(() => null),
    getTopLine: vi.fn(() => 0),
    scrollToLine: vi.fn(),
    scrollToHeading: vi.fn(() => true),
    scrollToAnchor: vi.fn(() => true),
    reveal: vi.fn(),
    foldAll: vi.fn(),
    unfoldAll: vi.fn(),
    prepareForPrint: vi.fn(async () => {}),
    restoreAfterPrint: vi.fn(),
    registerSourceView: vi.fn(),
  };

  return { ctx, mock, viewMock };
}
