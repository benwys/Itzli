/** Callout types, aliases and Lucide icons (SPEC §5.2.14; icons/colors are [calibration] values). */

export interface CalloutTypeInfo {
  /** Canonical type the appearance comes from (`faq` → `question`). */
  type: string;
  icon: string;
  color: string;
}

const TYPES: Record<string, { icon: string; color: string; aliases: string[] }> = {
  note: { icon: 'pencil', color: 'blue', aliases: [] },
  abstract: { icon: 'clipboard-list', color: 'cyan', aliases: ['summary', 'tldr'] },
  info: { icon: 'info', color: 'blue', aliases: [] },
  todo: { icon: 'circle-check', color: 'blue', aliases: [] },
  tip: { icon: 'flame', color: 'cyan', aliases: ['hint', 'important'] },
  success: { icon: 'check', color: 'green', aliases: ['check', 'done'] },
  question: { icon: 'circle-help', color: 'yellow', aliases: ['help', 'faq'] },
  warning: { icon: 'triangle-alert', color: 'orange', aliases: ['caution', 'attention'] },
  failure: { icon: 'x', color: 'red', aliases: ['fail', 'missing'] },
  danger: { icon: 'zap', color: 'red', aliases: ['error'] },
  bug: { icon: 'bug', color: 'red', aliases: [] },
  example: { icon: 'list', color: 'purple', aliases: [] },
  quote: { icon: 'quote', color: 'gray', aliases: ['cite'] },
};

const LOOKUP = new Map<string, CalloutTypeInfo>();
for (const [type, def] of Object.entries(TYPES)) {
  for (const name of [type, ...def.aliases]) LOOKUP.set(name, { type, icon: def.icon, color: def.color });
}

/** Resolves a (case-insensitive) callout type or alias; unknown types look like `note`. */
export function calloutInfo(rawType: string): CalloutTypeInfo {
  return LOOKUP.get(rawType.toLowerCase()) ?? { type: 'note', icon: TYPES.note.icon, color: TYPES.note.color };
}

/** Default title: the type identifier with a capital first letter (`tldr` → `Tldr`); never translated. */
export function defaultCalloutTitle(rawType: string): string {
  const t = rawType.toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Every known type and alias (for stylesheets/tests). */
export const CALLOUT_NAMES: readonly string[] = [...LOOKUP.keys()];
