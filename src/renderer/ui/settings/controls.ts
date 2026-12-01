/** Reusable Obsidian-style settings rows and form controls (SPEC §5.10, §7.3.3). Owner: W6 / agy-c. */
import { el } from '../../lib/dom';
import { setIcon } from '../../lib/icons';

export interface SettingRow {
  itemEl: HTMLElement;
  infoEl: HTMLElement;
  nameEl: HTMLElement;
  descEl: HTMLElement;
  controlEl: HTMLElement;
}

export function createSettingHeading(parent: HTMLElement, title: string, desc?: string): SettingRow {
  const itemEl = el('div', { cls: ['setting-item', 'setting-item-heading'], parent });
  const infoEl = el('div', { cls: 'setting-item-info', parent: itemEl });
  const nameEl = el('div', { cls: 'setting-item-name', text: title, parent: infoEl });
  const descEl = el('div', { cls: 'setting-item-description', text: desc ?? '', parent: infoEl });
  if (!desc) descEl.hidden = true;
  const controlEl = el('div', { cls: 'setting-item-control', parent: itemEl });
  return { itemEl, infoEl, nameEl, descEl, controlEl };
}

export function createSettingRow(parent: HTMLElement, opts: { name: string; desc?: string; key?: string }): SettingRow {
  const itemEl = el('div', {
    cls: 'setting-item',
    attr: { 'data-setting-key': opts.key ?? null },
    parent,
  });
  const infoEl = el('div', { cls: 'setting-item-info', parent: itemEl });
  const nameEl = el('div', { cls: 'setting-item-name', text: opts.name, parent: infoEl });
  const descEl = el('div', { cls: 'setting-item-description', text: opts.desc ?? '', parent: infoEl });
  if (!opts.desc) descEl.hidden = true;
  const controlEl = el('div', { cls: 'setting-item-control', parent: itemEl });
  return { itemEl, infoEl, nameEl, descEl, controlEl };
}

export interface ToggleControl {
  containerEl: HTMLElement;
  inputEl: HTMLInputElement;
  setValue(value: boolean): void;
}

export function createToggle(
  parent: HTMLElement,
  opts: { label: string; value: boolean; onChange(value: boolean): void },
): ToggleControl {
  const containerEl = el('div', {
    cls: ['checkbox-container', opts.value ? 'is-enabled' : ''],
    parent,
  });
  const inputEl = el('input', {
    attr: { type: 'checkbox', 'aria-label': opts.label },
    parent: containerEl,
  });
  inputEl.checked = opts.value;

  const setValue = (next: boolean): void => {
    inputEl.checked = next;
    containerEl.classList.toggle('is-enabled', next);
  };

  inputEl.addEventListener('change', () => {
    const next = inputEl.checked;
    containerEl.classList.toggle('is-enabled', next);
    opts.onChange(next);
  });

  containerEl.addEventListener('click', (e) => {
    if (e.target === inputEl) return;
    const next = !inputEl.checked;
    setValue(next);
    opts.onChange(next);
  });

  return { containerEl, inputEl, setValue };
}

export interface DropdownOption<T extends string> {
  value: T;
  label: string;
}

export interface DropdownControl<T extends string> {
  selectEl: HTMLSelectElement;
  setValue(value: T): void;
}

export function createDropdown<T extends string>(
  parent: HTMLElement,
  opts: { label: string; value: T; options: readonly DropdownOption<T>[]; onChange(value: T): void },
): DropdownControl<T> {
  const selectEl = el('select', {
    cls: 'dropdown',
    attr: { 'aria-label': opts.label },
    parent,
  });
  for (const opt of opts.options) {
    el('option', { text: opt.label, attr: { value: opt.value }, parent: selectEl });
  }
  selectEl.value = opts.value;

  selectEl.addEventListener('change', () => {
    opts.onChange(selectEl.value as T);
  });

  return {
    selectEl,
    setValue(next: T) {
      selectEl.value = next;
    },
  };
}

export interface SliderControl {
  inputEl: HTMLInputElement;
  valueEl: HTMLElement;
  setValue(value: number): void;
}

export function createSlider(
  parent: HTMLElement,
  opts: {
    label: string;
    min: number;
    max: number;
    step: number;
    value: number;
    formatValue?(value: number): string;
    onChange(value: number): void;
  },
): SliderControl {
  const fmt = opts.formatValue ?? ((v: number) => String(v));
  const valueEl = el('span', { cls: 'setting-slider-value', text: fmt(opts.value), parent });
  const inputEl = el('input', {
    cls: 'slider',
    attr: {
      type: 'range',
      min: opts.min,
      max: opts.max,
      step: opts.step,
      value: opts.value,
      'aria-label': opts.label,
    },
    parent,
  });

  const setValue = (next: number): void => {
    inputEl.value = String(next);
    valueEl.textContent = fmt(next);
  };

  inputEl.addEventListener('input', () => {
    const next = Number(inputEl.value);
    valueEl.textContent = fmt(next);
    opts.onChange(next);
  });

  return { inputEl, valueEl, setValue };
}

export function createIconButton(
  parent: HTMLElement,
  opts: { icon: string; label: string; disabled?: boolean; onClick(): void },
): HTMLButtonElement {
  const btn = el('button', {
    cls: ['clickable-icon', 'setting-icon-button'],
    attr: { type: 'button', 'aria-label': opts.label, disabled: opts.disabled ?? false },
    parent,
  });
  setIcon(btn, opts.icon);
  btn.addEventListener('click', () => opts.onClick());
  return btn;
}
