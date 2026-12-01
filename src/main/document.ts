import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { watch } from 'chokidar';
import { basename, dirname, stem } from '../shared/paths';
import type { DocumentPayload } from '../shared/types';
import { isRecord } from './config';

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function isMissing(error: unknown): boolean {
  return isRecord(error) && (error.code === 'ENOENT' || error.code === 'ENOTDIR');
}

export async function readDocument(path: string): Promise<DocumentPayload> {
  // O_NONBLOCK prevents a path such as a named pipe from stalling the read before fstat.
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile()) throw new Error('Not a regular file');
    const data = await file.readFile();
    const text = data.toString('utf8');
    const hasBom = text.startsWith('\ufeff');
    return {
      path,
      fileName: basename(path),
      name: stem(path),
      dir: dirname(path),
      content: (hasBom ? text.slice(1) : text).replace(/\r\n?/g, '\n'),
      eol: text.includes('\r\n') ? '\r\n' : '\n',
      hasBom,
      mtimeMs: stat.mtimeMs,
      size: data.length,
    };
  } finally {
    await file.close();
  }
}

export function watchDocument(path: string, refresh: (allowDeletion: boolean) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;

  function schedule(): void {
    clearTimeout(timer);
    timer = setTimeout(() => refresh(false), 25);
  }

  const watcher = watch(path, { atomic: false, ignoreInitial: true })
    .on('change', schedule)
    .on('add', schedule)
    .on('ready', schedule)
    .on('unlink', () => {
      clearTimeout(timer);
      timer = setTimeout(() => refresh(true), 500);
    })
    .on('error', (error) => console.error(`Could not watch ${path}`, error));

  return () => {
    clearTimeout(timer);
    void watcher.close().catch((error: unknown) => console.error(`Could not stop watching ${path}`, error));
  };
}
