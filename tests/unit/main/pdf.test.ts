import { dialog } from 'electron';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfService } from '../../../src/main/pdf';
import type { ReaderWindow } from '../../../src/main/windows';

vi.mock('electron', () => ({
  app: { getLocale: () => 'en-US' },
  dialog: { showSaveDialog: vi.fn() },
}));

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'itzli-pdf-'));
});
afterEach(async () => {
  vi.clearAllMocks();
  await rm(directory, { force: true, recursive: true });
});

describe('PDF export', () => {
  it('uses the document folder, localizes the dialog and applies print options', async () => {
    const path = join(directory, 'saved.pdf');
    const pdf = Buffer.from('%PDF test');
    const printToPDF = vi.fn().mockResolvedValue(pdf);
    const window = { webContents: { printToPDF } };
    const source = { window, target: { doc: { dir: directory, name: 'note' } } } as unknown as ReaderWindow;
    vi.mocked(dialog.showSaveDialog).mockResolvedValue({ canceled: false, filePath: path });
    const service = new PdfService();

    expect(await service.pickPath(source, '/nested/Custom name', 'pl')).toBe(path);
    expect(dialog.showSaveDialog).toHaveBeenCalledWith(window, expect.objectContaining({
      defaultPath: join(directory, 'Custom name.pdf'),
      title: 'Eksportuj do PDF…',
    }));
    expect(await service.export(source, path, {
      pageSize: 'A4', landscape: true, margin: 'none', downscalePercent: 70,
    }, 'pl')).toEqual({ ok: true });
    expect(printToPDF).toHaveBeenCalledWith({
      pageSize: 'A4',
      landscape: true,
      margins: { top: 0, right: 0, bottom: 0, left: 0 },
      scale: 0.7,
      printBackground: true,
      generateTaggedPDF: true,
      generateDocumentOutline: true,
    });
    expect(await readFile(path)).toEqual(pdf);
    expect(await service.export(source, path, {}, 'en')).toMatchObject({ ok: false });
    expect(printToPDF).toHaveBeenCalledTimes(1);
  });

  it('rejects a different path and discards a pending export when the dialog is cancelled', async () => {
    const path = join(directory, 'saved.pdf');
    const printToPDF = vi.fn();
    const source = { window: { webContents: { printToPDF } } } as unknown as ReaderWindow;
    vi.mocked(dialog.showSaveDialog)
      .mockResolvedValueOnce({ canceled: false, filePath: path })
      .mockResolvedValueOnce({ canceled: true, filePath: '' });
    const service = new PdfService();

    expect(await service.pickPath(source, 'note.pdf', 'en')).toBe(path);
    expect(await service.export(source, join(directory, 'another.pdf'), {}, 'en')).toMatchObject({ ok: false });
    expect(await service.pickPath(source, 'note.pdf', 'en')).toBeNull();
    expect(await service.export(source, path, {}, 'en')).toMatchObject({ ok: false });
    expect(printToPDF).not.toHaveBeenCalled();
  });
});
