// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { ItzliApi } from '../../../src/shared/api';
import { assetUrl } from '../../../src/shared/paths';
import { renderMarkdown } from '../../../src/renderer/core/markdown';
import type { Frontmatter } from '../../../src/renderer/core/markdown/types';
import { changeTaskLine } from '../../../src/renderer/view/tasks';
import { documentPayload, renderResult, viewHarness } from './harness';

vi.mock('../../../src/renderer/core/markdown', () => ({ renderMarkdown: vi.fn() }));

function mockHtml(html: string, frontmatter: Frontmatter | null = null): void {
  vi.mocked(renderMarkdown).mockReturnValue(
    renderResult({
      sections: [{ lineStart: 0, lineEnd: 8, kind: 'html', className: 'el-div', html }],
      frontmatter,
    }),
  );
}

const TASK = `<ol class="contains-task-list"><li class="task-list-item is-checked" data-line="2" data-task="?">
  <input type="checkbox" class="task-list-item-checkbox" data-line="2" checked>task</li></ol>`;
const SOURCE = '# title\n\n> 2. [?] task  \n';

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

it('folds nested lists and callouts and reveals an element hidden by both', () => {
  mockHtml(`<div class="callout is-collapsible is-collapsed" data-callout="faq" data-callout-fold="-">
    <div class="callout-title"><div class="callout-icon" data-icon="circle-help"></div>
      <div class="callout-title-inner">FAQ</div><div class="callout-fold" data-icon="chevron-down"></div></div>
    <div class="callout-content"><ul><li data-line="1"><span class="list-bullet"></span>parent
      <ul><li data-block-id="target">nested</li></ul></li></ul></div></div>`);
  const { ctx, view } = viewHarness();
  ctx.events.emit('doc:loaded', { doc: documentPayload(), viewState: null });
  const root = view.getReadingRoot()!;
  const title = root.querySelector<HTMLElement>('.callout-title')!;
  const listFold = root.querySelector<HTMLElement>('.list-collapse-indicator')!;
  const list = root.querySelector<HTMLElement>('li > ul')!;
  const content = root.querySelector<HTMLElement>('.callout-content')!;
  expect(root.querySelector('.callout-icon svg.lucide-circle-help')).toBeTruthy();
  expect(content.hidden).toBe(true);
  title.click();
  expect(title.getAttribute('aria-expanded')).toBe('true');
  expect(content.hidden).toBe(false);
  listFold.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(listFold.getAttribute('aria-expanded')).toBe('false');
  expect(list.hidden).toBe(true);
  title.click();
  Object.defineProperty(root.querySelector('[data-block-id="target"]'), 'scrollIntoView', { value: vi.fn() });
  expect(view.scrollToAnchor('#^target')).toBe(true);
  expect(content.hidden).toBe(false);
  expect(list.hidden).toBe(false);
});

it('folds headings independently and preserves their controls after a file refresh', () => {
  const title = {
    kind: 'h2',
    className: 'el-h2',
    lineStart: 0,
    lineEnd: 0,
    level: 2,
    headingId: 'title',
    html: '<h2 id="title" data-heading="Title">Title</h2>',
  } as const;
  const body = { kind: 'p', className: 'el-p', lineStart: 1, lineEnd: 1, html: '<p>Body</p>' };
  vi.mocked(renderMarkdown).mockReturnValue(renderResult({ sections: [title, body] }));
  const { ctx, view } = viewHarness();
  const doc = documentPayload();
  ctx.events.emit('doc:loaded', { doc, viewState: null });
  view.getReadingRoot()!.querySelector<HTMLElement>('h2 > .heading-collapse-indicator')!.click();
  expect(view.getReadingRoot()?.querySelector('.el-p.fold-hidden')).toBeTruthy();
  ctx.events.emit('doc:changed', { doc: { ...doc, content: 'changed' } });
  expect(view.getReadingRoot()?.querySelector('.heading-collapse-indicator')?.getAttribute('aria-expanded')).toBe(
    'false',
  );
  view.getReadingRoot()!.querySelector<HTMLElement>('.heading-collapse-indicator')!.click();
  expect(view.getReadingRoot()?.querySelector('.el-p.fold-hidden')).toBeNull();
});

it('changes only the checkbox marker and uses the updated line for a second click before the watcher', async () => {
  mockHtml(TASK);
  const toggleTask = vi.fn<ItzliApi['toggleTask']>().mockResolvedValue({ ok: true, mtimeMs: 2 });
  const { ctx, view } = viewHarness({}, { toggleTask });
  const doc = documentPayload(SOURCE);
  ctx.events.emit('doc:loaded', { doc, viewState: null });
  const input = view.getReadingRoot()!.querySelector<HTMLInputElement>('input')!;
  input.click();
  expect(input.checked).toBe(false);
  expect(input.disabled).toBe(true);
  expect(input.parentElement?.dataset['task']).toBe('');
  expect(toggleTask).toHaveBeenCalledWith({
    path: doc.path,
    line: 2,
    expectedLine: '> 2. [?] task  ',
    newLine: '> 2. [ ] task  ',
  });

  await Promise.resolve();
  input.click();
  expect(toggleTask).toHaveBeenLastCalledWith({
    path: doc.path,
    line: 2,
    expectedLine: '> 2. [ ] task  ',
    newLine: '> 2. [x] task  ',
  });
  expect(input.checked).toBe(true);
  expect(changeTaskLine('\t+ [🟢] task')?.newLine).toBe('\t+ [ ] task');
  expect(changeTaskLine('text - [ ] non-task')).toBeNull();
});

it('rolls back a conflicting task update, reloads the document, and disables tasks via settings', async () => {
  mockHtml(TASK);
  const toggleTask = vi.fn<ItzliApi['toggleTask']>().mockResolvedValue({ ok: false, reason: 'conflict', message: '' });
  const reloadDocument = vi.fn<ItzliApi['reloadDocument']>().mockResolvedValue(undefined);
  const { ctx, view } = viewHarness({}, { toggleTask, reloadDocument });
  const notice = vi.fn();
  ctx.events.on('notice', notice);
  ctx.events.emit('doc:loaded', { doc: documentPayload(SOURCE), viewState: null });
  const input = view.getReadingRoot()!.querySelector<HTMLInputElement>('input')!;
  input.click();
  await Promise.resolve();
  await Promise.resolve();
  expect(input.checked).toBe(true);
  expect(input.parentElement?.dataset['task']).toBe('?');
  expect(reloadDocument).toHaveBeenCalledOnce();
  expect(notice).toHaveBeenCalledWith(expect.objectContaining({ kind: 'error' }));

  await ctx.settings.update({ allowTaskToggle: false });
  const disabled = view.getReadingRoot()!.querySelector<HTMLInputElement>('input')!;
  expect(disabled.disabled).toBe(true);
  disabled.click();
  expect(toggleTask).toHaveBeenCalledOnce();
});

it('sends allowed URLs through the bridge, keeps cross-file links disabled, and dispatches a tag query', () => {
  mockHtml(`<p><a class="external-link" href="https://example.com/">Site</a>
    <span class="internal-link is-disabled" data-href="Note">Note</span>
    <a class="tag" href="#a/b" data-tag="a/b">#a/b</a><a href="#missing">Missing</a>
    <a href="file:///tmp/x">File</a></p>`);
  const openExternal = vi.fn<ItzliApi['openExternal']>().mockResolvedValue(true);
  const { ctx, view } = viewHarness({}, { openExternal });
  const search = vi.fn();
  const notice = vi.fn();
  ctx.events.on('search:open', search);
  ctx.events.on('notice', notice);
  ctx.events.emit('doc:loaded', { doc: documentPayload(), viewState: null });

  const root = view.getReadingRoot()!;
  const external = root.querySelector<HTMLAnchorElement>('.external-link')!;
  const click = new MouseEvent('click', { bubbles: true, cancelable: true });
  expect(external.dispatchEvent(click)).toBe(false);
  expect(openExternal).toHaveBeenCalledWith('https://example.com/');
  const disabled = root.querySelector<HTMLElement>('span.is-disabled')!;
  expect(disabled.dataset['tooltip'] ?? disabled.title).toBe('Links between files are disabled');
  root.querySelector<HTMLElement>('.tag')!.click();
  expect(search).toHaveBeenCalledWith({ query: '#a/b' });
  root.querySelector<HTMLElement>('a[href="#missing"]')!.click();
  expect(notice).toHaveBeenCalledWith(expect.objectContaining({ kind: 'warning' }));
  root.querySelector<HTMLElement>('a[href^="file:"]')!.click();
  expect(openExternal).toHaveBeenCalledOnce();
});

it('handles frontmatter modes, markup and a persistent collapsed state', async () => {
  const frontmatter: Frontmatter = {
    raw: 'tags: [nested/tag]\nflag: true\nname: "[[Other|Alias]]"\n',
    lineStart: 0,
    lineEnd: 4,
    format: 'yaml',
    data: {},
    error: null,
    tags: ['nested/tag'],
    cssclasses: [],
    properties: [
      { key: 'tags', type: 'tags', value: ['nested/tag'] },
      { key: 'flag', type: 'checkbox', value: true },
      { key: 'name', type: 'text', value: '[[Other|Alias]]' },
      { key: 'empty', type: 'empty', value: null },
    ],
  };
  mockHtml('<p>body</p>', frontmatter);
  const { ctx, view } = viewHarness();
  const doc = documentPayload();
  ctx.events.emit('doc:loaded', { doc, viewState: null });
  const root = view.getReadingRoot()!;
  const checkbox = root.querySelector<HTMLInputElement>('.metadata-input-checkbox')!;
  expect(checkbox.checked).toBe(true);
  expect(checkbox.disabled).toBe(true);
  expect(root.querySelector('.multi-select-pill.is-tag .tag')?.textContent).toBe('#nested/tag');
  expect(root.querySelector('.metadata-property-value .internal-link.is-disabled')?.textContent).toBe('Alias');
  expect(root.querySelector('.metadata-property-value-text.is-empty')?.textContent).toBe('Empty');
  const control = root.querySelector<HTMLElement>('.metadata-properties-heading')!;
  control.click();
  await Promise.resolve();
  await Promise.resolve();
  expect(ctx.settings.get().propertiesCollapsed).toBe(true);
  expect(control.getAttribute('aria-expanded')).toBe('false');
  expect(view.getReadingRoot()).toBe(root);

  await ctx.settings.update({ propertiesInDocument: 'source' });
  expect(view.getReadingRoot()?.querySelector('.frontmatter-source code.language-yaml')?.textContent).toBe(
    frontmatter.raw,
  );
  await ctx.settings.update({ propertiesInDocument: 'hidden' });
  expect(view.getReadingRoot()?.querySelector('.metadata-container, .frontmatter-source')).toBeNull();

  mockHtml('<p>body</p>', { ...frontmatter, error: 'Bad YAML', raw: 'a: [', properties: [] });
  await ctx.settings.update({ propertiesInDocument: 'visible', propertiesCollapsed: false });
  expect(view.getReadingRoot()?.querySelector('.metadata-error')?.textContent).toBe('Invalid properties');
  expect(view.getReadingRoot()?.querySelector('.frontmatter-source code')?.textContent).toBe('a: [');
});

it('looks up missing media embeds once and shows placeholders for blocked, missing and unsupported media', async () => {
  mockHtml(`<img data-src="https://example.com/remote.png" alt="remote">
    <span class="internal-embed mod-unsupported" data-embed-src="Note"></span>
    <span class="internal-embed media-embed image-embed" data-embed-src="local.png">
      <img src="${assetUrl('/docs/local.png')}"></span>`);
  const findAsset = vi.fn<ItzliApi['findAsset']>().mockResolvedValue('/docs/sub/local.png');
  const { ctx, view } = viewHarness({ loadRemoteImages: false }, { findAsset });
  const doc = documentPayload();
  ctx.events.emit('doc:loaded', { doc, viewState: null });
  const root = view.getReadingRoot()!;
  expect(root.querySelector('.mod-unsupported')?.textContent).toBe('Unsupported embed: Note');
  expect(root.querySelector('.mod-empty')?.textContent).toMatch(/Remote image blocked.+remote\.png/);
  const img = root.querySelector<HTMLImageElement>('img')!;
  img.dispatchEvent(new Event('error'));
  await Promise.resolve();
  expect(findAsset).toHaveBeenCalledWith(doc.path, 'local.png');
  expect(img.getAttribute('src')).toBe(assetUrl('/docs/sub/local.png'));
  expect(img.loading).toBe('lazy');
  img.dispatchEvent(new Event('error'));
  expect(root.querySelector('[data-embed-src="local.png"].mod-empty')?.textContent).toBe(
    '“local.png” — file not found',
  );
  expect(findAsset).toHaveBeenCalledOnce();
});

it('formats known Prism grammars, preserves unknown code and copies the original code', async () => {
  mockHtml(`<pre><code class="language-ts">const x: number = 1;\u00a0</code></pre>
    <pre><code class="language-c++">int x = 1;</code></pre>
    <pre><code class="language-unknown">&lt;custom&gt;</code></pre>`);
  const clipboardWriteText = vi.fn<ItzliApi['clipboardWriteText']>().mockResolvedValue(undefined);
  const { ctx, view } = viewHarness({}, { clipboardWriteText });
  ctx.events.emit('doc:loaded', { doc: documentPayload(), viewState: null });
  const root = view.getReadingRoot()!;
  expect(root.querySelector('.language-ts .token.keyword')?.textContent).toBe('const');
  expect(root.querySelector('.language-unknown')?.innerHTML).toBe('&lt;custom&gt;');
  await vi.waitFor(() => {
    expect(root.querySelector('[class="language-c++"] .token.keyword')?.textContent).toBe('int');
  });
  vi.useFakeTimers();
  const button = root.querySelector<HTMLButtonElement>('.copy-code-button')!;
  button.click();
  expect(clipboardWriteText).toHaveBeenCalledWith('const x: number = 1;\u00a0');
  await Promise.resolve();
  expect(button.getAttribute('aria-label')).toBe('Copied');
  expect(button.classList.contains('is-copied')).toBe(true);
  vi.advanceTimersByTime(1500);
  expect(button.getAttribute('aria-label')).toBe('Copy');
  expect(button.classList.contains('is-copied')).toBe(false);
});
