// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SnippetInfo } from '../../../src/shared/types';
import { COMMAND_IDS, install as installCommands } from '../../../src/renderer/ui/commands';
import { install as installSettings } from '../../../src/renderer/ui/settings';
import { DEFAULT_ACCENT_HEX, formatCommandHotkeys } from '../../../src/renderer/ui/settings/tabs';
import { createMockContext } from './test-helpers';

describe('ui/settings', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('opens settings modal with all 5 tabs and switches language live (A-20)', async () => {
    const { ctx } = createMockContext({ locale: 'en-US' });
    installCommands(ctx);
    installSettings(ctx);

    ctx.commands.run(COMMAND_IDS.openSettings);
    await vi.waitFor(() => expect(document.querySelector('.modal.mod-settings')).not.toBeNull());

    const tabs = [...document.querySelectorAll('.vertical-tab-nav-item')].map((n) => n.getAttribute('data-tab'));
    expect(tabs).toEqual(['general', 'reading', 'appearance', 'hotkeys', 'about']);

    // General tab shows English labels initially.
    expect(document.querySelector('[data-tab="general"]')?.textContent).toBe('General');
    const langSelect = document.querySelector('[data-setting-key="language"] select') as HTMLSelectElement;
    expect(langSelect.value).toBe('auto');

    // Switch language to Polish -> modal re-renders immediately in Polish.
    langSelect.value = 'pl';
    langSelect.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(ctx.settings.get().language).toBe('pl'));
    await vi.waitFor(() => expect(document.querySelector('[data-tab="general"]')?.textContent).toBe('Ogólne'));
    expect(document.querySelector('[data-tab="appearance"]')?.textContent).toBe('Wygląd');

    // Toggle showStatusBar off.
    const statusToggle = document.querySelector(
      '[data-setting-key="showStatusBar"] .checkbox-container',
    ) as HTMLElement;
    expect(statusToggle.classList.contains('is-enabled')).toBe(true);
    statusToggle.click();
    await vi.waitFor(() => expect(ctx.settings.get().showStatusBar).toBe(false));
    expect(statusToggle.classList.contains('is-enabled')).toBe(false);
  });

  it('renders all 12 reading settings and updates them immediately', async () => {
    const { ctx } = createMockContext();
    installSettings(ctx);

    ctx.commands.run(COMMAND_IDS.openSettings);
    await vi.waitFor(() => expect(document.querySelector('.modal.mod-settings')).not.toBeNull());

    (document.querySelector('[data-tab="reading"]') as HTMLElement).click();
    const keys = [...document.querySelectorAll('.vertical-tab-content .setting-item[data-setting-key]')].map((el) =>
      el.getAttribute('data-setting-key'),
    );
    expect(keys).toEqual([
      'defaultView',
      'readableLineLength',
      'strictLineBreaks',
      'propertiesInDocument',
      'showInlineTitle',
      'foldHeading',
      'foldIndent',
      'showIndentationGuides',
      'allowTaskToggle',
      'showLineNumbers',
      'loadRemoteImages',
      'allowIframes',
    ]);

    const propsSelect = document.querySelector('[data-setting-key="propertiesInDocument"] select') as HTMLSelectElement;
    propsSelect.value = 'source';
    propsSelect.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(ctx.settings.get().propertiesInDocument).toBe('source'));

    const strictToggle = document.querySelector(
      '[data-setting-key="strictLineBreaks"] input[type="checkbox"]',
    ) as HTMLInputElement;
    strictToggle.click();
    await vi.waitFor(() => expect(ctx.settings.get().strictLineBreaks).toBe(true));
  });

  it('handles appearance settings, system font suggestions, zoom, and live CSS snippets (A-11, A-19)', async () => {
    const { ctx, api } = createMockContext();
    let snippetListener: ((s: SnippetInfo[]) => void) | null = null;
    vi.mocked(api.onSnippetsChanged).mockImplementation((cb) => {
      snippetListener = cb;
      return () => {
        snippetListener = null;
      };
    });
    vi.mocked(api.listSnippets).mockResolvedValue([{ name: 'custom.css', css: 'body { color: red; }' }]);
    vi.mocked(api.listSystemFonts).mockResolvedValue(['Inter', 'JetBrains Mono']);

    installSettings(ctx);
    ctx.commands.run(COMMAND_IDS.openSettings);
    await vi.waitFor(() => expect(document.querySelector('.modal.mod-settings')).not.toBeNull());

    (document.querySelector('[data-tab="appearance"]') as HTMLElement).click();

    // Theme dropdown -> dark.
    const themeSelect = document.querySelector('[data-setting-key="theme"] select') as HTMLSelectElement;
    themeSelect.value = 'dark';
    themeSelect.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(ctx.settings.get().theme).toBe('dark'));

    // Accent color set & reset.
    const colorInput = document.querySelector(
      '[data-setting-key="accentColor"] input[type="color"]',
    ) as HTMLInputElement;
    expect(colorInput.value).toBe(DEFAULT_ACCENT_HEX);
    colorInput.value = '#336699';
    colorInput.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(ctx.settings.get().accentColor).toBe('#336699'));

    const accentReset = document.querySelector('[data-setting-key="accentColor"] button') as HTMLButtonElement;
    accentReset.click();
    await vi.waitFor(() => expect(ctx.settings.get().accentColor).toBeNull());

    // System font datalist populated.
    await vi.waitFor(() => expect(document.querySelectorAll('#itzli-system-fonts-list option').length).toBe(2));

    // Zoom slider calls setZoomLevel and updates settings.
    const zoomSlider = document.querySelector('[data-setting-key="zoomLevel"] input[type="range"]') as HTMLInputElement;
    zoomSlider.value = '1.5';
    zoomSlider.dispatchEvent(new Event('input'));
    expect(api.window.setZoomLevel).toHaveBeenCalledWith(1.5);
    await vi.waitFor(() => expect(ctx.settings.get().zoomLevel).toBe(1.5));

    // CSS snippet row appears and toggles enabledSnippets on and off.
    await vi.waitFor(() => expect(document.querySelector('[data-snippet-name="custom.css"]')).not.toBeNull());
    const snippetToggle = document.querySelector('[data-snippet-name="custom.css"] .checkbox-container') as HTMLElement;
    snippetToggle.click();
    await vi.waitFor(() => expect(ctx.settings.get().enabledSnippets).toEqual(['custom.css']));

    // Live snippet update from watcher adds a second snippet.
    snippetListener!([
      { name: 'custom.css', css: '' },
      { name: 'accent.css', css: '' },
    ]);
    expect(document.querySelectorAll('.setting-snippet-item').length).toBe(2);

    // Disable custom.css again.
    const customToggle = document.querySelector('[data-snippet-name="custom.css"] .checkbox-container') as HTMLElement;
    customToggle.click();
    await vi.waitFor(() => expect(ctx.settings.get().enabledSnippets).toEqual([]));

    // Open snippets folder button calls API.
    const snippetButtons = document.querySelectorAll('[data-setting-key="enabledSnippets"] button');
    (snippetButtons[1] as HTMLButtonElement).click();
    expect(api.openSnippetsFolder).toHaveBeenCalledTimes(1);

    // Close modal cleans up snippet subscription.
    (document.querySelector('.modal-close-button') as HTMLElement).click();
    expect(snippetListener).toBeNull();
  });

  it('lists and filters read-only hotkeys and deduplicates shifted punctuation fallbacks', async () => {
    expect(
      formatCommandHotkeys([
        { key: '=', mod: true },
        { key: '+', mod: true },
        { key: '+', mod: true, shift: true },
      ]),
    ).toEqual(['Ctrl + =', 'Ctrl + +']);

    const { ctx } = createMockContext();
    installCommands(ctx);
    installSettings(ctx);

    ctx.commands.run(COMMAND_IDS.openSettings);
    await vi.waitFor(() => expect(document.querySelector('.modal.mod-settings')).not.toBeNull());

    (document.querySelector('[data-tab="hotkeys"]') as HTMLElement).click();
    const initialCount = document.querySelectorAll('.setting-hotkey-item').length;
    expect(initialCount).toBeGreaterThan(10);

    const filterInput = document.querySelector('.setting-hotkeys-filter') as HTMLInputElement;
    filterInput.value = 'F11';
    filterInput.dispatchEvent(new Event('input'));
    const filtered = [...document.querySelectorAll('.setting-hotkey-item')].map((n) =>
      n.getAttribute('data-command-id'),
    );
    expect(filtered).toEqual([COMMAND_IDS.toggleFullscreen]);
  });

  it('opens directly on About tab via app:about and supports keyboard tab navigation', async () => {
    const { ctx } = createMockContext();
    installSettings(ctx);

    ctx.commands.run(COMMAND_IDS.about);
    await vi.waitFor(() => expect(document.querySelector('.modal.mod-settings')).not.toBeNull());

    const activeTab = document.querySelector('.vertical-tab-nav-item.is-active');
    expect(activeTab?.getAttribute('data-tab')).toBe('about');
    expect(document.querySelector('.setting-about-version')?.textContent).toContain('0.1.0');
    expect(document.querySelector('.vertical-tab-content')?.textContent).toContain('45.0.0');
    expect(document.querySelectorAll('.setting-license-item').length).toBeGreaterThanOrEqual(8);

    // ArrowDown wraps from last tab (about) to first tab (general).
    activeTab!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    expect(document.querySelector('.vertical-tab-nav-item.is-active')?.getAttribute('data-tab')).toBe('general');
  });
});
