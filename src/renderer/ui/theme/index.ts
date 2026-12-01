/**
 * Theme & appearance runtime module (owner: W4 / agy-a).
 * Manages light/dark color scheme (with live `prefers-color-scheme`), custom accent hex -> `--accent-h/s/l`,
 * custom interface/text/monospace fonts, reading font size, Electron zoom level, and live CSS snippets
 * (SPEC §5.10, §5.11, §7.5, A-11, A-17, A-19).
 */
import { FONT_SIZE_MAX, FONT_SIZE_MIN, ZOOM_MAX, ZOOM_MIN, type Settings } from '../../../shared/settings';
import type { SnippetInfo } from '../../../shared/types';
import type { AppContext } from '../../lib/context';
import { formatFontStack, hexToHsl, resolveIsDark } from './color';
import { applySnippets, isSnippetEnabled } from './snippets';

export { formatFontStack, hexToHsl, resolveIsDark } from './color';
export { applySnippets, compareSnippetNames, isSnippetEnabled, SNIPPET_ATTR } from './snippets';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function setOrRemoveProperty(style: CSSStyleDeclaration, prop: string, value: string | null): void {
  if (value === null) {
    style.removeProperty(prop);
  } else {
    style.setProperty(prop, value);
  }
}

let activePrintObserver: MutationObserver | null = null;

export function install(ctx: AppContext): void {
  activePrintObserver?.disconnect();
  activePrintObserver = null;

  const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  let availableSnippets: SnippetInfo[] = [];
  let snippetsSeq = 0;
  let lastAppliedZoom: number | null = null;
  let wasPrinting = document.body.classList.contains('is-printing');

  const applyThemeClasses = (s: Settings): void => {
    // Do not disturb forced light mode while W3 is preparing a PDF/print frame.
    if (document.body.classList.contains('is-printing')) return;
    const dark = resolveIsDark(s.theme, media?.matches ?? false);
    document.body.classList.toggle('theme-dark', dark);
    document.body.classList.toggle('theme-light', !dark);
  };

  // Re-sync scheme as soon as W3 removes `is-printing`, so changes arriving mid-print are never lost (#113).
  if (typeof MutationObserver === 'function') {
    activePrintObserver = new MutationObserver(() => {
      const printing = document.body.classList.contains('is-printing');
      if (wasPrinting && !printing) {
        wasPrinting = false;
        applyThemeClasses(ctx.settings.get());
      } else {
        wasPrinting = printing;
      }
    });
    activePrintObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  const applyAccent = (s: Settings): void => {
    const rootStyle = document.documentElement.style;
    const hsl = s.accentColor ? hexToHsl(s.accentColor) : null;
    if (hsl) {
      rootStyle.setProperty('--accent-h', String(hsl.h));
      rootStyle.setProperty('--accent-s', `${hsl.s}%`);
      rootStyle.setProperty('--accent-l', `${hsl.l}%`);
    } else {
      rootStyle.removeProperty('--accent-h');
      rootStyle.removeProperty('--accent-s');
      rootStyle.removeProperty('--accent-l');
    }
  };

  const applyTypography = (s: Settings): void => {
    const rootStyle = document.documentElement.style;
    const fontSize = Math.round(clamp(s.fontSize, FONT_SIZE_MIN, FONT_SIZE_MAX));
    rootStyle.setProperty('--font-text-size', `${fontSize}px`);
    // Clear any stale body inline override so :root cascades cleanly.
    document.body.style.removeProperty('--font-text-size');

    setOrRemoveProperty(
      rootStyle,
      '--font-interface-override',
      formatFontStack(s.interfaceFont, '--font-interface-theme'),
    );
    setOrRemoveProperty(rootStyle, '--font-text-override', formatFontStack(s.textFont, '--font-text-theme'));
    setOrRemoveProperty(
      rootStyle,
      '--font-monospace-override',
      formatFontStack(s.monospaceFont, '--font-monospace-theme'),
    );
  };

  const applyZoom = (s: Settings): void => {
    const zoom = clamp(s.zoomLevel, ZOOM_MIN, ZOOM_MAX);
    if (!Number.isFinite(zoom)) return;
    if (lastAppliedZoom === zoom) return;
    lastAppliedZoom = zoom;
    ctx.api.window.setZoomLevel(zoom);
  };

  const syncSnippets = (s: Settings): void => {
    applySnippets(availableSnippets, s.enabledSnippets, document);
  };

  const refreshSnippets = async (): Promise<void> => {
    const seq = ++snippetsSeq;
    try {
      const list = await ctx.api.listSnippets();
      if (seq !== snippetsSeq) return;
      availableSnippets = list;
      syncSnippets(ctx.settings.get());
    } catch (err) {
      console.error('[itzli] failed to load CSS snippets', err);
    }
  };

  const applyAll = (s: Settings): void => {
    applyThemeClasses(s);
    applyAccent(s);
    applyTypography(s);
    applyZoom(s);
    syncSnippets(s);
  };

  media?.addEventListener('change', () => {
    applyThemeClasses(ctx.settings.get());
  });

  ctx.api.onSnippetsChanged((list) => {
    snippetsSeq++;
    availableSnippets = list;
    syncSnippets(ctx.settings.get());
  });

  ctx.events.on('settings:changed', ({ settings }) => {
    applyAll(settings);
    // If a newly enabled snippet is not in our local cache yet, fetch once immediately.
    const hasUnknownEnabled = settings.enabledSnippets.some(
      (enabled) => !availableSnippets.some((snippet) => isSnippetEnabled(snippet.name, [enabled])),
    );
    if (hasUnknownEnabled) {
      void refreshSnippets();
    }
  });

  applyAll(ctx.settings.get());
  void refreshSnippets();
}
