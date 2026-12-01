import type { ElectronApplication, Page } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from './helpers';

export const E2E_FIXTURES = join(ROOT, 'tests/fixtures/e2e');

/** Creates a temp directory and returns its path. */
export function makeTempDir(prefix = 'itzli-e2e-tmp-'): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

/** Safely removes a temp directory. */
export function rmTempDir(dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors on temp dirs.
  }
}

/**
 * Spawns a secondary Electron process pointing at the same `userData` directory to test
 * single-instance forwarding (SPEC §5.1 F-02, A-02). Resolves once the secondary process exits.
 */
export function spawnSecondaryInstance(files: string[], userData: string): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const electronBin = join(ROOT, 'node_modules/.bin/electron');
    const headless = process.env['ITZLI_E2E_HEADED'] !== '1';
    const args = [
      join(ROOT, 'out/main/index.js'),
      ...(headless ? ['--ozone-platform=headless', '--no-sandbox'] : []),
      ...files,
    ];
    const child = spawn(electronBin, args, {
      cwd: ROOT,
      env: { ...process.env, ITZLI_USER_DATA: userData, ITZLI_E2E: '1' },
      stdio: 'ignore',
    });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('Secondary Electron instance did not exit within 15 s'));
    }, 15_000);
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

/** Stubs Electron's `dialog.showSaveDialog` in the main process to return `filePath`. */
export async function stubSaveDialog(app: ElectronApplication, filePath: string | null): Promise<void> {
  await app.evaluate(({ dialog }, target) => {
    dialog.showSaveDialog = async () =>
      target ? { canceled: false, filePath: target } : { canceled: true, filePath: '' };
  }, filePath);
}

/** Extracts plain text from a PDF file using `pdftotext`. */
export function extractPdfText(pdfPath: string): string {
  return execFileSync('pdftotext', [pdfPath, '-'], { encoding: 'utf8' });
}

/** Waits until the reading view has rendered sections. */
export async function waitForReadingView(page: Page): Promise<void> {
  await page.locator('.markdown-preview-view .markdown-preview-sizer').waitFor({ state: 'visible' });
}
