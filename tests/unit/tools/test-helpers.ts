import { vi } from 'vitest';
import type { ItzliApi } from '../../../src/shared/api';
import { applySettingsPatch, DEFAULT_SETTINGS, type Settings, type SettingsPatch } from '../../../src/shared/settings';
import type { DocumentPayload, InitialState, ViewMode } from '../../../src/shared/types';
import { createContext, type AppContext, type Layout, type ViewController } from '../../../src/renderer/lib/context';
import { el } from '../../../src/renderer/lib/dom';

export interface MockContextResult {
  ctx: AppContext;
  api: ItzliApi;
  setDoc(doc: DocumentPayload | null): void;
  setMode(mode: ViewMode): void;
  setReadingRoot(root: HTMLElement | null): void;
  revealSpy: ReturnType<typeof vi.fn>;
  foldAllSpy: ReturnType<typeof vi.fn>;
  unfoldAllSpy: ReturnType<typeof vi.fn>;
  toggleModeSpy: ReturnType<typeof vi.fn>;
}

export function makeDoc(overrides: Partial<DocumentPayload> = {}): DocumentPayload {
  return {
    path: '/home/alice/notes/sample.md',
    fileName: 'sample.md',
    name: 'sample',
    dir: '/home/alice/notes',
    content: '# Sample\n\nHello world\n',
    eol: '\n',
    hasBom: false,
    mtimeMs: 1000,
    size: 24,
    ...overrides,
  };
}

export function createMockContext(
  opts: {
    doc?: DocumentPayload | null;
    settings?: SettingsPatch;
    locale?: string;
    snippetsDir?: string;
    mountDom?: boolean;
  } = {},
): MockContextResult {
  let settings: Settings = opts.settings
    ? applySettingsPatch(DEFAULT_SETTINGS, opts.settings)
    : { ...DEFAULT_SETTINGS };
  let currentDoc: DocumentPayload | null = opts.doc === undefined ? makeDoc() : opts.doc;
  let mode: ViewMode = settings.defaultView;
  let readingRoot: HTMLElement | null = null;
  let zoomLevel = settings.zoomLevel;
  const settingsListeners = new Set<(s: Settings) => void>();

  const api: ItzliApi = {
    getInitialState: vi.fn(async () => initial),
    onDocument: vi.fn(() => () => undefined),
    openFileDialog: vi.fn(async () => undefined),
    openPath: vi.fn(async () => undefined),
    reloadDocument: vi.fn(async () => undefined),
    toggleTask: vi.fn(async () => ({ ok: true as const, mtimeMs: Date.now() })),
    findAsset: vi.fn(async () => null),
    getRecentFiles: vi.fn(async () => []),
    removeRecentFile: vi.fn(async () => undefined),
    clearRecentFiles: vi.fn(async () => undefined),
    getSettings: vi.fn(async () => settings),
    updateSettings: vi.fn(async (patch: SettingsPatch) => {
      settings = applySettingsPatch(settings, patch);
      for (const cb of settingsListeners) cb(settings);
      return settings;
    }),
    onSettingsChanged: vi.fn((cb: (s: Settings) => void) => {
      settingsListeners.add(cb);
      return () => settingsListeners.delete(cb);
    }),
    saveViewState: vi.fn(),
    listSnippets: vi.fn(async () => []),
    onSnippetsChanged: vi.fn(() => () => undefined),
    openSnippetsFolder: vi.fn(async () => undefined),
    pickPdfPath: vi.fn(async () => null),
    printToPdf: vi.fn(async () => ({ ok: true as const })),
    print: vi.fn(async () => undefined),
    openExternal: vi.fn(async () => true),
    showItemInFolder: vi.fn(async () => undefined),
    clipboardWriteText: vi.fn(async () => undefined),
    clipboardWriteImage: vi.fn(async () => undefined),
    listSystemFonts: vi.fn(async () => []),
    getPathForFile: vi.fn(() => ''),
    window: {
      newWindow: vi.fn(),
      close: vi.fn(),
      quit: vi.fn(),
      toggleFullscreen: vi.fn(),
      toggleDevTools: vi.fn(),
      setZoomLevel: vi.fn((lvl: number) => {
        zoomLevel = lvl;
      }),
      getZoomLevel: vi.fn(() => zoomLevel),
    },
  };

  const initial: InitialState = {
    windowId: 1,
    doc: currentDoc,
    viewState: null,
    error: null,
    settings,
    locale: opts.locale ?? 'en-US',
    platform: 'linux',
    versions: { app: '0.1.0', electron: '45.0.0', chrome: '134.0.0', node: '26.0.0' },
    snippetsDir: opts.snippetsDir ?? '/home/alice/.config/Itzli/snippets',
  };

  const ctx = createContext(api, initial);
  ctx.doc = { current: () => currentDoc };

  if (opts.mountDom !== false && typeof document !== 'undefined') {
    document.body.innerHTML = '';
    const root = el('div', { cls: 'app-container', parent: document.body });
    const leafContent = el('div', { cls: 'workspace-leaf-content', parent: root });
    const header = el('div', { cls: 'view-header', parent: leafContent });
    const headerActions = el('div', { cls: 'view-actions', parent: header });
    const content = el('div', { cls: 'view-content', parent: leafContent });
    const bannerSlot = el('div', { cls: 'view-banner-slot', parent: content });
    const searchSlot = el('div', { cls: 'view-search-slot', parent: content });
    const readingContainer = el('div', { cls: 'view-reading-slot', parent: content });
    const sourceContainer = el('div', { cls: 'view-source-slot', parent: content });
    const rightSidebar = el('div', { cls: 'workspace-sidedock-content', parent: root });
    const statusBar = el('div', { cls: 'status-bar', parent: root });
    const welcome = el('div', { cls: 'welcome-slot', parent: root });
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
      setDocumentVisible: vi.fn(),
    };
    ctx.layout = layout;
  }

  const revealSpy = vi.fn();
  const foldAllSpy = vi.fn();
  const unfoldAllSpy = vi.fn();
  const toggleModeSpy = vi.fn(() => {
    mode = mode === 'reading' ? 'source' : 'reading';
    ctx.events.emit('view:modeChanged', { mode });
  });

  const view: ViewController = {
    getMode: () => mode,
    setMode: (next) => {
      mode = next;
      ctx.events.emit('view:modeChanged', { mode });
    },
    toggleMode: toggleModeSpy,
    getRenderResult: () => null,
    getReadingRoot: () => readingRoot,
    getScrollContainer: () => readingRoot,
    getTopLine: () => 0,
    scrollToLine: vi.fn(),
    scrollToHeading: vi.fn(() => false),
    scrollToAnchor: vi.fn(() => false),
    reveal: revealSpy,
    foldAll: foldAllSpy,
    unfoldAll: unfoldAllSpy,
    prepareForPrint: vi.fn(async () => undefined),
    restoreAfterPrint: vi.fn(),
    registerSourceView: vi.fn(),
  };
  ctx.view = view;

  return {
    ctx,
    api,
    setDoc(doc) {
      currentDoc = doc;
    },
    setMode(next) {
      mode = next;
    },
    setReadingRoot(root) {
      readingRoot = root;
    },
    revealSpy,
    foldAllSpy,
    unfoldAllSpy,
    toggleModeSpy,
  };
}
