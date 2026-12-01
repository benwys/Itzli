import { describe, expect, it } from 'vitest';

async function loadReadFileSync(): Promise<(path: URL, encoding: 'utf8') => string> {
  const specifier = ['node', 'fs'].join(':');
  const mod: unknown = await import(/* @vite-ignore */ specifier);
  if (typeof mod === 'object' && mod !== null && 'readFileSync' in mod && typeof mod.readFileSync === 'function') {
    return mod.readFileSync as (path: URL, encoding: 'utf8') => string;
  }
  throw new Error('node:fs readFileSync unavailable in Vitest node environment');
}

const readFileSync = await loadReadFileSync();
const readStyle = (file: string): string =>
  readFileSync(new URL(`../../../src/renderer/styles/${file}`, import.meta.url), 'utf8');

const calloutsCss = readStyle('callouts.css');
const codeCss = readStyle('code.css');
const propertiesCss = readStyle('properties.css');
const componentsCss = readStyle('components.css');
const printCss = readStyle('print.css');

describe('M2 stylesheets integrity', () => {
  it('has balanced braces and non-empty rules across all M2 stylesheets', () => {
    for (const [name, css] of [
      ['callouts.css', calloutsCss],
      ['code.css', codeCss],
      ['properties.css', propertiesCss],
      ['components.css', componentsCss],
      ['print.css', printCss],
    ] as const) {
      const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"[^"]*"|'[^']*'/g, '');
      const opens = (stripped.match(/\{/g) ?? []).length;
      const closes = (stripped.match(/\}/g) ?? []).length;
      expect(opens, `${name} balanced braces`).toBe(closes);
      expect(opens, `${name} non-empty`).toBeGreaterThan(0);
    }
  });
});

describe('callouts.css (SPEC §5.2.14, §5.3 I-03, §7.3.1)', () => {
  it('maps all 13 callout types and all documented aliases', () => {
    const typesAndAliases = [
      'note',
      'abstract',
      'summary',
      'tldr',
      'info',
      'todo',
      'tip',
      'hint',
      'important',
      'success',
      'check',
      'done',
      'question',
      'help',
      'faq',
      'warning',
      'caution',
      'attention',
      'failure',
      'fail',
      'missing',
      'danger',
      'error',
      'bug',
      'example',
      'quote',
      'cite',
    ];
    for (const type of typesAndAliases) {
      expect(calloutsCss, `missing callout type ${type}`).toContain(`[data-callout='${type}']`);
    }
  });

  it('styles callout structure and folding states', () => {
    for (const sel of [
      '.callout',
      '.callout.is-collapsible',
      '.callout.is-collapsed',
      '.callout-title',
      '.callout-icon',
      '.callout-title-inner',
      '.callout-fold',
      '.callout-content',
    ]) {
      expect(calloutsCss, `missing ${sel}`).toContain(sel);
    }
  });
});

describe('code.css (SPEC §5.2.8, §5.3 I-05, §7.5)', () => {
  it('maps Prism tokens strictly to SPEC §7.5 --code-* variables', () => {
    const codeTokens = [
      '--code-background',
      '--code-normal',
      '--code-comment',
      '--code-function',
      '--code-important',
      '--code-keyword',
      '--code-operator',
      '--code-property',
      '--code-punctuation',
      '--code-string',
      '--code-tag',
      '--code-value',
    ];
    for (const token of codeTokens) {
      expect(codeCss, `missing ${token}`).toContain(`var(${token})`);
    }
    expect(codeCss).toContain('button.copy-code-button');
    expect(codeCss).toContain('.is-copied');
    expect(codeCss).toContain('.frontmatter-source');
  });
});

describe('properties.css (SPEC §5.4, §7.3.2)', () => {
  it('styles all SPEC §7.3.2 metadata classes and invalid YAML state', () => {
    const required = [
      '.show-properties',
      '.metadata-container',
      '.metadata-properties-heading',
      '.metadata-properties-title',
      '.metadata-content',
      '.metadata-properties',
      '.metadata-property',
      '.metadata-property-key',
      '.metadata-property-icon',
      '.metadata-property-key-text',
      '.metadata-property-value',
      '.metadata-property-value-text',
      '.mod-number',
      '.is-empty',
      '.multi-select-container',
      '.multi-select-pill',
      '.multi-select-pill.is-tag',
      '.multi-select-pill-content',
      '.metadata-input-checkbox',
      '.metadata-error',
    ];
    for (const sel of required) {
      expect(propertiesCss, `missing ${sel}`).toContain(sel);
    }
  });
});

describe('components.css (SPEC §7.3.3)', () => {
  it('styles all SPEC §7.3.3 application chrome, controls, overlays, and settings classes', () => {
    const required = [
      'button.mod-cta',
      '.clickable-icon',
      'select.dropdown',
      '.checkbox-container',
      '.checkbox-container.is-enabled',
      "input[type='range'].slider",
      '.view-header',
      '.view-header-title-parent',
      '.view-header-breadcrumb-separator',
      '.view-header-title',
      '.status-bar',
      '.status-bar-item',
      '.tree-item-self',
      '.tree-item-icon.collapse-icon',
      '.tree-item-inner',
      '.tree-item-children',
      '.menu',
      '.menu-item',
      '.menu-item.is-disabled',
      '.menu-item.is-checked',
      '.menu-separator',
      '.modal-bg',
      '.modal',
      '.modal-close-button',
      '.modal-title',
      '.modal-content',
      '.modal.mod-settings',
      '.vertical-tab-header',
      '.vertical-tab-nav-item',
      '.vertical-tab-content',
      '.setting-item',
      '.setting-item-info',
      '.setting-item-name',
      '.setting-item-description',
      '.setting-item-control',
      '.prompt',
      '.prompt-input',
      '.prompt-results',
      '.suggestion-item',
      '.suggestion-highlight',
      '.suggestion-hotkey',
      '.notice',
      '.notice.mod-error',
      '.notice.mod-warning',
      '.tooltip',
      '.popover.hover-popover',
      '.document-search-container',
      '.document-search',
      '.document-search-input',
      '.document-search-count',
      '.document-search-buttons',
      '.document-search-button',
      '.welcome-screen',
      '.welcome-recent-list',
      '.welcome-recent-item',
      '.drop-overlay',
    ];
    for (const sel of required) {
      expect(componentsCss, `missing ${sel}`).toContain(sel);
    }
  });
});

describe('print.css (SPEC §5.12)', () => {
  it('forces light palette, hides UI chrome, and expands folded sections in print/PDF export', () => {
    expect(printCss).toContain('@media print');
    expect(printCss).toContain('body.is-printing');
    expect(printCss).toContain('print-color-adjust: exact');
    expect(printCss).toContain('body.theme-dark');
    expect(printCss).toContain('--color-base-00: #ffffff');
    expect(printCss).toContain('.view-header');
    expect(printCss).toContain('.status-bar');
    expect(printCss).toContain('.workspace-split.mod-right-split');
    expect(printCss).toContain('.copy-code-button');
    expect(printCss).toContain('.fold-hidden');
    expect(printCss).toContain('.callout.is-collapsed > .callout-content');
  });
});
