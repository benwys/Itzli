/**
 * PHASE-0 STUB (owner: W5 / agy-b). Builds the workspace layout from the DOM contract (SPEC §5.13, §7.3.3)
 * and fills ctx.layout. W5 also replaces ctx.ui with the real components (ui/components).
 */
import type { AppContext, Layout } from '../../lib/context';
import { el } from '../../lib/dom';

export function install(ctx: AppContext): void {
  document.body.classList.add(`is-${ctx.initial.platform}`);
  const root = el('div', { cls: 'app-container', parent: document.body });
  const workspace = el('div', { cls: 'workspace', parent: root });
  const rootSplit = el('div', { cls: ['workspace-split', 'mod-root'], parent: workspace });
  const leaf = el('div', { cls: ['workspace-leaf', 'mod-active'], parent: rootSplit });
  const leafContent = el('div', {
    cls: 'workspace-leaf-content',
    attr: { 'data-type': 'markdown', 'data-mode': 'preview' },
    parent: leaf,
  });
  const header = el('div', { cls: 'view-header', parent: leafContent });
  el('div', { cls: 'view-header-left', parent: header });
  const titleContainer = el('div', { cls: 'view-header-title-container', parent: header });
  const title = el('div', { cls: 'view-header-title', parent: titleContainer });
  const headerActions = el('div', { cls: 'view-actions', parent: header });
  const content = el('div', { cls: 'view-content', parent: leafContent });
  const bannerSlot = el('div', { cls: 'view-banner-slot', parent: content });
  const searchSlot = el('div', { cls: 'view-search-slot', parent: content });
  const readingContainer = el('div', { cls: 'view-reading-slot', parent: content });
  const sourceContainer = el('div', { cls: 'view-source-slot', parent: content });
  const rightSplit = el('div', { cls: ['workspace-split', 'mod-right-split'], parent: workspace });
  const rightSidebar = el('div', { cls: 'workspace-sidedock-content', parent: rightSplit });
  const welcome = el('div', { cls: 'welcome-slot', parent: rootSplit });
  const statusBar = el('div', { cls: 'status-bar', parent: root });

  const layout: Layout = {
    root,
    leafContent,
    header,
    headerActions,
    content,
    bannerSlot,
    searchSlot,
    readingContainer,
    sourceContainer,
    rightSidebar,
    statusBar,
    welcome,
    setDocumentVisible(visible) {
      leaf.hidden = !visible;
      welcome.hidden = visible;
    },
  };
  ctx.layout = layout;
  layout.setDocumentVisible(Boolean(ctx.initial.doc));
  const onDoc = ({ doc }: { doc: { name: string } }): void => {
    title.textContent = doc.name;
    document.title = `${doc.name} — Itzli`;
    layout.setDocumentVisible(true);
  };
  ctx.events.on('doc:loaded', onDoc);
  ctx.events.on('doc:changed', onDoc);
}
