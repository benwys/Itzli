/** Reading view — folding scenarios A-03 and A-10 (SPEC §9.2, §5.2.14, §5.3 I-01..I-03). */
import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { join } from 'node:path';
import { openDoc, READING_FIXTURES, readingView } from './util';

const titleColor = (callout: Locator): Promise<string> =>
  callout.locator('.callout-title').evaluate((el) => el.ownerDocument.defaultView?.getComputedStyle(el).color ?? '');

test('A-03 [!faq]- starts collapsed, expands on title click, looks like a question callout', async () => {
  const { app, page } = await openDoc('callouts.md', { fixture: join(READING_FIXTURES, 'callouts.md') });
  try {
    const view = readingView(page);
    const faq = view.locator('.callout[data-callout="faq"]');
    await expect(faq).toHaveClass(/\bis-collapsible\b/);
    await expect(faq).toHaveClass(/\bis-collapsed\b/);
    await expect(faq.getByText('Hidden body text.')).toBeHidden();

    await faq.locator('.callout-title').click();
    await expect(faq).not.toHaveClass(/\bis-collapsed\b/);
    await expect(faq.getByText('Hidden body text.')).toBeVisible();

    await expect(faq.locator('.callout-icon')).toHaveAttribute('data-icon', 'circle-help');
    await expect(faq.locator('.callout-icon svg')).toBeAttached();
    const question = view.locator('.callout[data-callout="question"]');
    const warning = view.locator('.callout[data-callout="warning"]');
    expect(await titleColor(faq)).toBe(await titleColor(question));
    expect(await titleColor(faq)).not.toBe(await titleColor(warning));

    await faq.locator('.callout-title').click();
    await expect(faq).toHaveClass(/\bis-collapsed\b/);
  } finally {
    await app.close();
  }
});

test('A-10 folding a heading hides sections up to the next same-or-higher heading; folding a list hides its sublist', async () => {
  const { app, page } = await openDoc('folding.md', { fixture: join(READING_FIXTURES, 'folding.md') });
  try {
    const view = readingView(page);
    const sectionA = view.locator('[data-line]', { has: page.locator('h2', { hasText: 'Section A' }) });
    await sectionA.hover();
    await sectionA.locator('.heading-collapse-indicator').click();
    await expect(sectionA).toHaveClass(/\bis-collapsed\b/);
    for (const text of ['Alpha paragraph one.', 'Alpha paragraph two.', 'Sub A', 'Sub paragraph.']) {
      await expect(view.getByText(text, { exact: true })).toBeHidden();
    }
    await expect(view.locator('h2', { hasText: 'Section B' })).toBeVisible();
    await expect(view.getByText('Beta paragraph.')).toBeVisible();

    await sectionA.locator('.heading-collapse-indicator').click();
    await expect(view.getByText('Sub paragraph.')).toBeVisible();

    const parent = view.locator('li', { hasText: 'Parent item' }).first();
    await parent.hover();
    await parent.locator('.list-collapse-indicator').first().click();
    await expect(parent).toHaveClass(/\bis-collapsed\b/);
    await expect(view.getByText('Child item')).toBeHidden();
    await expect(view.getByText('Sibling item')).toBeVisible();
    await parent.locator('.list-collapse-indicator').first().click();
    await expect(view.getByText('Child item')).toBeVisible();
  } finally {
    await app.close();
  }
});
