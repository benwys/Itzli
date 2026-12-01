type AttrValue = string | number | boolean | null | undefined;

export interface ElOptions {
  cls?: string | string[];
  text?: string;
  attr?: Record<string, AttrValue>;
  parent?: Element;
  prepend?: boolean;
}

/** Small createElement helper (Obsidian-style `createEl`). */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  opts: ElOptions = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (opts.cls) node.className = Array.isArray(opts.cls) ? opts.cls.filter(Boolean).join(' ') : opts.cls;
  if (opts.text !== undefined) node.textContent = opts.text;
  for (const [k, v] of Object.entries(opts.attr ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) node.append(c);
  if (opts.parent) {
    if (opts.prepend) opts.parent.prepend(node);
    else opts.parent.append(node);
  }
  return node;
}

export function empty(node: Element): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function isEditableTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (t.isContentEditable) return true;
  const tag = t.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (t as HTMLInputElement).type;
    return !['checkbox', 'radio', 'button', 'range', 'color', 'submit'].includes(type);
  }
  return Boolean(t.closest('.cm-editor'));
}
