/**
 * Helpers for the reading-view E2E scenarios (SPEC §9.2). Every test works on its own copy of the document in a
 * fresh temp directory and its own userData (launchApp creates one), so tests never share state.
 */
import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FIXTURES, launchApp } from '../helpers';

export const READING_FIXTURES = join(FIXTURES, 'e2e/reading');

export interface OpenedDoc {
  app: ElectronApplication;
  page: Page;
  file: string;
  dir: string;
}

/** Writes `content` (or copies `fixture`) into a fresh temp dir, launches Itzli on it and waits for the render. */
export async function openDoc(
  name: string,
  source: { content: string | Buffer } | { fixture: string; withAssets?: boolean },
): Promise<OpenedDoc> {
  const dir = mkdtempSync(join(tmpdir(), 'itzli-reading-'));
  const file = join(dir, name);
  if ('content' in source) {
    writeFileSync(file, source.content);
  } else {
    cpSync(source.fixture, file);
    if (source.withAssets) cpSync(join(FIXTURES, 'assets'), join(dir, 'assets'), { recursive: true });
  }
  const { app, page } = await launchApp([file]);
  await waitRendered(page);
  return { app, page, file, dir };
}

export async function waitRendered(page: Page): Promise<void> {
  await page.locator('.markdown-preview-view .markdown-preview-sizer [data-line]').first().waitFor();
}

/** The reading view's scroll container (ViewController.getScrollContainer() in reading mode). */
export function readingView(page: Page): Locator {
  return page.locator('.markdown-preview-view').first();
}

/** `data-line` of the first section whose bottom edge is below the top of the reading viewport. */
export function topSectionLine(page: Page): Promise<number> {
  return readingView(page).evaluate((view) => {
    const top = view.getBoundingClientRect().top;
    for (const section of view.querySelectorAll('.markdown-preview-sizer > [data-line]')) {
      if (section.getBoundingClientRect().bottom > top + 1) return Number(section.getAttribute('data-line'));
    }
    return -1;
  });
}

/** Distance in px between an element's top edge and the top of the reading viewport. */
export function offsetFromViewTop(target: Locator): Promise<number> {
  return target.evaluate((el) => {
    const view = el.closest('.markdown-preview-view');
    return view ? el.getBoundingClientRect().top - view.getBoundingClientRect().top : Number.NaN;
  });
}

/** Scrolls so that `target` sits at the top of the reading viewport (like a reader would). */
export async function scrollToTop(target: Locator): Promise<void> {
  await target.evaluate((el) => el.scrollIntoView({ block: 'start' }));
}

export function readingScrollTop(page: Page): Promise<number> {
  return readingView(page).evaluate((view) => view.scrollTop);
}

/** URLs passed to ItzliApi.openExternal while ITZLI_E2E=1 (main-process hook, SPEC §5.2.10). */
export function openedUrls(app: ElectronApplication): Promise<string[]> {
  return app.evaluate(() => (globalThis as { __itzliOpenedUrls?: string[] }).__itzliOpenedUrls ?? []);
}

/** A long document: an H2 every `perSection` paragraphs, each paragraph a unique `Paragraph N` line. */
export function longDocument(paragraphs: number, perSection = 10): { text: string; lines: string[] } {
  const lines: string[] = ['# Long document', ''];
  for (let i = 1; i <= paragraphs; i++) {
    if (i % perSection === 1) lines.push(`## Section ${Math.ceil(i / perSection)}`, '');
    lines.push(`Paragraph ${i} lorem ipsum dolor sit amet, consectetur adipiscing elit.`, '');
  }
  return { text: lines.join('\n'), lines };
}
