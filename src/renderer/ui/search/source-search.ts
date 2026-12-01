/**
 * Lazy CodeMirror 6 search bridge for source mode (SPEC §5.7, §6).
 * Dynamically imports `@codemirror/{search,state,view}` only when searching in source mode.
 * Owner: W6 / agy-c.
 */
import type * as CmSearch from '@codemirror/search';
import type * as CmState from '@codemirror/state';
import type * as CmView from '@codemirror/view';

export interface SourceMatch {
  from: number;
  to: number;
}

interface SourceSearchPayload {
  matches: SourceMatch[];
  currentIndex: number;
}

interface CmModules {
  viewMod: typeof CmView;
  stateMod: typeof CmState;
  searchMod: typeof CmSearch;
  setHighlights: CmState.StateEffectType<SourceSearchPayload>;
  highlightField: CmState.StateField<CmView.DecorationSet>;
}

let cmPromise: Promise<CmModules> | null = null;
let cmCached: CmModules | null = null;
const installedViews = new WeakSet<CmView.EditorView>();

async function loadCm(): Promise<CmModules> {
  if (cmCached) return cmCached;
  cmPromise ??= Promise.all([
    import('@codemirror/view'),
    import('@codemirror/state'),
    import('@codemirror/search'),
  ]).then(([viewMod, stateMod, searchMod]) => {
    const matchMark = viewMod.Decoration.mark({ class: 'cm-searchMatch' });
    const currentMark = viewMod.Decoration.mark({ class: 'cm-searchMatch cm-searchMatch-selected' });
    const setHighlights = stateMod.StateEffect.define<SourceSearchPayload>();

    const highlightField = stateMod.StateField.define<CmView.DecorationSet>({
      create: () => viewMod.Decoration.none,
      update(decorations, tr) {
        let next = tr.docChanged ? decorations.map(tr.changes) : decorations;
        for (const effect of tr.effects) {
          if (!effect.is(setHighlights)) continue;
          const { matches, currentIndex } = effect.value;
          if (matches.length === 0) {
            next = viewMod.Decoration.none;
            continue;
          }
          const builder = new stateMod.RangeSetBuilder<ReturnType<typeof viewMod.Decoration.mark>>();
          const docLen = tr.state.doc.length;
          for (let i = 0; i < matches.length; i++) {
            const m = matches[i];
            if (m.from < 0 || m.to > docLen || m.from >= m.to) continue;
            builder.add(m.from, m.to, i === currentIndex ? currentMark : matchMark);
          }
          next = builder.finish();
        }
        return next;
      },
      provide: (field) => viewMod.EditorView.decorations.from(field),
    });

    cmCached = { viewMod, stateMod, searchMod, setHighlights, highlightField };
    return cmCached;
  });
  return cmPromise;
}

function findEditorView(sourceContainer: HTMLElement, viewMod: typeof CmView): CmView.EditorView | null {
  const cmDom = sourceContainer.querySelector('.cm-editor');
  if (!(cmDom instanceof HTMLElement)) return null;
  return viewMod.EditorView.findFromDOM(cmDom);
}

function ensureInstalled(cm: CmModules, view: CmView.EditorView): void {
  if (installedViews.has(view)) return;
  view.dispatch({
    effects: cm.stateMod.StateEffect.appendConfig.of([cm.highlightField]),
  });
  installedViews.add(view);
}

export class SourceSearchController {
  private matches: SourceMatch[] = [];
  private activeView: CmView.EditorView | null = null;

  /** Synchronous selection lookup if CM6 modules are already loaded; null otherwise. */
  getSelectedTextSync(sourceContainer: HTMLElement): string | null {
    if (!cmCached) return null;
    const view = findEditorView(sourceContainer, cmCached.viewMod);
    if (!view) return null;
    const main = view.state.selection.main;
    if (main.empty) return null;
    return view.state.sliceDoc(main.from, main.to);
  }

  async search(
    sourceContainer: HTMLElement,
    query: string,
    caseSensitive: boolean,
  ): Promise<{ ready: boolean; count: number }> {
    const cm = await loadCm();
    const view = findEditorView(sourceContainer, cm.viewMod);
    if (!view) {
      this.matches = [];
      this.activeView = null;
      return { ready: false, count: 0 };
    }

    ensureInstalled(cm, view);
    this.activeView = view;

    if (!query) {
      this.matches = [];
      view.dispatch({ effects: cm.setHighlights.of({ matches: [], currentIndex: -1 }) });
      return { ready: true, count: 0 };
    }

    const sq = new cm.searchMod.SearchQuery({
      search: query,
      caseSensitive,
      literal: true,
    });

    const found: SourceMatch[] = [];
    const cursor = sq.getCursor(view.state.doc);
    let step = cursor.next();
    while (!step.done) {
      if (step.value.to > step.value.from) {
        found.push({ from: step.value.from, to: step.value.to });
      }
      step = cursor.next();
    }

    this.matches = found;
    return { ready: true, count: found.length };
  }

  async highlightAndScroll(sourceContainer: HTMLElement, currentIndex: number, scroll: boolean): Promise<boolean> {
    const cm = await loadCm();
    const view = findEditorView(sourceContainer, cm.viewMod) ?? this.activeView;
    if (!view) return false;

    ensureInstalled(cm, view);
    this.activeView = view;

    const effects: ReturnType<typeof cm.setHighlights.of>[] = [
      cm.setHighlights.of({ matches: this.matches, currentIndex }),
    ];

    const match = currentIndex >= 0 && currentIndex < this.matches.length ? this.matches[currentIndex] : null;
    if (scroll && match) {
      view.dispatch({
        effects: [...effects, cm.viewMod.EditorView.scrollIntoView(match.from, { y: 'center' })],
      });
    } else {
      view.dispatch({ effects });
    }
    return true;
  }

  clear(sourceContainer: HTMLElement): void {
    this.matches = [];
    if (!cmCached) {
      this.activeView = null;
      return;
    }
    const view = findEditorView(sourceContainer, cmCached.viewMod) ?? this.activeView;
    this.activeView = null;
    if (!view || !installedViews.has(view)) return;
    try {
      view.dispatch({ effects: cmCached.setHighlights.of({ matches: [], currentIndex: -1 }) });
    } catch {
      // EditorView may already be destroyed.
    }
  }
}
