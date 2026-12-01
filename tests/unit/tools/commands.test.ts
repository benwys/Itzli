// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { FONT_SIZE_MAX, FONT_SIZE_MIN, ZOOM_MAX, ZOOM_MIN } from '../../../src/shared/settings';
import { installHotkeys } from '../../../src/renderer/lib/hotkeys';
import { COMMAND_IDS, install as installCommands } from '../../../src/renderer/ui/commands';
import { createMockContext } from './test-helpers';

describe('ui/commands', () => {
  it('registers core commands and enforces document/mode availability', () => {
    const { ctx, setDoc, setMode } = createMockContext({ doc: null });
    installCommands(ctx);

    expect(ctx.commands.get(COMMAND_IDS.openFile)).toBeDefined();
    expect(ctx.commands.get(COMMAND_IDS.toggleMode)).toBeDefined();
    expect(ctx.commands.get(COMMAND_IDS.zoomIn)).toBeDefined();
    expect(ctx.commands.get(COMMAND_IDS.toggleTheme)).toBeDefined();

    // Without document, doc-dependent commands are unavailable.
    expect(ctx.commands.isAvailable(ctx.commands.get(COMMAND_IDS.toggleMode)!)).toBe(false);
    expect(ctx.commands.isAvailable(ctx.commands.get(COMMAND_IDS.reload)!)).toBe(false);
    expect(ctx.commands.isAvailable(ctx.commands.get(COMMAND_IDS.copyPath)!)).toBe(false);
    expect(ctx.commands.isAvailable(ctx.commands.get(COMMAND_IDS.foldAll)!)).toBe(false);
    expect(ctx.commands.isAvailable(ctx.commands.get(COMMAND_IDS.openFile)!)).toBe(true);

    // With document in reading mode.
    setDoc({
      path: '/tmp/a.md',
      fileName: 'a.md',
      name: 'a',
      dir: '/tmp',
      content: '# A',
      eol: '\n',
      hasBom: false,
      mtimeMs: 1,
      size: 3,
    });
    expect(ctx.commands.isAvailable(ctx.commands.get(COMMAND_IDS.toggleMode)!)).toBe(true);
    expect(ctx.commands.isAvailable(ctx.commands.get(COMMAND_IDS.foldAll)!)).toBe(true);
    expect(ctx.commands.isAvailable(ctx.commands.get(COMMAND_IDS.unfoldAll)!)).toBe(true);

    // In source mode, fold/unfold are unavailable while toggleMode stays available.
    setMode('source');
    expect(ctx.commands.isAvailable(ctx.commands.get(COMMAND_IDS.foldAll)!)).toBe(false);
    expect(ctx.commands.isAvailable(ctx.commands.get(COMMAND_IDS.unfoldAll)!)).toBe(false);
    expect(ctx.commands.isAvailable(ctx.commands.get(COMMAND_IDS.toggleMode)!)).toBe(true);
  });

  it('handles zoom in, zoom out, and zoom reset with 0.5 steps and bounds', async () => {
    const { ctx, api } = createMockContext({ settings: { zoomLevel: 0 } });
    installCommands(ctx);

    ctx.commands.run(COMMAND_IDS.zoomIn);
    await vi.waitFor(() => expect(ctx.settings.get().zoomLevel).toBe(0.5));
    expect(api.window.setZoomLevel).toHaveBeenCalledWith(0.5);

    await ctx.settings.update({ zoomLevel: ZOOM_MAX });
    ctx.commands.run(COMMAND_IDS.zoomIn);
    await vi.waitFor(() => expect(api.window.setZoomLevel).toHaveBeenLastCalledWith(ZOOM_MAX));
    expect(ctx.settings.get().zoomLevel).toBe(ZOOM_MAX);

    ctx.commands.run(COMMAND_IDS.zoomReset);
    await vi.waitFor(() => expect(ctx.settings.get().zoomLevel).toBe(0));
    expect(api.window.setZoomLevel).toHaveBeenLastCalledWith(0);

    await ctx.settings.update({ zoomLevel: ZOOM_MIN });
    ctx.commands.run(COMMAND_IDS.zoomOut);
    await vi.waitFor(() => expect(api.window.setZoomLevel).toHaveBeenLastCalledWith(ZOOM_MIN));
    expect(ctx.settings.get().zoomLevel).toBe(ZOOM_MIN);
  });

  it('adjusts and resets font size within bounds', async () => {
    const { ctx } = createMockContext({ settings: { fontSize: 16 } });
    installCommands(ctx);

    ctx.commands.run(COMMAND_IDS.fontIncrease);
    await vi.waitFor(() => expect(ctx.settings.get().fontSize).toBe(17));

    await ctx.settings.update({ fontSize: FONT_SIZE_MAX });
    ctx.commands.run(COMMAND_IDS.fontIncrease);
    await new Promise((r) => setTimeout(r, 0));
    expect(ctx.settings.get().fontSize).toBe(FONT_SIZE_MAX);

    ctx.commands.run(COMMAND_IDS.fontReset);
    await vi.waitFor(() => expect(ctx.settings.get().fontSize).toBe(16));

    await ctx.settings.update({ fontSize: FONT_SIZE_MIN });
    ctx.commands.run(COMMAND_IDS.fontDecrease);
    await new Promise((r) => setTimeout(r, 0));
    expect(ctx.settings.get().fontSize).toBe(FONT_SIZE_MIN);
  });

  it('toggles theme, outline, readable width, and strict line breaks', async () => {
    const { ctx } = createMockContext({
      settings: { theme: 'light', readableLineLength: true, strictLineBreaks: false },
    });
    installCommands(ctx);

    ctx.commands.run(COMMAND_IDS.toggleTheme);
    await vi.waitFor(() => expect(ctx.settings.get().theme).toBe('dark'));

    ctx.commands.run(COMMAND_IDS.toggleTheme);
    await vi.waitFor(() => expect(ctx.settings.get().theme).toBe('light'));

    ctx.commands.run(COMMAND_IDS.toggleOutline);
    await vi.waitFor(() => expect(ctx.settings.get().outline.visible).toBe(false));

    ctx.commands.run(COMMAND_IDS.toggleReadableWidth);
    await vi.waitFor(() => expect(ctx.settings.get().readableLineLength).toBe(false));

    ctx.commands.run(COMMAND_IDS.toggleStrictLineBreaks);
    await vi.waitFor(() => expect(ctx.settings.get().strictLineBreaks).toBe(true));
  });

  it('copies file path and emits localized notices for copy-path and snippets reload', async () => {
    const { ctx, api } = createMockContext({ locale: 'pl-PL' });
    vi.mocked(api.listSnippets).mockResolvedValue([
      { name: 'a.css', css: '' },
      { name: 'b.css', css: '' },
    ]);
    installCommands(ctx);

    const notices: string[] = [];
    ctx.events.on('notice', (n) => notices.push(n.message));

    ctx.commands.run(COMMAND_IDS.copyPath);
    await vi.waitFor(() => expect(api.clipboardWriteText).toHaveBeenCalledWith('/home/alice/notes/sample.md'));
    expect(notices).toContain('Skopiowano ścieżkę pliku');

    ctx.commands.run(COMMAND_IDS.reloadSnippets);
    await vi.waitFor(() => expect(api.listSnippets).toHaveBeenCalled());
    await vi.waitFor(() => expect(notices).toContain('Przeładowano 2 fragmenty CSS'));
  });

  it('matches hotkeys including Ctrl+=, Ctrl+Shift++, Ctrl+0, F5, F11, Ctrl+Shift+I', async () => {
    const { ctx, api } = createMockContext();
    installCommands(ctx);
    installHotkeys(ctx);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: '=', ctrlKey: true, cancelable: true }));
    await vi.waitFor(() => expect(ctx.settings.get().zoomLevel).toBe(0.5));

    window.dispatchEvent(new KeyboardEvent('keydown', { key: '+', ctrlKey: true, shiftKey: true, cancelable: true }));
    await vi.waitFor(() => expect(ctx.settings.get().zoomLevel).toBe(1));

    window.dispatchEvent(new KeyboardEvent('keydown', { key: '0', ctrlKey: true, cancelable: true }));
    await vi.waitFor(() => expect(ctx.settings.get().zoomLevel).toBe(0));

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F5', cancelable: true }));
    await vi.waitFor(() => expect(api.reloadDocument).toHaveBeenCalledTimes(1));

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F11', cancelable: true }));
    await vi.waitFor(() => expect(api.window.toggleFullscreen).toHaveBeenCalledTimes(1));

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'I', ctrlKey: true, shiftKey: true, cancelable: true }));
    await vi.waitFor(() => expect(api.window.toggleDevTools).toHaveBeenCalledTimes(1));
  });
});
