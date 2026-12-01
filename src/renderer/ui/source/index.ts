/**
 * Read-only CodeMirror 6 source view (owner: W5 / agy-b). SPEC §5.5, §6, §7.3.3.
 * Dynamically imports CodeMirror 6 only when source mode is actually entered so reading-view
 * cold start and render budgets pay zero CM6 overhead. Registers via ctx.view.registerSourceView.
 */
import type * as CmLangMarkdown from '@codemirror/lang-markdown';
import type * as CmLanguage from '@codemirror/language';
import type * as CmState from '@codemirror/state';
import type * as CmView from '@codemirror/view';
import type * as LezerHighlight from '@lezer/highlight';
import type { AppContext, SourceViewApi } from '../../lib/context';
import { el } from '../../lib/dom';
import { createFrontmatterExtension } from './frontmatter';
import { registerSourceSelection, unregisterSourceSelection, type SourceSelectionBridge } from './selection';

interface CmBundle {
  stateMod: typeof CmState;
  viewMod: typeof CmView;
  langMod: typeof CmLanguage;
  mdMod: typeof CmLangMarkdown;
  highlightMod: typeof LezerHighlight;
}

let cmBundlePromise: Promise<CmBundle> | null = null;

function loadCodeMirror(): Promise<CmBundle> {
  cmBundlePromise ??= Promise.all([
    import('@codemirror/state'),
    import('@codemirror/view'),
    import('@codemirror/language'),
    import('@codemirror/lang-markdown'),
    import('@lezer/highlight'),
  ]).then(([stateMod, viewMod, langMod, mdMod, highlightMod]) => ({
    stateMod,
    viewMod,
    langMod,
    mdMod,
    highlightMod,
  }));
  return cmBundlePromise;
}

function createObsidianHighlightStyle(cm: CmBundle): CmLanguage.HighlightStyle {
  const { tags } = cm.highlightMod;
  return cm.langMod.HighlightStyle.define([
    {
      tag: tags.heading1,
      fontSize: 'var(--h1-size)',
      fontWeight: 'var(--h1-weight)',
      lineHeight: 'var(--h1-line-height)',
      color: 'var(--h1-color)',
    },
    {
      tag: tags.heading2,
      fontSize: 'var(--h2-size)',
      fontWeight: 'var(--h2-weight)',
      lineHeight: 'var(--h2-line-height)',
      color: 'var(--h2-color)',
    },
    {
      tag: tags.heading3,
      fontSize: 'var(--h3-size)',
      fontWeight: 'var(--h3-weight)',
      lineHeight: 'var(--h3-line-height)',
      color: 'var(--h3-color)',
    },
    {
      tag: tags.heading4,
      fontSize: 'var(--h4-size)',
      fontWeight: 'var(--h4-weight)',
      lineHeight: 'var(--h4-line-height)',
      color: 'var(--h4-color)',
    },
    {
      tag: tags.heading5,
      fontSize: 'var(--h5-size)',
      fontWeight: 'var(--h5-weight)',
      lineHeight: 'var(--h5-line-height)',
      color: 'var(--h5-color)',
    },
    {
      tag: tags.heading6,
      fontSize: 'var(--h6-size)',
      fontWeight: 'var(--h6-weight)',
      lineHeight: 'var(--h6-line-height)',
      color: 'var(--text-muted)',
    },
    { tag: tags.strong, fontWeight: 'var(--bold-weight)' },
    { tag: tags.emphasis, fontStyle: 'italic' },
    { tag: tags.strikethrough, textDecoration: 'line-through', color: 'var(--text-muted)' },
    {
      tag: tags.monospace,
      fontFamily: 'var(--font-monospace)',
      fontSize: 'var(--code-size)',
      color: 'var(--code-normal)',
    },
    { tag: tags.link, color: 'var(--link-color)', textDecoration: 'var(--link-decoration)' },
    { tag: tags.url, color: 'var(--link-external-color)', textDecoration: 'var(--link-external-decoration)' },
    { tag: tags.quote, color: 'var(--text-muted)' },
    { tag: tags.list, color: 'var(--list-marker-color)' },
    { tag: tags.contentSeparator, color: 'var(--text-faint)' },
    { tag: [tags.processingInstruction, tags.meta, tags.punctuation], color: 'var(--text-faint)' },
    { tag: tags.comment, color: 'var(--code-comment)' },
    { tag: tags.keyword, color: 'var(--code-keyword)' },
    { tag: tags.string, color: 'var(--code-string)' },
    { tag: [tags.number, tags.bool, tags.atom], color: 'var(--code-value)' },
    { tag: tags.tagName, color: 'var(--code-tag)' },
    { tag: [tags.attributeName, tags.propertyName], color: 'var(--code-property)' },
    { tag: tags.operator, color: 'var(--code-operator)' },
    { tag: tags.function(tags.variableName), color: 'var(--code-function)' },
  ]);
}

function createBaseTheme(cm: CmBundle): CmState.Extension {
  return cm.viewMod.EditorView.theme({
    '&': {
      height: '100%',
      backgroundColor: 'var(--background-primary)',
      color: 'var(--text-normal)',
      fontFamily: 'var(--font-text)',
      fontSize: 'var(--font-text-size)',
      lineHeight: 'var(--line-height-normal)',
    },
    '&.cm-focused': {
      outline: 'none',
    },
    '.cm-scroller': {
      overflow: 'auto',
      fontFamily: 'inherit',
      lineHeight: 'inherit',
    },
    '.cm-content': {
      caretColor: 'transparent',
      padding: '0',
      minHeight: '100%',
      userSelect: 'text',
      WebkitUserSelect: 'text',
    },
    '.cm-line': {
      padding: '0',
    },
    '.cm-gutters': {
      backgroundColor: 'transparent',
      border: 'none',
      color: 'var(--text-faint)',
      fontFamily: 'var(--font-monospace)',
      fontSize: 'var(--font-ui-smaller)',
      userSelect: 'none',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      padding: '0 var(--size-4-3) 0 0',
      minWidth: '2.5em',
    },
  });
}

export interface ManagedSourceView extends SourceViewApi {
  /** Resolves once the lazily loaded CodeMirror 6 EditorView has mounted (used in tests and mode activation). */
  whenReady(): Promise<CmView.EditorView | null>;
}

export function createSourceView(ctx: AppContext): ManagedSourceView {
  let hostContainer: HTMLElement | null = null;
  let rootEl: HTMLElement | null = null;
  let cmBundle: CmBundle | null = null;
  let editorView: CmView.EditorView | null = null;
  let lineNumbersCompartment: CmState.Compartment | null = null;
  let initPromise: Promise<CmView.EditorView | null> | null = null;
  let destroyed = false;

  let content = '';
  let fullDocSelected = false;
  let pendingScrollLine: number | null = null;
  let scrollLockedLine: number | null = null;
  let programmaticScroll = false;
  let programmaticTimer: ReturnType<typeof setTimeout> | null = null;

  const isSourceActive = (): boolean =>
    ctx.view ? ctx.view.getMode() === 'source' : ctx.settings.get().defaultView === 'source';

  const countLines = (): number => (content.length === 0 ? 1 : content.split('\n').length);

  const clampLine = (line: number): number => {
    const maxLine = editorView ? editorView.state.doc.lines - 1 : countLines() - 1;
    return Math.max(0, Math.min(Math.max(0, maxLine), Math.floor(line)));
  };

  const syncRootClasses = (): void => {
    if (!rootEl) return;
    const s = ctx.settings.get();
    rootEl.classList.toggle('is-readable-line-width', s.readableLineLength);
    rootEl.classList.toggle('show-line-numbers', s.showLineNumbers);
  };

  const scheduleClearProgrammaticFlag = (): void => {
    if (programmaticTimer !== null) clearTimeout(programmaticTimer);
    programmaticTimer = setTimeout(() => {
      programmaticTimer = null;
      programmaticScroll = false;
    }, 50);
  };

  const applyScrollToEditor = (line: number): void => {
    if (!editorView || !cmBundle) return;
    const clamped = clampLine(line);
    const lineObj = editorView.state.doc.line(clamped + 1);
    programmaticScroll = true;
    editorView.dispatch({
      effects: cmBundle.viewMod.EditorView.scrollIntoView(lineObj.from, { y: 'start', yMargin: 0 }),
    });
    editorView.requestMeasure({
      read: (view) => {
        const block = view.lineBlockAt(lineObj.from);
        const padTop = view.documentPadding?.top ?? 0;
        return block.top + padTop;
      },
      write: (top, view) => {
        if (destroyed || view !== editorView) return;
        if (view.scrollDOM.scrollHeight > view.scrollDOM.clientHeight) {
          programmaticScroll = true;
          view.scrollDOM.scrollTop = Math.max(0, top);
        }
        scheduleClearProgrammaticFlag();
      },
    });
    scheduleClearProgrammaticFlag();
  };

  const focusEditorIfAppropriate = (): void => {
    if (!editorView || !isSourceActive()) return;
    if (document.querySelector('.modal-container, .menu')) return;
    const active = document.activeElement;
    if (active && ctx.layout.searchSlot.contains(active)) return;
    editorView.scrollDOM.focus({ preventScroll: true });
  };

  const ensureLoaded = (): Promise<CmView.EditorView | null> => {
    if (destroyed || !rootEl) return Promise.resolve(null);
    if (editorView) return Promise.resolve(editorView);
    if (initPromise) return initPromise;

    initPromise = loadCodeMirror()
      .then((cm) => {
        if (destroyed || !rootEl) return null;
        cmBundle = cm;
        lineNumbersCompartment = new cm.stateMod.Compartment();
        const showLines = ctx.settings.get().showLineNumbers;

        const state = cm.stateMod.EditorState.create({
          doc: content,
          extensions: [
            cm.stateMod.EditorState.readOnly.of(true),
            cm.viewMod.EditorView.editable.of(false),
            cm.viewMod.EditorView.lineWrapping,
            cm.mdMod.markdown({
              base: cm.mdMod.markdownLanguage,
              extensions: [createFrontmatterExtension(cm.langMod, cm.highlightMod, () => content)],
              addKeymap: false,
              completeHTMLTags: false,
              pasteURLAsLink: false,
            }),
            cm.langMod.syntaxHighlighting(createObsidianHighlightStyle(cm)),
            createBaseTheme(cm),
            lineNumbersCompartment.of(showLines ? cm.viewMod.lineNumbers() : []),
            cm.viewMod.EditorView.updateListener.of((update) => {
              if (update.selectionSet) {
                const main = update.state.selection.main;
                const text = main.empty ? '' : update.state.sliceDoc(main.from, main.to);
                ctx.events.emit('selection:changed', { text });
              }
            }),
          ],
        });

        const view = new cm.viewMod.EditorView({
          state,
          parent: rootEl,
        });
        view.scrollDOM.tabIndex = 0;
        view.scrollDOM.addEventListener(
          'scroll',
          () => {
            if (!programmaticScroll) {
              scrollLockedLine = null;
              pendingScrollLine = null;
            }
          },
          { passive: true },
        );

        editorView = view;
        syncRootClasses();

        if (pendingScrollLine !== null) {
          applyScrollToEditor(pendingScrollLine);
        }
        focusEditorIfAppropriate();
        return view;
      })
      .catch((err: unknown) => {
        initPromise = null;
        console.error('[itzli] failed to load CodeMirror 6 source view', err);
        return null;
      });

    return initPromise;
  };

  const getSelectedText = (): string => {
    if (fullDocSelected) {
      return editorView ? editorView.state.doc.toString() : content;
    }
    if (editorView) {
      const main = editorView.state.selection.main;
      if (!main.empty) return editorView.state.sliceDoc(main.from, main.to);
    }
    return '';
  };

  const clearFullSelection = (): void => {
    if (!fullDocSelected) return;
    fullDocSelected = false;
    if (editorView && !editorView.state.selection.main.empty) {
      editorView.dispatch({ selection: { anchor: 0 } });
    }
  };

  const selectAllSource = (): boolean => {
    if (!rootEl) return false;
    fullDocSelected = true;

    const visualTarget = rootEl.querySelector<HTMLElement>('.cm-content') ?? rootEl;
    const sel = document.getSelection();
    if (sel) {
      const range = document.createRange();
      range.selectNodeContents(visualTarget);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    if (editorView) {
      editorView.dispatch({ selection: { anchor: 0, head: editorView.state.doc.length } });
      ctx.events.emit('selection:changed', { text: editorView.state.doc.toString() });
    } else {
      ctx.events.emit('selection:changed', { text: content });
    }
    return true;
  };

  const selectionBridge: SourceSelectionBridge = {
    selectAll: selectAllSource,
    getSelectedText,
  };

  const onDocumentCopy = (e: ClipboardEvent): void => {
    if (destroyed || !rootEl?.isConnected || !isSourceActive()) return;
    const cmText = getSelectedText();
    if (!cmText) return;
    const domText = document.getSelection()?.toString() ?? '';
    const active = document.activeElement;
    const insideSource = Boolean(
      fullDocSelected ||
      (active && rootEl.contains(active)) ||
      (document.getSelection()?.anchorNode && rootEl.contains(document.getSelection()!.anchorNode)),
    );
    if (!insideSource) return;
    if (!fullDocSelected && cmText.length <= domText.length) return;
    e.preventDefault();
    if (e.clipboardData) {
      e.clipboardData.setData('text/plain', cmText);
    } else {
      void ctx.api.clipboardWriteText(cmText);
    }
  };

  const offDocLoaded = ctx.events.on('doc:loaded', () => {
    fullDocSelected = false;
  });

  const offModeChanged = ctx.events.on('view:modeChanged', ({ mode }) => {
    if (destroyed) return;
    fullDocSelected = false;
    if (mode !== 'source') return;
    if (editorView) {
      if (pendingScrollLine !== null) {
        applyScrollToEditor(pendingScrollLine);
      }
      focusEditorIfAppropriate();
    } else {
      void ensureLoaded();
    }
  });

  const offSettingsChanged = ctx.events.on('settings:changed', ({ settings, prev }) => {
    if (destroyed) return;
    if (settings.readableLineLength !== prev.readableLineLength || settings.showLineNumbers !== prev.showLineNumbers) {
      syncRootClasses();
    }
    if (settings.showLineNumbers !== prev.showLineNumbers && editorView && cmBundle && lineNumbersCompartment) {
      editorView.dispatch({
        effects: lineNumbersCompartment.reconfigure(settings.showLineNumbers ? cmBundle.viewMod.lineNumbers() : []),
      });
    }
  });

  return {
    mount(container: HTMLElement): void {
      hostContainer = container;
      rootEl = el('div', {
        cls: ['markdown-source-view', 'mod-cm6'],
        attr: { tabindex: '-1' },
        parent: container,
      });
      syncRootClasses();
      registerSourceSelection(container, selectionBridge);
      document.addEventListener('copy', onDocumentCopy);

      rootEl.addEventListener('mousedown', (e) => {
        if (e.button === 0) clearFullSelection();
      });

      rootEl.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'a') {
          e.preventDefault();
          selectAllSource();
        } else if (e.key === 'Escape' && fullDocSelected) {
          clearFullSelection();
          document.getSelection()?.removeAllRanges();
          ctx.events.emit('selection:changed', { text: '' });
        }
      });

      if (isSourceActive() && !container.hidden) {
        void ensureLoaded();
      }
    },

    setContent(text: string): void {
      content = text;
      fullDocSelected = false;
      if (editorView && editorView.state.doc.toString() !== text) {
        editorView.dispatch({
          changes: { from: 0, to: editorView.state.doc.length, insert: text },
        });
      }
    },

    getTopLine(): number {
      if (scrollLockedLine !== null) {
        return clampLine(scrollLockedLine);
      }
      if (!editorView) {
        return clampLine(pendingScrollLine ?? 0);
      }
      const padTop = editorView.documentPadding?.top ?? 0;
      const height = Math.max(0, editorView.scrollDOM.scrollTop - padTop);
      const block = editorView.lineBlockAtHeight(height);
      return Math.max(0, editorView.state.doc.lineAt(block.from).number - 1);
    },

    scrollToLine(line: number): void {
      const target = Math.max(0, Math.floor(line));
      pendingScrollLine = target;
      scrollLockedLine = target;
      if (editorView) {
        applyScrollToEditor(target);
      } else if (isSourceActive() || (hostContainer && !hostContainer.hidden)) {
        void ensureLoaded();
      }
    },

    getScrollContainer(): HTMLElement {
      if (editorView) return editorView.scrollDOM;
      return rootEl ?? hostContainer ?? ctx.layout.sourceContainer;
    },

    getEditorView(): unknown {
      return editorView;
    },

    whenReady(): Promise<CmView.EditorView | null> {
      return ensureLoaded();
    },

    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      fullDocSelected = false;
      if (programmaticTimer !== null) {
        clearTimeout(programmaticTimer);
        programmaticTimer = null;
      }
      if (hostContainer) {
        unregisterSourceSelection(hostContainer, selectionBridge);
      }
      document.removeEventListener('copy', onDocumentCopy);
      offDocLoaded();
      offModeChanged();
      offSettingsChanged();
      editorView?.destroy();
      editorView = null;
      rootEl?.remove();
      rootEl = null;
      hostContainer = null;
    },
  };
}

export function install(ctx: AppContext): void {
  const sourceView = createSourceView(ctx);
  ctx.view?.registerSourceView(sourceView);
}
