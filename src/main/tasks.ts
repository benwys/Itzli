import { constants } from 'node:fs';
import { access, lstat, open, realpath } from 'node:fs/promises';
import type { TaskToggleRequest, TaskToggleResult } from '../shared/types';
import { replaceFile } from './atomic-file';
import { isRecord } from './config';
import { errorMessage, isMissing } from './document';

const TASK = /^(?:[ \t>]|(?:[-+*]|\d{1,9}[.)])(?=[ \t]))*(?:[-+*]|\d{1,9}[.)])[ \t]+\[([^\r\n])\](?=[ \t]|$)/u;

class TaskConflict extends Error {}
class TaskReadOnly extends Error {}

export function asTaskToggleRequest(value: unknown): TaskToggleRequest | null {
  if (
    !isRecord(value) ||
    typeof value.path !== 'string' ||
    typeof value.line !== 'number' ||
    !Number.isSafeInteger(value.line) ||
    value.line < 0 ||
    typeof value.expectedLine !== 'string' ||
    typeof value.newLine !== 'string'
  ) {
    return null;
  }
  const { path, line, expectedLine, newLine } = value;
  return { path, line, expectedLine, newLine };
}

function markerEdit(request: TaskToggleRequest): { offset: number; replacement: string } {
  const { expectedLine, newLine } = request;
  const match = TASK.exec(expectedLine);
  if (!match || /[\r\n]/u.test(expectedLine)) throw new Error('Invalid checkbox edit');
  const marker = match[1];
  const offset = match[0].length - 1 - marker.length;
  const replacement = marker === ' ' ? 'x' : ' ';
  if (newLine !== expectedLine.slice(0, offset) + replacement + expectedLine.slice(offset + marker.length)) {
    throw new Error('Invalid checkbox edit');
  }
  return { offset, replacement };
}

function patchTask(data: Buffer, request: TaskToggleRequest): Buffer {
  const { offset, replacement } = markerEdit(request);
  let start = data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf ? 3 : 0;
  let end = start;
  for (let line = 0; line <= request.line; line++) {
    end = start;
    while (end < data.length && data[end] !== 10 && data[end] !== 13) end++;
    if (line === request.line) break;
    if (end === data.length) throw new TaskConflict('The checkbox line no longer exists');
    start = end + (data[end] === 13 && data[end + 1] === 10 ? 2 : 1);
  }
  if (data.toString('utf8', start, end) !== request.expectedLine) {
    throw new TaskConflict('The checkbox line changed on disk');
  }
  // The list prefix is ASCII. Use byte positions to preserve all other bytes, even invalid UTF-8.
  const markerStart = start + offset;
  const markerEnd = data.indexOf(93, markerStart + 1);
  return Buffer.concat([data.subarray(0, markerStart), Buffer.from(replacement), data.subarray(markerEnd)]);
}

export class TaskService {
  private readonly pending = new Map<string, Promise<TaskToggleResult>>();

  async toggle(request: TaskToggleRequest): Promise<TaskToggleResult> {
    try {
      const path = await realpath(request.path);
      const previous = this.pending.get(path);
      const run = () => this.write(path, request).catch(failure);
      const next = previous ? previous.then(run) : run();
      this.pending.set(path, next);
      try {
        return await next;
      } finally {
        if (this.pending.get(path) === next) this.pending.delete(path);
      }
    } catch (error) {
      return failure(error);
    }
  }

  private async write(path: string, request: TaskToggleRequest): Promise<TaskToggleResult> {
    const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
    try {
      const original = await file.stat({ bigint: true });
      if (!original.isFile()) throw new Error('Not a regular file');
      if ((original.mode & 0o222n) === 0n) throw new TaskReadOnly('The file is read-only');
      await access(path, constants.W_OK);
      const updated = patchTask(await file.readFile(), request);
      const mtimeMs = await replaceFile(path, updated, {
        mode: Number(original.mode & 0o7777n),
        beforeRename: async () => {
          const latest = await lstat(path, { bigint: true });
          if (
            original.dev !== latest.dev || original.ino !== latest.ino || original.size !== latest.size ||
            original.mtimeNs !== latest.mtimeNs || original.ctimeNs !== latest.ctimeNs
          ) {
            throw new TaskConflict('The file changed on disk');
          }
        },
      });
      return { ok: true, mtimeMs };
    } finally {
      await file.close();
    }
  }
}

function failure(error: unknown): TaskToggleResult {
  const code = isRecord(error) ? error.code : undefined;
  const message = errorMessage(error);
  if (error instanceof TaskConflict || isMissing(error)) return { ok: false, reason: 'conflict', message };
  if (error instanceof TaskReadOnly || code === 'EACCES' || code === 'EPERM' || code === 'EROFS') {
    return { ok: false, reason: 'readonly', message };
  }
  return { ok: false, reason: 'io', message };
}
