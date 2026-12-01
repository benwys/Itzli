// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../../src/shared/settings';
import { documentPayload, viewHarness } from './harness';

const mermaid = vi.hoisted(() => ({
  initialize: vi.fn(),
  render: vi.fn(async (_id: string, source: string) => {
    if (source.startsWith('invalid')) throw new Error('Bad diagram');
    return {
      svg: '<svg xmlns="http://www.w3.org/2000/svg"><text>Graph</text><a href="https://example.com"><text>Label</text></a></svg>',
    };
  }),
  mermaidAPI: { getSiteConfig: () => ({ secure: ['securityLevel'] }) },
}));

vi.mock('mermaid', () => ({ default: mermaid }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
  document.body.className = '';
});

it('typesets intersecting formulas and forces offscreen formulas before printing, isolating TeX errors', async () => {
  let intersect: ((entries: { isIntersecting: boolean; target: Element }[]) => void) | undefined;
  class Observer {
    constructor(callback: typeof intersect) {
      intersect = callback;
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('IntersectionObserver', Observer);
  const { ctx, view } = viewHarness();
  const doc = documentPayload(String.raw`First $x^2$.

$$
\cancel{\frac{a}{b}}
$$

Error $\undefinedMacro{x}$.`);
  ctx.events.emit('doc:loaded', { doc, viewState: null });
  const root = view.getReadingRoot()!;
  const formulas = root.querySelectorAll('.math');
  expect(formulas).toHaveLength(3);
  expect(root.querySelector('.math svg')).toBeNull();

  intersect?.([{ isIntersecting: true, target: formulas[0] }]);
  await vi.waitFor(() => expect(formulas[0].querySelector('svg path')).toBeTruthy());
  expect(formulas[1].querySelector('svg')).toBeNull();
  try {
    await view.prepareForPrint(DEFAULT_SETTINGS.pdf);
    expect(formulas[1].querySelector('mjx-container[display="true"] svg')).toBeTruthy();
    expect(formulas[2].classList.contains('math-error')).toBe(true);
    expect(formulas[2].textContent).toContain(String.raw`\undefinedMacro{x}`);
    expect(formulas[2].textContent).toContain(' Invalid TeX. Undefined control sequence');
  } finally {
    view.restoreAfterPrint();
  }
});

it('renders diagrams under the current theme and keeps malformed diagrams local', async () => {
  document.body.classList.add('theme-dark');
  const { ctx, view } = viewHarness();
  const doc = documentPayload('## Graphs\n\n```mermaid\ngraph LR\nA-->B\n```\n\n```mermaid\ninvalid\n```');
  ctx.events.emit('doc:loaded', { doc, viewState: null });
  const root = view.getReadingRoot()!;
  await vi.waitFor(() => expect(root.querySelector('.mermaid-error')?.textContent).toContain('Bad diagram'));
  expect(mermaid.initialize).toHaveBeenLastCalledWith(
    expect.objectContaining({
      theme: 'dark',
      securityLevel: 'strict',
      startOnLoad: false,
    }),
  );
  expect(root.querySelector('.mermaid svg text')?.textContent).toBe('Graph');
  expect(root.querySelector('.mermaid svg a')).toBeNull();

  try {
    await view.prepareForPrint(DEFAULT_SETTINGS.pdf);
    expect(mermaid.initialize).toHaveBeenLastCalledWith(expect.objectContaining({ theme: 'default' }));
  } finally {
    view.restoreAfterPrint();
  }
  await vi.waitFor(() =>
    expect(mermaid.initialize).toHaveBeenLastCalledWith(expect.objectContaining({ theme: 'dark' })),
  );
  await vi.waitFor(() => expect(mermaid.render.mock.calls.length).toBeGreaterThanOrEqual(6));
  ctx.events.emit('doc:changed', { doc: { ...doc, content: 'No diagrams' } });
});

it('prepares PDF from source mode and restores view, folds, and the focus', async () => {
  document.body.classList.add('theme-dark');
  const { ctx, view, saveViewState } = viewHarness({ showInlineTitle: false, propertiesCollapsed: true });
  const sourceLine = vi.fn();
  const sourceContent = document.createElement('div');
  sourceContent.tabIndex = 0;
  sourceContent.className = 'cm-content';
  view.registerSourceView({
    mount: (container) => container.append(sourceContent),
    destroy: () => sourceContent.remove(),
    setContent: vi.fn(),
    getTopLine: () => 6,
    scrollToLine: sourceLine,
    getScrollContainer: () => ctx.layout.sourceContainer,
    getEditorView: () => null,
  });
  const doc = documentPayload('---\nname: example\n---\n\n# Heading\n\n> [!note]- Callout\n> Hidden.');
  ctx.events.emit('doc:loaded', { doc, viewState: null });
  view.foldAll();
  view.setMode('source');
  expect(document.activeElement).toBe(sourceContent);
  saveViewState.mockClear();
  const root = view.getReadingRoot()!;
  try {
    await view.prepareForPrint(DEFAULT_SETTINGS.pdf);
    expect(view.getMode()).toBe('source');
    expect(ctx.layout.leafContent.dataset['mode']).toBe('preview');
    expect(document.body.classList.contains('is-printing')).toBe(true);
    expect(document.body.classList.contains('theme-light')).toBe(true);
    expect(root.querySelector('.inline-title')?.textContent).toBe('note');
    expect(root.querySelectorAll('.is-collapsed, .fold-hidden')).toHaveLength(0);

    ctx.events.emit('doc:changed', { doc: { ...doc, content: doc.content.replace('Hidden.', 'Updated.') } });
    expect(view.getReadingRoot()).toBe(root);
    window.dispatchEvent(new Event('beforeunload'));
    expect(saveViewState).toHaveBeenCalledWith(doc.path, expect.objectContaining({ mode: 'source', scrollLine: 6 }));
  } finally {
    view.restoreAfterPrint();
  }
  expect(ctx.layout.leafContent.dataset['mode']).toBe('source');
  expect(document.body.classList.contains('theme-dark')).toBe(true);
  expect(document.body.classList.contains('is-printing')).toBe(false);
  expect(view.getReadingRoot()?.querySelector('.inline-title')).toBeNull();
  expect(view.getReadingRoot()?.querySelector('.metadata-container.is-collapsed')).toBeTruthy();
  expect(view.getReadingRoot()?.querySelector('.callout.is-collapsed .callout-content')?.textContent).toContain(
    'Updated.',
  );
  expect(view.getReadingRoot()?.querySelector('.el-div.fold-hidden')).toBeTruthy();
  expect(document.activeElement).toBe(sourceContent);
  expect(sourceLine).toHaveBeenLastCalledWith(6);
});

it('shows footnotes after the hover delay, closes on Escape from the outline, and flashes the definition', () => {
  vi.useFakeTimers();
  const { ctx, view } = viewHarness();
  const doc = documentPayload('Read this[^one].\n\n[^one]: A **formatted** footnote.');
  ctx.events.emit('doc:loaded', { doc, viewState: null });
  const root = view.getReadingRoot()!;
  const link = root.querySelector<HTMLAnchorElement>('.footnote-ref a')!;
  const definition = root.querySelector('#fn-1')!;
  const outline = ctx.layout.rightSidebar;
  outline.tabIndex = 0;
  outline.focus();
  Object.defineProperty(definition, 'scrollIntoView', { value: vi.fn() });
  link.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  vi.advanceTimersByTime(299);
  expect(document.querySelector('.footnote-popover')).toBeNull();
  vi.advanceTimersByTime(1);
  expect(document.querySelector('.footnote-popover strong')?.textContent).toBe('formatted');
  expect(link.getAttribute('aria-describedby')).toBe('itzli-footnote-popover');

  outline.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(document.querySelector('.footnote-popover')).toBeNull();
  expect(link.hasAttribute('aria-describedby')).toBe(false);
  link.click();
  expect(definition.scrollIntoView).toHaveBeenCalledOnce();
  expect(definition.classList.contains('is-flashing')).toBe(true);
  vi.advanceTimersByTime(1000);
  expect(definition.classList.contains('is-flashing')).toBe(false);
});

it('typesets formulas inside the footnote popover', async () => {
  vi.useFakeTimers();
  const { ctx, view } = viewHarness();
  ctx.events.emit('doc:loaded', {
    doc: documentPayload('Read this[^one].\n\n[^one]: Formula $x^2$.'),
    viewState: null,
  });
  const link = view.getReadingRoot()!.querySelector<HTMLAnchorElement>('.footnote-ref a')!;
  try {
    link.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
    await vi.waitFor(() => expect(document.querySelector('.footnote-popover .math svg')).toBeTruthy());
  } finally {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
  }
});

it('waits for lazy images to load and decode before print, with a bounded wait', async () => {
  vi.useFakeTimers();
  const { ctx, view } = viewHarness();
  ctx.events.emit('doc:loaded', {
    doc: documentPayload('![Local image](image.png)'),
    viewState: null,
  });
  const image = view.getReadingRoot()!.querySelector('img')!;
  const decoding = Promise.withResolvers<void>();
  const decode = vi.fn(() => decoding.promise);
  let loaded = false;
  Object.defineProperties(image, {
    complete: { get: () => loaded },
    naturalWidth: { get: () => (loaded ? 16 : 0) },
    decode: { value: decode },
  });
  const prepared = vi.fn();
  try {
    const pending = view.prepareForPrint(DEFAULT_SETTINGS.pdf).then(prepared);
    expect(image.loading).toBe('eager');
    await vi.advanceTimersByTimeAsync(1);
    expect(prepared).not.toHaveBeenCalled();
    loaded = true;
    image.dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(1);
    expect(decode).toHaveBeenCalledOnce();
    expect(prepared).not.toHaveBeenCalled();
    decoding.resolve();
    await pending;
    expect(prepared).toHaveBeenCalledOnce();
  } finally {
    view.restoreAfterPrint();
  }
  expect(image.loading).toBe('lazy');

  loaded = false;
  try {
    const pending = view.prepareForPrint(DEFAULT_SETTINGS.pdf).then(prepared);
    await vi.advanceTimersByTimeAsync(4000);
    await pending;
    expect(prepared).toHaveBeenCalledTimes(2);
  } finally {
    view.restoreAfterPrint();
  }
});

it('focuses newly opened content, scrolls by key, and selects only document content', () => {
  const { ctx, view } = viewHarness();
  const selection = vi.fn();
  ctx.events.on('selection:changed', selection);
  ctx.events.emit('doc:loaded', { doc: documentPayload('Plain document content'), viewState: null });
  const root = view.getReadingRoot()!;
  expect(document.activeElement).toBe(root);
  Object.defineProperty(root, 'clientHeight', { value: 100 });
  Object.defineProperty(root, 'scrollHeight', { value: 500 });
  const press = (key: string, modifiers: KeyboardEventInit = {}): boolean =>
    root.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers }));
  expect(press(' ')).toBe(false);
  expect(root.scrollTop).toBe(90);
  press(' ', { shiftKey: true });
  expect(root.scrollTop).toBe(0);
  press('End', { ctrlKey: true });
  expect(root.scrollTop).toBe(500);
  expect(press('a', { ctrlKey: true })).toBe(false);
  document.dispatchEvent(new Event('selectionchange'));
  expect(selection).toHaveBeenCalledWith({ text: expect.stringContaining('Plain document content') });
  expect(document.getSelection()?.getRangeAt(0).commonAncestorContainer).toBe(
    root.querySelector('.markdown-preview-sizer'),
  );
  view.setMode('source');
  expect(selection).toHaveBeenLastCalledWith({ text: '' });
  ctx.events.emit('selection:changed', { text: 'Complete CodeMirror selection' });
  document.dispatchEvent(new Event('selectionchange'));
  expect(selection).toHaveBeenLastCalledWith({ text: 'Complete CodeMirror selection' });
});

it('clamps Ctrl-wheel font changes and accumulates scroll events during a settings write', async () => {
  const { ctx } = viewHarness({ fontSize: 27 });
  ctx.events.emit('doc:loaded', { doc: documentPayload('Content'), viewState: null });
  const wheel = (deltaY: number, ctrlKey = true): boolean =>
    ctx.layout.content.dispatchEvent(new WheelEvent('wheel', { deltaY, ctrlKey, cancelable: true }));
  for (let i = 0; i < 5; i++) expect(wheel(-1)).toBe(false);
  await vi.waitFor(() => expect(ctx.settings.get().fontSize).toBe(30));
  expect(wheel(-1, false)).toBe(true);
  expect(wheel(1)).toBe(false);
  await vi.waitFor(() => expect(ctx.settings.get().fontSize).toBe(29));
});

it('translates blocked remote images from the real parser markup', () => {
  const { ctx, view } = viewHarness({ loadRemoteImages: false });
  const doc = documentPayload('![image](https://example.com/a.png)');
  ctx.events.emit('doc:loaded', { doc, viewState: null });
  expect(view.getReadingRoot()?.querySelector('.image-embed.is-remote-blocked.mod-empty')?.textContent).toBe(
    'Remote image blocked: https://example.com/a.png',
  );
});
