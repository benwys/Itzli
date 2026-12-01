import type { ThemeSetting } from '../../../shared/settings';

export interface HslColor {
  h: number;
  s: number;
  l: number;
}

const GENERIC_FONT_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'ui-rounded',
  'emoji',
  'math',
  'fangsong',
]);

/** Converts a `#rrggbb` or `#rgb` hex color string into rounded HSL components. */
export function hexToHsl(raw: string): HslColor | null {
  const trimmed = raw.trim();
  let hex: string;
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
    hex = trimmed.slice(1);
  } else if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    hex = `${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  } else {
    return null;
  }

  const r = Number.parseInt(hex.slice(0, 2), 16) / 255;
  const g = Number.parseInt(hex.slice(2, 4), 16) / 255;
  const b = Number.parseInt(hex.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;

  if (delta !== 0) {
    s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    if (max === r) {
      h = ((g - b) / delta + (g < b ? 6 : 0)) * 60;
    } else if (max === g) {
      h = ((b - r) / delta + 2) * 60;
    } else {
      h = ((r - g) / delta + 4) * 60;
    }
  }

  const roundedH = Math.round(h) % 360;
  return {
    h: roundedH < 0 ? roundedH + 360 : roundedH,
    s: Math.round(s * 1000) / 10,
    l: Math.round(l * 1000) / 10,
  };
}

/** Formats a user font setting (single family or comma-separated list) with a CSS variable fallback stack. */
export function formatFontStack(raw: string, fallbackVar: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const families: string[] = [];
  for (const part of trimmed.split(',')) {
    const cleaned = part
      .trim()
      .replace(/^["']|["']$/g, '')
      .replace(/[\r\n;{}]/g, '')
      .trim();
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (GENERIC_FONT_FAMILIES.has(lower)) {
      families.push(lower);
    } else {
      const escaped = cleaned.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      families.push(`"${escaped}"`);
    }
  }

  if (families.length === 0) return null;
  return `${families.join(', ')}, var(${fallbackVar})`;
}

/** Resolves whether dark mode should be active for a given theme setting and OS preference. */
export function resolveIsDark(theme: ThemeSetting, prefersDark: boolean): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return prefersDark;
}
