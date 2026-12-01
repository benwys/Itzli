import { mkdtemp, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readDocument, watchDocument } from '../../../src/main/document';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'itzli-document-'));
});
afterEach(async () => rm(root, { force: true, recursive: true }));

describe('document service', () => {
  it('uses the original byte count and tracks BOM and CRLF while normalizing text', async () => {
    const path = join(root, 'żółć.markdown');
    const data = Buffer.concat([Buffer.from('\ufeff# H\r\n'), Buffer.from([255]), Buffer.from('\rEnd')]);
    await writeFile(path, data);
    expect(await readDocument(path)).toMatchObject({
      path,
      fileName: 'żółć.markdown',
      name: 'żółć',
      dir: root,
      content: '# H\n\ufffd\nEnd',
      eol: '\r\n',
      hasBom: true,
      size: data.length,
    });
  });

  it('fails when given a folder or missing file', async () => {
    await expect(readDocument(root)).rejects.toThrow('Not a regular file');
    await expect(readDocument(join(root, 'missing.md'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('notifies promptly on edits and distinguishes a sustained deletion from recreation', async () => {
    const path = join(root, 'watched.md');
    const temporary = join(root, 'new.md');
    const changes = vi.fn<(deleted: boolean) => void>();
    await writeFile(path, 'original');
    const stop = watchDocument(path, changes);
    const timeout = { timeout: 300, interval: 10 };

    try {
      await vi.waitFor(() => expect(changes).toHaveBeenCalledWith(false), timeout);
      changes.mockClear();
      await writeFile(path, 'edited');
      await vi.waitFor(() => expect(changes).toHaveBeenCalledWith(false), timeout);

      changes.mockClear();
      await writeFile(temporary, 'replacement');
      await rename(temporary, path);
      await vi.waitFor(() => expect(changes).toHaveBeenCalledWith(false), timeout);
      expect(changes).not.toHaveBeenCalledWith(true);

      changes.mockClear();
      await unlink(path);
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(changes).not.toHaveBeenCalledWith(true);
      await vi.waitFor(() => expect(changes).toHaveBeenCalledWith(true), { timeout: 700 });

      changes.mockClear();
      await writeFile(path, 'created again');
      await vi.waitFor(() => expect(changes).toHaveBeenCalledWith(false), timeout);
      expect(changes).not.toHaveBeenCalledWith(true);
    } finally {
      stop();
    }
  });
});
