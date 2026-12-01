import type { Settings } from '../../shared/settings';
import type { DocumentPayload, ViewMode, ViewState } from '../../shared/types';
import type { RenderResult } from '../core/markdown/types';
import type { NoticeOptions } from './ui-types';

/** Typed application events. Adding an event = coordinator change (contract). */
export interface AppEvents {
  'doc:loaded': { doc: DocumentPayload; viewState: ViewState | null };
  'doc:changed': { doc: DocumentPayload };
  'doc:deleted': { path: string };
  'doc:error': { path: string; message: string };
  'view:rendered': { result: RenderResult; reason: 'load' | 'change' | 'settings' };
  'view:modeChanged': { mode: ViewMode };
  'view:activeHeading': { id: string | null };
  'view:scroll': { topLine: number };
  'search:open': { query?: string };
  'settings:changed': { settings: Settings; prev: Settings };
  notice: NoticeOptions;
  'selection:changed': { text: string };
}

type Handler<T> = (payload: T) => void;

export class EventBus {
  private handlers = new Map<keyof AppEvents, Set<Handler<never>>>();

  on<K extends keyof AppEvents>(event: K, handler: Handler<AppEvents[K]>): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler as Handler<never>);
    return () => this.off(event, handler);
  }

  once<K extends keyof AppEvents>(event: K, handler: Handler<AppEvents[K]>): () => void {
    const off = this.on(event, (p) => {
      off();
      handler(p);
    });
    return off;
  }

  off<K extends keyof AppEvents>(event: K, handler: Handler<AppEvents[K]>): void {
    this.handlers.get(event)?.delete(handler as Handler<never>);
  }

  emit<K extends keyof AppEvents>(event: K, payload: AppEvents[K]): void {
    for (const h of [...(this.handlers.get(event) ?? [])]) {
      try {
        (h as Handler<AppEvents[K]>)(payload);
      } catch (err) {
        console.error(`[itzli] handler for ${String(event)} failed`, err);
      }
    }
  }
}
