/**
 * Lightweight selection bridge between ui/source (CM6) and ui/contextmenu / ui/statusbar.
 * Kept separate from ui/source/index.ts so importing it never pulls in CodeMirror.
 */
export interface SourceSelectionBridge {
  /** Selects the entire document in CodeMirror (including off-viewport virtualized lines). */
  selectAll(): boolean;
  /** Returns full CM6 selection text when active, or empty string to fall back to DOM selection. */
  getSelectedText(): string;
}

const bridges = new WeakMap<HTMLElement, SourceSelectionBridge>();

export function registerSourceSelection(container: HTMLElement, bridge: SourceSelectionBridge): void {
  bridges.set(container, bridge);
}

export function unregisterSourceSelection(container: HTMLElement, bridge: SourceSelectionBridge): void {
  if (bridges.get(container) === bridge) {
    bridges.delete(container);
  }
}

export function selectAllInSource(container: HTMLElement): boolean {
  return bridges.get(container)?.selectAll() ?? false;
}

export function getSourceSelectionText(container: HTMLElement): string {
  return bridges.get(container)?.getSelectedText() ?? '';
}
