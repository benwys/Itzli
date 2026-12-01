import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { FIXTURES, ROOT, launchApp, sizeWindows } from '../e2e/helpers';

const VISUAL_DIR = join(ROOT, 'test-results/visual');

interface GlobalWithItzli {
  __itzli?: {
    settings: {
      update(patch: { theme?: 'light' | 'dark' | 'system'; accentColor?: string | null }): Promise<unknown>;
    };
  };
}

async function setTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.evaluate(async (target) => {
    const g = globalThis as unknown as GlobalWithItzli;
    if (!g.__itzli) throw new Error('window.__itzli is not initialized');
    await g.__itzli.settings.update({ theme: target });
  }, theme);
  await expect(page.locator('body')).toHaveClass(new RegExp(`theme-${theme}`));
}

async function scrollToHeading(page: Page, text: string): Promise<void> {
  const heading = page.locator('.markdown-preview-view :is(h1, h2, h3)', { hasText: text }).first();
  await expect(heading).toBeVisible();
  await heading.evaluate((el) => {
    (el as unknown as { scrollIntoView(arg: { block: string }): void }).scrollIntoView({ block: 'start' });
  });
  await page.waitForTimeout(100);
}

test.beforeAll(() => {
  mkdirSync(VISUAL_DIR, { recursive: true });
});

test('renders showcase.md in light and dark themes at 1280x900', async () => {
  const { app, page, userData } = await launchApp([join(FIXTURES, 'showcase.md')]);
  try {
    await sizeWindows(app, 1280, 900);
    await expect(page.locator('.markdown-preview-view')).toBeVisible();
    await expect(page.locator('.inline-title')).toHaveText('showcase');
    await expect(page.locator('.metadata-container')).toBeVisible();
    await expect(page.locator('.callout[data-callout="warning"]').first()).toBeVisible();
    await expect(page.locator('.markdown-preview-view pre code .token').first()).toBeVisible();

    // Verify readable line width (SPEC §7.5: --file-line-width: 700px)
    const sizerBox = await page.locator('.markdown-preview-sizer').boundingBox();
    expect(sizerBox?.width).toBeLessThanOrEqual(701);
    expect(sizerBox?.width).toBeGreaterThanOrEqual(650);

    // Light theme assertions & screenshots
    await setTheme(page, 'light');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(page.locator('body')).toHaveCSS('color', 'rgb(34, 34, 34)');
    await expect(page.locator('.callout[data-callout="warning"]').first()).toHaveCSS(
      'background-color',
      'rgba(236, 117, 0, 0.1)',
    );
    await expect(page.locator('.status-bar')).toBeVisible();
    await expect(page.locator('.workspace-split.mod-right-split')).toBeVisible();

    await page.screenshot({ path: join(VISUAL_DIR, 'showcase-light-top.png') });

    await scrollToHeading(page, 'Lists');
    await page.screenshot({ path: join(VISUAL_DIR, 'showcase-light-lists.png') });

    await scrollToHeading(page, 'Callouts');
    await page.screenshot({ path: join(VISUAL_DIR, 'showcase-light-callouts.png') });

    await scrollToHeading(page, 'Code');
    await page.screenshot({ path: join(VISUAL_DIR, 'showcase-light-code-table.png') });

    await scrollToHeading(page, 'Links');
    await page.screenshot({ path: join(VISUAL_DIR, 'showcase-light-links-media.png') });

    // Dark theme assertions & screenshots
    await setTheme(page, 'dark');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(28, 28, 28)');
    await expect(page.locator('body')).toHaveCSS('color', 'rgb(218, 218, 218)');
    await expect(page.locator('.callout[data-callout="warning"]').first()).toHaveCSS(
      'background-color',
      'rgba(233, 151, 63, 0.1)',
    );

    await page.locator('.markdown-preview-view').evaluate((el) => {
      (el as unknown as { scrollTop: number }).scrollTop = 0;
    });
    await page.waitForTimeout(100);
    await page.screenshot({ path: join(VISUAL_DIR, 'showcase-dark-top.png') });

    await scrollToHeading(page, 'Lists');
    await page.screenshot({ path: join(VISUAL_DIR, 'showcase-dark-lists.png') });

    await scrollToHeading(page, 'Callouts');
    await page.screenshot({ path: join(VISUAL_DIR, 'showcase-dark-callouts.png') });

    await scrollToHeading(page, 'Code');
    await page.screenshot({ path: join(VISUAL_DIR, 'showcase-dark-code-table.png') });

    await scrollToHeading(page, 'Links');
    await page.screenshot({ path: join(VISUAL_DIR, 'showcase-dark-links-media.png') });
  } finally {
    await app.close();
    rmSync(userData, { recursive: true, force: true });
  }
});

test('renders welcome screen in light and dark themes at 1280x900', async () => {
  const { app, page, userData } = await launchApp([]);
  try {
    await sizeWindows(app, 1280, 900);
    await expect(page.locator('.welcome-screen')).toBeVisible();

    await setTheme(page, 'light');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await page.screenshot({ path: join(VISUAL_DIR, 'welcome-light.png') });

    await setTheme(page, 'dark');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(28, 28, 28)');
    await page.screenshot({ path: join(VISUAL_DIR, 'welcome-dark.png') });
  } finally {
    await app.close();
    rmSync(userData, { recursive: true, force: true });
  }
});
