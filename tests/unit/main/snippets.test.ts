import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Snippets } from '../../../src/main/snippets';

vi.mock('electron', () => ({ shell: { openPath: async () => '' } }));

let directory: string;
beforeEach(async () => {
  directory = join(await mkdtemp(join(tmpdir(), 'itzli-css-')), 'snippets');
});
afterEach(async () => rm(join(directory, '..'), { force: true, recursive: true }));

it('discovers and publishes CSS files in order, and reports a deletion', async () => {
  const publish = vi.fn();
  const snippets = new Snippets(directory, publish);
  const stop = await snippets.observe();

  try {
    await vi.waitFor(() => expect(publish).toHaveBeenCalledWith([]));
    const a = join(directory, 'a.css');
    await writeFile(join(directory, 'b.css'), '.b {}');
    await writeFile(a, '.a {}');
    await writeFile(join(directory, 'other.txt'), 'ignored');
    await mkdir(join(directory, 'folder.css'));
    const expected = [{ name: 'a.css', css: '.a {}' }, { name: 'b.css', css: '.b {}' }];
    await vi.waitFor(() => expect(publish).toHaveBeenLastCalledWith(expected));
    expect(await snippets.refresh()).toEqual(expected);
    await rm(a);
    await vi.waitFor(() => expect(publish).toHaveBeenLastCalledWith([expected[1]]));
  } finally {
    stop();
  }
});
