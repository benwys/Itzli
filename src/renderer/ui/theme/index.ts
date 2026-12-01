/**
 * PHASE-0 STUB (owner: W4 / agy-a). Applies theme classes and CSS variables from settings:
 * theme (system/light/dark, live prefers-color-scheme), accent (--accent-h/s/l), fonts, font size,
 * zoom level, CSS snippets, body classes for reading options (SPEC §5.10, §5.11, §7.5).
 */
import type { AppContext } from '../../lib/context';

export function install(ctx: AppContext): void {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const apply = (): void => {
    const s = ctx.settings.get();
    const dark = s.theme === 'dark' || (s.theme === 'system' && media.matches);
    document.body.classList.toggle('theme-dark', dark);
    document.body.classList.toggle('theme-light', !dark);
    document.body.style.setProperty('--font-text-size', `${s.fontSize}px`);
  };
  media.addEventListener('change', apply);
  ctx.events.on('settings:changed', apply);
  apply();
}
