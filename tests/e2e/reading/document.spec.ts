/** Reading view — document lifecycle scenarios A-01, A-04, A-05, A-06 (SPEC §9.2). */
import { expect, test } from '@playwright/test';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FIXTURES } from '../helpers';
import { longDocument, openDoc, readingView, scrollToTop, topSectionLine } from './util';

test('A-01 showcase.md renders title, properties and every §5.2 element', async () => {
  const { app, page } = await openDoc('showcase.md', { fixture: join(FIXTURES, 'showcase.md'), withAssets: true });
  try {
    await expect(page).toHaveTitle('showcase — Itzli');
    const view = readingView(page);
    await expect(view.locator('.inline-title')).toHaveText('showcase');
    await expect(view).toHaveClass(/\bshowcase-doc\b/); // cssclasses (§5.2.21)
    await expect(view.locator('.metadata-container .metadata-property')).toHaveCount(10);

    for (const level of [1, 2, 3, 4, 5, 6]) await expect(view.locator(`.el-h${level} h${level}`).first()).toBeVisible();
    await expect(view.getByRole('heading', { name: 'Setext heading' })).toBeVisible();
    await expect(view.locator('p[dir="auto"]').first().locator('br')).toHaveCount(3);
    const formatting = view.locator('p', { hasText: 'inline code' }).first();
    await expect(formatting.locator('strong').first()).toHaveText('Bold');
    await expect(formatting.locator('em').first()).toHaveText('italic');
    await expect(formatting.locator('code').first()).toHaveText('inline code');
    await expect(view.locator('mark.highlight-red')).toHaveText('red highlight');
    await expect(view.locator('del').first()).toHaveText('strikethrough');
    await expect(view.locator('p', { hasText: /^Escaped:/ })).toContainText(
      '*not italic*, #not-a-tag, ==not highlight==',
    );
    await expect(view.locator('a.tag[data-tag="nested/tag"]').first()).toBeVisible();
    await expect(view.locator('a.tag[data-tag="1984"]')).toHaveCount(0);
    await expect(view.locator('ul.has-list-bullet .list-bullet').first()).toBeAttached();
    await expect(view.locator('ol[start="3"]')).toBeAttached();
    await expect(view.locator('blockquote blockquote')).toContainText('Nested quote.');
    await expect(view.locator('.el-hr hr')).toHaveCount(3);
    await expect(view.locator('input.task-list-item-checkbox')).toHaveCount(7);
    await expect(view.locator('.callout')).toHaveCount(18); // 17 top-level + 1 nested
    await expect(view.locator('.callout[data-callout="faq"]')).toHaveClass(/is-collapsed/);
    await expect(view.locator('pre.language-ts code')).toContainText('greet');
    await expect(view.locator('table th')).toHaveCount(3);
    await expect(view.locator('a.external-link[href="https://help.obsidian.md"]').first()).toBeVisible();
    await expect(view.locator('.internal-link.is-disabled[data-href="Other note"]').first()).toBeVisible();
    await expect(view.locator('.footnotes li.footnote-item')).toHaveCount(3);
    await expect(view.locator('.math').first()).toBeAttached();
    await expect(view.locator('.block-language-mermaid, .mermaid').first()).toBeAttached();
    await expect(view.locator('.media-embed[data-embed-src="clip.mp4"]')).toBeAttached();
    await expect(view.locator('.media-embed[data-embed-src="song.mp3"]')).toBeAttached();
    await expect(view.locator('.internal-embed.mod-unsupported').first()).not.toBeEmpty();
    await expect(view.locator('details summary')).toHaveText('Click to expand');
    await expect(view.locator('details')).toContainText('**markdown**');
    await expect(view.locator('[data-block-id="para-id"]')).toHaveText('A paragraph with a block id.');
    await expect(view).not.toContainText('must not render'); // %% block comment
    await expect(page.locator('script', { hasText: 'must be removed' })).toHaveCount(0);

    // local image through itzli-asset:// actually decodes
    const image = view.locator('img[data-src="assets/sample.png"]').first();
    await expect(image).toHaveAttribute('src', /^itzli-asset:\/\/local\//);
    const resized = view.getByRole('img', { name: 'Both', exact: true });
    await expect(resized).toHaveAttribute('width', '80');
    await expect(resized).toHaveAttribute('height', '30');
    // Images use loading="lazy" and sit far below the fold; Chromium's lazy-load distance depends on the
    // (network-dependent) effective connection type, so bring the image into view before checking decode.
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(() => image.evaluate((img) => (img as unknown as { naturalWidth: number }).naturalWidth))
      .toBeGreaterThan(0);
  } finally {
    await app.close();
  }
});

test('A-01 MathJax and Mermaid render SVGs', async () => {
  const { app, page } = await openDoc('showcase.md', { fixture: join(FIXTURES, 'showcase.md') });
  try {
    const view = readingView(page);
    await view.locator('.math').first().scrollIntoViewIfNeeded();
    await expect(view.locator('.math').first().locator('mjx-container svg')).toBeVisible();
    const diagram = view.locator('.block-language-mermaid').first();
    await diagram.scrollIntoViewIfNeeded();
    await expect(diagram.locator('.mermaid svg')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('A-04 checkbox click patches only the marker, keeping CRLF and BOM byte for byte', async () => {
  const bom = Buffer.from([0xef, 0xbb, 0xbf]);
  const original = Buffer.concat([
    bom,
    Buffer.from('# Tasks\r\n\r\n- [ ] a\r\n- [x] b\r\n> - [?] c\r\n\r\nEnd ünïcødé\r\n'),
  ]);
  const { app, page, file } = await openDoc('tasks.md', { content: original });
  try {
    const boxes = readingView(page).locator('input.task-list-item-checkbox');
    await expect(boxes).toHaveCount(3);
    await boxes.nth(0).click();
    await expect(boxes.nth(0)).toBeChecked();
    await expect.poll(() => readFileSync(file).toString('latin1')).toContain('- [x] a');
    await boxes.nth(2).click(); // custom status `?` counts as done → toggles back to `[ ]`
    const expected = Buffer.concat([
      bom,
      Buffer.from('# Tasks\r\n\r\n- [x] a\r\n- [x] b\r\n> - [ ] c\r\n\r\nEnd ünïcødé\r\n'),
    ]);
    await expect.poll(() => readFileSync(file).equals(expected)).toBe(true);
  } finally {
    await app.close();
  }
});

test('A-05 external modification re-renders and keeps the scroll position', async () => {
  const doc = longDocument(200);
  const { app, page, file } = await openDoc('long.md', { content: doc.text });
  try {
    const view = readingView(page);
    await scrollToTop(view.locator('p', { hasText: /^Paragraph 120 / }));
    const before = await topSectionLine(page);
    expect(before).toBeGreaterThan(100);

    // same line count, change above and below the viewport
    const changed = doc.text
      .replace('Paragraph 3 lorem', 'Paragraph 3 EDITED')
      .replace('Paragraph 190 lorem', 'Paragraph 190 EDITED');
    await page.exposeFunction('writeEditedDocument', () => writeFileSync(file, changed));
    const elapsed = await view.evaluate((preview) => {
      const win = preview.ownerDocument.defaultView!;
      const container = preview.parentElement!;
      return new Promise<number>((resolve, reject) => {
        const start = win.performance.now();
        const timer = win.setTimeout(() => {
          observer.disconnect();
          reject(new Error('Edited paragraph did not render'));
        }, 2000);
        const observer = new win.MutationObserver(() => {
          if (!container.textContent?.includes('Paragraph 190 EDITED')) return;
          observer.disconnect();
          win.clearTimeout(timer);
          resolve(win.performance.now() - start);
        });
        observer.observe(container, { childList: true, subtree: true });
        const write = (globalThis as unknown as { writeEditedDocument: () => Promise<void> }).writeEditedDocument;
        void write().catch((error: unknown) => {
          observer.disconnect();
          win.clearTimeout(timer);
          reject(error);
        });
      });
    });
    expect(elapsed).toBeLessThanOrEqual(300);

    const after = await topSectionLine(page);
    // ±1 section: sections are 2 lines apart (paragraph + blank line), headings add 2 more
    expect(Math.abs(after - before)).toBeLessThanOrEqual(4);
  } finally {
    await app.close();
  }
});

test('A-06 deleted file shows a warning banner, recreating it reloads automatically', async () => {
  const { app, page, file } = await openDoc('vanishing.md', { content: '# Before\n\nOriginal body.' });
  try {
    const banner = page.locator('.file-banner');
    rmSync(file);
    await expect(banner).toBeVisible({ timeout: 5000 });
    await expect(readingView(page)).toContainText('Original body.'); // content stays (F-07)
    await expect(banner.locator('button[data-action="open-other"]')).toBeVisible();
    await expect(banner.locator('button[data-action="close-window"]')).toBeVisible();

    writeFileSync(file, '# After\n\nRestored body.');
    await expect(banner).toBeHidden({ timeout: 5000 });
    await expect(readingView(page).locator('h1').first()).toHaveText('After');
  } finally {
    await app.close();
  }
});
