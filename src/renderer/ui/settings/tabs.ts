/** Settings modal tab renderers (SPEC §5.10). Owner: W6 / agy-c. */
import {
  DEFAULT_SETTINGS,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  ZOOM_MAX,
  ZOOM_MIN,
  type LanguageSetting,
  type PropertiesMode,
  type Settings,
  type ThemeSetting,
} from '../../../shared/settings';
import type { SnippetInfo, ViewMode } from '../../../shared/types';
import { formatHotkey, type Command, type Hotkey } from '../../lib/commands';
import type { AppContext } from '../../lib/context';
import { el } from '../../lib/dom';
import { fuzzyMatch } from '../palette/fuzzy';
import {
  createDropdown,
  createIconButton,
  createSettingHeading,
  createSettingRow,
  createSlider,
  createToggle,
} from './controls';

export type SettingsTabId = 'general' | 'reading' | 'appearance' | 'hotkeys' | 'about';

export interface TabRenderResult {
  sync?(settings: Settings): void;
  cleanup?(): void;
}

/** Hex approximation of the default accent hsl(258 88% 66%). */
export const DEFAULT_ACCENT_HEX = '#8a5cf5';

const DEPENDENCY_LICENSES: readonly { name: string; license: string }[] = [
  { name: 'Electron', license: 'MIT' },
  { name: 'markdown-it / markdown-it-footnote', license: 'MIT' },
  { name: 'yaml', license: 'ISC' },
  { name: 'DOMPurify', license: 'Apache-2.0 / MPL-2.0' },
  { name: 'PrismJS', license: 'MIT' },
  { name: 'MathJax', license: 'Apache-2.0' },
  { name: 'Mermaid', license: 'MIT' },
  { name: 'Lucide', license: 'ISC' },
  { name: 'CodeMirror 6 & Lezer', license: 'MIT' },
  { name: 'chokidar', license: 'MIT' },
];

export function formatCommandHotkeys(hotkeys?: readonly Hotkey[]): string[] {
  if (!hotkeys || hotkeys.length === 0) return [];
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const h of hotkeys) {
    // Skip shifted punctuation fallbacks already represented by their unshifted key.
    if (h.shift && (h.key === '+' || h.key === '_')) continue;
    const label = formatHotkey(h);
    if (!seen.has(label)) {
      seen.add(label);
      labels.push(label);
    }
  }
  return labels;
}

export function renderGeneralTab(ctx: AppContext, container: HTMLElement): TabRenderResult {
  const t = (key: string): string => ctx.i18n.t(key);
  const s = ctx.settings.get();

  const langRow = createSettingRow(container, {
    key: 'language',
    name: t('settings.general.language.name'),
    desc: t('settings.general.language.desc'),
  });
  const langControl = createDropdown<LanguageSetting>(langRow.controlEl, {
    label: t('settings.general.language.name'),
    value: s.language,
    options: [
      { value: 'auto', label: t('settings.general.language.auto') },
      { value: 'pl', label: t('settings.general.language.pl') },
      { value: 'en', label: t('settings.general.language.en') },
    ],
    onChange: (language) => void ctx.settings.update({ language }),
  });

  const restoreRow = createSettingRow(container, {
    key: 'restoreViewState',
    name: t('settings.general.restoreViewState.name'),
    desc: t('settings.general.restoreViewState.desc'),
  });
  const restoreControl = createToggle(restoreRow.controlEl, {
    label: t('settings.general.restoreViewState.name'),
    value: s.restoreViewState,
    onChange: (restoreViewState) => void ctx.settings.update({ restoreViewState }),
  });

  const statusRow = createSettingRow(container, {
    key: 'showStatusBar',
    name: t('settings.general.showStatusBar.name'),
    desc: t('settings.general.showStatusBar.desc'),
  });
  const statusControl = createToggle(statusRow.controlEl, {
    label: t('settings.general.showStatusBar.name'),
    value: s.showStatusBar,
    onChange: (showStatusBar) => void ctx.settings.update({ showStatusBar }),
  });

  return {
    sync(next) {
      langControl.setValue(next.language);
      restoreControl.setValue(next.restoreViewState);
      statusControl.setValue(next.showStatusBar);
    },
  };
}

export function renderReadingTab(ctx: AppContext, container: HTMLElement): TabRenderResult {
  const t = (key: string): string => ctx.i18n.t(key);
  const s = ctx.settings.get();

  const viewRow = createSettingRow(container, {
    key: 'defaultView',
    name: t('settings.reading.defaultView.name'),
    desc: t('settings.reading.defaultView.desc'),
  });
  const defaultViewControl = createDropdown<ViewMode>(viewRow.controlEl, {
    label: t('settings.reading.defaultView.name'),
    value: s.defaultView,
    options: [
      { value: 'reading', label: t('settings.reading.defaultView.reading') },
      { value: 'source', label: t('settings.reading.defaultView.source') },
    ],
    onChange: (defaultView) => void ctx.settings.update({ defaultView }),
  });

  const readableRow = createSettingRow(container, {
    key: 'readableLineLength',
    name: t('settings.reading.readableLineLength.name'),
    desc: t('settings.reading.readableLineLength.desc'),
  });
  const readableControl = createToggle(readableRow.controlEl, {
    label: t('settings.reading.readableLineLength.name'),
    value: s.readableLineLength,
    onChange: (readableLineLength) => void ctx.settings.update({ readableLineLength }),
  });

  const breaksRow = createSettingRow(container, {
    key: 'strictLineBreaks',
    name: t('settings.reading.strictLineBreaks.name'),
    desc: t('settings.reading.strictLineBreaks.desc'),
  });
  const breaksControl = createToggle(breaksRow.controlEl, {
    label: t('settings.reading.strictLineBreaks.name'),
    value: s.strictLineBreaks,
    onChange: (strictLineBreaks) => void ctx.settings.update({ strictLineBreaks }),
  });

  const propsRow = createSettingRow(container, {
    key: 'propertiesInDocument',
    name: t('settings.reading.propertiesInDocument.name'),
    desc: t('settings.reading.propertiesInDocument.desc'),
  });
  const propsControl = createDropdown<PropertiesMode>(propsRow.controlEl, {
    label: t('settings.reading.propertiesInDocument.name'),
    value: s.propertiesInDocument,
    options: [
      { value: 'visible', label: t('settings.reading.propertiesInDocument.visible') },
      { value: 'hidden', label: t('settings.reading.propertiesInDocument.hidden') },
      { value: 'source', label: t('settings.reading.propertiesInDocument.source') },
    ],
    onChange: (propertiesInDocument) => void ctx.settings.update({ propertiesInDocument }),
  });

  const inlineTitleRow = createSettingRow(container, {
    key: 'showInlineTitle',
    name: t('settings.reading.showInlineTitle.name'),
    desc: t('settings.reading.showInlineTitle.desc'),
  });
  const inlineTitleControl = createToggle(inlineTitleRow.controlEl, {
    label: t('settings.reading.showInlineTitle.name'),
    value: s.showInlineTitle,
    onChange: (showInlineTitle) => void ctx.settings.update({ showInlineTitle }),
  });

  const foldHeadingRow = createSettingRow(container, {
    key: 'foldHeading',
    name: t('settings.reading.foldHeading.name'),
    desc: t('settings.reading.foldHeading.desc'),
  });
  const foldHeadingControl = createToggle(foldHeadingRow.controlEl, {
    label: t('settings.reading.foldHeading.name'),
    value: s.foldHeading,
    onChange: (foldHeading) => void ctx.settings.update({ foldHeading }),
  });

  const foldIndentRow = createSettingRow(container, {
    key: 'foldIndent',
    name: t('settings.reading.foldIndent.name'),
    desc: t('settings.reading.foldIndent.desc'),
  });
  const foldIndentControl = createToggle(foldIndentRow.controlEl, {
    label: t('settings.reading.foldIndent.name'),
    value: s.foldIndent,
    onChange: (foldIndent) => void ctx.settings.update({ foldIndent }),
  });

  const guidesRow = createSettingRow(container, {
    key: 'showIndentationGuides',
    name: t('settings.reading.showIndentationGuides.name'),
    desc: t('settings.reading.showIndentationGuides.desc'),
  });
  const guidesControl = createToggle(guidesRow.controlEl, {
    label: t('settings.reading.showIndentationGuides.name'),
    value: s.showIndentationGuides,
    onChange: (showIndentationGuides) => void ctx.settings.update({ showIndentationGuides }),
  });

  const taskRow = createSettingRow(container, {
    key: 'allowTaskToggle',
    name: t('settings.reading.allowTaskToggle.name'),
    desc: t('settings.reading.allowTaskToggle.desc'),
  });
  const taskControl = createToggle(taskRow.controlEl, {
    label: t('settings.reading.allowTaskToggle.name'),
    value: s.allowTaskToggle,
    onChange: (allowTaskToggle) => void ctx.settings.update({ allowTaskToggle }),
  });

  const lineNumRow = createSettingRow(container, {
    key: 'showLineNumbers',
    name: t('settings.reading.showLineNumbers.name'),
    desc: t('settings.reading.showLineNumbers.desc'),
  });
  const lineNumControl = createToggle(lineNumRow.controlEl, {
    label: t('settings.reading.showLineNumbers.name'),
    value: s.showLineNumbers,
    onChange: (showLineNumbers) => void ctx.settings.update({ showLineNumbers }),
  });

  const remoteImgRow = createSettingRow(container, {
    key: 'loadRemoteImages',
    name: t('settings.reading.loadRemoteImages.name'),
    desc: t('settings.reading.loadRemoteImages.desc'),
  });
  const remoteImgControl = createToggle(remoteImgRow.controlEl, {
    label: t('settings.reading.loadRemoteImages.name'),
    value: s.loadRemoteImages,
    onChange: (loadRemoteImages) => void ctx.settings.update({ loadRemoteImages }),
  });

  const iframesRow = createSettingRow(container, {
    key: 'allowIframes',
    name: t('settings.reading.allowIframes.name'),
    desc: t('settings.reading.allowIframes.desc'),
  });
  const iframesControl = createToggle(iframesRow.controlEl, {
    label: t('settings.reading.allowIframes.name'),
    value: s.allowIframes,
    onChange: (allowIframes) => void ctx.settings.update({ allowIframes }),
  });

  return {
    sync(next) {
      defaultViewControl.setValue(next.defaultView);
      readableControl.setValue(next.readableLineLength);
      breaksControl.setValue(next.strictLineBreaks);
      propsControl.setValue(next.propertiesInDocument);
      inlineTitleControl.setValue(next.showInlineTitle);
      foldHeadingControl.setValue(next.foldHeading);
      foldIndentControl.setValue(next.foldIndent);
      guidesControl.setValue(next.showIndentationGuides);
      taskControl.setValue(next.allowTaskToggle);
      lineNumControl.setValue(next.showLineNumbers);
      remoteImgControl.setValue(next.loadRemoteImages);
      iframesControl.setValue(next.allowIframes);
    },
  };
}

export function renderAppearanceTab(ctx: AppContext, container: HTMLElement): TabRenderResult {
  const t = (key: string, vars?: Record<string, string | number>): string => ctx.i18n.t(key, vars);
  const s = ctx.settings.get();
  let disposed = false;

  // Theme
  const themeRow = createSettingRow(container, {
    key: 'theme',
    name: t('settings.appearance.theme.name'),
    desc: t('settings.appearance.theme.desc'),
  });
  const themeControl = createDropdown<ThemeSetting>(themeRow.controlEl, {
    label: t('settings.appearance.theme.name'),
    value: s.theme,
    options: [
      { value: 'system', label: t('settings.appearance.theme.system') },
      { value: 'light', label: t('settings.appearance.theme.light') },
      { value: 'dark', label: t('settings.appearance.theme.dark') },
    ],
    onChange: (theme) => void ctx.settings.update({ theme }),
  });

  // Accent color
  const accentRow = createSettingRow(container, {
    key: 'accentColor',
    name: t('settings.appearance.accentColor.name'),
    desc: t('settings.appearance.accentColor.desc'),
  });
  const colorInput = el('input', {
    cls: 'setting-color-picker',
    attr: {
      type: 'color',
      value: s.accentColor ?? DEFAULT_ACCENT_HEX,
      'aria-label': t('settings.appearance.accentColor.name'),
    },
    parent: accentRow.controlEl,
  });
  const accentResetBtn = createIconButton(accentRow.controlEl, {
    icon: 'rotate-cw',
    label: t('settings.appearance.accentColor.reset'),
    disabled: s.accentColor === null,
    onClick: () => void ctx.settings.update({ accentColor: null }),
  });
  ctx.ui.setTooltip(accentResetBtn, t('settings.appearance.accentColor.reset'));
  colorInput.addEventListener('input', () => {
    accentResetBtn.disabled = false;
    void ctx.settings.update({ accentColor: colorInput.value });
  });

  // Font size
  const fontSizeRow = createSettingRow(container, {
    key: 'fontSize',
    name: t('settings.appearance.fontSize.name'),
    desc: t('settings.appearance.fontSize.desc'),
  });
  const fontSizeControl = createSlider(fontSizeRow.controlEl, {
    label: t('settings.appearance.fontSize.name'),
    min: FONT_SIZE_MIN,
    max: FONT_SIZE_MAX,
    step: 1,
    value: s.fontSize,
    formatValue: (v) => `${v} px`,
    onChange: (fontSize) => void ctx.settings.update({ fontSize }),
  });
  const fontSizeResetBtn = createIconButton(fontSizeRow.controlEl, {
    icon: 'rotate-cw',
    label: t('settings.appearance.fontSize.reset'),
    disabled: s.fontSize === DEFAULT_SETTINGS.fontSize,
    onClick: () => void ctx.settings.update({ fontSize: DEFAULT_SETTINGS.fontSize }),
  });
  ctx.ui.setTooltip(fontSizeResetBtn, t('settings.appearance.fontSize.reset'));

  // Font family inputs with system font datalist
  const fontDatalistId = 'itzli-system-fonts-list';
  const fontDatalist = el('datalist', { attr: { id: fontDatalistId }, parent: container });
  void ctx.api
    .listSystemFonts()
    .then((fonts) => {
      if (disposed || !fontDatalist.isConnected) return;
      const frag = document.createDocumentFragment();
      for (const family of fonts) {
        frag.append(el('option', { attr: { value: family } }));
      }
      fontDatalist.replaceChildren(frag);
    })
    .catch(() => undefined);

  const fontTimers: ReturnType<typeof setTimeout>[] = [];
  const createFontSetting = (
    key: 'interfaceFont' | 'textFont' | 'monospaceFont',
    nameKey: string,
    descKey: string,
  ): { input: HTMLInputElement; resetBtn: HTMLButtonElement } => {
    const row = createSettingRow(container, { key, name: t(nameKey), desc: t(descKey) });
    const input = el('input', {
      cls: 'setting-text-input',
      attr: {
        type: 'text',
        list: fontDatalistId,
        placeholder: t('settings.appearance.fontPlaceholder'),
        value: s[key],
        'aria-label': t(nameKey),
      },
      parent: row.controlEl,
    });
    const resetBtn = createIconButton(row.controlEl, {
      icon: 'rotate-cw',
      label: t('settings.appearance.fontReset'),
      disabled: s[key] === '',
      onClick: () => {
        input.value = '';
        resetBtn.disabled = true;
        void ctx.settings.update({ [key]: '' });
      },
    });
    ctx.ui.setTooltip(resetBtn, t('settings.appearance.fontReset'));

    let timer: ReturnType<typeof setTimeout> | null = null;
    const commit = (): void => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      const nextVal = input.value.trim();
      resetBtn.disabled = nextVal === '';
      if (ctx.settings.get()[key] !== nextVal) {
        void ctx.settings.update({ [key]: nextVal });
      }
    };

    input.addEventListener('input', () => {
      resetBtn.disabled = input.value.trim() === '';
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(commit, 250);
      fontTimers.push(timer);
    });
    input.addEventListener('change', commit);
    return { input, resetBtn };
  };

  const interfaceFontCtrl = createFontSetting(
    'interfaceFont',
    'settings.appearance.interfaceFont.name',
    'settings.appearance.interfaceFont.desc',
  );
  const textFontCtrl = createFontSetting(
    'textFont',
    'settings.appearance.textFont.name',
    'settings.appearance.textFont.desc',
  );
  const monoFontCtrl = createFontSetting(
    'monospaceFont',
    'settings.appearance.monospaceFont.name',
    'settings.appearance.monospaceFont.desc',
  );

  // Zoom level
  const zoomRow = createSettingRow(container, {
    key: 'zoomLevel',
    name: t('settings.appearance.zoomLevel.name'),
    desc: t('settings.appearance.zoomLevel.desc'),
  });
  const formatZoom = (v: number): string => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1));
  const zoomControl = createSlider(zoomRow.controlEl, {
    label: t('settings.appearance.zoomLevel.name'),
    min: ZOOM_MIN,
    max: ZOOM_MAX,
    step: 0.5,
    value: s.zoomLevel,
    formatValue: formatZoom,
    onChange: (zoomLevel) => {
      ctx.api.window.setZoomLevel(zoomLevel);
      void ctx.settings.update({ zoomLevel });
    },
  });
  const zoomResetBtn = createIconButton(zoomRow.controlEl, {
    icon: 'rotate-cw',
    label: t('settings.appearance.zoomLevel.reset'),
    disabled: s.zoomLevel === DEFAULT_SETTINGS.zoomLevel,
    onClick: () => {
      ctx.api.window.setZoomLevel(DEFAULT_SETTINGS.zoomLevel);
      void ctx.settings.update({ zoomLevel: DEFAULT_SETTINGS.zoomLevel });
    },
  });
  ctx.ui.setTooltip(zoomResetBtn, t('settings.appearance.zoomLevel.reset'));

  // CSS snippets section
  const snippetsHeader = createSettingHeading(
    container,
    t('settings.appearance.snippets.heading'),
    t('settings.appearance.snippets.desc', { dir: ctx.initial.snippetsDir }),
  );
  snippetsHeader.itemEl.setAttribute('data-setting-key', 'enabledSnippets');

  const snippetsListEl = el('div', { cls: 'setting-snippets-list', parent: container });
  let latestSnippets: SnippetInfo[] = [];

  const renderSnippetsList = (snippets: readonly SnippetInfo[]): void => {
    latestSnippets = [...snippets].sort((a, b) => a.name.localeCompare(b.name));
    snippetsListEl.replaceChildren();

    if (latestSnippets.length === 0) {
      el('div', {
        cls: 'setting-empty-state',
        text: t('settings.appearance.snippets.empty'),
        parent: snippetsListEl,
      });
      return;
    }

    const enabled = new Set(ctx.settings.get().enabledSnippets);
    for (const snippet of latestSnippets) {
      const row = createSettingRow(snippetsListEl, { name: snippet.name });
      row.itemEl.classList.add('setting-snippet-item');
      row.itemEl.setAttribute('data-snippet-name', snippet.name);
      createToggle(row.controlEl, {
        label: snippet.name,
        value: enabled.has(snippet.name),
        onChange: (isEnabled) => {
          const current = new Set(ctx.settings.get().enabledSnippets);
          if (isEnabled) current.add(snippet.name);
          else current.delete(snippet.name);
          void ctx.settings.update({ enabledSnippets: [...current].sort() });
        },
      });
    }
  };

  const reloadSnippets = async (): Promise<void> => {
    try {
      const list = await ctx.api.listSnippets();
      if (!disposed) renderSnippetsList(list);
    } catch {
      // Ignore transient errors while refreshing snippets.
    }
  };

  const reloadBtn = createIconButton(snippetsHeader.controlEl, {
    icon: 'rotate-cw',
    label: t('settings.appearance.snippets.reload'),
    onClick: () => void reloadSnippets(),
  });
  ctx.ui.setTooltip(reloadBtn, t('settings.appearance.snippets.reload'));

  const openFolderBtn = createIconButton(snippetsHeader.controlEl, {
    icon: 'folder-open',
    label: t('settings.appearance.snippets.openFolder'),
    onClick: () => void ctx.api.openSnippetsFolder(),
  });
  ctx.ui.setTooltip(openFolderBtn, t('settings.appearance.snippets.openFolder'));

  const unsubSnippets = ctx.api.onSnippetsChanged((snippets) => {
    if (!disposed) renderSnippetsList(snippets);
  });
  void reloadSnippets();

  return {
    sync(next) {
      themeControl.setValue(next.theme);
      colorInput.value = next.accentColor ?? DEFAULT_ACCENT_HEX;
      accentResetBtn.disabled = next.accentColor === null;
      fontSizeControl.setValue(next.fontSize);
      fontSizeResetBtn.disabled = next.fontSize === DEFAULT_SETTINGS.fontSize;
      if (document.activeElement !== interfaceFontCtrl.input) {
        interfaceFontCtrl.input.value = next.interfaceFont;
        interfaceFontCtrl.resetBtn.disabled = next.interfaceFont === '';
      }
      if (document.activeElement !== textFontCtrl.input) {
        textFontCtrl.input.value = next.textFont;
        textFontCtrl.resetBtn.disabled = next.textFont === '';
      }
      if (document.activeElement !== monoFontCtrl.input) {
        monoFontCtrl.input.value = next.monospaceFont;
        monoFontCtrl.resetBtn.disabled = next.monospaceFont === '';
      }
      zoomControl.setValue(next.zoomLevel);
      zoomResetBtn.disabled = next.zoomLevel === DEFAULT_SETTINGS.zoomLevel;
      if (latestSnippets.length > 0) renderSnippetsList(latestSnippets);
    },
    cleanup() {
      disposed = true;
      unsubSnippets();
      for (const timer of fontTimers) clearTimeout(timer);
    },
  };
}

export function renderHotkeysTab(ctx: AppContext, container: HTMLElement): TabRenderResult {
  const t = (key: string): string => ctx.i18n.t(key);

  const filterWrap = el('div', { cls: 'setting-hotkeys-toolbar', parent: container });
  const filterInput = el('input', {
    cls: 'setting-hotkeys-filter',
    attr: {
      type: 'search',
      placeholder: t('settings.hotkeys.filterPlaceholder'),
      'aria-label': t('settings.hotkeys.filterPlaceholder'),
      spellcheck: 'false',
    },
    parent: filterWrap,
  });
  el('div', {
    cls: 'setting-hotkeys-note',
    text: t('settings.hotkeys.readOnlyNote'),
    parent: filterWrap,
  });

  const listEl = el('div', { cls: 'setting-hotkeys-list', parent: container });

  interface HotkeyRowData {
    id: string;
    name: string;
    hotkeys: string[];
  }

  const collectEntries = (): HotkeyRowData[] => {
    const commands: Command[] = ctx.commands.list();
    const rows: HotkeyRowData[] = commands.map((cmd) => ({
      id: cmd.id,
      name: cmd.name(),
      hotkeys: formatCommandHotkeys(cmd.hotkeys),
    }));
    rows.push({
      id: 'ui:dismiss',
      name: t('settings.hotkeys.dismiss'),
      hotkeys: ['Esc'],
    });
    rows.sort((a, b) => a.name.localeCompare(b.name, ctx.i18n.lang));
    return rows;
  };

  const entries = collectEntries();

  const draw = (): void => {
    const query = filterInput.value.trim();
    listEl.replaceChildren();

    const filtered = query
      ? entries.filter(
          (entry) =>
            fuzzyMatch(query, entry.name) !== null || entry.hotkeys.some((hk) => fuzzyMatch(query, hk) !== null),
        )
      : entries;

    if (filtered.length === 0) {
      el('div', { cls: 'setting-empty-state', text: t('settings.hotkeys.empty'), parent: listEl });
      return;
    }

    for (const entry of filtered) {
      const row = createSettingRow(listEl, { name: entry.name });
      row.itemEl.classList.add('setting-hotkey-item');
      row.itemEl.setAttribute('data-command-id', entry.id);
      if (entry.hotkeys.length === 0) {
        el('span', { cls: 'setting-hotkey-empty', text: t('settings.hotkeys.none'), parent: row.controlEl });
      } else {
        for (const hk of entry.hotkeys) {
          el('kbd', { cls: 'setting-hotkey', text: hk, parent: row.controlEl });
        }
      }
    }
  };

  filterInput.addEventListener('input', draw);
  draw();
  return {};
}

export function renderAboutTab(ctx: AppContext, container: HTMLElement): TabRenderResult {
  const t = (key: string, vars?: Record<string, string | number>): string => ctx.i18n.t(key, vars);
  const { versions } = ctx.initial;

  const hero = el('div', { cls: 'setting-about-hero', parent: container });
  el('div', { cls: 'setting-about-name', text: 'Itzli', parent: hero });
  el('div', { cls: 'setting-about-tagline', text: t('settings.about.tagline'), parent: hero });
  el('div', {
    cls: 'setting-about-version',
    text: t('settings.about.version', { version: versions.app }),
    parent: hero,
  });

  createSettingHeading(container, t('settings.about.runtimeHeading'));
  const runtimeRows: [string, string][] = [
    [t('settings.about.electron'), versions.electron],
    [t('settings.about.chromium'), versions.chrome],
    [t('settings.about.node'), versions.node],
  ];
  for (const [label, value] of runtimeRows) {
    const row = createSettingRow(container, { name: label });
    el('code', { cls: 'setting-about-value', text: value, parent: row.controlEl });
  }

  createSettingHeading(container, t('settings.about.licensesHeading'), t('settings.about.licensesDesc'));
  const licenseList = el('div', { cls: 'setting-about-licenses', parent: container });
  for (const dep of DEPENDENCY_LICENSES) {
    const row = createSettingRow(licenseList, { name: dep.name });
    row.itemEl.classList.add('setting-license-item');
    el('span', { cls: 'setting-license-badge', text: dep.license, parent: row.controlEl });
  }

  return {};
}
