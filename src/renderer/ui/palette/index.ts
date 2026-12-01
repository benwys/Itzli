/** Command palette Ctrl+P (SPEC §5.9). Owner: W6 / agy-c. */
import { formatHotkey, type Command } from '../../lib/commands';
import type { AppContext } from '../../lib/context';
import type { ModalHandle, Suggestion } from '../../lib/ui-types';
import { COMMAND_IDS } from '../commands';
import { fuzzyMatch } from './fuzzy';

const MAX_COMMAND_HISTORY = 50;

export function buildPaletteSuggestions(
  commands: readonly Command[],
  query: string,
  recentHistory: readonly string[],
  lang: string,
  isAvailable: (cmd: Command) => boolean = () => true,
): Suggestion<Command>[] {
  const rankMap = new Map<string, number>();
  recentHistory.forEach((id, idx) => {
    if (!rankMap.has(id)) rankMap.set(id, idx);
  });

  const trimmed = query.trim();
  const entries: {
    suggestion: Suggestion<Command>;
    score: number;
    recentRank: number;
    title: string;
  }[] = [];

  for (const cmd of commands) {
    if (cmd.palette === false) continue;
    if (!isAvailable(cmd)) continue;

    const title = cmd.name();
    const hint = cmd.hotkeys?.[0] ? formatHotkey(cmd.hotkeys[0]) : undefined;
    const recentRank = rankMap.get(cmd.id) ?? Number.MAX_SAFE_INTEGER;

    if (!trimmed) {
      entries.push({
        suggestion: { item: cmd, title, hint },
        score: 0,
        recentRank,
        title,
      });
      continue;
    }

    const m = fuzzyMatch(trimmed, title);
    if (!m) continue;
    // Slight tiebreaker boost for recently used commands without overriding clearly better matches.
    const recencyBoost = recentRank < MAX_COMMAND_HISTORY ? Math.max(0, 4 - recentRank * 0.25) : 0;
    entries.push({
      suggestion: {
        item: cmd,
        title,
        hint,
        matches: m.matches.length > 0 ? m.matches : undefined,
      },
      score: m.score + recencyBoost,
      recentRank,
      title,
    });
  }

  entries.sort((a, b) => {
    if (trimmed) {
      if (b.score !== a.score) return b.score - a.score;
    }
    if (a.recentRank !== b.recentRank) return a.recentRank - b.recentRank;
    return a.title.localeCompare(b.title, lang);
  });

  return entries.map((e) => e.suggestion);
}

export function install(ctx: AppContext): void {
  let recentHistory: string[] = [...ctx.settings.get().commandHistory];
  let activeHandle: ModalHandle | null = null;

  ctx.events.on('settings:changed', ({ settings }) => {
    recentHistory = [...settings.commandHistory];
  });

  ctx.commands.onRun((id) => {
    const cmd = ctx.commands.get(id);
    if (!cmd || cmd.palette === false) return;
    if (recentHistory[0] === id) return;
    recentHistory = [id, ...recentHistory.filter((existing) => existing !== id)].slice(0, MAX_COMMAND_HISTORY);
    void ctx.settings.update({ commandHistory: recentHistory });
  });

  const openPalette = (): void => {
    if (activeHandle && activeHandle.modalEl.isConnected) {
      activeHandle.close();
      activeHandle = null;
      return;
    }
    activeHandle = null;

    const handle = ctx.ui.openPrompt<Command>({
      placeholder: ctx.i18n.t('commands.palette.placeholder'),
      emptyText: ctx.i18n.t('commands.palette.empty'),
      instructions: [
        { command: '↑↓', purpose: ctx.i18n.t('commands.prompt.navigate') },
        { command: '↵', purpose: ctx.i18n.t('commands.prompt.execute') },
        { command: 'esc', purpose: ctx.i18n.t('commands.prompt.dismiss') },
      ],
      getSuggestions: (query) =>
        buildPaletteSuggestions(ctx.commands.list(), query, recentHistory, ctx.i18n.lang, (cmd) =>
          ctx.commands.isAvailable(cmd),
        ),
      onChoose: (cmd) => {
        activeHandle = null;
        ctx.commands.run(cmd.id);
      },
    });

    handle.modalEl.classList.add('mod-command-palette');
    activeHandle = handle;
  };

  ctx.commands.register({
    id: COMMAND_IDS.commandPalette,
    name: () => ctx.i18n.t('commands.cmd.commandPalette'),
    icon: 'keyboard',
    hotkeys: [{ key: 'p', mod: true }],
    palette: false,
    run: openPalette,
  });
}
