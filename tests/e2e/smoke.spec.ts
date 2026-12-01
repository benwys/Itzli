import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { FIXTURES, launchApp } from './helpers';

test('opens a markdown file passed on the command line', async () => {
  const { app, page } = await launchApp([join(FIXTURES, 'showcase.md')]);
  await expect(page).toHaveTitle(/showcase — Itzli/);
  await expect(page.locator('.markdown-preview-view')).toBeVisible();
  await app.close();
});

test('starts with the welcome screen when no file is given', async () => {
  const { app, page } = await launchApp([]);
  await expect(page).toHaveTitle('Itzli');
  await app.close();
});
