/**
 * Generates Linux hicolor / electron-builder PNG icons (16..512) from build/icon.svg
 * using headless Electron + Playwright (zero extra dependencies).
 *
 * Run: `node scripts/icons/generate-icons.ts`
 */
import { _electron as electron } from '@playwright/test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SIZES = [16, 24, 32, 48, 64, 128, 256, 512] as const;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const SVG_PATH = join(ROOT, 'build/icon.svg');
const OUT_DIR = join(ROOT, 'build/icons');

async function main(): Promise<void> {
  const svg = readFileSync(SVG_PATH, 'utf8');
  mkdirSync(OUT_DIR, { recursive: true });

  const tmp = mkdtempSync(join(tmpdir(), 'itzli-icons-'));
  const entryJs = join(tmp, 'main.cjs');
  const htmlFile = join(tmp, 'render.html');

  writeFileSync(
    htmlFile,
    `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; }
      #frame { width: 512px; height: 512px; background: transparent; }
      #frame > svg { display: block; width: 100%; height: 100%; }
    </style>
  </head>
  <body>
    <div id="frame">${svg}</div>
  </body>
</html>`,
  );

  writeFileSync(
    entryJs,
    `const { app, BrowserWindow } = require('electron');
app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 600,
    height: 600,
    show: false,
    frame: false,
    transparent: true,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  win.setContentSize(600, 600);
  win.loadFile(${JSON.stringify(htmlFile)});
});
`,
  );

  const app = await electron.launch({
    args: [entryJs, '--ozone-platform=headless', '--no-sandbox'],
    cwd: ROOT,
  });

  try {
    const page = await app.firstWindow();
    await page.waitForLoadState('load');
    await app.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows()) w.setContentSize(600, 600);
    });

    const frame = page.locator('#frame');
    for (const size of SIZES) {
      await frame.evaluate((el, px) => {
        (el as { style: { width: string; height: string } }).style.width = `${px}px`;
        (el as { style: { width: string; height: string } }).style.height = `${px}px`;
      }, size);
      const outPath = join(OUT_DIR, `${size}x${size}.png`);
      await frame.screenshot({ path: outPath, omitBackground: true, animations: 'disabled' });
    }
  } finally {
    await app.close();
    rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
