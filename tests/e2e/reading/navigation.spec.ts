/** Reading view — navigation scenarios A-08, A-09, A-14, A-15, A-16 (SPEC §9.2). */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { join } from 'node:path';
import {
  longDocument,
  offsetFromViewTop,
  openDoc,
  openedUrls,
  READING_FIXTURES,
  readingScrollTop,
  readingView,
  scrollToTop,
  topSectionLine,
} from './util';

/** 0-based source line of the first CodeMirror line visible at the top of the source view. */
function sourceTopLine(page: Page, lines: string[]): Promise<number> {
  return page.locator('.markdown-source-view .cm-scroller').evaluate((scroller, all) => {
    const top = scroller.getBoundingClientRect().top;
    for (const line of scroller.querySelectorAll('.cm-line')) {
      if (line.getBoundingClientRect().bottom > top + 1) return all.indexOf(line.textContent ?? '');
    }
    return -1;
  }, lines);
}

test('A-08 Ctrl+E switches to source with the same top line and back', async () => {
  const doc = longDocument(200);
  const { app, page } = await openDoc('long.md', { content: doc.text });
  try {
    const leaf = page.locator('.workspace-leaf-content');
    await scrollToTop(readingView(page).locator('p', { hasText: /^Paragraph 120 / }));
    const readingLine = await topSectionLine(page);

    await page.keyboard.press('Control+e');
    await expect(leaf).toHaveAttribute('data-mode', 'source');
    await expect(page.locator('.markdown-source-view .cm-line').first()).toBeVisible();
    await expect.poll(() => sourceTopLine(page, doc.lines)).toBeGreaterThan(0);
    const sourceLine = await sourceTopLine(page, doc.lines);
    expect(Math.abs(sourceLine - readingLine)).toBeLessThanOrEqual(2);

    await page.keyboard.press('Control+e');
    await expect(leaf).toHaveAttribute('data-mode', 'preview');
    await expect.poll(async () => Math.abs((await topSectionLine(page)) - sourceLine)).toBeLessThanOrEqual(4);
  } finally {
    await app.close();
  }
});

test('A-08 / I-07 Ctrl+A and Ctrl+C copy the full document in source view', async () => {
  const { text } = longDocument(3_000);
  const { app, page } = await openDoc('copy.md', { content: text });
  try {
    await page.keyboard.press('Control+e');
    const line = page.locator('.markdown-source-view .cm-line').first();
    await line.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+c');
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(text);
  } finally {
    await app.close();
  }
});

test('A-09 clicking a heading in the outline scrolls and flashes the target', async () => {
  const { app, page } = await openDoc('long.md', { content: longDocument(200).text });
  try {
    await page.locator('.outline .tree-item-self', { hasText: /^Section 15$/ }).click();
    const heading = readingView(page).locator('h2', { hasText: /^Section 15$/ });
    await expect(heading).toHaveClass(/\bis-flashing\b/);
    await expect.poll(() => offsetFromViewTop(heading)).toBeLessThan(80);
    expect(await offsetFromViewTop(heading)).toBeGreaterThanOrEqual(-5);
    await expect(heading).not.toHaveClass(/\bis-flashing\b/);
  } finally {
    await app.close();
  }
});

test('A-14 external link opens through openExternal without navigating the window', async () => {
  const { app, page } = await openDoc('links.md', { fixture: join(READING_FIXTURES, 'links.md') });
  try {
    const url = page.url();
    await readingView(page).locator('a.external-link', { hasText: 'example' }).click();
    await expect.poll(() => openedUrls(app)).toEqual(['https://example.com/page']);
    expect(page.url()).toBe(url);
  } finally {
    await app.close();
  }
});

test('A-15 links to other notes do nothing and explain why', async () => {
  const { app, page } = await openDoc('links.md', { fixture: join(READING_FIXTURES, 'links.md') });
  try {
    const url = page.url();
    for (const name of ['Other note', 'local file']) {
      const link = readingView(page).locator('.internal-link.is-disabled', { hasText: name });
      await page.mouse.move(0, 0);
      await link.hover();
      await expect(page.locator('.tooltip')).toHaveText(/disabled|wyłączone/i);
      await link.click();
    }
    expect(page.url()).toBe(url);
    expect(await openedUrls(app)).toEqual([]);
    expect(await readingScrollTop(page)).toBe(0);
  } finally {
    await app.close();
  }
});

test('A-16 heading anchors (%20, <…>, slug) and [[#^block]] scroll to their target', async () => {
  const { app, page } = await openDoc('links.md', { fixture: join(READING_FIXTURES, 'links.md') });
  try {
    const view = readingView(page);
    const heading = view.locator('h2', { hasText: 'Heading with spaces' });
    for (const text of ['encoded', 'angle', 'slug']) {
      await view.evaluate((el) => el.scrollTo({ top: 0 }));
      await view.locator('a.internal-link', { hasText: text }).click();
      await expect.poll(async () => Math.abs(await offsetFromViewTop(heading)), { message: text }).toBeLessThan(80);
    }

    await view.evaluate((el) => el.scrollTo({ top: 0 }));
    await view.locator('a.internal-link[data-href="#^target-block"]').click();
    const block = view.locator('[data-block-id="target-block"]');
    await expect(block).toContainText('A block that can be linked.');
    await expect(block).not.toContainText('^target-block');
    await expect.poll(async () => Math.abs(await offsetFromViewTop(block))).toBeLessThan(80);
    expect(await readingScrollTop(page)).toBeGreaterThan(500);
  } finally {
    await app.close();
  }
});
