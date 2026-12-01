/** Contracts for shared UI services (implemented by W5 in ui/components, minimal fallback in lib/ui-fallback.ts). */

export interface NoticeOptions {
  message: string;
  kind?: 'info' | 'success' | 'warning' | 'error';
  /** ms; default 4000 (errors 8000); 0 = sticky until clicked. */
  timeout?: number;
  action?: { label: string; run: () => void };
}

export type MenuItem =
  | {
      id?: string;
      title: string;
      icon?: string;
      checked?: boolean;
      disabled?: boolean;
      /** Display-only hotkey label. */
      hotkey?: string;
      run?: () => void;
    }
  | { separator: true };

export interface ModalHandle {
  modalEl: HTMLElement;
  contentEl: HTMLElement;
  close(): void;
}

export interface ModalOptions {
  title?: string;
  /** Extra class on .modal, e.g. 'mod-settings'. */
  className?: string;
  render(contentEl: HTMLElement, handle: ModalHandle): void;
  onClose?(): void;
}

export interface Suggestion<T> {
  item: T;
  title: string;
  /** Right-aligned secondary text (hotkey, folder…). */
  hint?: string;
  /** Character ranges of `title` to highlight [start, end). */
  matches?: [number, number][];
  disabled?: boolean;
}

export interface PromptOptions<T> {
  placeholder: string;
  getSuggestions(query: string): Suggestion<T>[];
  onChoose(item: T, evt: KeyboardEvent | MouseEvent): void;
  emptyText?: string;
  instructions?: { command: string; purpose: string }[];
  initialQuery?: string;
}

export interface UiServices {
  notice(opts: NoticeOptions | string): void;
  showMenu(items: MenuItem[], at: { x: number; y: number } | HTMLElement): void;
  closeMenus(): void;
  openModal(opts: ModalOptions): ModalHandle;
  openPrompt<T>(opts: PromptOptions<T>): ModalHandle;
  setTooltip(el: HTMLElement, text: string | null): void;
}
