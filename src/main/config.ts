import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function writeAtomically(path: string, content: string): void {
  const temporary = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`);
  try {
    writeFileSync(temporary, content, { flag: 'wx', mode: 0o600 });
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
  }
}

/** Keep the last readable version as a backup, including when recovering from a corrupt primary. */
export class JsonConfig {
  private knownGood: string | null = null;

  constructor(private readonly path: string) {}

  read(): unknown {
    for (const path of [this.path, `${this.path}.bak`]) {
      try {
        const text = readFileSync(path, 'utf8');
        const value: unknown = JSON.parse(text);
        if (!isRecord(value)) continue;
        this.knownGood = text;
        return value;
      } catch {
        // Both a missing file and invalid JSON allow recovery from the backup.
      }
    }
    return undefined;
  }

  write<T extends { version: 1 }>(value: T): void {
    const next = `${JSON.stringify(value, null, 2)}\n`;
    mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
    if (this.knownGood !== null && this.knownGood !== next) {
      writeAtomically(`${this.path}.bak`, this.knownGood);
    }
    writeAtomically(this.path, next);
    this.knownGood = next;
  }
}
