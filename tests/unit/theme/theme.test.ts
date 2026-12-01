// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContext, type AppContext } from '../../../src/renderer/lib/context';
import {
  SNIPPET_ATTR,
  applySnippets,
  formatFontStack,
  hexToHsl,
  install,
  resolveIsDark,
} from '../../../src/renderer/ui/theme';
import type { ItzliApi } from '../../../src/shared/api';
import { DEFAULT_SETTINGS, applySettingsPatch, type Settings, type SettingsPatch } from '../../../src/shared/settings';
import type { InitialState, SnippetInfo } from '../../../src/shared/types';

interface MockMedia {
  matches: boolean;
  setMatches(next: boolean): void;
}

function installMatchMediaMock(initialMatches: boolean): MockMedia {
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  let matches = initialMatches;
  const mql = {
    get matches(): boolean {
      return matches;
    },
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: (_type: string, cb: (e: MediaQueryListEvent) => void) => listeners.add(cb),
    removeEventListener: (_type: string, cb: (e: MediaQueryListEvent) => void) => listeners.delete(cb),
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => true,
  } as unknown as MediaQueryList;

  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => mql),
  );
  return {
    get matches(): boolean {
      return matches;
    },
    setMatches(next: boolean) {
      matches = next;
      const evt = { matches: next, media: mql.media } as MediaQueryListEvent;
      for (const cb of [...listeners]) cb(evt);
    },
  };
}

function createHarness(
  initialOverrides: SettingsPatch = {},
  initialSnippets: SnippetInfo[] = [],
): {
  ctx: AppContext;
  setZoomLevel: ReturnType<typeof vi.fn>;
  listSnippets: ReturnType<typeof vi.fn<() => Promise<SnippetInfo[]>>>;
  emitSnippetsChanged: (list: SnippetInfo[]) => void;
  pushSettings: (patch: SettingsPatch) => Promise<Settings>;
} {
  let settings: Settings = applySettingsPatch(DEFAULT_SETTINGS, initialOverrides);
  const settingsListeners = new Set<(s: Settings) => void>();
  const snippetListeners = new Set<(list: SnippetInfo[]) => void>();
  const setZoomLevel = vi.fn();
  const listSnippets = vi.fn<() => Promise<SnippetInfo[]>>(async () => initialSnippets);

  const api: ItzliApi = {
    getInitialState: vi.fn(async () => initial),
    onDocument: vi.fn(() => () => undefined),
    openFileDialog: vi.fn(async () => undefined),
    openPath: vi.fn(async () => undefined),
    reloadDocument: vi.fn(async () => undefined),
    toggleTask: vi.fn(async () => ({ ok: true as const, mtimeMs: 0 })),
    findAsset: vi.fn(async () => null),
    getRecentFiles: vi.fn(async () => []),
    removeRecentFile: vi.fn(async () => undefined),
    clearRecentFiles: vi.fn(async () => undefined),
    getSettings: vi.fn(async () => settings),
    updateSettings: vi.fn(async (patch: SettingsPatch) => {
      settings = applySettingsPatch(settings, patch);
      for (const cb of [...settingsListeners]) cb(settings);
      return settings;
    }),
    onSettingsChanged: vi.fn((cb: (s: Settings) => void) => {
      settingsListeners.add(cb);
      return () => settingsListeners.delete(cb);
    }),
    saveViewState: vi.fn(),
    listSnippets,
    onSnippetsChanged: vi.fn((cb: (list: SnippetInfo[]) => void) => {
      snippetListeners.add(cb);
      return () => snippetListeners.delete(cb);
    }),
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
      setZoomLevel,
      getZoomLevel: vi.fn(() => 0),
    },
  };

  const initial: InitialState = {
    windowId: 1,
    doc: null,
    viewState: null,
    error: null,
    settings,
    locale: 'en-US',
    platform: 'linux',
    versions: { app: '0.1.0', electron: '45.0.0', chrome: '135.0.0', node: '26.0.0' },
    snippetsDir: '/home/tester/.config/Itzli/snippets',
  };

  const ctx = createContext(api, initial);
  return {
    ctx,
    setZoomLevel,
    listSnippets,
    emitSnippetsChanged(list: SnippetInfo[]) {
      for (const cb of [...snippetListeners]) cb(list);
    },
    pushSettings(patch: SettingsPatch) {
      return ctx.settings.update(patch);
    },
  };
}

describe('theme color and font helpers', () => {
  it('converts #rrggbb and #rgb hex colors to HSL', () => {
    expect(hexToHsl('#ff0000')).toEqual({ h: 0, s: 100, l: 50 });
    expect(hexToHsl('#00ff00')).toEqual({ h: 120, s: 100, l: 50 });
    expect(hexToHsl('#0000ff')).toEqual({ h: 240, s: 100, l: 50 });
    expect(hexToHsl('#000000')).toEqual({ h: 0, s: 0, l: 0 });
    expect(hexToHsl('#ffffff')).toEqual({ h: 0, s: 0, l: 100 });
    expect(hexToHsl('#0f8')).toEqual({ h: 152, s: 100, l: 50 });
    const purple = hexToHsl('#8A5CF5');
    expect(purple?.h).toBe(258);
    expect(purple?.s).toBeCloseTo(88.4, 0);
    expect(purple?.l).toBeCloseTo(66.1, 0);
    expect(hexToHsl('not-a-color')).toBeNull();
    expect(hexToHsl('#12345')).toBeNull();
  });

  it('formats font stacks safely with fallback variable', () => {
    expect(formatFontStack('', '--font-text-theme')).toBeNull();
    expect(formatFontStack('   ', '--font-text-theme')).toBeNull();
    expect(formatFontStack('Inter', '--font-interface-theme')).toBe('"Inter", var(--font-interface-theme)');
    expect(formatFontStack('IBM Plex Mono, monospace', '--font-monospace-theme')).toBe(
      '"IBM Plex Mono", monospace, var(--font-monospace-theme)',
    );
    expect(formatFontStack('Bad;Font{}Name', '--font-text-theme')).toBe('"BadFontName", var(--font-text-theme)');
  });

  it('resolves dark mode for system, light, and dark', () => {
    expect(resolveIsDark('light', true)).toBe(false);
    expect(resolveIsDark('dark', false)).toBe(true);
    expect(resolveIsDark('system', true)).toBe(true);
    expect(resolveIsDark('system', false)).toBe(false);
  });
});

describe('applySnippets (SPEC §5.11, A-19)', () => {
  beforeEach(() => {
    document.head.replaceChildren();
  });

  it('injects enabled snippets in alphabetical order after existing stylesheets and removes disabled ones', () => {
    const appStyle = document.createElement('style');
    appStyle.id = 'app-styles';
    document.head.append(appStyle);

    const snippets: SnippetInfo[] = [
      { name: 'z-last.css', css: 'body { color: red; }' },
      { name: 'a-first.css', css: 'body { color: blue; }' },
      { name: 'disabled.css', css: 'body { color: green; }' },
    ];

    const applied = applySnippets(snippets, ['z-last.css', 'a-first.css'], document);
    expect(applied).toEqual(['a-first.css', 'z-last.css']);

    const nodes = [...document.head.querySelectorAll('style')];
    expect(nodes.map((n) => n.id || n.getAttribute(SNIPPET_ATTR))).toEqual(['app-styles', 'a-first.css', 'z-last.css']);
    expect(nodes[1].textContent).toBe('body { color: blue; }');

    // Disable a-first.css -> removed immediately
    applySnippets(snippets, ['z-last.css'], document);
    const afterDisable = [...document.head.querySelectorAll(`style[${SNIPPET_ATTR}]`)];
    expect(afterDisable.map((n) => n.getAttribute(SNIPPET_ATTR))).toEqual(['z-last.css']);
  });

  it('keeps case-distinct .css filenames separate while supporting extensionless legacy entries (#114)', () => {
    const snippets: SnippetInfo[] = [
      { name: 'sample.css', css: 'body { --v: lower; }' },
      { name: 'sample.CSS', css: 'body { --v: upper; }' },
    ];

    expect(applySnippets(snippets, ['sample.css'], document)).toEqual(['sample.css']);
    expect(document.head.querySelector(`style[${SNIPPET_ATTR}="sample.CSS"]`)).toBeNull();

    expect(applySnippets(snippets, ['sample.CSS'], document)).toEqual(['sample.CSS']);
    expect(document.head.querySelector(`style[${SNIPPET_ATTR}="sample.css"]`)).toBeNull();

    // Legacy entry without `.css` extension matches by stem (deterministic ASCII tie-break)
    expect(applySnippets(snippets, ['sample'], document)).toEqual(['sample.CSS', 'sample.css']);
  });
});

describe('ui/theme install', () => {
  beforeEach(() => {
    document.head.replaceChildren();
    document.body.className = '';
    document.body.removeAttribute('style');
    document.documentElement.removeAttribute('style');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('tracks system prefers-color-scheme live and respects explicit light/dark', async () => {
    const media = installMatchMediaMock(false);
    const h = createHarness({ theme: 'system' });
    install(h.ctx);

    expect(document.body.classList.contains('theme-light')).toBe(true);
    expect(document.body.classList.contains('theme-dark')).toBe(false);

    media.setMatches(true);
    expect(document.body.classList.contains('theme-dark')).toBe(true);
    expect(document.body.classList.contains('theme-light')).toBe(false);

    await h.pushSettings({ theme: 'light' });
    expect(document.body.classList.contains('theme-light')).toBe(true);
    expect(document.body.classList.contains('theme-dark')).toBe(false);

    // System media change must not override explicit 'light'
    media.setMatches(false);
    media.setMatches(true);
    expect(document.body.classList.contains('theme-light')).toBe(true);

    // Printing guard preserves forced light theme mid-print, then re-syncs once `is-printing` clears (#113)
    document.body.classList.add('is-printing');
    await Promise.resolve();
    await h.pushSettings({ theme: 'dark' });
    expect(document.body.classList.contains('theme-light')).toBe(true);
    expect(document.body.classList.contains('theme-dark')).toBe(false);

    // Simulate restoreAfterPrint removing `is-printing` and restoring old light snapshot
    document.body.classList.remove('is-printing');
    document.body.classList.add('theme-light');
    document.body.classList.remove('theme-dark');
    await vi.waitFor(() => {
      expect(document.body.classList.contains('theme-dark')).toBe(true);
      expect(document.body.classList.contains('theme-light')).toBe(false);
    });

    // Also re-syncs live OS prefers-color-scheme changes arriving during print when theme === 'system'
    await h.pushSettings({ theme: 'system' });
    media.setMatches(false);
    expect(document.body.classList.contains('theme-light')).toBe(true);
    document.body.classList.add('is-printing');
    await Promise.resolve();
    media.setMatches(true);
    expect(document.body.classList.contains('theme-light')).toBe(true);
    document.body.classList.remove('is-printing');
    await vi.waitFor(() => {
      expect(document.body.classList.contains('theme-dark')).toBe(true);
      expect(document.body.classList.contains('theme-light')).toBe(false);
    });
  });

  it('applies and resets custom accent color, fonts, font size, and zoom level', async () => {
    installMatchMediaMock(false);
    const h = createHarness({
      accentColor: '#ff0000',
      fontSize: 20,
      interfaceFont: 'Inter',
      textFont: 'Literata',
      monospaceFont: 'JetBrains Mono',
      zoomLevel: 1.5,
    });
    install(h.ctx);

    const root = document.documentElement.style;
    expect(root.getPropertyValue('--accent-h')).toBe('0');
    expect(root.getPropertyValue('--accent-s')).toBe('100%');
    expect(root.getPropertyValue('--accent-l')).toBe('50%');
    expect(root.getPropertyValue('--font-text-size')).toBe('20px');
    expect(root.getPropertyValue('--font-interface-override')).toBe('"Inter", var(--font-interface-theme)');
    expect(root.getPropertyValue('--font-text-override')).toBe('"Literata", var(--font-text-theme)');
    expect(root.getPropertyValue('--font-monospace-override')).toBe('"JetBrains Mono", var(--font-monospace-theme)');
    expect(h.setZoomLevel).toHaveBeenCalledTimes(1);
    expect(h.setZoomLevel).toHaveBeenCalledWith(1.5);

    // Reset accent & fonts, change zoom
    await h.pushSettings({
      accentColor: null,
      interfaceFont: '',
      textFont: '',
      monospaceFont: '',
      fontSize: 16,
      zoomLevel: 0,
    });
    expect(root.getPropertyValue('--accent-h')).toBe('');
    expect(root.getPropertyValue('--accent-s')).toBe('');
    expect(root.getPropertyValue('--accent-l')).toBe('');
    expect(root.getPropertyValue('--font-interface-override')).toBe('');
    expect(root.getPropertyValue('--font-text-override')).toBe('');
    expect(root.getPropertyValue('--font-monospace-override')).toBe('');
    expect(root.getPropertyValue('--font-text-size')).toBe('16px');
    expect(h.setZoomLevel).toHaveBeenCalledWith(0);
    expect(h.setZoomLevel).toHaveBeenCalledTimes(2);

    // Unrelated settings change must not redundantly call setZoomLevel
    await h.pushSettings({ showStatusBar: false });
    expect(h.setZoomLevel).toHaveBeenCalledTimes(2);
  });

  it('loads, updates, toggles, and ignores stale snippet fetches (A-19)', async () => {
    installMatchMediaMock(false);
    let resolveInitial!: (list: SnippetInfo[]) => void;
    const initialPromise = new Promise<SnippetInfo[]>((resolve) => {
      resolveInitial = resolve;
    });

    const h = createHarness({ enabledSnippets: ['custom.css'] });
    h.listSnippets.mockReturnValueOnce(initialPromise);
    install(h.ctx);

    // Newer live push arrives before initial listSnippets resolves
    h.emitSnippetsChanged([{ name: 'custom.css', css: 'body { --custom: 2; }' }]);
    expect(document.head.querySelector(`style[${SNIPPET_ATTR}="custom.css"]`)?.textContent).toBe(
      'body { --custom: 2; }',
    );

    // Stale initial promise resolves with old content -> must not clobber newer live push
    resolveInitial([{ name: 'custom.css', css: 'body { --custom: 1; }' }]);
    await Promise.resolve();
    await Promise.resolve();
    expect(document.head.querySelector(`style[${SNIPPET_ATTR}="custom.css"]`)?.textContent).toBe(
      'body { --custom: 2; }',
    );

    // Disabling removes immediately
    await h.pushSettings({ enabledSnippets: [] });
    expect(document.head.querySelector(`style[${SNIPPET_ATTR}]`)).toBeNull();

    // Enabling an uncached snippet triggers listSnippets() refresh
    h.listSnippets.mockResolvedValueOnce([
      { name: 'custom.css', css: 'body { --custom: 2; }' },
      { name: 'fresh.css', css: '.markdown-preview-view { letter-spacing: 0.02em; }' },
    ]);
    await h.pushSettings({ enabledSnippets: ['fresh.css'] });
    await vi.waitFor(() => {
      expect(document.head.querySelector(`style[${SNIPPET_ATTR}="fresh.css"]`)?.textContent).toContain(
        'letter-spacing',
      );
    });
  });
});
