import { expect, test } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { E2E_FIXTURES, extractPdfText, makeTempDir, rmTempDir, stubSaveDialog, waitForReadingView } from './e2e-utils';
import { FIXTURES, launchApp, sizeWindows } from './helpers';

interface BrowserEvalGlobal {
  CSS: { highlights: { size: number } };
  itzli: { window: { getZoomLevel(): number } };
  document: { body: unknown; querySelector(selector: string): unknown };
  getComputedStyle(el: unknown): { getPropertyValue(prop: string): string; borderTopColor: string };
}

test('A-07: Ctrl+F finds "lorem", steps matches, unfolds hidden sections, and clears on Esc', async () => {
  const { app, page, userData } = await launchApp([join(E2E_FIXTURES, 'long-doc.md')]);
  try {
    await waitForReadingView(page);

    // Fold the heading that contains the 2nd & 3rd "lorem" matches.
    const foldableHeading = page.locator('.el-h2', { hasText: 'Foldable Section' });
    const foldedParagraph = page.locator('.el-p', { hasText: 'Second lorem occurrence' });
    await foldableHeading.locator('.heading-collapse-indicator').click();
    await expect(foldedParagraph).toBeHidden();

    // Open search with Ctrl+F and type "lorem".
    await page.keyboard.press('Control+f');
    const searchInput = page.locator('.document-search-input');
    const countEl = page.locator('.document-search-count');
    await expect(searchInput).toBeVisible();
    await expect(searchInput).toBeFocused();

    await searchInput.fill('lorem');
    await expect(countEl).toHaveText('1 / 5');

    // Step to match #2 inside the folded section -> must automatically unfold it.
    await page.keyboard.press('Enter');
    await expect(countEl).toHaveText('2 / 5');
    await expect(foldedParagraph).toBeVisible();

    // Highlights exist via CSS Custom Highlight API.
    const highlightCount = await page.evaluate(() => (globalThis as unknown as BrowserEvalGlobal).CSS.highlights.size);
    expect(highlightCount).toBeGreaterThan(0);

    // Case-sensitive toggle ("Aa") narrows uppercase query to "No matches" / "Brak wyników".
    await page.locator('.document-search-button.mod-case-sensitive').click();
    await searchInput.fill('LOREM');
    await expect(countEl).toHaveClass(/mod-no-matches/);

    // Esc closes bar and clears all highlights.
    await page.keyboard.press('Escape');
    await expect(page.locator('.document-search-container')).toBeHidden();
    const afterEsc = await page.evaluate(() => (globalThis as unknown as BrowserEvalGlobal).CSS.highlights.size);
    expect(afterEsc).toBe(0);
  } finally {
    await app.close();
    rmTempDir(userData);
  }
});

test('A-11: dark theme setting applies to all open windows and persists after restart', async () => {
  const showcasePath = join(FIXTURES, 'showcase.md');
  const otherPath = join(E2E_FIXTURES, 'other.md');
  const userData = makeTempDir('itzli-a11-');

  const first = await launchApp([showcasePath, otherPath], { userData });
  try {
    await expect.poll(() => first.app.windows().length).toBe(2);
    await sizeWindows(first.app);
    const [win1, win2] = first.app.windows();
    await waitForReadingView(win1);
    await waitForReadingView(win2);

    // Open Settings -> Appearance -> Theme: Dark.
    await win1.keyboard.press('Control+,');
    await expect(win1.locator('.modal.mod-settings')).toBeVisible();
    await win1.locator('.vertical-tab-nav-item[data-tab="appearance"]').click();
    await win1.locator('[data-setting-key="theme"] select').selectOption('dark');

    await expect(win1.locator('body')).toHaveClass(/theme-dark/);
    await expect(win2.locator('body')).toHaveClass(/theme-dark/);
  } finally {
    await first.app.close();
  }

  // Relaunch with the same userData and verify theme persists.
  const second = await launchApp([showcasePath], { userData });
  try {
    await waitForReadingView(second.page);
    await expect(second.page.locator('body')).toHaveClass(/theme-dark/);
  } finally {
    await second.app.close();
    rmTempDir(userData);
  }
});

test('A-12: exporting to PDF (A4) writes a valid >10 KB PDF containing document heading text', async () => {
  const outDir = makeTempDir('itzli-a12-pdf-');
  const pdfPath = join(outDir, 'showcase.pdf');
  const { app, page, userData } = await launchApp([join(FIXTURES, 'showcase.md')], {
    env: { LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' },
  });
  try {
    await waitForReadingView(page);
    await stubSaveDialog(app, pdfPath);

    // Open Export to PDF modal via command palette.
    await page.keyboard.press('Control+p');
    await page.locator('.prompt-input').fill('Export to PDF');
    await page.keyboard.press('Enter');

    const modal = page.locator('.modal.mod-pdf-export');
    await expect(modal).toBeVisible();
    await expect(modal.locator('[data-setting-key="pdf.pageSize"] select')).toHaveValue('A4');

    await modal.locator('.pdf-export-button').click();

    // Success notice with "Show in folder" action appears and file is written.
    await expect(page.locator('.notice.mod-success')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.notice.mod-success .notice-action')).toBeVisible();
    expect(existsSync(pdfPath)).toBe(true);

    const raw = readFileSync(pdfPath);
    expect(raw.subarray(0, 4).toString('ascii')).toBe('%PDF');
    expect(raw.length).toBeGreaterThan(10_000);

    const extracted = extractPdfText(pdfPath);
    expect(extracted).toContain('Heading 1');
    expect(extracted).toContain('Inline formatting');
    expect(extracted).toContain('Callouts');
  } finally {
    await app.close();
    rmTempDir(userData);
    rmTempDir(outDir);
  }
});

test('A-13: Ctrl+P runs "Przełącz widok" and places it first on next palette open', async () => {
  const { app, page, userData } = await launchApp([join(FIXTURES, 'showcase.md')], {
    env: { LANG: 'pl_PL.UTF-8', LC_ALL: 'pl_PL.UTF-8' },
  });
  try {
    await waitForReadingView(page);

    // Ensure Polish language is active regardless of host Electron locale.
    await page.keyboard.press('Control+,');
    await page.locator('[data-setting-key="language"] select').selectOption('pl');
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal.mod-settings')).toHaveCount(0);

    await page.keyboard.press('Control+p');
    const promptInput = page.locator('.prompt-input');
    await expect(promptInput).toBeVisible();
    await promptInput.fill('Przełącz widok');

    const firstResult = page.locator('.prompt-results .suggestion-item').first();
    await expect(firstResult).toContainText('Przełącz widok');
    await page.keyboard.press('Enter');

    await expect(page.locator('.workspace-leaf-content')).toHaveAttribute('data-mode', 'source');

    // Reopen palette with empty query: recently used command must be at the top.
    await page.keyboard.press('Control+p');
    await expect(page.locator('.prompt-results .suggestion-item').first()).toContainText(
      'Przełącz widok czytania / źródła',
    );
  } finally {
    await app.close();
    rmTempDir(userData);
  }
});

test('A-17: Ctrl+wheel changes font size and Ctrl+=/Ctrl+0 zoom and reset', async () => {
  const { app, page, userData } = await launchApp([join(FIXTURES, 'showcase.md')]);
  try {
    await waitForReadingView(page);

    const getZoom = (): Promise<number> =>
      page.evaluate(() => (globalThis as unknown as BrowserEvalGlobal).itzli.window.getZoomLevel());
    const getFontSize = (): Promise<string> =>
      page.evaluate(() => {
        const g = globalThis as unknown as BrowserEvalGlobal;
        return g.getComputedStyle(g.document.body).getPropertyValue('--font-text-size').trim();
      });

    expect(await getZoom()).toBe(0);
    await page.keyboard.press('Control+=');
    await expect.poll(getZoom).toBe(0.5);

    await page.keyboard.press('Control+-');
    await expect.poll(getZoom).toBe(0);

    await page.keyboard.press('Control+=');
    await expect.poll(getZoom).toBe(0.5);

    await page.keyboard.press('Control+0');
    await expect.poll(getZoom).toBe(0);

    // Ctrl+wheel up increases font size from 16px -> 17px.
    expect(await getFontSize()).toBe('16px');
    await page.locator('.markdown-preview-view').dispatchEvent('wheel', {
      ctrlKey: true,
      deltaY: -120,
      bubbles: true,
      cancelable: true,
    });
    await expect.poll(getFontSize).toBe('17px');
  } finally {
    await app.close();
    rmTempDir(userData);
  }
});

test('A-19: enabling a CSS snippet applies styles immediately and disabling reverts them', async () => {
  const userData = makeTempDir('itzli-a19-');
  const snippetsDir = join(userData, 'snippets');
  mkdirSync(snippetsDir, { recursive: true });
  writeFileSync(
    join(snippetsDir, 'e2e-border.css'),
    '.markdown-preview-view { border-top: 7px solid rgb(12, 34, 56) !important; }\n',
    'utf8',
  );

  const { app, page } = await launchApp([join(FIXTURES, 'showcase.md')], { userData });
  try {
    await waitForReadingView(page);
    const getBorderColor = (): Promise<string> =>
      page.evaluate(() => {
        const g = globalThis as unknown as BrowserEvalGlobal;
        return g.getComputedStyle(g.document.querySelector('.markdown-preview-view')!).borderTopColor;
      });

    const initialColor = await getBorderColor();
    expect(initialColor).not.toBe('rgb(12, 34, 56)');

    await page.keyboard.press('Control+,');
    await page.locator('.vertical-tab-nav-item[data-tab="appearance"]').click();
    const snippetToggle = page.locator('[data-snippet-name="e2e-border.css"] .checkbox-container');
    await expect(snippetToggle).toBeVisible();

    // Enable snippet -> style applies immediately.
    await snippetToggle.click();
    await expect.poll(getBorderColor).toBe('rgb(12, 34, 56)');

    // Disable snippet -> style reverts immediately.
    await snippetToggle.click();
    await expect.poll(getBorderColor).not.toBe('rgb(12, 34, 56)');
  } finally {
    await app.close();
    rmTempDir(userData);
  }
});

test('A-20: switching language between en and pl updates UI texts immediately', async () => {
  const { app, page, userData } = await launchApp([join(FIXTURES, 'showcase.md')], {
    env: { LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' },
  });
  try {
    await waitForReadingView(page);

    await page.keyboard.press('Control+,');
    const langSelect = page.locator('[data-setting-key="language"] select');
    const generalTab = page.locator('.vertical-tab-nav-item[data-tab="general"]');
    const outlineTitle = page.locator('.outline-title');

    await langSelect.selectOption('en');
    await expect(generalTab).toHaveText('General');
    await expect(outlineTitle).toHaveText('Outline');

    await langSelect.selectOption('pl');
    await expect(generalTab).toHaveText('Ogólne');
    await expect(outlineTitle).toHaveText('Konspekt');

    await langSelect.selectOption('en');
    await expect(generalTab).toHaveText('General');
    await expect(outlineTitle).toHaveText('Outline');
  } finally {
    await app.close();
    rmTempDir(userData);
  }
});
