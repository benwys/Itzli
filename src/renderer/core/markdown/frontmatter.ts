/** Frontmatter detection, parsing and property type inference (SPEC §5.4). */
import { parseDocument } from 'yaml';
import type { Frontmatter, Property } from './types';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date);
}

function checkAliases(value: unknown, visiting = new WeakSet<object>(), checked = new WeakSet<object>()): void {
  if (typeof value !== 'object' || value === null || checked.has(value)) return;
  if (visiting.has(value)) throw new Error('Circular YAML alias in frontmatter');
  visiting.add(value);
  for (const child of Object.values(value)) checkAliases(child, visiting, checked);
  visiting.delete(value);
  checked.add(value);
}

function scalarText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function toList(v: unknown, splitRe: RegExp | null): string[] {
  const items = Array.isArray(v) ? v.map(scalarText) : v === null || v === undefined ? [] : [scalarText(v)];
  const out = splitRe ? items.flatMap((s) => s.split(splitRe)) : items;
  return out.map((s) => s.trim()).filter(Boolean);
}

export function normalizeTags(v: unknown): string[] {
  return toList(v, /[\s,]+/)
    .map((t) => t.replace(/^#+/, ''))
    .filter(Boolean);
}

export function inferProperty(key: string, value: unknown): Property {
  const k = key.toLowerCase();
  if (k === 'tags' || k === 'tag') return { key, type: 'tags', value: normalizeTags(value) };
  if (k === 'aliases' || k === 'alias') return { key, type: 'aliases', value: toList(value, null) };
  if (k === 'cssclasses' || k === 'cssclass') return { key, type: 'cssclasses', value: toList(value, /[\s,]+/) };
  if (typeof value === 'boolean') return { key, type: 'checkbox', value };
  if (typeof value === 'number' || typeof value === 'bigint') return { key, type: 'number', value: Number(value) };
  if (value instanceof Date) return { key, type: 'datetime', value: value.toISOString().slice(0, 19) };
  if (typeof value === 'string') {
    if (value.trim() === '') return { key, type: 'empty', value: null };
    if (DATE_RE.test(value)) return { key, type: 'date', value };
    if (DATETIME_RE.test(value)) return { key, type: 'datetime', value };
    return { key, type: 'text', value };
  }
  if (Array.isArray(value)) {
    return value.length ? { key, type: 'list', value: value.map(scalarText) } : { key, type: 'empty', value: null };
  }
  if (value === null || value === undefined) return { key, type: 'empty', value: null };
  if (isPlainObject(value)) return { key, type: 'object', value };
  return { key, type: 'text', value: scalarText(value) };
}

/**
 * Detects frontmatter: `---` on the first line, closed by `---` or `...` on its own line.
 * Returns null when the document has none (or the block is never closed).
 */
export function parseFrontmatter(lines: readonly string[]): Frontmatter | null {
  if (lines.length < 2 || lines[0]?.trimEnd() !== '---') return null;
  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    const l = lines[i]?.trimEnd();
    if (l === '---' || l === '...') {
      end = i;
      break;
    }
  }
  if (end < 0) return null;
  const raw = lines.slice(1, end).join('\n');
  const fm: Frontmatter = {
    raw,
    lineStart: 0,
    lineEnd: end,
    format: 'yaml',
    data: null,
    error: null,
    properties: [],
    cssclasses: [],
    tags: [],
  };
  let data: unknown = null;
  const trimmed = raw.trim();
  if (trimmed === '') {
    data = {};
  } else {
    let parsedJson = false;
    if (trimmed.startsWith('{')) {
      try {
        data = JSON.parse(trimmed);
        fm.format = 'json';
        parsedJson = true;
      } catch {
        // not JSON — YAML flow mappings start with `{` as well
      }
    }
    if (!parsedJson) {
      try {
        const doc = parseDocument(raw, { prettyErrors: true });
        if (doc.errors.length) {
          fm.error = doc.errors[0]?.message ?? 'Invalid YAML';
          return fm;
        }
        data = doc.toJS() ?? {};
        checkAliases(data);
      } catch (e) {
        fm.error = e instanceof Error ? e.message : String(e);
        return fm;
      }
    }
  }
  if (!isPlainObject(data)) {
    fm.error = 'Frontmatter must be a mapping of keys to values';
    return fm;
  }
  fm.data = data;
  for (const [key, value] of Object.entries(data)) {
    const prop = inferProperty(key, value);
    fm.properties.push(prop);
    if (prop.type === 'tags') fm.tags.push(...(prop.value as string[]));
    if (prop.type === 'cssclasses') fm.cssclasses.push(...(prop.value as string[]));
  }
  fm.tags = [...new Set(fm.tags)];
  fm.cssclasses = [...new Set(fm.cssclasses.filter((c) => /^[^\s"'<>`=]+$/.test(c)))];
  return fm;
}
