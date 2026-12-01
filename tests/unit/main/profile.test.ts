import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Profile } from '../../../src/main/profile';
import { DEFAULT_SETTINGS } from '../../../src/shared/settings';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'itzli-profile-'));
});
afterEach(() => rmSync(root, { force: true, recursive: true }));

describe('profile configuration', () => {
  it('normalizes legacy settings and invalid fields and merges nested patches', () => {
    expect(new Profile(root).settings).toEqual(DEFAULT_SETTINGS);
    writeFileSync(join(root, 'settings.json'), JSON.stringify({
      language: 'pl',
      zoomLevel: 'extreme',
      outline: { visible: false },
      unknownKey: true,
    }));
    const profile = new Profile(root);
    expect(profile.settings).toMatchObject({ version: 1, language: 'pl', zoomLevel: 0 });
    expect(profile.settings).not.toHaveProperty('unknownKey');
    expect(profile.updateSettings({ outline: { width: 350 } }).outline).toEqual({ visible: false, width: 350 });
    expect(new Profile(root).settings).toEqual(profile.settings);
  });

  it('recovers the last valid backup and preserves it when repairing the primary', () => {
    const path = join(root, 'settings.json');
    const before = new Profile(root);
    before.updateSettings({ theme: 'dark' });
    before.updateSettings({ theme: 'light' });

    writeFileSync(path, '{ truncated');
    const recovered = new Profile(root);
    expect(recovered.settings.theme).toBe('dark');
    recovered.updateSettings({ fontSize: 22 });
    expect(new Profile(root).settings).toMatchObject({ theme: 'dark', fontSize: 22 });
    expect(JSON.parse(readFileSync(`${path}.bak`, 'utf8'))).toMatchObject({ theme: 'dark', version: 1 });

    writeFileSync(path, '');
    writeFileSync(`${path}.bak`, 'null');
    expect(new Profile(root).settings).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps 20 unique recent files and marks missing paths', async () => {
    const profile = new Profile(root);
    for (let i = 0; i < 21; i++) profile.recordRecent(join(root, `doc-${i}.md`));
    const existing = join(root, 'doc-2.md');
    writeFileSync(existing, '# Document');
    profile.recordRecent(existing);
    const reopened = new Profile(root);
    const recent = await reopened.getRecentFiles();
    expect(recent).toHaveLength(20);
    expect(recent[0]).toMatchObject({ path: existing, name: 'doc-2.md', dir: root, exists: true });
    expect(recent[1]).toMatchObject({ name: 'doc-20.md', exists: false });
    expect(recent.some(({ name }) => name === 'doc-0.md')).toBe(false);
    reopened.removeRecent(existing);
    expect((await reopened.getRecentFiles()).some(({ path }) => path === existing)).toBe(false);
    reopened.clearRecent();
    expect(await new Profile(root).getRecentFiles()).toEqual([]);
  });

  it('persists 500 view states and evicts the least recently used entry', () => {
    const profile = new Profile(root);
    const view = { mode: 'source', scrollLine: 3, scrollOffset: 4, updatedAt: 123 };
    for (let i = 0; i < 500; i++) profile.saveViewState(`/view-${i}.md`, view);
    expect(profile.getViewState('/view-0.md')).toEqual(view);
    profile.saveViewState('/new.md', view);
    profile.flush();
    const reopened = new Profile(root);
    expect(reopened.getViewState('/view-0.md')).toEqual(view);
    expect(reopened.getViewState('/view-1.md')).toBeNull();
    expect(reopened.getViewState('/new.md')).toEqual(view);
    reopened.updateSettings({ restoreViewState: false });
    expect(reopened.getViewState('/new.md')).toBeNull();
    reopened.flush();
  });

  it('persists window bounds and falls back on invalid geometry', () => {
    const state = { x: 10, y: -20, width: 640, height: 480, maximized: true };
    const profile = new Profile(root);
    profile.saveWindowState(state);
    expect(new Profile(root).windowState).toEqual(state);
    writeFileSync(join(root, 'window-state.json'), '{"version":1,"width":0}');
    expect(new Profile(root).windowState).toBeNull();
  });
});
