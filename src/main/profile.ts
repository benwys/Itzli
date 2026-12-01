import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { isAbsolute, join, normalize } from 'node:path';
import { basename, dirname } from '../shared/paths';
import { applySettingsPatch, normalizeSettings } from '../shared/settings';
import type { Settings } from '../shared/settings';
import type { RecentFile, ViewState } from '../shared/types';
import { isRecord, JsonConfig } from './config';

const RECENT_LIMIT = 20;
const VIEW_STATE_LIMIT = 500;

interface RecentEntry {
  path: string;
  openedAt: number;
}

export interface WindowState {
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
}

export function asAbsolutePath(value: unknown): string | null {
  return typeof value === 'string' && !value.includes('\0') && isAbsolute(value) ? normalize(value) : null;
}

function readViewState(value: unknown): ViewState | null {
  if (
    !isRecord(value) ||
    typeof value.scrollLine !== 'number' ||
    !Number.isSafeInteger(value.scrollLine) ||
    value.scrollLine < 0 ||
    typeof value.scrollOffset !== 'number' ||
    !Number.isFinite(value.scrollOffset) ||
    (value.mode !== 'reading' && value.mode !== 'source') ||
    typeof value.updatedAt !== 'number' ||
    !Number.isFinite(value.updatedAt)
  ) {
    return null;
  }
  const { scrollLine, scrollOffset, mode, updatedAt } = value;
  return { scrollLine, scrollOffset, mode, updatedAt };
}

function readWindowState(value: unknown): WindowState | null {
  if (!isRecord(value)) return null;
  const { x, y, width, height, maximized } = value;
  if (
    typeof x !== 'number' || !Number.isSafeInteger(x) ||
    typeof y !== 'number' || !Number.isSafeInteger(y) ||
    typeof width !== 'number' || !Number.isSafeInteger(width) || width < 1 ||
    typeof height !== 'number' || !Number.isSafeInteger(height) || height < 1 ||
    typeof maximized !== 'boolean'
  ) {
    return null;
  }
  return { x, y, width, height, maximized };
}

export class Profile {
  private readonly settingsConfig: JsonConfig;
  private readonly recentConfig: JsonConfig;
  private readonly viewConfig: JsonConfig;
  private readonly windowConfig: JsonConfig;
  private readonly viewStates = new Map<string, ViewState>();
  private recent: RecentEntry[] = [];
  private viewWriteTimer: ReturnType<typeof setTimeout> | null = null;
  readonly snippetsDir: string;
  settings: Settings;
  windowState: WindowState | null;

  constructor(root: string) {
    this.settingsConfig = new JsonConfig(join(root, 'settings.json'));
    this.recentConfig = new JsonConfig(join(root, 'recent.json'));
    this.viewConfig = new JsonConfig(join(root, 'view-state.json'));
    this.windowConfig = new JsonConfig(join(root, 'window-state.json'));
    this.snippetsDir = join(root, 'snippets');

    this.settings = normalizeSettings(this.settingsConfig.read());
    this.windowState = readWindowState(this.windowConfig.read());

    const recent = this.recentConfig.read();
    if (isRecord(recent) && Array.isArray(recent.files)) {
      for (const entry of recent.files) {
        if (!isRecord(entry)) continue;
        const path = asAbsolutePath(entry.path);
        if (!path || typeof entry.openedAt !== 'number' || !Number.isFinite(entry.openedAt)) continue;
        if (this.recent.some((file) => file.path === path)) continue;
        this.recent.push({ path, openedAt: entry.openedAt });
        if (this.recent.length === RECENT_LIMIT) break;
      }
    }

    const views = this.viewConfig.read();
    if (isRecord(views) && Array.isArray(views.entries)) {
      for (const entry of views.entries.slice(-VIEW_STATE_LIMIT)) {
        if (!isRecord(entry)) continue;
        const path = asAbsolutePath(entry.path);
        const state = readViewState(entry.state);
        if (path && state) this.viewStates.set(path, state);
      }
    }
  }

  updateSettings(patch: unknown): Settings {
    if (!isRecord(patch)) return this.settings;
    const next = applySettingsPatch(this.settings, patch);
    this.settingsConfig.write(next);
    this.settings = next;
    return next;
  }

  async getRecentFiles(): Promise<RecentFile[]> {
    return Promise.all(this.recent.map(async (entry) => {
      let exists = false;
      try {
        if ((await stat(entry.path)).isFile()) {
          await access(entry.path, constants.R_OK);
          exists = true;
        }
      } catch {
        // Missing and inaccessible entries remain visible but disabled.
      }
      return { ...entry, name: basename(entry.path), dir: dirname(entry.path), exists };
    }));
  }

  recordRecent(path: string): void {
    const files = [{ path, openedAt: Date.now() }, ...this.recent.filter((file) => file.path !== path)];
    this.writeRecent(files.slice(0, RECENT_LIMIT));
  }

  removeRecent(path: string): void {
    this.writeRecent(this.recent.filter((file) => file.path !== path));
  }

  clearRecent(): void {
    this.writeRecent([]);
  }

  private writeRecent(files: RecentEntry[]): void {
    this.recentConfig.write({ version: 1, files });
    this.recent = files;
  }

  getViewState(path: string): ViewState | null {
    if (!this.settings.restoreViewState) return null;
    const state = this.viewStates.get(path);
    if (!state) return null;
    this.touchViewState(path, state);
    return state;
  }

  saveViewState(path: string, value: unknown): void {
    const state = readViewState(value);
    if (state) this.touchViewState(path, state);
  }

  private touchViewState(path: string, state: ViewState): void {
    this.viewStates.delete(path);
    this.viewStates.set(path, state);
    if (this.viewStates.size > VIEW_STATE_LIMIT) {
      const oldest = this.viewStates.keys().next();
      if (!oldest.done) this.viewStates.delete(oldest.value);
    }
    if (this.viewWriteTimer) clearTimeout(this.viewWriteTimer);
    this.viewWriteTimer = setTimeout(() => this.flush(), 250);
  }

  flush(): void {
    if (!this.viewWriteTimer) return;
    clearTimeout(this.viewWriteTimer);
    this.viewWriteTimer = null;
    const entries = Array.from(this.viewStates, ([path, state]) => ({ path, state }));
    try {
      this.viewConfig.write({ version: 1, entries });
    } catch (error) {
      console.error('Could not save view state', error);
    }
  }

  saveWindowState(state: WindowState): void {
    this.windowState = state;
    try {
      this.windowConfig.write({ version: 1, ...state });
    } catch (error) {
      console.error('Could not save window geometry', error);
    }
  }
}
