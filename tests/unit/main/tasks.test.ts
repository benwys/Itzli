import { chmod, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { asTaskToggleRequest, TaskService } from '../../../src/main/tasks';

let directory: string;
let path: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'itzli-task-'));
  path = join(directory, 'notes.md');
});
afterEach(async () => rm(directory, { force: true, recursive: true }));

describe('task edits', () => {
  it('changes only the checkbox byte, preserving CRLF, BOM, invalid UTF-8 and mode', async () => {
    const input = Buffer.concat([Buffer.from('\ufeff- [ ] foo'), Buffer.from([255]), Buffer.from('\r\n\rKeep\n')]);
    await writeFile(path, input);
    await chmod(path, 0o640);
    const before = await stat(path);

    const result = await new TaskService().toggle({ path, line: 0, expectedLine: '- [ ] foo\ufffd', newLine: '- [x] foo\ufffd' });
    const output = Buffer.from(input);
    output[6] = 'x'.charCodeAt(0);
    expect(await readFile(path)).toEqual(output);
    const after = await stat(path);
    expect(after.mode).toBe(before.mode);
    expect(after.ino).not.toBe(before.ino);
    expect(result).toEqual({ ok: true, mtimeMs: after.mtimeMs });
    expect(await readdir(directory)).toEqual(['notes.md']);
  });

  it('unchecks a Unicode marker in a nested ordered task on the requested line', async () => {
    await writeFile(path, '- [ ] older\r\n\r>  1) - [😀] zadanie');
    expect(await new TaskService().toggle({
      path, line: 2, expectedLine: '>  1) - [😀] zadanie', newLine: '>  1) - [ ] zadanie',
    })).toMatchObject({ ok: true });
    expect(await readFile(path, 'utf8')).toBe('- [ ] older\r\n\r>  1) - [ ] zadanie');
  });

  it('reports a conflict when the expected line or line number no longer matches', async () => {
    await writeFile(path, '- [ ] renamed\r\n');
    const tasks = new TaskService();
    const request = { path, line: 0, expectedLine: '- [ ] note', newLine: '- [x] note' };
    expect(await tasks.toggle(request)).toMatchObject({ ok: false, reason: 'conflict' });
    expect(await tasks.toggle({ ...request, line: 100 })).toMatchObject({ ok: false, reason: 'conflict' });
    expect(await readFile(path, 'utf8')).toBe('- [ ] renamed\r\n');
  });

  it('rejects invalid patches and preserves read-only files', async () => {
    await writeFile(path, '- [ ] note');
    const tasks = new TaskService();
    const request = { path, line: 0, expectedLine: '- [ ] note', newLine: '- [x] note' };
    expect(await tasks.toggle({ ...request, newLine: '- [x] another' })).toMatchObject({ ok: false, reason: 'io' });
    expect(asTaskToggleRequest({ ...request, line: 0.1 })).toBeNull();
    await chmod(path, 0o400);
    expect(await tasks.toggle(request)).toMatchObject({ ok: false, reason: 'readonly' });
    expect(await readFile(path, 'utf8')).toBe('- [ ] note');
  });

  it('serializes competing writes to the same file through a symlink', async () => {
    await writeFile(path, '- [ ] note');
    const link = join(directory, 'link.md');
    await symlink(path, link);
    const tasks = new TaskService();
    const request = { path, line: 0, expectedLine: '- [ ] note', newLine: '- [x] note' };
    const results = await Promise.all([tasks.toggle(request), tasks.toggle({ ...request, path: link })]);
    expect(results).toContainEqual({ ok: true, mtimeMs: (await stat(path)).mtimeMs });
    expect(results).toContainEqual(expect.objectContaining({ ok: false, reason: 'conflict' }));
    expect(await readFile(link, 'utf8')).toBe('- [x] note');
  });
});
