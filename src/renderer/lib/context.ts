import type { ItzliApi } from '../../shared/api';
import type { DocumentPayload, InitialState, PdfExportOptions, ViewMode } from '../../shared/types';
import type { RenderResult } from '../core/markdown/types';
import { CommandRegistry } from './commands';
import { EventBus } from './events';
import { createI18n, resolveLang, type I18n } from './i18n';
import { SettingsClient } from './settings-client';
import { createFallbackUi } from './ui-fallback';
import type { UiServices } from './ui-types';

/** DOM slots created by the shell (W5, ui/shell). Contract: SPEC §7.3.3. */
export interface Layout {
  /** div.app-container */
  root: HTMLElement;
  /** div.workspace-leaf-content (data-mode is kept in sync by the view controller) */
  leafContent: HTMLElement;
  /** div.view-header */
  header: HTMLElement;
  /** div.view-actions inside the header — modules append their action buttons here. */
  headerActions: HTMLElement;
  /** div.view-content */
  content: HTMLElement;
  /** Container for banners above the document (e.g. "file deleted"). */
  bannerSlot: HTMLElement;
  /** Container for the find bar (W6). */
  searchSlot: HTMLElement;
  /** The reading view mounts its div.markdown-reading-view here (W3). */
  readingContainer: HTMLElement;
  /** The source view mounts its div.markdown-source-view here (W5). */
  sourceContainer: HTMLElement;
  /** Right sidebar content (outline). */
  rightSidebar: HTMLElement;
  /** div.status-bar */
  statusBar: HTMLElement;
  /** Container of the welcome screen (W5). */
  welcome: HTMLElement;
  /** Shows the document workspace (true) or the welcome screen (false). */
  setDocumentVisible(visible: boolean): void;
}

/** Implemented by W5 (view/source) and registered with the view controller. */
export interface SourceViewApi {
  mount(container: HTMLElement): void;
  setContent(text: string): void;
  getTopLine(): number;
  scrollToLine(line: number): void;
  getScrollContainer(): HTMLElement;
  /** The underlying CodeMirror EditorView (used by search, W6). */
  getEditorView(): unknown;
  destroy(): void;
}

/** Implemented by W3 (view/controller). SPEC §7.4. */
export interface ViewController {
  getMode(): ViewMode;
  setMode(mode: ViewMode): void;
  toggleMode(): void;
  getRenderResult(): RenderResult | null;
  /** div.markdown-preview-view of the reading view (null before the first render). */
  getReadingRoot(): HTMLElement | null;
  /** Element that scrolls in the current mode. */
  getScrollContainer(): HTMLElement | null;
  /** Source line of the first visible block. */
  getTopLine(): number;
  scrollToLine(line: number, opts?: { flash?: boolean }): void;
  scrollToHeading(id: string, opts?: { flash?: boolean }): boolean;
  /** '#Heading text', '#heading-slug', '#^block-id' (URL-encoded allowed). */
  scrollToAnchor(anchor: string, opts?: { flash?: boolean }): boolean;
  /** Unfolds every folded heading/list/callout that hides `node`, then scrolls it into view. */
  reveal(node: Node, opts?: { flash?: boolean; center?: boolean }): void;
  foldAll(): void;
  unfoldAll(): void;
  prepareForPrint(opts: PdfExportOptions): Promise<void>;
  restoreAfterPrint(): void;
  registerSourceView(view: SourceViewApi): void;
}

export interface AppContext {
  api: ItzliApi;
  initial: InitialState;
  events: EventBus;
  commands: CommandRegistry;
  settings: SettingsClient;
  i18n: I18n;
  /** Set by ui/shell install (W5). */
  layout: Layout;
  /** Set by view install (W3). */
  view: ViewController;
  /** Fallback from lib/ui-fallback.ts, replaced by W5 in ui/shell install. */
  ui: UiServices;
  doc: { current(): DocumentPayload | null };
  /** Wires document events from the main process; called once after all modules are installed. */
  start(): void;
}

export function createContext(api: ItzliApi, initial: InitialState): AppContext {
  const events = new EventBus();
  const settings = new SettingsClient(api, initial.settings, events);
  const i18n = createI18n(resolveLang(initial.settings.language, initial.locale));
  let currentDoc: DocumentPayload | null = null;

  events.on('settings:changed', ({ settings: s }) => i18n.setLang(resolveLang(s.language, initial.locale)));

  const ctx: AppContext = {
    api,
    initial,
    events,
    commands: new CommandRegistry(),
    settings,
    i18n,
    layout: null as unknown as Layout,
    view: null as unknown as ViewController,
    ui: createFallbackUi(),
    doc: { current: () => currentDoc },
    start() {
      api.onDocument((e) => {
        switch (e.type) {
          case 'loaded':
            currentDoc = e.doc;
            events.emit('doc:loaded', { doc: e.doc, viewState: e.viewState });
            break;
          case 'changed':
            currentDoc = e.doc;
            events.emit('doc:changed', { doc: e.doc });
            break;
          case 'deleted':
            events.emit('doc:deleted', { path: e.path });
            break;
          case 'error':
            events.emit('doc:error', { path: e.path, message: e.message });
            break;
        }
      });
      if (initial.doc) {
        currentDoc = initial.doc;
        events.emit('doc:loaded', { doc: initial.doc, viewState: initial.viewState });
      } else if (initial.error) {
        events.emit('doc:error', initial.error);
      }
    },
  };
  events.on('notice', (n) => ctx.ui.notice(n));
  return ctx;
}
