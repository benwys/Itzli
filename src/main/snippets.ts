import { mkdir, readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { watch } from 'chokidar';
import { shell } from 'electron';
import type { SnippetInfo } from '../shared/types';

function isCss(name: string): boolean {
  return extname(name).toLowerCase() === '.css';
}

export class Snippets {
  private revision = 0;

  constructor(
    private readonly directory: string,
    private readonly publish: (snippets: SnippetInfo[]) => void,
  ) {}

  async refresh(): Promise<SnippetInfo[]> {
    const revision = ++this.revision;
    const entries = await readdir(this.directory, { withFileTypes: true }).catch(() => []);
    const names = entries
      .filter((entry) => entry.isFile() && isCss(entry.name))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b, 'en'));
    const snippets = await Promise.all(names.map(async (name) => {
      try {
        return { name, css: await readFile(join(this.directory, name), 'utf8') };
      } catch {
        return null;
      }
    }));
    const current = snippets.filter((snippet): snippet is SnippetInfo => snippet !== null);
    if (revision === this.revision) this.publish(current);
    return current;
  }

  async observe(): Promise<() => void> {
    await this.ensureDirectory();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = (): void => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void this.refresh().catch((error: unknown) => console.error('Could not reload CSS snippets', error));
      }, 50);
    };
    const watcher = watch(this.directory, { depth: 0, ignoreInitial: true })
      .on('ready', schedule)
      .on('all', (_event, path) => {
        if (path === this.directory || isCss(path)) schedule();
      })
      .on('error', (error) => console.error('Could not watch CSS snippets', error));

    return () => {
      this.revision++;
      clearTimeout(timer);
      void watcher.close().catch((error: unknown) => console.error('Could not stop watching CSS snippets', error));
    };
  }

  async openFolder(): Promise<void> {
    await this.ensureDirectory();
    const error = await shell.openPath(this.directory);
    if (error) throw new Error(error);
  }

  private async ensureDirectory(): Promise<void> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
  }
}
