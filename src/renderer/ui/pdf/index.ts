/** Export to PDF modal/flow and Print command (SPEC §5.12). Owner: W6 / agy-c. */
import { basename } from '../../../shared/paths';
import type { PdfExportOptions, PdfMargin, PdfPageSize } from '../../../shared/types';
import type { AppContext } from '../../lib/context';
import { el } from '../../lib/dom';
import type { ModalHandle } from '../../lib/ui-types';
import { COMMAND_IDS } from '../commands';
import { createDropdown, createSettingRow, createSlider, createToggle } from '../settings/controls';

const PAGE_SIZES: readonly PdfPageSize[] = ['A3', 'A4', 'A5', 'Legal', 'Letter', 'Tabloid'];

function waitPaint(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function install(ctx: AppContext): void {
  const t = (key: string, vars?: Record<string, string | number>): string => ctx.i18n.t(key, vars);
  let activeHandle: ModalHandle | null = null;
  let busy = false;

  const executePdfExport = async (
    docName: string,
    opts: PdfExportOptions,
    closeModal: () => void,
  ): Promise<'ok' | 'canceled' | 'error'> => {
    if (busy) return 'canceled';
    busy = true;
    try {
      await ctx.settings.update({ pdf: { ...opts } });
      const targetPath = await ctx.api.pickPdfPath(`${docName}.pdf`);
      if (!targetPath) return 'canceled';

      // Close modal before print capture so no dialog chrome enters the PDF.
      closeModal();
      await waitPaint();

      try {
        await ctx.view.prepareForPrint(opts);
        const result = await ctx.api.printToPdf(targetPath, opts);
        if (result.ok) {
          ctx.events.emit('notice', {
            message: t('settings.pdf.exportSuccess', { file: basename(targetPath) }),
            kind: 'success',
            action: {
              label: t('settings.pdf.showInFolder'),
              run: () => void ctx.api.showItemInFolder(targetPath),
            },
          });
          return 'ok';
        }
        ctx.events.emit('notice', {
          message: t('settings.pdf.exportError', { message: result.message }),
          kind: 'error',
        });
        return 'error';
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        ctx.events.emit('notice', {
          message: t('settings.pdf.exportError', { message }),
          kind: 'error',
        });
        return 'error';
      } finally {
        ctx.view.restoreAfterPrint();
      }
    } finally {
      busy = false;
    }
  };

  const openPdfModal = (): void => {
    const doc = ctx.doc.current();
    if (!doc) return;

    if (activeHandle && activeHandle.modalEl.isConnected) {
      activeHandle.close();
      activeHandle = null;
      return;
    }
    activeHandle = null;

    const opts: PdfExportOptions = { ...ctx.settings.get().pdf };

    const handle = ctx.ui.openModal({
      title: t('settings.pdf.title'),
      className: 'mod-pdf-export',
      render(contentEl, modalHandle) {
        const form = el('form', { cls: 'pdf-export-form', parent: contentEl });

        const persistOpts = (): void => {
          void ctx.settings.update({ pdf: { ...opts } });
        };

        const titleRow = createSettingRow(form, {
          key: 'pdf.includeFileName',
          name: t('settings.pdf.includeFileName.name'),
          desc: t('settings.pdf.includeFileName.desc'),
        });
        createToggle(titleRow.controlEl, {
          label: t('settings.pdf.includeFileName.name'),
          value: opts.includeFileName,
          onChange: (v) => {
            opts.includeFileName = v;
            persistOpts();
          },
        });

        const sizeRow = createSettingRow(form, {
          key: 'pdf.pageSize',
          name: t('settings.pdf.pageSize.name'),
          desc: t('settings.pdf.pageSize.desc'),
        });
        createDropdown<PdfPageSize>(sizeRow.controlEl, {
          label: t('settings.pdf.pageSize.name'),
          value: opts.pageSize,
          options: PAGE_SIZES.map((size) => ({ value: size, label: size })),
          onChange: (v) => {
            opts.pageSize = v;
            persistOpts();
          },
        });

        const orientRow = createSettingRow(form, {
          key: 'pdf.landscape',
          name: t('settings.pdf.landscape.name'),
          desc: t('settings.pdf.landscape.desc'),
        });
        createToggle(orientRow.controlEl, {
          label: t('settings.pdf.landscape.name'),
          value: opts.landscape,
          onChange: (v) => {
            opts.landscape = v;
            persistOpts();
          },
        });

        const marginRow = createSettingRow(form, {
          key: 'pdf.margin',
          name: t('settings.pdf.margin.name'),
          desc: t('settings.pdf.margin.desc'),
        });
        createDropdown<PdfMargin>(marginRow.controlEl, {
          label: t('settings.pdf.margin.name'),
          value: opts.margin,
          options: [
            { value: 'default', label: t('settings.pdf.margin.default') },
            { value: 'minimal', label: t('settings.pdf.margin.minimal') },
            { value: 'none', label: t('settings.pdf.margin.none') },
          ],
          onChange: (v) => {
            opts.margin = v;
            persistOpts();
          },
        });

        const scaleRow = createSettingRow(form, {
          key: 'pdf.downscalePercent',
          name: t('settings.pdf.downscale.name'),
          desc: t('settings.pdf.downscale.desc'),
        });
        createSlider(scaleRow.controlEl, {
          label: t('settings.pdf.downscale.name'),
          min: 10,
          max: 100,
          step: 1,
          value: opts.downscalePercent,
          formatValue: (v) => `${v}%`,
          onChange: (v) => {
            opts.downscalePercent = v;
            persistOpts();
          },
        });

        const footer = el('div', { cls: 'modal-button-container pdf-export-actions', parent: form });
        const cancelBtn = el('button', {
          cls: 'pdf-cancel-button',
          text: t('settings.pdf.cancel'),
          attr: { type: 'button' },
          parent: footer,
        });
        const exportBtn = el('button', {
          cls: ['mod-cta', 'pdf-export-button'],
          text: t('settings.pdf.export'),
          attr: { type: 'submit' },
          parent: footer,
        });

        cancelBtn.addEventListener('click', () => modalHandle.close());

        form.addEventListener('submit', (e) => {
          e.preventDefault();
          if (busy) return;
          exportBtn.disabled = true;
          exportBtn.textContent = t('settings.pdf.exporting');
          void executePdfExport(doc.name, { ...opts }, () => modalHandle.close()).then((status) => {
            if (status === 'canceled' && exportBtn.isConnected) {
              exportBtn.disabled = false;
              exportBtn.textContent = t('settings.pdf.export');
            }
          });
        });
      },
      onClose() {
        if (activeHandle === handle) activeHandle = null;
      },
    });

    activeHandle = handle;
  };

  ctx.commands.register({
    id: COMMAND_IDS.exportPdf,
    name: () => t('commands.cmd.exportPdf'),
    icon: 'file-down',
    when: () => Boolean(ctx.doc.current()),
    run: openPdfModal,
  });

  ctx.commands.register({
    id: COMMAND_IDS.print,
    name: () => t('commands.cmd.print'),
    icon: 'printer',
    when: () => Boolean(ctx.doc.current()),
    run: async () => {
      if (!ctx.doc.current() || busy) return;
      busy = true;
      try {
        await ctx.view.prepareForPrint(ctx.settings.get().pdf);
        await ctx.api.print();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        ctx.events.emit('notice', {
          message: t('settings.pdf.exportError', { message }),
          kind: 'error',
        });
      } finally {
        ctx.view.restoreAfterPrint();
        busy = false;
      }
    },
  });
}
