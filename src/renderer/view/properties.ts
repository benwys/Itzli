import type { Frontmatter, Property, PropertyType } from '../core/markdown/types';
import type { AppContext } from '../lib/context';
import { el } from '../lib/dom';

const ICONS: Record<PropertyType, string> = {
  text: 'text',
  list: 'list',
  number: 'binary',
  checkbox: 'square-check',
  date: 'calendar',
  datetime: 'clock',
  tags: 'tags',
  aliases: 'forward',
  cssclasses: 'paintbrush',
  empty: 'text',
  object: 'text',
};

export function mountProperties(ctx: AppContext, header: HTMLElement, frontmatter: Frontmatter | null): void {
  if (!frontmatter) return;
  const settings = ctx.settings.get();
  if (settings.propertiesInDocument === 'hidden') return;
  if (settings.propertiesInDocument === 'source') {
    if (frontmatter.raw.trim()) mountSource(header, frontmatter);
    return;
  }
  if (!frontmatter.error && !frontmatter.properties.length) return;

  const container = el('div', { cls: 'metadata-container', parent: header });
  const control = el('div', {
    cls: 'metadata-properties-heading',
    attr: { role: 'button', tabindex: 0 },
    parent: container,
  });
  el('div', { cls: ['collapse-indicator', 'collapse-icon'], attr: { 'data-icon': 'chevron-down' }, parent: control });
  el('div', { cls: 'metadata-properties-title', text: ctx.i18n.t('view.properties.title'), parent: control });
  const content = el('div', { cls: 'metadata-content', parent: container });
  const rows = el('div', { cls: 'metadata-properties', parent: content });
  if (frontmatter.error) {
    el('div', {
      cls: 'metadata-error',
      text: ctx.i18n.t('view.properties.invalid'),
      attr: { title: frontmatter.error },
      parent: rows,
    });
    mountSource(rows, frontmatter);
  } else {
    for (const property of frontmatter.properties) mountProperty(ctx, rows, property);
  }

  updatePropertiesCollapse(container, settings.propertiesCollapsed);
  const toggle = (): void => {
    const collapsed = container.classList.contains('is-collapsed');
    updatePropertiesCollapse(container, !collapsed);
    void ctx.settings.update({ propertiesCollapsed: !collapsed }).catch((error: unknown) => {
      updatePropertiesCollapse(container, ctx.settings.get().propertiesCollapsed);
      console.error('[itzli] failed to save properties collapse state', error);
    });
  };
  control.addEventListener('click', toggle);
  control.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    toggle();
  });
}

export function updatePropertiesCollapse(root: HTMLElement, collapsed: boolean): void {
  const panel = root.matches('.metadata-container') ? root : root.querySelector('.metadata-container');
  panel?.classList.toggle('is-collapsed', collapsed);
  const content = panel?.querySelector<HTMLElement>('.metadata-content');
  if (content) content.hidden = collapsed;
  panel?.querySelector('.metadata-properties-heading')?.setAttribute('aria-expanded', String(!collapsed));
}

function mountSource(parent: HTMLElement, frontmatter: Frontmatter): void {
  const wrapper = el('div', { cls: ['el-pre', 'frontmatter-source'], attr: { 'data-line': 0 }, parent });
  const cls = `language-${frontmatter.format}`;
  const pre = el('pre', { cls, parent: wrapper });
  el('code', { cls, text: frontmatter.raw, parent: pre });
}

function mountProperty(ctx: AppContext, parent: HTMLElement, { key, type, value }: Property): void {
  const row = el('div', {
    cls: 'metadata-property',
    attr: { 'data-property-key': key, 'data-property-type': type },
    parent,
  });
  const label = el('div', { cls: 'metadata-property-key', parent: row });
  el('span', { cls: 'metadata-property-icon', attr: { 'data-icon': ICONS[type] }, parent: label });
  el('span', { cls: 'metadata-property-key-text', text: key, parent: label });
  const slot = el('div', { cls: 'metadata-property-value', parent: row });
  if (['list', 'aliases', 'cssclasses', 'tags'].includes(type)) {
    const values: unknown[] = Array.isArray(value) ? value : value === null || value === undefined ? [] : [value];
    const pills = el('div', { cls: 'multi-select-container', parent: slot });
    for (const item of values) {
      const tag = type === 'tags';
      const text = stringify(item);
      const pill = el('div', { cls: ['multi-select-pill', tag ? 'is-tag' : ''], parent: pills });
      const content = el('div', { cls: 'multi-select-pill-content', parent: pill, text: tag ? '' : text });
      if (tag) {
        const name = text.replace(/^#/, '');
        el('a', { cls: 'tag', attr: { href: `#${name}`, 'data-tag': name }, text: `#${name}`, parent: content });
      }
    }
    return;
  }
  if (type === 'checkbox') {
    el('input', {
      cls: 'metadata-input-checkbox',
      attr: { type: 'checkbox', disabled: true, checked: value === true, 'aria-label': key },
      parent: slot,
    });
    return;
  }
  if (type === 'date' || type === 'datetime') {
    const raw = stringify(value);
    const date = new Date(type === 'date' ? `${raw}T00:00:00` : raw);
    const text = Number.isNaN(date.getTime())
      ? raw
      : new Intl.DateTimeFormat(ctx.i18n.lang, {
          dateStyle: 'medium',
          timeStyle: type === 'datetime' ? 'short' : undefined,
        }).format(date);
    el('time', { attr: { datetime: raw }, text, parent: slot });
    return;
  }
  const text = el('div', {
    cls: ['metadata-property-value-text', type === 'number' ? 'mod-number' : '', type === 'empty' ? 'is-empty' : ''],
    parent: slot,
  });
  const raw = stringify(value);
  const wiki = type === 'text' ? raw.match(/^\[\[([^|\]]+)(?:\|([^\]]*))?\]\]$/) : null;
  if (wiki) {
    el('span', {
      cls: ['internal-link', 'is-unresolved', 'is-disabled'],
      attr: { 'data-href': wiki[1] },
      text: wiki[2] || wiki[1].replace('#', ' > '),
      parent: text,
    });
  } else if (type === 'text' && /^(?:https?:\/\/|mailto:)\S+$/i.test(raw)) {
    el('a', {
      cls: 'external-link',
      text: raw,
      attr: { href: raw, target: '_blank', rel: 'noopener nofollow' },
      parent: text,
    });
  } else {
    text.textContent = type === 'empty' ? ctx.i18n.t('view.properties.empty') : raw;
  }
}

function stringify(value: unknown): string {
  if (typeof value !== 'object' || value === null) return String(value ?? '');
  try {
    return JSON.stringify(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}
