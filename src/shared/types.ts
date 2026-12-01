import type { Settings } from './settings';

export type ViewMode = 'reading' | 'source';
export type Unsubscribe = () => void;

/** A Markdown document as delivered by the main process. `content` is UTF-8 without BOM, EOL normalized to "\n". */
export interface DocumentPayload {
  path: string;
  fileName: string;
  name: string;
  dir: string;
  content: string;
  eol: '\n' | '\r\n';
  hasBom: boolean;
  mtimeMs: number;
  size: number;
}

export interface ViewState {
  scrollLine: number;
  scrollOffset: number;
  mode: ViewMode;
  updatedAt: number;
}

export type DocumentEvent =
  | { type: 'loaded'; doc: DocumentPayload; viewState: ViewState | null }
  | { type: 'changed'; doc: DocumentPayload }
  | { type: 'deleted'; path: string }
  | { type: 'error'; path: string; message: string };

export interface TaskToggleRequest {
  path: string;
  /** 0-based source line (after EOL normalization, including frontmatter). */
  line: number;
  expectedLine: string;
  newLine: string;
}

export type TaskToggleResult =
  | { ok: true; mtimeMs: number }
  | { ok: false; reason: 'conflict' | 'readonly' | 'io'; message: string };

export type PdfPageSize = 'A3' | 'A4' | 'A5' | 'Legal' | 'Letter' | 'Tabloid';
export type PdfMargin = 'default' | 'minimal' | 'none';

export interface PdfExportOptions {
  pageSize: PdfPageSize;
  landscape: boolean;
  margin: PdfMargin;
  downscalePercent: number;
  includeFileName: boolean;
}

export interface RecentFile {
  path: string;
  name: string;
  dir: string;
  openedAt: number;
  exists: boolean;
}

export interface SnippetInfo {
  name: string;
  css: string;
}

export interface AppVersions {
  app: string;
  electron: string;
  chrome: string;
  node: string;
}

export interface InitialState {
  windowId: number;
  doc: DocumentPayload | null;
  viewState: ViewState | null;
  /** Set when the window was opened for a path that could not be read. */
  error: { path: string; message: string } | null;
  settings: Settings;
  locale: string;
  platform: string;
  versions: AppVersions;
  snippetsDir: string;
}
