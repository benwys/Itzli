import { randomUUID } from 'node:crypto';
import { open, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** Replace a file with data prepared in the same directory. */
export async function replaceFile(
  path: string,
  content: Buffer,
  options: { mode?: number; beforeRename?: () => Promise<void> } = {},
): Promise<number> {
  const temporary = join(dirname(path), `.itzli-${randomUUID()}.tmp`);
  const file = await open(temporary, 'wx', options.mode);
  try {
    let mtimeMs: number;
    try {
      await file.writeFile(content);
      if (options.mode !== undefined) await file.chmod(options.mode);
      await file.sync();
      mtimeMs = (await file.stat()).mtimeMs;
    } finally {
      await file.close();
    }
    await options.beforeRename?.();
    await rename(temporary, path);
    return mtimeMs;
  } catch (error) {
    await rm(temporary, { force: true }).catch((cleanupError: unknown) => {
      console.error('Could not remove temporary file', cleanupError);
    });
    throw error;
  }
}
