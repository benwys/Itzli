import type { PdfExportOptions, ViewMode } from './types';

export type ThemeSetting = 'system' | 'light' | 'dark';
export type LanguageSetting = 'auto' | 'pl' | 'en';
export type PropertiesMode = 'visible' | 'hidden' | 'source';

export interface Settings {
  version: 1;
  language: LanguageSetting;
  restoreViewState: boolean;
  showStatusBar: boolean;
  defaultView: ViewMode;
  readableLineLength: boolean;
  strictLineBreaks: boolean;
  propertiesInDocument: PropertiesMode;
  showInlineTitle: boolean;
  foldHeading: boolean;
  foldIndent: boolean;
  showIndentationGuides: boolean;
  allowTaskToggle: boolean;
  showLineNumbers: boolean;
  loadRemoteImages: boolean;
  allowIframes: boolean;
  theme: ThemeSetting;
  /** `#rrggbb` or null for the default accent hsl(258 88% 66%). */
  accentColor: string | null;
  fontSize: number;
  interfaceFont: string;
  textFont: string;
  monospaceFont: string;
  zoomLevel: number;
  enabledSnippets: string[];
  outline: { visible: boolean; width: number };
  propertiesCollapsed: boolean;
  pdf: PdfExportOptions;
  /** Most recently used command ids (command palette), newest first. */
  commandHistory: string[];
}

export const FONT_SIZE_MIN = 10;
export const FONT_SIZE_MAX = 30;
export const ZOOM_MIN = -3;
export const ZOOM_MAX = 5;
export const OUTLINE_WIDTH_MIN = 180;
export const OUTLINE_WIDTH_MAX = 600;

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  language: 'auto',
  restoreViewState: true,
  showStatusBar: true,
  defaultView: 'reading',
  readableLineLength: true,
  strictLineBreaks: false,
  propertiesInDocument: 'visible',
  showInlineTitle: true,
  foldHeading: true,
  foldIndent: true,
  showIndentationGuides: true,
  allowTaskToggle: true,
  showLineNumbers: false,
  loadRemoteImages: true,
  allowIframes: true,
  theme: 'system',
  accentColor: null,
  fontSize: 16,
  interfaceFont: '',
  textFont: '',
  monospaceFont: '',
  zoomLevel: 0,
  enabledSnippets: [],
  outline: { visible: true, width: 280 },
  propertiesCollapsed: false,
  pdf: { pageSize: 'A4', landscape: false, margin: 'default', downscalePercent: 100, includeFileName: true },
  commandHistory: [],
};

export type SettingsPatch = {
  [K in keyof Settings]?: Settings[K] extends unknown[]
    ? Settings[K]
    : Settings[K] extends object
      ? Partial<Settings[K]>
      : Settings[K];
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
const str = (v: unknown, d: string): string => (typeof v === 'string' ? v : d);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], d: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : d;
const num = (v: unknown, d: number, min: number, max: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d;
const strList = (v: unknown, d: string[]): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : d;

/** Validates untrusted settings JSON field by field; invalid or missing fields fall back to defaults. */
export function normalizeSettings(raw: unknown): Settings {
  const r: Obj = isObj(raw) ? raw : {};
  const d = DEFAULT_SETTINGS;
  const outline: Obj = isObj(r.outline) ? r.outline : {};
  const pdf: Obj = isObj(r.pdf) ? r.pdf : {};
  const accent =
    typeof r.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(r.accentColor) ? r.accentColor.toLowerCase() : null;
  return {
    version: 1,
    language: oneOf(r.language, ['auto', 'pl', 'en'] as const, d.language),
    restoreViewState: bool(r.restoreViewState, d.restoreViewState),
    showStatusBar: bool(r.showStatusBar, d.showStatusBar),
    defaultView: oneOf(r.defaultView, ['reading', 'source'] as const, d.defaultView),
    readableLineLength: bool(r.readableLineLength, d.readableLineLength),
    strictLineBreaks: bool(r.strictLineBreaks, d.strictLineBreaks),
    propertiesInDocument: oneOf(r.propertiesInDocument, ['visible', 'hidden', 'source'] as const, d.propertiesInDocument),
    showInlineTitle: bool(r.showInlineTitle, d.showInlineTitle),
    foldHeading: bool(r.foldHeading, d.foldHeading),
    foldIndent: bool(r.foldIndent, d.foldIndent),
    showIndentationGuides: bool(r.showIndentationGuides, d.showIndentationGuides),
    allowTaskToggle: bool(r.allowTaskToggle, d.allowTaskToggle),
    showLineNumbers: bool(r.showLineNumbers, d.showLineNumbers),
    loadRemoteImages: bool(r.loadRemoteImages, d.loadRemoteImages),
    allowIframes: bool(r.allowIframes, d.allowIframes),
    theme: oneOf(r.theme, ['system', 'light', 'dark'] as const, d.theme),
    accentColor: accent,
    fontSize: Math.round(num(r.fontSize, d.fontSize, FONT_SIZE_MIN, FONT_SIZE_MAX)),
    interfaceFont: str(r.interfaceFont, d.interfaceFont),
    textFont: str(r.textFont, d.textFont),
    monospaceFont: str(r.monospaceFont, d.monospaceFont),
    zoomLevel: num(r.zoomLevel, d.zoomLevel, ZOOM_MIN, ZOOM_MAX),
    enabledSnippets: strList(r.enabledSnippets, d.enabledSnippets),
    outline: {
      visible: bool(outline.visible, d.outline.visible),
      width: Math.round(num(outline.width, d.outline.width, OUTLINE_WIDTH_MIN, OUTLINE_WIDTH_MAX)),
    },
    propertiesCollapsed: bool(r.propertiesCollapsed, d.propertiesCollapsed),
    pdf: {
      pageSize: oneOf(pdf.pageSize, ['A3', 'A4', 'A5', 'Legal', 'Letter', 'Tabloid'] as const, d.pdf.pageSize),
      landscape: bool(pdf.landscape, d.pdf.landscape),
      margin: oneOf(pdf.margin, ['default', 'minimal', 'none'] as const, d.pdf.margin),
      downscalePercent: Math.round(num(pdf.downscalePercent, d.pdf.downscalePercent, 10, 100)),
      includeFileName: bool(pdf.includeFileName, d.pdf.includeFileName),
    },
    commandHistory: strList(r.commandHistory, d.commandHistory).slice(0, 50),
  };
}

/** Merges a patch (nested objects shallow-merged) and re-validates the result. */
export function applySettingsPatch(base: Settings, patch: SettingsPatch): Settings {
  const merged: Obj = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const current = (base as unknown as Obj)[key];
    merged[key] = isObj(current) && isObj(value) ? { ...current, ...value } : value;
  }
  return normalizeSettings(merged);
}
