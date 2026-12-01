// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { RecentFile } from '../../../src/shared/types';
import type { PromptOptions } from '../../../src/renderer/lib/ui-types';
import { COMMAND_IDS } from '../../../src/renderer/ui/commands';
import {
  buildRecentSuggestions,
  extractHomePrefix,
  formatRecentDir,
  install as installSwitcher,
} from '../../../src/renderer/ui/switcher';
import { createMockContext } from './test-helpers';

const FILES: RecentFile[] = [
  { path: '/home/alice/notes/alpha.md', name: 'alpha.md', dir: '/home/alice/notes', openedAt: 300, exists: true },
  { path: '/home/alice/docs/guide.md', name: 'guide.md', dir: '/home/alice/docs', openedAt: 200, exists: true },
  { path: '/home/alice/deleted.md', name: 'deleted.md', dir: '/home/alice', openedAt: 100, exists: false },
];

describe('ui/switcher', () => {
  it('extracts home prefix and formats dirs with ~', () => {
    const home = extractHomePrefix('/home/alice/.config/Itzli/snippets');
    expect(home).toBe('/home/alice');
    expect(formatRecentDir('/home/alice', home)).toBe('~');
    expect(formatRecentDir('/home/alice/notes/sub', home)).toBe('~/notes/sub');
    expect(formatRecentDir('/tmp/other', home)).toBe('/tmp/other');
    expect(formatRecentDir('~/already', home)).toBe('~/already');
    expect(extractHomePrefix('/tmp/itzli-e2e-123/snippets')).toBeNull();
  });

  it('preserves recency order, marks missing files disabled, and filters fuzzily by name or path', () => {
    const all = buildRecentSuggestions(FILES, '', '/home/alice', 'Missing');
    expect(all.map((s) => s.title)).toEqual(['alpha.md', 'guide.md', 'deleted.md']);
    expect(all[0].hint).toBe('~/notes');
    expect(all[0].disabled).toBe(false);
    expect(all[2].disabled).toBe(true);
    expect(all[2].hint).toBe('~ · Missing');

    // Match by filename.
    const byName = buildRecentSuggestions(FILES, 'gui', '/home/alice', 'Missing');
    expect(byName.map((s) => s.title)).toEqual(['guide.md']);
    expect(byName[0].matches).toEqual([[0, 3]]);

    // Match by directory path.
    const byDir = buildRecentSuggestions(FILES, 'notes', '/home/alice', 'Missing');
    expect(byDir.map((s) => s.title)).toEqual(['alpha.md']);
  });

  it('opens existing recent files, supports Shift+Enter newWindow, and blocks missing files', async () => {
    const { ctx, api } = createMockContext();
    vi.mocked(api.getRecentFiles).mockResolvedValue(FILES);
    installSwitcher(ctx);

    let capturedOpts: PromptOptions<RecentFile> | null = null;
    const origOpenPrompt = ctx.ui.openPrompt;
    ctx.ui.openPrompt = (<T>(opts: PromptOptions<T>) => {
      capturedOpts = opts as unknown as PromptOptions<RecentFile>;
      return origOpenPrompt(opts);
    }) as typeof ctx.ui.openPrompt;

    const notices: string[] = [];
    ctx.events.on('notice', (n) => notices.push(n.message));

    ctx.commands.run(COMMAND_IDS.recentFiles);
    await vi.waitFor(() => expect(capturedOpts).not.toBeNull());

    // Choosing missing file emits warning and does not openPath.
    capturedOpts!.onChoose(FILES[2], new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(api.openPath).not.toHaveBeenCalled();
    expect(notices.length).toBe(1);

    // Choosing existing file calls openPath without forcing newWindow.
    capturedOpts!.onChoose(FILES[0], new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(api.openPath).toHaveBeenCalledWith('/home/alice/notes/alpha.md', undefined);

    // Shift+Enter opens in new window.
    capturedOpts!.onChoose(FILES[1], new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true }));
    expect(api.openPath).toHaveBeenCalledWith('/home/alice/docs/guide.md', { newWindow: true });
  });

  it('uses noRecent empty text when recent files list is empty', async () => {
    const { ctx, api } = createMockContext({ locale: 'pl-PL' });
    vi.mocked(api.getRecentFiles).mockResolvedValue([]);
    installSwitcher(ctx);

    let capturedOpts: PromptOptions<RecentFile> | null = null;
    const origOpenPrompt = ctx.ui.openPrompt;
    ctx.ui.openPrompt = (<T>(opts: PromptOptions<T>) => {
      capturedOpts = opts as unknown as PromptOptions<RecentFile>;
      return origOpenPrompt(opts);
    }) as typeof ctx.ui.openPrompt;

    ctx.commands.run(COMMAND_IDS.recentFiles);
    await vi.waitFor(() => expect(capturedOpts).not.toBeNull());
    expect(capturedOpts!.emptyText).toBe('Brak ostatnich plików');
  });
});
