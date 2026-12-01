/** Recent files quick switcher Ctrl+Shift+O (SPEC §5.1 F-06). Owner: W6 / agy-c. */
import type { RecentFile } from '../../../shared/types';
import type { AppContext } from '../../lib/context';
import type { ModalHandle, Suggestion } from '../../lib/ui-types';
import { COMMAND_IDS } from '../commands';
import { fuzzyMatch } from '../palette/fuzzy';

export function extractHomePrefix(snippetsDir: string): string | null {
  const m = /^(\/(?:home|Users)\/[^/]+)(?:\/|$)/.exec(snippetsDir);
  return m ? m[1] : null;
}

export function formatRecentDir(dir: string, homePrefix: string | null): string {
  if (!dir || dir.startsWith('~')) return dir;
  if (!homePrefix) return dir;
  if (dir === homePrefix) return '~';
  if (dir.startsWith(`${homePrefix}/`)) return `~${dir.slice(homePrefix.length)}`;
  return dir;
}

export function buildRecentSuggestions(
  files: readonly RecentFile[],
  query: string,
  homePrefix: string | null,
  missingLabel: string,
): Suggestion<RecentFile>[] {
  const trimmed = query.trim();
  const entries: { suggestion: Suggestion<RecentFile>; score: number; index: number }[] = [];

  files.forEach((file, index) => {
    const displayDir = formatRecentDir(file.dir, homePrefix);
    const hint = file.exists ? displayDir : `${displayDir} · ${missingLabel}`;

    if (!trimmed) {
      entries.push({
        suggestion: {
          item: file,
          title: file.name,
          hint,
          disabled: !file.exists,
        },
        score: 0,
        index,
      });
      return;
    }

    const nameMatch = fuzzyMatch(trimmed, file.name);
    if (nameMatch) {
      entries.push({
        suggestion: {
          item: file,
          title: file.name,
          hint,
          matches: nameMatch.matches.length > 0 ? nameMatch.matches : undefined,
          disabled: !file.exists,
        },
        // Prefer existing files slightly over missing ones on equal fuzzy score.
        score: nameMatch.score + (file.exists ? 2 : 0),
        index,
      });
      return;
    }

    const fullPathMatch = fuzzyMatch(trimmed, `${displayDir}/${file.name}`);
    if (fullPathMatch) {
      const nameOffset = displayDir.length + 1;
      const nameRanges: [number, number][] = [];
      for (const [start, end] of fullPathMatch.matches) {
        const clampedStart = Math.max(start, nameOffset) - nameOffset;
        const clampedEnd = Math.min(end, nameOffset + file.name.length) - nameOffset;
        if (clampedEnd > clampedStart) nameRanges.push([clampedStart, clampedEnd]);
      }
      entries.push({
        suggestion: {
          item: file,
          title: file.name,
          hint,
          matches: nameRanges.length > 0 ? nameRanges : undefined,
          disabled: !file.exists,
        },
        score: fullPathMatch.score * 0.65 + (file.exists ? 2 : 0),
        index,
      });
    }
  });

  if (trimmed) {
    entries.sort((a, b) => b.score - a.score || a.index - b.index);
  }

  return entries.map((e) => e.suggestion);
}

export function install(ctx: AppContext): void {
  const homePrefix = extractHomePrefix(ctx.initial.snippetsDir);
  let activeHandle: ModalHandle | null = null;
  let openSeq = 0;

  const openSwitcher = async (): Promise<void> => {
    if (activeHandle && activeHandle.modalEl.isConnected) {
      activeHandle.close();
      activeHandle = null;
      return;
    }
    activeHandle = null;

    const seq = ++openSeq;
    const files = await ctx.api.getRecentFiles();
    if (seq !== openSeq) return;

    const missingLabel = ctx.i18n.t('commands.switcher.missing');
    const emptyText =
      files.length === 0 ? ctx.i18n.t('commands.switcher.noRecent') : ctx.i18n.t('commands.switcher.noMatches');

    const handle = ctx.ui.openPrompt<RecentFile>({
      placeholder: ctx.i18n.t('commands.switcher.placeholder'),
      emptyText,
      instructions: [
        { command: '↑↓', purpose: ctx.i18n.t('commands.prompt.navigate') },
        { command: '↵', purpose: ctx.i18n.t('commands.switcher.open') },
        { command: 'Shift + ↵', purpose: ctx.i18n.t('commands.switcher.openNewWindow') },
        { command: 'esc', purpose: ctx.i18n.t('commands.prompt.dismiss') },
      ],
      getSuggestions: (query) => buildRecentSuggestions(files, query, homePrefix, missingLabel),
      onChoose: (file, evt) => {
        activeHandle = null;
        if (!file.exists) {
          ctx.events.emit('notice', { message: ctx.i18n.t('commands.notice.fileMissing'), kind: 'warning' });
          return;
        }
        void ctx.api.openPath(file.path, evt.shiftKey ? { newWindow: true } : undefined);
      },
    });

    handle.modalEl.classList.add('mod-recent-switcher');
    activeHandle = handle;
  };

  ctx.commands.register({
    id: COMMAND_IDS.recentFiles,
    name: () => ctx.i18n.t('commands.cmd.recentFiles'),
    icon: 'history',
    hotkeys: [{ key: 'o', mod: true, shift: true }],
    run: openSwitcher,
  });
}
