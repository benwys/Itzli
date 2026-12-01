import type { Settings, SettingsPatch } from './settings';
import type {
  DocumentEvent,
  InitialState,
  PdfExportOptions,
  RecentFile,
  SnippetInfo,
  TaskToggleRequest,
  TaskToggleResult,
  Unsubscribe,
  ViewState,
} from './types';

/** The only bridge between the renderer and the main process (exposed as `window.itzli` by the preload). */
export interface ItzliApi {
  getInitialState(): Promise<InitialState>;
  onDocument(cb: (e: DocumentEvent) => void): Unsubscribe;
  openFileDialog(opts?: { newWindow?: boolean }): Promise<void>;
  openPath(path: string, opts?: { newWindow?: boolean }): Promise<void>;
  reloadDocument(): Promise<void>;
  toggleTask(req: TaskToggleRequest): Promise<TaskToggleResult>;
  /** Looks up `![[name]]` targets in the document folder and its subfolders. Returns an absolute path or null. */
  findAsset(docPath: string, name: string): Promise<string | null>;
  getRecentFiles(): Promise<RecentFile[]>;
  removeRecentFile(path: string): Promise<void>;
  clearRecentFiles(): Promise<void>;
  getSettings(): Promise<Settings>;
  updateSettings(patch: SettingsPatch): Promise<Settings>;
  onSettingsChanged(cb: (s: Settings) => void): Unsubscribe;
  saveViewState(path: string, state: ViewState): void;
  listSnippets(): Promise<SnippetInfo[]>;
  onSnippetsChanged(cb: (snippets: SnippetInfo[]) => void): Unsubscribe;
  openSnippetsFolder(): Promise<void>;
  pickPdfPath(defaultName: string): Promise<string | null>;
  printToPdf(path: string, opts: PdfExportOptions): Promise<{ ok: true } | { ok: false; message: string }>;
  print(): Promise<void>;
  /** Opens http/https/mailto URLs in the system browser. Returns false for rejected URLs. */
  openExternal(url: string): Promise<boolean>;
  showItemInFolder(path: string): Promise<void>;
  clipboardWriteText(text: string): Promise<void>;
  clipboardWriteImage(src: string): Promise<void>;
  listSystemFonts(): Promise<string[]>;
  /** Absolute path of a File from a drag & drop event (webUtils.getPathForFile). */
  getPathForFile(file: File): string;
  window: {
    newWindow(): void;
    close(): void;
    quit(): void;
    toggleFullscreen(): void;
    toggleDevTools(): void;
    setZoomLevel(level: number): void;
    getZoomLevel(): number;
  };
}
