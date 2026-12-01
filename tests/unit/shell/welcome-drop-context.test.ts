// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assetUrl } from '../../../src/shared/paths';
import type { RecentFile } from '../../../src/shared/types';
import { install as installContextMenu, selectAllInDocument } from '../../../src/renderer/ui/contextmenu';
import { install as installDrop } from '../../../src/renderer/ui/drop';
import { install as installShell } from '../../../src/renderer/ui/shell';
import { install as installWelcome, shortenHomeDir } from '../../../src/renderer/ui/welcome';
import { createTestContext, makeDoc } from './test-ctx';

function makeDragEvent(
  type: string,
  opts: { types?: string[]; files?: File[]; relatedTarget?: EventTarget | null } = {},
): DragEvent {
  const evt = new Event(type, { bubbles: true, cancelable: true }) as DragEvent;
  Object.defineProperty(evt, 'dataTransfer', {
    value: {
      types: opts.types ?? ['Files'],
      files: opts.files ?? [],
      dropEffect: 'none',
    },
  });
  Object.defineProperty(evt, 'relatedTarget', { value: opts.relatedTarget ?? null });
  return evt;
}

describe('Welcome screen (ui/welcome)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('shortens home directory paths to ~', () => {
    expect(shortenHomeDir('/home/benio/notes/work', '/home/benio/.config/Itzli/snippets')).toBe('~/notes/work');
    expect(shortenHomeDir('/home/benio', '/home/benio/.config/Itzli/snippets')).toBe('~');
    expect(shortenHomeDir('/tmp/docs', '/home/benio/.config/Itzli/snippets')).toBe('/tmp/docs');
  });

  it('renders recent files, opens existing files, marks missing files disabled, and supports remove/clear (A-18)', async () => {
    const recents: RecentFile[] = [
      { path: '/home/user/notes/first.md', name: 'first', dir: '/home/user/notes', openedAt: 200, exists: true },
      { path: '/home/user/notes/gone.md', name: 'gone', dir: '/home/user/notes', openedAt: 100, exists: false },
    ];
    const { ctx, mock } = createTestContext();
    vi.mocked(mock.api.getRecentFiles).mockResolvedValue(recents);

    installShell(ctx);
    installWelcome(ctx);
    await Promise.resolve();
    await Promise.resolve();

    const rows = document.querySelectorAll<HTMLElement>('.welcome-recent-list > .welcome-recent-item');
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector('.welcome-recent-name')?.textContent).toBe('first');
    expect(rows[0].querySelector('.welcome-recent-dir')?.textContent).toBe('~/notes');
    expect(rows[1].classList.contains('is-missing')).toBe(true);
    expect(rows[1].getAttribute('aria-disabled')).toBe('true');

    // Missing file does not open on click
    rows[1].click();
    expect(mock.api.openPath).not.toHaveBeenCalled();

    // Existing file opens in same window on click, new window on Ctrl+click
    rows[0].click();
    expect(mock.api.openPath).toHaveBeenCalledWith('/home/user/notes/first.md', { newWindow: false });
    rows[0].dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    expect(mock.api.openPath).toHaveBeenLastCalledWith('/home/user/notes/first.md', { newWindow: true });

    // Remove button does not trigger openPath
    vi.mocked(mock.api.openPath).mockClear();
    vi.mocked(mock.api.getRecentFiles).mockResolvedValue([recents[1]]);
    rows[0].querySelector<HTMLButtonElement>('[data-action="remove-recent"]')?.click();
    expect(mock.api.removeRecentFile).toHaveBeenCalledWith('/home/user/notes/first.md');
    expect(mock.api.openPath).not.toHaveBeenCalled();

    // Clear list button
    document.querySelector<HTMLButtonElement>('[data-action="clear-recent"]')?.click();
    expect(mock.api.clearRecentFiles).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll('.welcome-recent-item')).toHaveLength(0);

    // Open file button
    document.querySelector<HTMLButtonElement>('[data-action="open-file"]')?.click();
    expect(mock.api.openFileDialog).toHaveBeenCalledWith({ newWindow: false });
  });
});

describe('Drag & drop overlay (ui/drop)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('shows overlay on file drag, ignores non-file drags, and opens dropped files via getPathForFile', () => {
    const { ctx, mock } = createTestContext();
    installShell(ctx);
    installDrop(ctx);

    const overlay = document.querySelector<HTMLElement>('.drop-overlay')!;
    expect(overlay.hidden).toBe(true);

    // Text drag does not trigger overlay
    window.dispatchEvent(makeDragEvent('dragenter', { types: ['text/plain'] }));
    expect(overlay.hidden).toBe(true);

    // File drag shows overlay and tracks nested depth
    window.dispatchEvent(makeDragEvent('dragenter', { types: ['Files'] }));
    window.dispatchEvent(makeDragEvent('dragenter', { types: ['Files'] }));
    expect(overlay.hidden).toBe(false);

    window.dispatchEvent(makeDragEvent('dragleave', { types: ['Files'], relatedTarget: document.body }));
    expect(overlay.hidden).toBe(false);

    const f1 = new File(['# One'], 'one.md', { type: 'text/markdown' });
    const f2 = new File(['# Two'], 'two.md', { type: 'text/markdown' });
    vi.mocked(mock.api.getPathForFile).mockImplementation((f) => (f === f1 ? '/docs/one.md' : '/docs/two.md'));

    window.dispatchEvent(makeDragEvent('drop', { types: ['Files'], files: [f1, f2] }));
    expect(overlay.hidden).toBe(true);
    expect(mock.api.openPath).toHaveBeenNthCalledWith(1, '/docs/one.md', { newWindow: false });
    expect(mock.api.openPath).toHaveBeenNthCalledWith(2, '/docs/two.md', { newWindow: true });
  });

  it('shows warning notice if dropped file path cannot be resolved', () => {
    const { ctx, mock } = createTestContext();
    installShell(ctx);
    installDrop(ctx);

    const f = new File(['x'], 'bad.md');
    vi.mocked(mock.api.getPathForFile).mockReturnValue('');
    window.dispatchEvent(makeDragEvent('drop', { types: ['Files'], files: [f] }));

    expect(mock.api.openPath).not.toHaveBeenCalled();
    expect(document.querySelector('.notice.mod-warning')).not.toBeNull();
  });
});

describe('Context menu (ui/contextmenu)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.getSelection()?.removeAllRanges();
  });

  afterEach(() => {
    document.getSelection()?.removeAllRanges();
    document.body.innerHTML = '';
  });

  it('builds contextual items for external links, code blocks, local/remote images, and selection (SPEC §5.3 I-08)', async () => {
    const doc = makeDoc({ path: '/home/user/notes/demo.md', dir: '/home/user/notes' });
    const { ctx, mock, viewMock } = createTestContext({ doc });
    installShell(ctx);
    ctx.view = viewMock;
    installContextMenu(ctx);
    ctx.start();

    const preview = document.createElement('div');
    preview.className = 'markdown-preview-view';
    preview.innerHTML = `
      <p id="para">Hello <a class="external-link" href="https://example.com">Example</a> <a class="internal-link" href="#sec">Anchor</a></p>
      <pre class="language-ts"><code>const x = 1;</code><button class="copy-code-button">Copy</button></pre>
      <img id="local-img" src="${assetUrl('/home/user/notes/pic.png')}" data-src="pic.png" />
      <img id="remote-img" src="https://example.com/photo.png" data-src="https://example.com/photo.png" />
    `;
    ctx.layout.readingContainer.append(preview);
    vi.mocked(viewMock.getReadingRoot).mockReturnValue(preview);

    // 1. Plain paragraph right-click -> Select all + Find in document only
    const para = preview.querySelector<HTMLElement>('#para')!;
    para.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
    expect(document.querySelector('[data-menu-item-id="context:copy"]')).toBeNull();
    expect(document.querySelector('[data-menu-item-id="context:select-all"]')).not.toBeNull();
    expect(document.querySelector('[data-menu-item-id="context:find"]')).not.toBeNull();

    // 2. External link -> Open link & Copy link address
    const link = preview.querySelector<HTMLAnchorElement>('a.external-link')!;
    link.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 30 }));
    document.querySelector<HTMLElement>('[data-menu-item-id="context:open-link"]')?.click();
    expect(mock.api.openExternal).toHaveBeenCalledWith('https://example.com');

    link.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 30 }));
    document.querySelector<HTMLElement>('[data-menu-item-id="context:copy-link"]')?.click();
    expect(mock.api.clipboardWriteText).toHaveBeenCalledWith('https://example.com');

    // Internal anchor does NOT show external link items
    const anchor = preview.querySelector<HTMLAnchorElement>('a.internal-link')!;
    anchor.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 30 }));
    expect(document.querySelector('[data-menu-item-id="context:open-link"]')).toBeNull();

    // 3. Code block -> Copy code excludes copy-code-button text
    const code = preview.querySelector<HTMLElement>('pre code')!;
    code.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
    document.querySelector<HTMLElement>('[data-menu-item-id="context:copy-code"]')?.click();
    expect(mock.api.clipboardWriteText).toHaveBeenLastCalledWith('const x = 1;');

    // 4. Local image -> Copy image + Show in file manager
    const localImg = preview.querySelector<HTMLImageElement>('#local-img')!;
    localImg.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 }),
    );
    expect(document.querySelector('[data-menu-item-id="context:copy-image"]')).not.toBeNull();
    document.querySelector<HTMLElement>('[data-menu-item-id="context:show-image-in-folder"]')?.click();
    expect(mock.api.showItemInFolder).toHaveBeenCalledWith('/home/user/notes/pic.png');

    // 5. Remote image -> Copy image ONLY (no Show in file manager)
    const remoteImg = preview.querySelector<HTMLImageElement>('#remote-img')!;
    remoteImg.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 60 }),
    );
    expect(document.querySelector('[data-menu-item-id="context:show-image-in-folder"]')).toBeNull();
    document.querySelector<HTMLElement>('[data-menu-item-id="context:copy-image"]')?.click();
    expect(mock.api.clipboardWriteImage).toHaveBeenCalledWith('https://example.com/photo.png');

    // 6. Select all selects document text (not header/UI) and enables Copy on subsequent context menu
    selectAllInDocument(ctx);
    const selected = document.getSelection()?.toString() ?? '';
    expect(selected).toContain('Hello Example');
    expect(selected).not.toContain('demo');

    para.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
    expect(document.querySelector('[data-menu-item-id="context:copy"]')).not.toBeNull();
    document.querySelector<HTMLElement>('[data-menu-item-id="context:copy"]')?.click();
    expect(mock.api.clipboardWriteText).toHaveBeenLastCalledWith(selected);
  });
});
