import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { E2E_FIXTURES, makeTempDir, rmTempDir, spawnSecondaryInstance, waitForReadingView } from './e2e-utils';
import { FIXTURES, launchApp, sizeWindows } from './helpers';

test('A-02: second CLI invocation opens a window in the same process and re-opening focuses existing window', async () => {
  const showcasePath = join(FIXTURES, 'showcase.md');
  const otherPath = join(E2E_FIXTURES, 'other.md');
  const { app, page, userData } = await launchApp([showcasePath]);
  try {
    await waitForReadingView(page);
    expect(app.windows().length).toBe(1);

    // Second instance with another file opens a 2nd window inside the primary process.
    const nextWindowPromise = app.waitForEvent('window');
    await spawnSecondaryInstance([otherPath], userData);
    const secondPage = await nextWindowPromise;
    await secondPage.waitForLoadState('domcontentloaded');
    await sizeWindows(app);
    await waitForReadingView(secondPage);
    await expect(secondPage).toHaveTitle('other — Itzli');
    expect(app.windows().length).toBe(2);

    // Track focus calls on existing windows in the main process.
    await app.evaluate(({ BrowserWindow }) => {
      const g = globalThis as typeof globalThis & { __e2eFocusedTitles?: string[] };
      g.__e2eFocusedTitles = [];
      for (const win of BrowserWindow.getAllWindows()) {
        const origFocus = win.focus.bind(win);
        win.focus = () => {
          g.__e2eFocusedTitles?.push(win.getTitle());
          origFocus();
        };
      }
    });

    // Launching showcase.md again must reuse/focus the existing window without creating a 3rd.
    await spawnSecondaryInstance([showcasePath], userData);
    await expect
      .poll(async () =>
        app.evaluate(() => {
          const g = globalThis as typeof globalThis & { __e2eFocusedTitles?: string[] };
          return g.__e2eFocusedTitles ?? [];
        }),
      )
      .toContain('showcase — Itzli');
    expect(app.windows().length).toBe(2);
  } finally {
    await app.close();
    rmTempDir(userData);
  }
});

test('A-18: welcome screen shows recent files, supports removing an entry and opening a file from the list', async () => {
  const showcasePath = join(FIXTURES, 'showcase.md');
  const otherPath = join(E2E_FIXTURES, 'other.md');
  const userData = makeTempDir('itzli-a18-');

  // Seed recent files by opening two documents in a first session.
  const first = await launchApp([showcasePath, otherPath], { userData });
  try {
    await waitForReadingView(first.page);
    await expect.poll(() => first.app.windows().length).toBe(2);
    for (const win of first.app.windows()) {
      await waitForReadingView(win);
    }
  } finally {
    await first.app.close();
  }

  // Launch with no file arguments -> welcome screen lists recent files.
  const second = await launchApp([], { userData });
  try {
    const { page } = second;
    await expect(page).toHaveTitle('Itzli');
    await expect(page.locator('.welcome-screen')).toBeVisible();

    const items = page.locator('.welcome-recent-item');
    await expect(items).toHaveCount(2);

    // Remove other.md from the recent list.
    const otherItem = page.locator(`.welcome-recent-item[data-path="${otherPath}"]`);
    await expect(otherItem).toBeVisible();
    await otherItem.locator('.welcome-recent-remove').click();
    await expect(items).toHaveCount(1);

    // Open showcase.md by clicking the remaining item.
    const showcaseItem = page.locator(`.welcome-recent-item[data-path="${showcasePath}"]`);
    await showcaseItem.click();
    await waitForReadingView(page);
    await expect(page).toHaveTitle('showcase — Itzli');
    await expect(page.locator('.welcome-screen')).toBeHidden();
  } finally {
    await second.app.close();
    rmTempDir(userData);
  }
});

test('F-06: Ctrl+Shift+O opens recent files switcher, filters fuzzily, and opens selected file', async () => {
  const showcasePath = join(FIXTURES, 'showcase.md');
  const otherPath = join(E2E_FIXTURES, 'other.md');
  const userData = makeTempDir('itzli-f06-');

  const first = await launchApp([showcasePath, otherPath], { userData });
  try {
    await expect.poll(() => first.app.windows().length).toBe(2);
    for (const win of first.app.windows()) {
      await waitForReadingView(win);
    }
  } finally {
    await first.app.close();
  }

  const second = await launchApp([], { userData });
  try {
    const { page } = second;
    await expect(page.locator('.welcome-screen')).toBeVisible();

    await page.keyboard.press('Control+Shift+O');
    const promptInput = page.locator('.prompt.mod-recent-switcher .prompt-input');
    await expect(promptInput).toBeVisible();
    await promptInput.fill('oth');
    await expect(page.locator('.prompt-results .suggestion-item').first()).toContainText('other.md');

    await page.keyboard.press('Enter');
    await waitForReadingView(page);
    await expect(page).toHaveTitle('other — Itzli');
  } finally {
    await second.app.close();
    rmTempDir(userData);
  }
});
