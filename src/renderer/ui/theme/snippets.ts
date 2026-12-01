import type { SnippetInfo } from '../../../shared/types';

export const SNIPPET_ATTR = 'data-itzli-snippet';

function hasCssExt(name: string): boolean {
  return name.toLowerCase().endsWith('.css');
}

function stripCssExt(name: string): string {
  return hasCssExt(name) ? name.slice(0, -4) : name;
}

/** Deterministic alphabetical comparator for snippet filenames (SPEC §5.11). */
export function compareSnippetNames(a: string, b: string): number {
  const cmp = a.localeCompare(b, 'en', { sensitivity: 'base' });
  if (cmp !== 0) return cmp;
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Checks whether a snippet file matches the enabled list.
 * Entries containing `.css` (any case) require an exact filename match so case-sensitive Linux
 * filesystems keep `sample.css` and `sample.CSS` distinct; extensionless legacy entries fall back
 * to matching the stem.
 */
export function isSnippetEnabled(snippetName: string, enabledNames: readonly string[]): boolean {
  if (enabledNames.length === 0) return false;
  if (enabledNames.includes(snippetName)) return true;
  const stem = stripCssExt(snippetName);
  return enabledNames.some((entry) => !hasCssExt(entry) && entry === stem);
}

/**
 * Reconciles `<style data-itzli-snippet="...">` elements at the end of `head` in alphabetical order.
 * Disabled or removed snippets are immediately unmounted so their rules revert cleanly (SPEC §5.11, A-19).
 */
export function applySnippets(
  snippets: readonly SnippetInfo[],
  enabledNames: readonly string[],
  doc: Document = document,
): string[] {
  const head = doc.head;
  if (!head) return [];

  const active = snippets
    .filter((s) => isSnippetEnabled(s.name, enabledNames))
    .sort((a, b) => compareSnippetNames(a.name, b.name));

  const existing = new Map<string, HTMLStyleElement>();
  for (const node of head.querySelectorAll<HTMLStyleElement>(`style[${SNIPPET_ATTR}]`)) {
    const name = node.getAttribute(SNIPPET_ATTR);
    if (name && !existing.has(name)) {
      existing.set(name, node);
    } else {
      node.remove();
    }
  }

  const activeNames = new Set(active.map((s) => s.name));
  for (const [name, styleEl] of existing) {
    if (!activeNames.has(name)) {
      styleEl.remove();
      existing.delete(name);
    }
  }

  for (const snippet of active) {
    let styleEl = existing.get(snippet.name);
    if (!styleEl) {
      styleEl = doc.createElement('style');
      styleEl.setAttribute(SNIPPET_ATTR, snippet.name);
    }
    if (styleEl.textContent !== snippet.css) {
      styleEl.textContent = snippet.css;
    }
    // Always append in sorted order at the end of <head> so snippets override app styles in alphabetical order.
    head.append(styleEl);
  }

  return active.map((s) => s.name);
}
