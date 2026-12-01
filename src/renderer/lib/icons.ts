/**
 * Lucide icons (ISC license, https://lucide.dev). Core icons are imported per file so the full set
 * (dynamic `import('lucide')`) stays in its own lazily loaded chunk.
 */
import i_arrow_down from 'lucide/dist/esm/icons/arrow-down.mjs';
import i_arrow_up from 'lucide/dist/esm/icons/arrow-up.mjs';
import i_binary from 'lucide/dist/esm/icons/binary.mjs';
import i_book_open from 'lucide/dist/esm/icons/book-open.mjs';
import i_bug from 'lucide/dist/esm/icons/bug.mjs';
import i_calendar from 'lucide/dist/esm/icons/calendar.mjs';
import i_case_sensitive from 'lucide/dist/esm/icons/case-sensitive.mjs';
import i_check from 'lucide/dist/esm/icons/check.mjs';
import i_chevron_down from 'lucide/dist/esm/icons/chevron-down.mjs';
import i_chevron_right from 'lucide/dist/esm/icons/chevron-right.mjs';
import i_circle_alert from 'lucide/dist/esm/icons/circle-exclamation-point.mjs';
import i_circle_check from 'lucide/dist/esm/icons/circle-check.mjs';
import i_circle_help from 'lucide/dist/esm/icons/circle-question-mark.mjs';
import i_clipboard_list from 'lucide/dist/esm/icons/clipboard-list.mjs';
import i_clock from 'lucide/dist/esm/icons/clock.mjs';
import i_code_xml from 'lucide/dist/esm/icons/code-xml.mjs';
import i_copy from 'lucide/dist/esm/icons/copy.mjs';
import i_ellipsis from 'lucide/dist/esm/icons/ellipsis.mjs';
import i_external_link from 'lucide/dist/esm/icons/external-link.mjs';
import i_file_down from 'lucide/dist/esm/icons/file-down.mjs';
import i_file_text from 'lucide/dist/esm/icons/file-text.mjs';
import i_flame from 'lucide/dist/esm/icons/flame.mjs';
import i_folder_open from 'lucide/dist/esm/icons/folder-open.mjs';
import i_forward from 'lucide/dist/esm/icons/forward.mjs';
import i_hash from 'lucide/dist/esm/icons/hash.mjs';
import i_history from 'lucide/dist/esm/icons/rotate-ccw-clock.mjs';
import i_image from 'lucide/dist/esm/icons/image.mjs';
import i_info from 'lucide/dist/esm/icons/info.mjs';
import i_keyboard from 'lucide/dist/esm/icons/keyboard.mjs';
import i_languages from 'lucide/dist/esm/icons/languages.mjs';
import i_link from 'lucide/dist/esm/icons/link.mjs';
import i_list from 'lucide/dist/esm/icons/list.mjs';
import i_list_tree from 'lucide/dist/esm/icons/list-tree.mjs';
import i_minus from 'lucide/dist/esm/icons/minus.mjs';
import i_moon from 'lucide/dist/esm/icons/moon.mjs';
import i_paintbrush from 'lucide/dist/esm/icons/paintbrush.mjs';
import i_pencil from 'lucide/dist/esm/icons/pencil.mjs';
import i_plus from 'lucide/dist/esm/icons/plus.mjs';
import i_printer from 'lucide/dist/esm/icons/printer.mjs';
import i_quote from 'lucide/dist/esm/icons/quote.mjs';
import i_rotate_cw from 'lucide/dist/esm/icons/rotate-cw.mjs';
import i_search from 'lucide/dist/esm/icons/search.mjs';
import i_settings from 'lucide/dist/esm/icons/settings.mjs';
import i_square_check from 'lucide/dist/esm/icons/square-check.mjs';
import i_sun from 'lucide/dist/esm/icons/sun.mjs';
import i_tags from 'lucide/dist/esm/icons/tags.mjs';
import i_text from 'lucide/dist/esm/icons/text-align-start.mjs';
import i_trash_2 from 'lucide/dist/esm/icons/trash.mjs';
import i_triangle_alert from 'lucide/dist/esm/icons/triangle-exclamation-point.mjs';
import i_x from 'lucide/dist/esm/icons/x.mjs';
import i_zap from 'lucide/dist/esm/icons/zap.mjs';

type IconNode = [tag: string, attrs: Record<string, string | number | undefined>][];

/** Icons bundled eagerly (UI + callouts + property types), keyed by the names used in `data-icon`. */
const CORE: Record<string, IconNode> = {
  'arrow-down': i_arrow_down,
  'arrow-up': i_arrow_up,
  'binary': i_binary,
  'book-open': i_book_open,
  'bug': i_bug,
  'calendar': i_calendar,
  'case-sensitive': i_case_sensitive,
  'check': i_check,
  'chevron-down': i_chevron_down,
  'chevron-right': i_chevron_right,
  'circle-alert': i_circle_alert,
  'circle-check': i_circle_check,
  'circle-help': i_circle_help,
  'clipboard-list': i_clipboard_list,
  'clock': i_clock,
  'code-xml': i_code_xml,
  'copy': i_copy,
  'ellipsis': i_ellipsis,
  'external-link': i_external_link,
  'file-down': i_file_down,
  'file-text': i_file_text,
  'flame': i_flame,
  'folder-open': i_folder_open,
  'forward': i_forward,
  'hash': i_hash,
  'history': i_history,
  'image': i_image,
  'info': i_info,
  'keyboard': i_keyboard,
  'languages': i_languages,
  'link': i_link,
  'list': i_list,
  'list-tree': i_list_tree,
  'minus': i_minus,
  'moon': i_moon,
  'paintbrush': i_paintbrush,
  'pencil': i_pencil,
  'plus': i_plus,
  'printer': i_printer,
  'quote': i_quote,
  'rotate-cw': i_rotate_cw,
  'search': i_search,
  'settings': i_settings,
  'square-check': i_square_check,
  'sun': i_sun,
  'tags': i_tags,
  'text': i_text,
  'trash-2': i_trash_2,
  'triangle-alert': i_triangle_alert,
  'x': i_x,
  'zap': i_zap,
};

const SVG_NS = 'http://www.w3.org/2000/svg';

function normalizeName(name: string): string {
  return name.trim().replace(/^lucide-/, '').toLowerCase();
}

function toPascal(name: string): string {
  return name.replace(/(^|-)([a-z0-9])/g, (_m, _d, c: string) => c.toUpperCase());
}

function buildSvg(name: string, node: IconNode): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  const attrs: Record<string, string> = {
    xmlns: SVG_NS, width: '24', height: '24', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: `svg-icon lucide-${name}`,
  };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  for (const [tag, childAttrs] of node) {
    const child = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(childAttrs)) if (v !== undefined) child.setAttribute(k, String(v));
    svg.append(child);
  }
  return svg;
}

let fullSet: Promise<Record<string, IconNode>> | null = null;
function loadFullSet(): Promise<Record<string, IconNode>> {
  fullSet ??= import('lucide').then((m) => m.icons as unknown as Record<string, IconNode>);
  return fullSet;
}

/** Replaces the content of `target` with the icon. Unknown icons are fetched lazily; missing ones leave it empty. */
export function setIcon(target: Element, rawName: string): void {
  const name = normalizeName(rawName);
  target.setAttribute('data-icon', name);
  const core = CORE[name];
  if (core) {
    target.replaceChildren(buildSvg(name, core));
    return;
  }
  void loadFullSet().then((all) => {
    const node = all[toPascal(name)];
    if (node && target.getAttribute('data-icon') === name) target.replaceChildren(buildSvg(name, node));
  });
}

/** Fills every `[data-icon]` element under `root` that has no SVG yet. */
export function hydrateIcons(root: ParentNode): void {
  root.querySelectorAll('[data-icon]').forEach((node) => {
    if (!node.querySelector('svg')) setIcon(node, node.getAttribute('data-icon') ?? '');
  });
}
