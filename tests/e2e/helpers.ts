import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const ROOT = resolve(__dirname, '../..');
export const FIXTURES = join(ROOT, 'tests/fixtures');

/**
 * Launches the built app (run `pnpm build` first). Headless by default (Ozone headless platform), so it works
 * without a display and inside sandboxes; set ITZLI_E2E_HEADED=1 to watch it.
 */
export async function launchApp(
  files: string[] = [],
  opts: { userData?: string; env?: Record<string, string> } = {},
): Promise<{ app: ElectronApplication; page: Page; userData: string }> {
  const userData = opts.userData ?? mkdtempSync(join(tmpdir(), 'itzli-e2e-'));
  const headless = process.env['ITZLI_E2E_HEADED'] !== '1';
  const args = [join(ROOT, 'out/main/index.js'), ...(headless ? ['--ozone-platform=headless', '--no-sandbox'] : []), ...files];
  const app = await electron.launch({
    args,
    cwd: ROOT,
    env: { ...process.env, ITZLI_USER_DATA: userData, ITZLI_E2E: '1', ...opts.env } as Record<string, string>,
  });
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  if (headless) await sizeWindows(app);
  return { app, page, userData };
}

/** Copies a fixture to a fresh temp dir (for tests that modify files). */
export function tempCopy(relFixture: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'itzli-doc-'));
  const target = join(dir, relFixture.split('/').pop() as string);
  cpSync(join(FIXTURES, relFixture), target);
  return target;
}

/** The Ozone headless platform creates 1×1 windows; give every window a real size. */
export async function sizeWindows(app: ElectronApplication, width = 1280, height = 900): Promise<void> {
  await app.evaluate(
    ({ BrowserWindow }, size) => {
      for (const w of BrowserWindow.getAllWindows()) w.setContentSize(size.width, size.height);
    },
    { width, height },
  );
}
