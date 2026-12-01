import {
  ArrowDown, ArrowUp, Binary, BookOpen, Bug, Calendar, CaseSensitive, Check, ChevronDown, ChevronRight, CircleAlert,
  CircleCheck, CircleHelp, ClipboardList, Clock, CodeXml, Copy, Ellipsis, ExternalLink, FileDown, FileText, Flame,
  FolderOpen, Forward, Hash, History, Image, Info, Keyboard, Languages, Link, List, ListTree, Minus, Moon, Paintbrush,
  Pencil, Plus, Printer, Quote, RotateCw, Search, Settings, SquareCheck, Sun, Tags, Text, Trash2, TriangleAlert, X, Zap,
} from 'lucide';

type IconNode = [tag: string, attrs: Record<string, string | number | undefined>][];

/** Icons bundled eagerly (UI + callouts + property types). Others are loaded lazily from the full Lucide set. */
const CORE: Record<string, IconNode> = {
  'arrow-down': ArrowDown, 'arrow-up': ArrowUp, binary: Binary, 'book-open': BookOpen, bug: Bug, calendar: Calendar,
  'case-sensitive': CaseSensitive, check: Check, 'chevron-down': ChevronDown, 'chevron-right': ChevronRight,
  'circle-alert': CircleAlert, 'circle-check': CircleCheck, 'circle-help': CircleHelp, 'clipboard-list': ClipboardList,
  clock: Clock, 'code-xml': CodeXml, copy: Copy, ellipsis: Ellipsis, 'external-link': ExternalLink,
  'file-down': FileDown, 'file-text': FileText, flame: Flame, 'folder-open': FolderOpen, forward: Forward, hash: Hash,
  history: History, image: Image, info: Info, keyboard: Keyboard, languages: Languages, link: Link, list: List,
  'list-tree': ListTree, minus: Minus, moon: Moon, paintbrush: Paintbrush, pencil: Pencil, plus: Plus, printer: Printer,
  quote: Quote, 'rotate-cw': RotateCw, search: Search, settings: Settings, 'square-check': SquareCheck, sun: Sun,
  tags: Tags, text: Text, 'trash-2': Trash2, 'triangle-alert': TriangleAlert, x: X, zap: Zap,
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
