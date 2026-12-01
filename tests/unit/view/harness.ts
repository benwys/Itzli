import { vi } from 'vitest';
import type { ItzliApi } from '../../../src/shared/api';
import { applySettingsPatch, DEFAULT_SETTINGS, type Settings } from '../../../src/shared/settings';
import type { DocumentPayload, InitialState } from '../../../src/shared/types';
import type { RenderResult } from '../../../src/renderer/core/markdown/types';
import { createContext } from '../../../src/renderer/lib/context';
import { install as installView } from '../../../src/renderer/view';
import { install as installShell } from '../../../src/renderer/ui/shell';

export function renderResult(overrides: Partial<RenderResult> = {}): RenderResult {
  return {
    frontmatter: null, sections: [], footnotes: {}, footnotesHtml: null, headings: [],
    stats: { words: 0, characters: 0 },
    features: { math: false, mermaid: false, code: false, tasks: false, embeds: false },
    ...overrides,
  };
}

export function documentPayload(content = '', path = '/docs/note.md'): DocumentPayload {
  return { path, dir: '/docs', fileName: 'note.md', name: 'note', content, eol: '\n', hasBom: false, mtimeMs: 1, size: content.length };
}

export function viewHarness(overrides: Partial<Settings> = {}, apiOverrides: Partial<ItzliApi> = {}) {
  const initial: InitialState = {
    settings: { ...DEFAULT_SETTINGS, ...overrides }, doc: null, viewState: null, error: null, windowId: 1,
    locale: 'en', platform: 'linux', versions: { app: '', electron: '', chrome: '', node: '' }, snippetsDir: '/snippets',
  };
  const saveViewState = vi.fn<ItzliApi['saveViewState']>();
  const api = {
    onSettingsChanged: () => () => {},
    onDocument: () => () => {},
    saveViewState,
    updateSettings: vi.fn<ItzliApi['updateSettings']>(),
    ...apiOverrides,
  } as ItzliApi;
  const ctx = createContext(api, initial);
  vi.mocked(api.updateSettings).mockImplementation(async (patch) => applySettingsPatch(ctx.settings.get(), patch));
  installShell(ctx);
  installView(ctx);
  return { ctx, view: ctx.view, saveViewState };
}
