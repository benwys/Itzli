/**
 * Document view context menu (owner: W5 / agy-b). SPEC §5.3 I-08.
 * Contextual items: selection -> Copy; external link -> Open/Copy address; code block -> Copy code;
 * image -> Copy image / Show in file manager (local); always -> Select all, Find in document.
 */
import { assetPathFromUrl, resolveDocPath } from '../../../shared/paths';
import { formatHotkey } from '../../lib/commands';
import type { AppContext } from '../../lib/context';
import type { MenuItem } from '../../lib/ui-types';
import { getSourceSelectionText, selectAllInSource } from '../source/selection';

const EXTERNAL_SCHEME_RE = /^(https?|mailto):/i;

function getExternalLinkHref(target: Element): string | null {
  const anchor = target.closest<HTMLAnchorElement>('a.external-link[href], a[href]');
  if (!anchor) return null;
  const href = anchor.getAttribute('href')?.trim() ?? '';
  if (!href || !EXTERNAL_SCHEME_RE.test(href)) return null;
  return href;
}

function getCodeBlockText(target: Element, readingRoot: HTMLElement): string | null {
  const pre = target.closest('pre');
  if (!pre || !readingRoot.contains(pre)) return null;
  if (pre.classList.contains('mermaid-source')) return null;
  const code = pre.querySelector('code');
  if (code) return code.textContent ?? '';
  const clone = pre.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.copy-code-button').forEach((btn) => btn.remove());
  return clone.textContent ?? '';
}

function getLocalImagePath(img: HTMLImageElement, docDir: string | null): string | null {
  const src = img.currentSrc || img.getAttribute('src') || '';
  const fromAsset = assetPathFromUrl(src);
  if (fromAsset) return fromAsset;
  const dataSrc = img.dataset['src'];
  if (dataSrc && docDir) {
    return resolveDocPath(docDir, dataSrc);
  }
  return null;
}

export function selectAllInDocument(ctx: AppContext): void {
  const isSource = ctx.view?.getMode() === 'source';
  if (isSource && selectAllInSource(ctx.layout.sourceContainer)) {
    return;
  }
  const target = isSource
    ? (ctx.layout.sourceContainer.querySelector<HTMLElement>('.cm-content') ?? ctx.layout.sourceContainer)
    : (ctx.view?.getReadingRoot() ?? ctx.layout.readingContainer);

  const sel = document.getSelection();
  if (!sel || !target) return;
  const range = document.createRange();
  range.selectNodeContents(target);
  sel.removeAllRanges();
  sel.addRange(range);
  ctx.events.emit('selection:changed', { text: sel.toString() });
}

export function buildContextMenuItems(ctx: AppContext, targetNode: EventTarget | null): MenuItem[] {
  const target =
    targetNode instanceof Element ? targetNode : targetNode instanceof Node ? targetNode.parentElement : null;
  const items: MenuItem[] = [];
  const sourceSelection = ctx.view?.getMode() === 'source' ? getSourceSelectionText(ctx.layout.sourceContainer) : '';
  const selectedText = sourceSelection || (document.getSelection()?.toString() ?? '');

  if (selectedText.length > 0) {
    items.push({
      id: 'context:copy',
      title: ctx.i18n.t('shell.context.copy'),
      icon: 'copy',
      hotkey: formatHotkey({ key: 'c', mod: true }),
      run: () => {
        void ctx.api.clipboardWriteText(selectedText);
      },
    });
  }

  if (target) {
    const externalHref = getExternalLinkHref(target);
    if (externalHref) {
      if (items.length > 0) items.push({ separator: true });
      items.push(
        {
          id: 'context:open-link',
          title: ctx.i18n.t('shell.context.openLink'),
          icon: 'external-link',
          run: () => {
            void ctx.api.openExternal(externalHref);
          },
        },
        {
          id: 'context:copy-link',
          title: ctx.i18n.t('shell.context.copyLink'),
          icon: 'link',
          run: () => {
            void ctx.api.clipboardWriteText(externalHref).then(() => {
              ctx.ui.notice({ message: ctx.i18n.t('shell.context.copiedLink'), kind: 'info' });
            });
          },
        },
      );
    }

    const codeText = getCodeBlockText(target, ctx.layout.readingContainer);
    if (codeText !== null) {
      if (items.length > 0) items.push({ separator: true });
      items.push({
        id: 'context:copy-code',
        title: ctx.i18n.t('shell.context.copyCode'),
        icon: 'copy',
        run: () => {
          void ctx.api.clipboardWriteText(codeText).then(() => {
            ctx.ui.notice({ message: ctx.i18n.t('shell.context.copiedCode'), kind: 'info' });
          });
        },
      });
    }

    const img = target.closest<HTMLImageElement>('img');
    if (img && ctx.layout.readingContainer.contains(img)) {
      const imgSrc = img.currentSrc || img.getAttribute('src') || '';
      const localPath = getLocalImagePath(img, ctx.doc.current()?.dir ?? null);
      if (imgSrc || localPath) {
        if (items.length > 0) items.push({ separator: true });
        if (imgSrc) {
          items.push({
            id: 'context:copy-image',
            title: ctx.i18n.t('shell.context.copyImage'),
            icon: 'image',
            run: () => {
              void ctx.api
                .clipboardWriteImage(imgSrc)
                .then(() => {
                  ctx.ui.notice({ message: ctx.i18n.t('shell.context.copiedImage'), kind: 'info' });
                })
                .catch(() => {
                  ctx.ui.notice({ message: ctx.i18n.t('shell.context.copyImageFailed'), kind: 'error' });
                });
            },
          });
        }
        if (localPath) {
          items.push({
            id: 'context:show-image-in-folder',
            title: ctx.i18n.t('shell.context.showInFolder'),
            icon: 'folder-open',
            run: () => {
              void ctx.api.showItemInFolder(localPath);
            },
          });
        }
      }
    }
  }

  if (items.length > 0) items.push({ separator: true });

  const findHotkey = ctx.commands.get('search:open')?.hotkeys?.[0];
  items.push(
    {
      id: 'context:select-all',
      title: ctx.i18n.t('shell.context.selectAll'),
      hotkey: formatHotkey({ key: 'a', mod: true }),
      run: () => selectAllInDocument(ctx),
    },
    {
      id: 'context:find',
      title: ctx.i18n.t('shell.context.find'),
      icon: 'search',
      hotkey: findHotkey ? formatHotkey(findHotkey) : formatHotkey({ key: 'f', mod: true }),
      run: () => {
        if (!ctx.commands.run('search:open')) {
          ctx.events.emit('search:open', { query: selectedText || undefined });
        }
      },
    },
  );

  return items;
}

export function install(ctx: AppContext): void {
  const onContextMenu = (e: MouseEvent): void => {
    if (!ctx.doc.current()) return;
    e.preventDefault();
    e.stopPropagation();
    const items = buildContextMenuItems(ctx, e.target);
    ctx.ui.showMenu(items, { x: e.clientX, y: e.clientY });
  };

  ctx.layout.readingContainer.addEventListener('contextmenu', onContextMenu);
  ctx.layout.sourceContainer.addEventListener('contextmenu', onContextMenu);
}
