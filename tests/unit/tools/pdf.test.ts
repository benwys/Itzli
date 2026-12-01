// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NoticeOptions } from '../../../src/renderer/lib/ui-types';
import { COMMAND_IDS } from '../../../src/renderer/ui/commands';
import { install as installPdf } from '../../../src/renderer/ui/pdf';
import { createMockContext } from './test-helpers';

describe('ui/pdf', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('is available only when a document is open', () => {
    const { ctx, setDoc } = createMockContext({ doc: null });
    installPdf(ctx);

    const exportCmd = ctx.commands.get(COMMAND_IDS.exportPdf)!;
    const printCmd = ctx.commands.get(COMMAND_IDS.print)!;
    expect(ctx.commands.isAvailable(exportCmd)).toBe(false);
    expect(ctx.commands.isAvailable(printCmd)).toBe(false);

    setDoc({
      path: '/tmp/doc.md',
      fileName: 'doc.md',
      name: 'doc',
      dir: '/tmp',
      content: '# Doc',
      eol: '\n',
      hasBom: false,
      mtimeMs: 1,
      size: 5,
    });
    expect(ctx.commands.isAvailable(exportCmd)).toBe(true);
    expect(ctx.commands.isAvailable(printCmd)).toBe(true);
  });

  it('persists PDF options, closes modal before prepareForPrint, exports, restores, and emits Show in folder notice', async () => {
    const { ctx, api } = createMockContext();
    installPdf(ctx);

    const callOrder: string[] = [];
    vi.mocked(api.pickPdfPath).mockImplementation(async (defaultName) => {
      callOrder.push(`pick:${defaultName}`);
      return '/home/alice/notes/sample.pdf';
    });
    vi.mocked(ctx.view.prepareForPrint).mockImplementation(async () => {
      // Modal must already be closed before print capture starts.
      expect(document.querySelector('.modal.mod-pdf-export')).toBeNull();
      callOrder.push('prepare');
    });
    vi.mocked(api.printToPdf).mockImplementation(async () => {
      callOrder.push('printToPdf');
      return { ok: true };
    });
    vi.mocked(ctx.view.restoreAfterPrint).mockImplementation(() => {
      callOrder.push('restore');
    });

    const notices: NoticeOptions[] = [];
    ctx.events.on('notice', (n) => notices.push(n));

    ctx.commands.run(COMMAND_IDS.exportPdf);
    await vi.waitFor(() => expect(document.querySelector('.modal.mod-pdf-export')).not.toBeNull());

    // Change pageSize -> Letter, landscape -> true, margin -> minimal, downscale -> 80%.
    const sizeSelect = document.querySelector('[data-setting-key="pdf.pageSize"] select') as HTMLSelectElement;
    sizeSelect.value = 'Letter';
    sizeSelect.dispatchEvent(new Event('change'));

    const landscapeToggle = document.querySelector(
      '[data-setting-key="pdf.landscape"] .checkbox-container',
    ) as HTMLElement;
    landscapeToggle.click();

    const marginSelect = document.querySelector('[data-setting-key="pdf.margin"] select') as HTMLSelectElement;
    marginSelect.value = 'minimal';
    marginSelect.dispatchEvent(new Event('change'));

    const scaleSlider = document.querySelector(
      '[data-setting-key="pdf.downscalePercent"] input[type="range"]',
    ) as HTMLInputElement;
    scaleSlider.value = '80';
    scaleSlider.dispatchEvent(new Event('input'));

    // Submit form.
    const form = document.querySelector('.pdf-export-form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { cancelable: true }));

    await vi.waitFor(() => expect(callOrder).toEqual(['pick:sample.pdf', 'prepare', 'printToPdf', 'restore']));

    const expectedOpts = {
      pageSize: 'Letter',
      landscape: true,
      margin: 'minimal',
      downscalePercent: 80,
      includeFileName: true,
    };
    expect(ctx.settings.get().pdf).toEqual(expectedOpts);
    expect(ctx.view.prepareForPrint).toHaveBeenCalledWith(expectedOpts);
    expect(api.printToPdf).toHaveBeenCalledWith('/home/alice/notes/sample.pdf', expectedOpts);

    // Success notice has "Show in folder" action calling api.showItemInFolder.
    expect(notices.length).toBe(1);
    expect(notices[0].kind).toBe('success');
    expect(notices[0].message).toContain('sample.pdf');
    expect(notices[0].action).toBeDefined();
    notices[0].action!.run();
    expect(api.showItemInFolder).toHaveBeenCalledWith('/home/alice/notes/sample.pdf');
  });

  it('keeps modal open and skips printing when save dialog is canceled', async () => {
    const { ctx, api } = createMockContext();
    vi.mocked(api.pickPdfPath).mockResolvedValue(null);
    installPdf(ctx);

    ctx.commands.run(COMMAND_IDS.exportPdf);
    await vi.waitFor(() => expect(document.querySelector('.modal.mod-pdf-export')).not.toBeNull());

    const form = document.querySelector('.pdf-export-form') as HTMLFormElement;
    const exportBtn = document.querySelector('.pdf-export-button') as HTMLButtonElement;
    form.dispatchEvent(new Event('submit', { cancelable: true }));

    await vi.waitFor(() => expect(api.pickPdfPath).toHaveBeenCalled());
    await vi.waitFor(() => expect(exportBtn.disabled).toBe(false));
    expect(document.querySelector('.modal.mod-pdf-export')).not.toBeNull();
    expect(ctx.view.prepareForPrint).not.toHaveBeenCalled();
    expect(api.printToPdf).not.toHaveBeenCalled();
  });

  it('always restores view state and shows error notice when printToPdf fails or throws', async () => {
    const { ctx, api } = createMockContext();
    vi.mocked(api.pickPdfPath).mockResolvedValue('/tmp/out.pdf');
    vi.mocked(api.printToPdf).mockResolvedValue({ ok: false, message: 'Disk full' });
    installPdf(ctx);

    const notices: NoticeOptions[] = [];
    ctx.events.on('notice', (n) => notices.push(n));

    ctx.commands.run(COMMAND_IDS.exportPdf);
    await vi.waitFor(() => expect(document.querySelector('.modal.mod-pdf-export')).not.toBeNull());
    (document.querySelector('.pdf-export-form') as HTMLFormElement).dispatchEvent(
      new Event('submit', { cancelable: true }),
    );

    await vi.waitFor(() => expect(ctx.view.restoreAfterPrint).toHaveBeenCalledTimes(1));
    expect(notices[0]?.kind).toBe('error');
    expect(notices[0]?.message).toContain('Disk full');
  });

  it('catches updateSettings and pickPdfPath rejections, emits error notice, and re-enables export button', async () => {
    const { ctx, api } = createMockContext();
    vi.mocked(api.pickPdfPath).mockRejectedValueOnce(new Error('Expected a .pdf file path'));
    installPdf(ctx);

    const notices: NoticeOptions[] = [];
    ctx.events.on('notice', (n) => notices.push(n));

    ctx.commands.run(COMMAND_IDS.exportPdf);
    await vi.waitFor(() => expect(document.querySelector('.modal.mod-pdf-export')).not.toBeNull());

    const form = document.querySelector('.pdf-export-form') as HTMLFormElement;
    const exportBtn = document.querySelector('.pdf-export-button') as HTMLButtonElement;
    form.dispatchEvent(new Event('submit', { cancelable: true }));

    await vi.waitFor(() => expect(notices.length).toBe(1));
    expect(notices[0].kind).toBe('error');
    expect(notices[0].message).toContain('Expected a .pdf file path');
    await vi.waitFor(() => expect(exportBtn.disabled).toBe(false));
    expect(ctx.view.restoreAfterPrint).not.toHaveBeenCalled();

    // Rejection during updateSettings is also caught and restores button state.
    vi.mocked(api.updateSettings).mockRejectedValueOnce(new Error('Profile write failed'));
    form.dispatchEvent(new Event('submit', { cancelable: true }));

    await vi.waitFor(() => expect(notices.length).toBe(2));
    expect(notices[1].kind).toBe('error');
    expect(notices[1].message).toContain('Profile write failed');
    await vi.waitFor(() => expect(exportBtn.disabled).toBe(false));
    expect(ctx.view.restoreAfterPrint).not.toHaveBeenCalled();
  });

  it('runs print command with prepareForPrint and restoreAfterPrint in finally', async () => {
    const { ctx, api } = createMockContext();
    installPdf(ctx);

    ctx.commands.run(COMMAND_IDS.print);
    await vi.waitFor(() => expect(api.print).toHaveBeenCalledTimes(1));
    expect(ctx.view.prepareForPrint).toHaveBeenCalledTimes(1);
    expect(ctx.view.restoreAfterPrint).toHaveBeenCalledTimes(1);
  });
});
