// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { install as installShell } from '../../../src/renderer/ui/shell';
import { createTestContext, makeDoc } from './test-ctx';

describe('Window shell (ui/shell)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.body.className = '';
    document.title = '';
  });

  afterEach(() => {
    document.body.innerHTML = '';
    document.body.className = '';
  });

  it('builds the SPEC §7.3.3 DOM hierarchy, installs UiServices, and tracks focus/platform classes', () => {
    const { ctx } = createTestContext({ platform: 'linux' });
    installShell(ctx);

    expect(document.body.classList.contains('is-linux')).toBe(true);
    window.dispatchEvent(new Event('focus'));
    expect(document.body.classList.contains('is-focused')).toBe(true);
    window.dispatchEvent(new Event('blur'));
    expect(document.body.classList.contains('is-focused')).toBe(false);

    expect(document.querySelector('.app-container > .workspace > .workspace-split.mod-root')).not.toBeNull();
    expect(
      document.querySelector('.workspace-leaf.mod-active > .workspace-leaf-content[data-type="markdown"]'),
    ).not.toBeNull();
    expect(
      document.querySelector('.workspace-split.mod-right-split > .workspace-leaf-resize-handle + .outline'),
    ).not.toBeNull();
    expect(document.querySelector('.app-container > .status-bar')).not.toBeNull();

    // Welcome mode initially when no doc is passed
    expect(ctx.layout.welcome.hidden).toBe(false);
    expect(document.querySelector<HTMLElement>('.workspace-leaf')!.hidden).toBe(true);
    expect(document.querySelector<HTMLElement>('.mod-right-split')!.hidden).toBe(true);
    expect(document.title).toBe('Itzli');
  });

  it('updates header breadcrumb, document title, visibility, and large-file warning on doc:loaded', () => {
    const doc = makeDoc({
      path: '/home/user/projects/guide.md',
      name: 'guide',
      dir: '/home/user/projects',
      size: 6 * 1024 * 1024,
    });
    const { ctx } = createTestContext({ doc });
    installShell(ctx);
    ctx.start();

    expect(document.title).toBe('guide — Itzli');
    expect(document.querySelector('.view-header-title-parent')?.textContent).toBe('projects');
    expect(document.querySelector('.view-header-title')?.textContent).toBe('guide');
    expect(document.querySelector('.view-header-title-container')?.getAttribute('data-tooltip')).toBe(doc.path);
    expect(document.querySelector<HTMLElement>('.mod-right-split')!.hidden).toBe(false);
    expect(document.querySelector('.notice.mod-warning')).not.toBeNull();
  });

  it('syncs view toggle and outline toggle buttons with state and runs registered commands', async () => {
    const doc = makeDoc();
    const { ctx, viewMock } = createTestContext({ doc });
    installShell(ctx);
    ctx.view = viewMock;

    const toggleViewCmd = vi.fn(() => viewMock.toggleMode());
    const toggleOutlineCmd = vi.fn(() => {
      void ctx.settings.update({ outline: { visible: !ctx.settings.get().outline.visible } });
    });
    ctx.commands.register({
      id: 'view:toggle-mode',
      name: () => 'Toggle',
      hotkeys: [{ key: 'e', mod: true }],
      run: toggleViewCmd,
    });
    ctx.commands.register({ id: 'outline:toggle', name: () => 'Outline', run: toggleOutlineCmd });

    const viewBtn = document.querySelector<HTMLButtonElement>('[data-action="toggle-view"]')!;
    const outlineBtn = document.querySelector<HTMLButtonElement>('[data-action="toggle-outline"]')!;

    expect(viewBtn.getAttribute('data-icon')).toBe('code-xml');
    expect(outlineBtn.classList.contains('is-active')).toBe(true);

    viewBtn.click();
    await Promise.resolve();
    expect(toggleViewCmd).toHaveBeenCalledTimes(1);
    expect(viewBtn.getAttribute('data-icon')).toBe('book-open');
    expect(ctx.layout.leafContent.dataset['mode']).toBe('source');

    outlineBtn.click();
    await Promise.resolve();
    expect(toggleOutlineCmd).toHaveBeenCalledTimes(1);
  });

  it('opens the More Options (⋯) menu with active mode checked, hotkeys, and command actions', async () => {
    const doc = makeDoc();
    const { ctx, viewMock } = createTestContext({ doc });
    installShell(ctx);
    ctx.view = viewMock;
    ctx.start();

    const exportPdf = vi.fn();
    const openSettings = vi.fn();
    ctx.commands.register({ id: 'search:open', name: () => 'Find', hotkeys: [{ key: 'f', mod: true }], run: vi.fn() });
    ctx.commands.register({ id: 'file:export-pdf', name: () => 'Export PDF', run: exportPdf });
    ctx.commands.register({
      id: 'settings:open',
      name: () => 'Settings',
      hotkeys: [{ key: ',', mod: true }],
      run: openSettings,
    });

    const moreBtn = document.querySelector<HTMLButtonElement>('[data-action="more-options"]')!;
    moreBtn.click();

    const menu = document.querySelector<HTMLElement>('.menu')!;
    expect(menu).not.toBeNull();
    expect(menu.querySelector('[data-menu-item-id="view:reading"]')?.classList.contains('is-checked')).toBe(true);
    expect(menu.querySelector('[data-menu-item-id="view:source"]')?.classList.contains('is-checked')).toBe(false);
    expect(menu.querySelector('[data-menu-item-id="search:open"] .menu-item-hotkey')?.textContent).toContain('F');
    expect(menu.querySelector('[data-menu-item-id="settings:open"] .menu-item-hotkey')?.textContent).toContain(',');

    menu.querySelector<HTMLElement>('[data-menu-item-id="file:export-pdf"]')?.click();
    await Promise.resolve();
    expect(exportPdf).toHaveBeenCalledTimes(1);

    // Switch to source mode: fold/unfold disabled
    viewMock.setMode('source');
    moreBtn.click();
    expect(document.querySelector('[data-menu-item-id="view:fold-all"]')?.classList.contains('is-disabled')).toBe(true);
    document.querySelector<HTMLElement>('[data-menu-item-id="settings:open"]')?.click();
    await Promise.resolve();
    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it('shows deleted and read-error banners, wires actions, and clears on doc:changed', async () => {
    const doc = makeDoc();
    const { ctx, mock } = createTestContext({ doc });
    installShell(ctx);
    ctx.start();

    mock.emitDocument({ type: 'deleted', path: doc.path });
    const warnBanner = document.querySelector<HTMLElement>('.file-banner.mod-warning');
    expect(warnBanner).not.toBeNull();
    warnBanner?.querySelector<HTMLButtonElement>('[data-action="open-other"]')?.click();
    expect(mock.api.openFileDialog).toHaveBeenCalledWith({ newWindow: false });
    warnBanner?.querySelector<HTMLButtonElement>('[data-action="close-window"]')?.click();
    expect(mock.api.window.close).toHaveBeenCalledTimes(1);

    // File reappears -> banner clears
    mock.emitDocument({ type: 'changed', doc });
    expect(document.querySelector('.file-banner')).toBeNull();

    // Error banner has retry action
    mock.emitDocument({ type: 'error', path: doc.path, message: 'EACCES' });
    const errBanner = document.querySelector<HTMLElement>('.file-banner.mod-error');
    expect(errBanner?.textContent).toContain('EACCES');
    errBanner?.querySelector<HTMLButtonElement>('[data-action="retry"]')?.click();
    expect(mock.api.reloadDocument).toHaveBeenCalledTimes(1);
  });

  it('opens workspace with error banner when initial file cannot be read (F-12)', () => {
    const { ctx } = createTestContext({ error: { path: '/tmp/missing.md', message: 'ENOENT' } });
    installShell(ctx);
    ctx.start();

    expect(ctx.layout.welcome.hidden).toBe(true);
    expect(document.title).toBe('missing — Itzli');
    expect(document.querySelector('.file-banner.mod-error')?.textContent).toContain('ENOENT');
  });

  it('resizes the outline sidebar with pointer drag and keyboard and clamps width to [180, 600]', async () => {
    const doc = makeDoc();
    const { ctx, mock } = createTestContext({ doc, settings: { outline: { visible: true, width: 280 } } });
    installShell(ctx);
    ctx.start();

    const rightSplit = document.querySelector<HTMLElement>('.mod-right-split')!;
    const handle = document.querySelector<HTMLElement>('.workspace-leaf-resize-handle')!;
    expect(rightSplit.style.width).toBe('280px');

    // Drag left by 100px -> widens to 380px
    handle.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: 900, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 800, bubbles: true }));
    expect(rightSplit.style.width).toBe('380px');
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 800, bubbles: true }));
    await Promise.resolve();
    expect(mock.api.updateSettings).toHaveBeenCalledWith({ outline: { width: 380 } });

    // Drag far right -> clamps to 180px
    handle.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: 800, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 1500, bubbles: true }));
    expect(rightSplit.style.width).toBe('180px');
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 1500, bubbles: true }));
    await Promise.resolve();
    expect(mock.api.updateSettings).toHaveBeenLastCalledWith({ outline: { width: 180 } });

    // Keyboard End -> clamps to 600px
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(rightSplit.style.width).toBe('600px');
  });

  it('updates localized labels immediately when language setting changes', async () => {
    const doc = makeDoc();
    const { ctx, mock } = createTestContext({ doc, locale: 'en-US' });
    installShell(ctx);
    ctx.start();
    mock.emitDocument({ type: 'deleted', path: doc.path });

    const outlineBtn = document.querySelector<HTMLButtonElement>('[data-action="toggle-outline"]')!;
    expect(outlineBtn.getAttribute('aria-label')).toBe('Toggle outline');
    expect(document.querySelector('.file-banner-message')?.textContent).toContain('deleted');

    await ctx.settings.update({ language: 'pl' });
    expect(outlineBtn.getAttribute('aria-label')).toBe('Pokaż/ukryj konspekt');
    expect(document.querySelector('.file-banner-message')?.textContent).toContain('usunięty');
  });
});
