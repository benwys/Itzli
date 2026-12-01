import { dialog } from 'electron';
import type { PrintToPDFOptions, WebContents } from 'electron';
import { basename, extname, join } from 'node:path';
import { normalizeSettings } from '../shared/settings';
import type { LanguageSetting } from '../shared/settings';
import { replaceFile } from './atomic-file';
import { errorMessage } from './document';
import { mainMessages } from './messages';
import { asAbsolutePath } from './profile';
import type { ReaderWindow } from './windows';

const PDF_EXTENSION = '.pdf';
type PdfResult = { ok: true } | { ok: false; message: string };

function pdfOptions(options: unknown): PrintToPDFOptions {
  const opts = normalizeSettings({ pdf: options }).pdf;
  const margin = opts.margin === 'none' ? 0 : 0.2;
  return {
    pageSize: opts.pageSize,
    landscape: opts.landscape,
    margins: opts.margin === 'default' ? undefined : { top: margin, right: margin, bottom: margin, left: margin },
    scale: opts.downscalePercent / 100,
    printBackground: true,
    generateTaggedPDF: true,
    generateDocumentOutline: true,
  };
}

export class PdfService {
  private readonly chosenPaths = new WeakMap<ReaderWindow, string>();

  async pickPath(source: ReaderWindow, requested: unknown, language: LanguageSetting): Promise<string | null> {
    const messages = mainMessages(language);
    const doc = source.target?.doc;
    const fallback = doc?.name || 'Itzli';
    const name = typeof requested === 'string' && !requested.includes('\0') ? basename(requested) || fallback : fallback;
    const fileName = extname(name).toLowerCase() === PDF_EXTENSION ? name : name + PDF_EXTENSION;

    this.chosenPaths.delete(source);
    const result = await dialog.showSaveDialog(source.window, {
      title: messages.exportPdf,
      buttonLabel: messages.savePdf,
      defaultPath: doc ? join(doc.dir, fileName) : fileName,
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    const path = result.canceled ? null : asAbsolutePath(result.filePath);
    if (!path) return null;
    if (extname(path).toLowerCase() !== PDF_EXTENSION) throw new Error(messages.pdfPath);
    this.chosenPaths.set(source, path);
    return path;
  }

  async export(source: ReaderWindow, target: unknown, options: unknown, language: LanguageSetting): Promise<PdfResult> {
    const path = asAbsolutePath(target);
    if (!path || path !== this.chosenPaths.get(source)) return { ok: false, message: mainMessages(language).pdfPath };
    this.chosenPaths.delete(source);
    try {
      const pdf = await source.window.webContents.printToPDF(pdfOptions(options));
      await replaceFile(path, pdf);
      return { ok: true };
    } catch (error) {
      return { ok: false, message: errorMessage(error) };
    }
  }
}

export function print(contents: WebContents): Promise<void> {
  return new Promise((resolve, reject) => {
    contents.print({ printBackground: true }, (ok, reason) => {
      if (ok || reason === 'cancelled') resolve();
      else reject(new Error(reason));
    });
  });
}
