import { describe, expect, it } from 'vitest';
import { parseArgv } from '../../../src/main/cli';

describe('command-line arguments', () => {
  it('resolves each path against the invoking working directory', () => {
    expect(parseArgv(['itzli', 'a.md', '../b.md', '/tmp/c.md'], '/tmp/docs', false)).toEqual({
      paths: ['/tmp/docs/a.md', '/tmp/b.md', '/tmp/c.md'],
      action: 'open',
    });
  });

  it('skips the Electron entry and Chromium flags', () => {
    expect(parseArgv(['electron', '--no-sandbox', 'out/main/index.js', 'a.md', '--ozone-platform=headless'], '/tmp', true))
      .toEqual({ paths: ['/tmp/a.md'], action: 'open' });
  });

  it('accepts a percent-encoded file URL from a desktop launcher', () => {
    expect(parseArgv(['itzli', 'file:///tmp/one%20note.md'], '/', false)).toEqual({
      paths: ['/tmp/one note.md'],
      action: 'open',
    });
  });

  it('recognizes help and version without treating flags as file names', () => {
    expect(parseArgv(['itzli', '--help'], '/', false)).toEqual({ paths: [], action: 'help' });
    expect(parseArgv(['electron', '.', '--version'], '/', true)).toEqual({ paths: [], action: 'version' });
    expect(parseArgv(['itzli', '--', '--help', '-notes.md'], '/', false))
      .toEqual({ paths: ['/--help', '/-notes.md'], action: 'open' });
  });
});
