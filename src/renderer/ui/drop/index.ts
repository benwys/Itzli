/**
 * Window drag & drop overlay for opening Markdown files (owner: W5 / agy-b).
 * SPEC §5.1 F-01, §5.13, §7.3.3. Uses ItzliApi.getPathForFile and { newWindow: false }.
 */
import type { AppContext } from '../../lib/context';
import { el } from '../../lib/dom';
import { setIcon } from '../../lib/icons';

function isFileDrag(e: DragEvent): boolean {
  const types = e.dataTransfer?.types;
  if (!types) return false;
  return Array.from(types).includes('Files');
}

export function install(ctx: AppContext): void {
  const overlay = el('div', {
    cls: 'drop-overlay',
    attr: { 'aria-hidden': 'true' },
    parent: document.body,
  });
  overlay.hidden = true;

  const card = el('div', { cls: 'drop-overlay-card', parent: overlay });
  const iconEl = el('div', { cls: 'drop-overlay-icon', parent: card });
  setIcon(iconEl, 'file-text');
  const labelEl = el('div', { cls: 'drop-overlay-label', parent: card });

  let dragDepth = 0;

  const syncLabel = (): void => {
    labelEl.textContent = ctx.i18n.t('shell.drop.hint');
  };

  const setVisible = (visible: boolean): void => {
    overlay.hidden = !visible;
    overlay.setAttribute('aria-hidden', String(!visible));
    overlay.classList.toggle('is-visible', visible);
  };

  const reset = (): void => {
    dragDepth = 0;
    setVisible(false);
  };

  window.addEventListener('dragenter', (e) => {
    if (!overlay.isConnected || !isFileDrag(e)) return;
    e.preventDefault();
    dragDepth += 1;
    setVisible(true);
  });

  window.addEventListener('dragover', (e) => {
    if (!overlay.isConnected || !isFileDrag(e)) return;
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
    if (overlay.hidden) setVisible(true);
  });

  window.addEventListener('dragleave', (e) => {
    if (!overlay.isConnected) return;
    if (!isFileDrag(e) && dragDepth === 0) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0 || e.relatedTarget === null) {
      reset();
    }
  });

  window.addEventListener('drop', (e) => {
    if (!overlay.isConnected || !isFileDrag(e)) return;
    e.preventDefault();
    reset();

    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length === 0) return;

    const paths: string[] = [];
    const seen = new Set<string>();
    for (const file of files) {
      try {
        const p = ctx.api.getPathForFile(file);
        if (p && !seen.has(p)) {
          seen.add(p);
          paths.push(p);
        }
      } catch {
        // Ignore unreadable file entries.
      }
    }

    if (paths.length === 0) {
      ctx.ui.notice({ message: ctx.i18n.t('shell.drop.invalidFile'), kind: 'warning' });
      return;
    }

    // Open the first dropped file in this window; open any extra dropped files in new windows.
    void ctx.api.openPath(paths[0], { newWindow: false });
    for (let i = 1; i < paths.length; i++) {
      void ctx.api.openPath(paths[i], { newWindow: true });
    }
  });

  window.addEventListener('dragend', reset);
  window.addEventListener('blur', reset);

  ctx.events.on('settings:changed', syncLabel);
  syncLabel();
}
