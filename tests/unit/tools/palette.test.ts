// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { Command } from '../../../src/renderer/lib/commands';
import type { PromptOptions } from '../../../src/renderer/lib/ui-types';
import { COMMAND_IDS, install as installCommands } from '../../../src/renderer/ui/commands';
import { buildPaletteSuggestions, install as installPalette } from '../../../src/renderer/ui/palette';
import { createMockContext } from './test-helpers';

describe('ui/palette', () => {
  it('excludes palette:false and unavailable commands, includes hotkey hints', () => {
    const { ctx, setDoc } = createMockContext({ doc: null });
    installCommands(ctx);
    installPalette(ctx);

    const suggestions = buildPaletteSuggestions(ctx.commands.list(), '', [], 'en', (c) => ctx.commands.isAvailable(c));
    const ids = suggestions.map((s) => s.item.id);
    expect(ids).not.toContain(COMMAND_IDS.commandPalette);
    expect(ids).not.toContain(COMMAND_IDS.toggleMode);
    expect(ids).toContain(COMMAND_IDS.openFile);

    const openSuggestion = suggestions.find((s) => s.item.id === COMMAND_IDS.openFile);
    expect(openSuggestion?.hint).toBe('Ctrl + O');

    setDoc({
      path: '/tmp/x.md',
      fileName: 'x.md',
      name: 'x',
      dir: '/tmp',
      content: 'hi',
      eol: '\n',
      hasBom: false,
      mtimeMs: 1,
      size: 2,
    });
    const withDoc = buildPaletteSuggestions(ctx.commands.list(), '', [], 'en', (c) => ctx.commands.isAvailable(c));
    expect(withDoc.map((s) => s.item.id)).toContain(COMMAND_IDS.toggleMode);
  });

  it('orders recently used commands at the top and persists commandHistory (A-13)', async () => {
    const { ctx, toggleModeSpy } = createMockContext({ locale: 'pl-PL' });
    installCommands(ctx);
    installPalette(ctx);

    let capturedOpts: PromptOptions<Command> | null = null;
    const origOpenPrompt = ctx.ui.openPrompt;
    ctx.ui.openPrompt = (<T>(opts: PromptOptions<T>) => {
      capturedOpts = opts as unknown as PromptOptions<Command>;
      return origOpenPrompt(opts);
    }) as typeof ctx.ui.openPrompt;

    ctx.commands.run(COMMAND_IDS.commandPalette);
    await vi.waitFor(() => expect(capturedOpts).not.toBeNull());

    const filtered = capturedOpts!.getSuggestions('Przełącz widok');
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered[0].item.id).toBe(COMMAND_IDS.toggleMode);
    expect(filtered[0].matches).toBeDefined();

    // Execute chosen command from palette.
    capturedOpts!.onChoose(filtered[0].item, new KeyboardEvent('keydown', { key: 'Enter' }));
    await vi.waitFor(() => expect(toggleModeSpy).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(ctx.settings.get().commandHistory[0]).toBe(COMMAND_IDS.toggleMode));

    // Close fallback modal and reopen palette: toggleMode must be first with empty query.
    document.querySelector('.modal-container')?.remove();
    capturedOpts = null;
    ctx.commands.run(COMMAND_IDS.commandPalette);
    await vi.waitFor(() => expect(capturedOpts).not.toBeNull());

    const reopened = capturedOpts!.getSuggestions('');
    expect(reopened[0].item.id).toBe(COMMAND_IDS.toggleMode);
  });

  it('toggles palette closed when invoked while already open', async () => {
    const { ctx } = createMockContext();
    installCommands(ctx);
    installPalette(ctx);

    ctx.commands.run(COMMAND_IDS.commandPalette);
    await vi.waitFor(() => expect(document.querySelectorAll('.modal.mod-command-palette').length).toBe(1));

    ctx.commands.run(COMMAND_IDS.commandPalette);
    await vi.waitFor(() => expect(document.querySelectorAll('.modal.mod-command-palette').length).toBe(0));
  });

  it('reflects live language switch in command names', async () => {
    const { ctx } = createMockContext({ locale: 'en-US' });
    installCommands(ctx);
    installPalette(ctx);

    const enList = buildPaletteSuggestions(ctx.commands.list(), 'Toggle reading', [], ctx.i18n.lang);
    expect(enList[0]?.title).toBe('Toggle reading / source view');

    await ctx.settings.update({ language: 'pl' });
    const plList = buildPaletteSuggestions(ctx.commands.list(), 'Przelacz widok', [], ctx.i18n.lang);
    expect(plList[0]?.title).toBe('Przełącz widok czytania / źródła');
  });
});
