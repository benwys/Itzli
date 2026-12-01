import type { DocumentPayload } from '../../shared/types';
import type { AppContext } from '../lib/context';

const CHECKBOX = 'input.task-list-item-checkbox[type="checkbox"][data-line]';

export function changeTaskLine(line: string): { newLine: string; marker: string; nextMarker: string } | null {
  const task = /^([ \t]*(?:>[ \t]*)*(?:[-+*]|\d{1,9}[.)])[ \t]+\[)(.)\](?=[ \t]|$)/u.exec(line);
  if (!task) return null;
  const marker = task[2];
  const nextMarker = marker === ' ' ? 'x' : ' ';
  return { newLine: task[1] + nextMarker + line.slice(task[1].length + marker.length), marker, nextMarker };
}

export class TaskCheckboxes {
  private path = '';
  private content: string | null = null;
  private lines: string[] = [];
  private root: HTMLElement | null = null;
  private pending = new Map<string, { before: string; after: string }>();

  constructor(private ctx: AppContext) {}

  mount(root: HTMLElement, doc: DocumentPayload): void {
    const inputs = root.querySelectorAll<HTMLInputElement>(CHECKBOX);
    if (doc.path !== this.path || doc.content !== this.content) {
      this.path = doc.path;
      this.content = doc.content;
      this.lines = [];
    }
    this.root = root;
    if (!inputs.length) return;
    if (!this.lines.length) this.lines = doc.content.split('\n');
    inputs.forEach((input) => {
      const line = Number(input.dataset['line']);
      const marker = changeTaskLine(this.lines[line] ?? '')?.marker;
      const pending = this.pending.get(this.key(line));
      if (pending && marker === pending.before) this.updateInput(input, pending.after);
      else if (marker !== undefined) this.updateInput(input, marker);
      input.disabled = Boolean(pending) || marker === undefined || !this.ctx.settings.get().allowTaskToggle;
      if (!input.hasAttribute('aria-label')) input.setAttribute('aria-label', this.ctx.i18n.t('view.task.toggle'));
    });
    root.addEventListener('change', (event) => {
      if (this.root !== root) return;
      if (!(event.target instanceof HTMLInputElement) || !event.target.matches(CHECKBOX) || event.target.disabled)
        return;
      void this.toggle(event.target);
    });
  }

  private key(line: number): string {
    return `${this.path}\0${line}`;
  }

  private updateInput(input: HTMLInputElement, marker: string): void {
    input.checked = marker !== ' ';
    const item = input.closest<HTMLElement>('li.task-list-item');
    if (!item) return;
    item.classList.toggle('is-checked', input.checked);
    item.dataset['task'] = marker === ' ' ? '' : marker;
  }

  private async toggle(input: HTMLInputElement): Promise<void> {
    const line = Number(input.dataset['line']);
    const expectedLine = this.lines[line];
    const change = expectedLine === undefined ? null : changeTaskLine(expectedLine);
    const path = this.path;
    const key = this.key(line);
    if (!change || this.pending.has(key)) return;
    this.pending.set(key, { before: change.marker, after: change.nextMarker });
    this.updateInput(input, change.nextMarker);
    input.disabled = true;

    try {
      const result = await this.ctx.api.toggleTask({ path, line, expectedLine, newLine: change.newLine });
      if (this.path !== path) return;
      if (result.ok) {
        if (this.lines[line] === expectedLine) this.lines[line] = change.newLine;
      } else {
        this.ctx.events.emit('notice', { kind: 'error', message: this.ctx.i18n.t(`view.task.${result.reason}`) });
        if (result.reason === 'conflict') await this.ctx.api.reloadDocument();
      }
    } catch (error) {
      console.error('[itzli] failed to update task', error);
      if (this.path === path) {
        this.ctx.events.emit('notice', { kind: 'error', message: this.ctx.i18n.t('view.task.io') });
      }
    } finally {
      this.pending.delete(key);
      if (this.path === path) {
        const mounted = this.root?.querySelector<HTMLInputElement>(`${CHECKBOX}[data-line="${line}"]`);
        if (mounted) {
          const marker = changeTaskLine(this.lines[line] ?? '')?.marker;
          if (marker !== undefined) this.updateInput(mounted, marker);
          mounted.disabled = marker === undefined || !this.ctx.settings.get().allowTaskToggle;
        }
      }
    }
  }
}
