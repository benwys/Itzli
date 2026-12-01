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

const baseCss = readStyle('base.css');
const markdownCss = readStyle('markdown.css');
const themeDarkCss = readStyle('theme-dark.css');
const themeLightCss = readStyle('theme-light.css');
const tokensCss = readStyle('tokens.css');

/** Extracts `--name: value;` declarations from a CSS file (stripping comments). */
function parseCustomProperties(css: string): Record<string, string> {
  const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const props: Record<string, string> = {};
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(cleaned)) !== null) {
    props[match[1]] = match[2].replace(/\s+/g, ' ').trim();
  }
  return props;
}

type Rgb = [number, number, number];

function hexToRgb(hex: string): Rgb {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`Invalid hex color: ${hex}`);
  const n = Number.parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hslToRgb(h: number, sPercent: number, lPercent: number): Rgb {
  const s = Math.max(0, Math.min(100, sPercent)) / 100;
  const l = Math.max(0, Math.min(100, lPercent)) / 100;
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let rgb: Rgb;
  if (hue < 60) rgb = [c, x, 0];
  else if (hue < 120) rgb = [x, c, 0];
  else if (hue < 180) rgb = [0, c, x];
  else if (hue < 240) rgb = [0, x, c];
  else if (hue < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return [Math.round((rgb[0] + m) * 255), Math.round((rgb[1] + m) * 255), Math.round((rgb[2] + m) * 255)];
}

function relativeLuminance([r, g, b]: Rgb): number {
  const linear = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Resolves simple `var(...)` chains and `hsl(...)` with `calc(...)` against a token map. */
function resolveColor(name: string, props: Record<string, string>, depth = 0): Rgb {
  if (depth > 10) throw new Error(`Cyclic CSS var: ${name}`);
  const raw = props[name];
  if (!raw) throw new Error(`Missing CSS var: ${name}`);
  if (raw.startsWith('#')) return hexToRgb(raw);
  const varMatch = /^var\((--[a-z0-9-]+)\)$/i.exec(raw);
  if (varMatch) return resolveColor(varMatch[1], props, depth + 1);
  if (raw.startsWith('hsl(')) {
    const inner = raw.slice(4, -1);
    const parts = inner.split(',').map((p) => p.trim());
    const evalExpr = (expr: string): number => {
      const substituted = expr.replace(/var\((--[a-z0-9-]+)\)/gi, (_m, k: string) => {
        const val = props[k];
        if (!val) throw new Error(`Missing CSS var in calc: ${k}`);
        return val.replace(/%$/, '');
      });
      const stripped = substituted.replace(/^calc\((.*)\)$/i, '$1').trim();
      const opMatch = /^(-?\d+(?:\.\d+)?)\s*([+\-*/])\s*(-?\d+(?:\.\d+)?)$/.exec(stripped);
      if (opMatch) {
        const left = Number(opMatch[1]);
        const right = Number(opMatch[3]);
        switch (opMatch[2]) {
          case '+':
            return left + right;
          case '-':
            return left - right;
          case '*':
            return left * right;
          case '/':
            return left / right;
        }
      }
      return Number(stripped);
    };
    return hslToRgb(evalExpr(parts[0]), evalExpr(parts[1]), evalExpr(parts[2]));
  }
  throw new Error(`Unsupported color expression for ${name}: ${raw}`);
}

describe('design tokens (SPEC §7.5)', () => {
  const tokens = parseCustomProperties(tokensCss);
  const light = { ...tokens, ...parseCustomProperties(themeLightCss) };
  const dark = { ...tokens, ...parseCustomProperties(themeDarkCss) };

  it('defines exact light base and extended palette values from SPEC §7.5', () => {
    expect(light['--color-base-00']).toBe('#ffffff');
    expect(light['--color-base-05']).toBe('#fcfcfc');
    expect(light['--color-base-10']).toBe('#fafafa');
    expect(light['--color-base-20']).toBe('#f6f6f6');
    expect(light['--color-base-25']).toBe('#efefef');
    expect(light['--color-base-30']).toBe('#e4e4e4');
    expect(light['--color-base-35']).toBe('#dadada');
    expect(light['--color-base-40']).toBe('#bdbdbd');
    expect(light['--color-base-50']).toBe('#ababab');
    expect(light['--color-base-60']).toBe('#707070');
    expect(light['--color-base-70']).toBe('#5c5c5c');
    expect(light['--color-base-100']).toBe('#222222');

    expect(light['--color-red']).toBe('#e93147');
    expect(light['--color-orange']).toBe('#ec7500');
    expect(light['--color-yellow']).toBe('#e0ac00');
    expect(light['--color-green']).toBe('#08b94e');
    expect(light['--color-cyan']).toBe('#00bfbc');
    expect(light['--color-blue']).toBe('#086ddd');
    expect(light['--color-purple']).toBe('#7852ee');
    expect(light['--color-pink']).toBe('#d53984');
  });

  it('defines exact dark base and extended palette values from SPEC §7.5', () => {
    expect(dark['--color-base-00']).toBe('#1c1c1c');
    expect(dark['--color-base-05']).toBe('#212121');
    expect(dark['--color-base-10']).toBe('#232323');
    expect(dark['--color-base-20']).toBe('#282828');
    expect(dark['--color-base-25']).toBe('#2e2e2e');
    expect(dark['--color-base-30']).toBe('#333333');
    expect(dark['--color-base-35']).toBe('#3f3f3f');
    expect(dark['--color-base-40']).toBe('#555555');
    expect(dark['--color-base-50']).toBe('#666666');
    expect(dark['--color-base-60']).toBe('#999999');
    expect(dark['--color-base-70']).toBe('#b3b3b3');
    expect(dark['--color-base-100']).toBe('#dadada');

    expect(dark['--color-red']).toBe('#fb464c');
    expect(dark['--color-orange']).toBe('#e9973f');
    expect(dark['--color-yellow']).toBe('#e0de71');
    expect(dark['--color-green']).toBe('#44cf6e');
    expect(dark['--color-cyan']).toBe('#53dfdd');
    expect(dark['--color-blue']).toBe('#027aff');
    expect(dark['--color-purple']).toBe('#a882ff');
    expect(dark['--color-pink']).toBe('#fa99cd');
  });

  it('keeps -rgb channels consistent with hex palette values in both themes', () => {
    const names = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink'];
    for (const [label, palette] of [
      ['light', light],
      ['dark', dark],
    ] as const) {
      for (const name of names) {
        const hex = palette[`--color-${name}`];
        const rgb = hexToRgb(hex).join(', ');
        expect(palette[`--color-${name}-rgb`], `${label} --color-${name}-rgb`).toBe(rgb);
      }
    }
  });

  it('defines exact accent, typography, spacing, radius, icon, and layer tokens', () => {
    expect(tokens['--accent-h']).toBe('258');
    expect(tokens['--accent-s']).toBe('88%');
    expect(tokens['--accent-l']).toBe('66%');

    expect(tokens['--font-text-size']).toBe('16px');
    expect(tokens['--font-smallest']).toBe('0.8em');
    expect(tokens['--font-smaller']).toBe('0.875em');
    expect(tokens['--font-small']).toBe('0.933em');
    expect(tokens['--font-ui-smaller']).toBe('12px');
    expect(tokens['--font-ui-small']).toBe('13px');
    expect(tokens['--font-ui-medium']).toBe('15px');
    expect(tokens['--font-ui-large']).toBe('20px');
    expect(tokens['--line-height-normal']).toBe('1.5');
    expect(tokens['--line-height-tight']).toBe('1.3');

    expect(tokens['--h1-size']).toBe('1.802em');
    expect(tokens['--h2-size']).toBe('1.602em');
    expect(tokens['--h3-size']).toBe('1.424em');
    expect(tokens['--h4-size']).toBe('1.266em');
    expect(tokens['--h5-size']).toBe('1.125em');
    expect(tokens['--h6-size']).toBe('1em');
    expect(tokens['--h1-weight']).toBe('700');
    expect(tokens['--h2-weight']).toBe('600');
    expect(tokens['--file-line-width']).toBe('700px');

    expect(tokens['--radius-s']).toBe('4px');
    expect(tokens['--radius-m']).toBe('8px');
    expect(tokens['--radius-l']).toBe('12px');
    expect(tokens['--radius-xl']).toBe('16px');
    expect(tokens['--border-width']).toBe('1px');

    expect(tokens['--icon-xs']).toBe('14px');
    expect(tokens['--icon-s']).toBe('16px');
    expect(tokens['--icon-m']).toBe('18px');
    expect(tokens['--icon-l']).toBe('18px');
    expect(tokens['--icon-xl']).toBe('32px');

    expect(tokens['--layer-cover']).toBe('5');
    expect(tokens['--layer-sidedock']).toBe('10');
    expect(tokens['--layer-status-bar']).toBe('15');
    expect(tokens['--layer-popover']).toBe('30');
    expect(tokens['--layer-modal']).toBe('50');
    expect(tokens['--layer-notice']).toBe('60');
    expect(tokens['--layer-menu']).toBe('65');
    expect(tokens['--layer-tooltip']).toBe('70');
  });

  it('meets WCAG AA (>= 4.5:1) contrast for primary, muted, accent, error, and on-accent UI text', () => {
    for (const [label, theme] of [
      ['light', light],
      ['dark', dark],
    ] as const) {
      const bgPrimary = resolveColor('--background-primary', theme);
      const bgSecondary = resolveColor('--background-secondary', theme);
      const textNormal = resolveColor('--text-normal', theme);
      const textMuted = resolveColor('--text-muted', theme);
      const textAccent = resolveColor('--text-accent', theme);
      const textError = resolveColor('--text-error', theme);
      const textOnAccent = resolveColor('--text-on-accent', theme);
      const interactiveAccent = resolveColor('--interactive-accent', theme);

      expect(contrastRatio(textNormal, bgPrimary), `${label} normal/primary`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(textNormal, bgSecondary), `${label} normal/secondary`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(textMuted, bgPrimary), `${label} muted/primary`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(textMuted, bgSecondary), `${label} muted/secondary`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(textAccent, bgPrimary), `${label} accent/primary`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(textAccent, bgSecondary), `${label} accent/secondary`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(textError, bgPrimary), `${label} error/primary`).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(textOnAccent, interactiveAccent),
        `${label} on-accent/interactive-accent`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('M1 stylesheets syntax and SPEC §7.3.1 coverage', () => {
  it('has balanced braces across all M1 stylesheets', () => {
    for (const [name, css] of [
      ['tokens.css', tokensCss],
      ['theme-light.css', themeLightCss],
      ['theme-dark.css', themeDarkCss],
      ['base.css', baseCss],
      ['markdown.css', markdownCss],
    ] as const) {
      const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"[^"]*"|'[^']*'/g, '');
      const opens = (stripped.match(/\{/g) ?? []).length;
      const closes = (stripped.match(/\}/g) ?? []).length;
      expect(opens, `${name} balanced braces`).toBe(closes);
      expect(opens, `${name} non-empty`).toBeGreaterThan(0);
    }
  });

  it('styles all SPEC §7.3.1 reading view classes in markdown.css', () => {
    const requiredSelectors = [
      '.markdown-preview-view',
      '.is-readable-line-width',
      '.markdown-preview-sizer',
      '.inline-title',
      '.fold-hidden',
      '.heading-collapse-indicator',
      '.list-collapse-indicator',
      '.has-list-bullet',
      '.list-bullet',
      '.show-indentation-guide',
      '.contains-task-list',
      '.task-list-item',
      '.task-list-item-checkbox',
      '.is-checked',
      '.highlight-red',
      '.highlight-orange',
      '.highlight-yellow',
      '.highlight-green',
      '.highlight-blue',
      '.highlight-purple',
      '.external-link',
      '.internal-link',
      '.is-unresolved',
      '.is-disabled',
      'a.tag',
      '.internal-embed',
      '.mod-unsupported',
      '.mod-empty',
      '.footnote-ref',
      '.footnotes',
      '.footnote-backref',
      '.math-inline',
      '.math-block',
      '.block-language-mermaid',
      '.mermaid-error',
    ];
    for (const sel of requiredSelectors) {
      expect(markdownCss, `missing selector ${sel}`).toContain(sel);
    }
  });

  it('styles highlight API, focus-visible, scrollbars, and reduced motion in base.css', () => {
    expect(baseCss).toContain('::highlight(search-match)');
    expect(baseCss).toContain('::highlight(search-match-current)');
    expect(baseCss).toContain(':focus-visible');
    expect(baseCss).toContain('::-webkit-scrollbar-thumb');
    expect(baseCss).toContain('prefers-reduced-motion');
    expect(baseCss).toContain('.is-flashing');
  });
});
