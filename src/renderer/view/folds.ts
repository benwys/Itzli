import type { Section } from '../core/markdown/types';
import type { Settings } from '../../shared/settings';
import type { AppContext } from '../lib/context';
import { el } from '../lib/dom';

export interface MountedSection {
  element: HTMLElement;
  section: Section;
}

interface Fold {
  kind: 'heading' | 'list' | 'callout';
  element: HTMLElement;
  line: number;
  name: string;
  ordinal: number;
  firstSection: number;
  endSection: number;
  children: HTMLElement[];
  control?: HTMLElement;
  collapsed: boolean;
  initial: boolean;
}

export type FoldState = Pick<Fold, 'kind' | 'line' | 'name' | 'ordinal' | 'collapsed'>[];

export class DocumentFolds {
  private folds: Fold[] = [];
  private headings = new Map<number, Fold>();

  constructor(
    private sections: MountedSection[],
    settings: Settings,
    saved: FoldState,
    private onChange: () => void,
  ) {
    const openHeadings: Fold[] = [];
    for (const [index, { element, section }] of sections.entries()) {
      if (section.level) {
        while (openHeadings.length) {
          const last = openHeadings[openHeadings.length - 1];
          if ((sections[last.firstSection].section.level ?? 0) < section.level) break;
          last.endSection = index;
          openHeadings.pop();
        }
        if (settings.foldHeading) {
          const heading = element.querySelector<HTMLElement>('h1,h2,h3,h4,h5,h6');
          if (heading) {
            const fold = this.add(
              'heading',
              element,
              index,
              0,
              [],
              heading.dataset['heading'] ?? heading.textContent ?? '',
            );
            this.headings.set(index, fold);
            openHeadings.push(fold);
          }
        }
      }
      if (settings.foldIndent) {
        element.querySelectorAll<HTMLElement>('li').forEach((item, ordinal) => {
          const lists = Array.from(item.querySelectorAll<HTMLElement>(':scope > ul, :scope > ol'));
          if (lists.length) this.add('list', item, index, ordinal, lists);
        });
      }
      element.querySelectorAll<HTMLElement>('.callout.is-collapsible').forEach((callout, ordinal) => {
        const content = callout.querySelector<HTMLElement>(':scope > .callout-content');
        this.add('callout', callout, index, ordinal, content ? [content] : []);
      });
    }
    this.restore(saved);
  }

  private add(
    kind: Fold['kind'],
    element: HTMLElement,
    firstSection: number,
    ordinal: number,
    children: HTMLElement[],
    name = '',
  ): Fold {
    const initial = kind === 'callout' && element.classList.contains('is-collapsed');
    const fold: Fold = {
      kind,
      element,
      line: Number(element.dataset['line'] ?? this.sections[firstSection].section.lineStart),
      name,
      ordinal,
      firstSection,
      endSection: this.sections.length,
      children,
      collapsed: initial,
      initial,
    };
    this.folds.push(fold);
    return fold;
  }

  installControls(ctx: AppContext): void {
    for (const fold of this.folds) {
      const control = this.makeControl(fold);
      if (!control) continue;
      fold.control = control;
      control.setAttribute('role', 'button');
      control.tabIndex = 0;
      if (fold.kind !== 'callout') control.setAttribute('aria-label', ctx.i18n.t(`view.fold.${fold.kind}`));
      control.setAttribute('aria-expanded', String(!fold.collapsed));
      const toggle = (): void => {
        fold.collapsed = !fold.collapsed;
        this.apply();
      };
      control.addEventListener('click', (event) => {
        const interactive = event.target instanceof Element && event.target.closest('a, button, input, summary');
        if (interactive && control.contains(interactive)) return;
        event.stopPropagation();
        toggle();
      });
      control.addEventListener('keydown', (event) => {
        if (event.target !== control || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        event.stopPropagation();
        toggle();
      });
    }
  }

  private makeControl(fold: Fold): HTMLElement | null {
    if (fold.kind === 'callout') return fold.element.querySelector(':scope > .callout-title');
    const parent = fold.kind === 'heading' ? fold.element.firstElementChild : fold.element;
    if (!parent) return null;
    return el('div', {
      cls: [`${fold.kind}-collapse-indicator`, 'collapse-indicator', 'collapse-icon'],
      attr: { 'data-icon': 'chevron-down' },
      parent,
      prepend: true,
    });
  }

  snapshot(overridesOnly = true): FoldState {
    return this.folds
      .filter((fold) => !overridesOnly || fold.collapsed !== fold.initial)
      .map(({ kind, line, name, ordinal, collapsed }) => ({ kind, line, name, ordinal, collapsed }));
  }

  restore(state: FoldState): void {
    const byLine = new Map<string, Fold>();
    const byHeading = new Map<string, Fold[]>();
    for (const fold of this.folds) {
      fold.collapsed = fold.initial;
      byLine.set(this.foldKey(fold), fold);
      if (fold.kind === 'heading') {
        const matches = byHeading.get(fold.name) ?? [];
        matches.push(fold);
        byHeading.set(fold.name, matches);
      }
    }
    const matched = new Set<Fold>();
    for (const entry of state) {
      const match = byLine.get(this.foldKey(entry));
      if (match && match.name === entry.name) {
        match.collapsed = entry.collapsed;
        matched.add(match);
      }
    }
    for (const entry of state) {
      if (entry.kind !== 'heading' || byLine.get(this.foldKey(entry))?.name === entry.name) continue;
      const candidates = byHeading.get(entry.name) ?? [];
      let match: Fold | undefined;
      for (const candidate of candidates) {
        if (matched.has(candidate)) continue;
        if (!match || Math.abs(candidate.line - entry.line) < Math.abs(match.line - entry.line)) match = candidate;
      }
      const sameLine = byLine.get(this.foldKey(entry));
      if (!match && sameLine && !matched.has(sameLine)) match = sameLine;
      if (match) {
        match.collapsed = entry.collapsed;
        matched.add(match);
      }
    }
    this.apply();
  }

  private foldKey(fold: Pick<Fold, 'kind' | 'line' | 'ordinal'>): string {
    return `${fold.kind}:${fold.line}:${fold.kind === 'list' ? 0 : fold.ordinal}`;
  }

  setAll(collapsed: boolean, includeCallouts = false): void {
    for (const fold of this.folds) {
      if (fold.kind !== 'callout' || includeCallouts) fold.collapsed = collapsed;
    }
    this.apply();
  }

  reveal(target: Element, sectionIndex: number): void {
    let changed = false;
    for (const fold of this.folds) {
      if (!fold.collapsed) continue;
      const hidesTarget =
        fold.kind === 'heading'
          ? fold.firstSection < sectionIndex && sectionIndex < fold.endSection
          : fold.children.some((child) => child.contains(target));
      if (hidesTarget) {
        fold.collapsed = false;
        changed = true;
      }
    }
    if (changed) this.apply();
  }

  private apply(): void {
    for (const fold of this.folds) {
      fold.element.classList.toggle('is-collapsed', fold.collapsed);
      fold.control?.setAttribute('aria-expanded', String(!fold.collapsed));
      for (const child of fold.children) child.hidden = fold.collapsed;
    }

    let hiddenUntil = 0;
    for (const [index, { element }] of this.sections.entries()) {
      element.classList.toggle('fold-hidden', index < hiddenUntil);
      const heading = this.headings.get(index);
      if (heading?.collapsed) hiddenUntil = Math.max(hiddenUntil, heading.endSection);
    }
    this.onChange();
  }
}
