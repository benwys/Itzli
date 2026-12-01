import type { ItzliApi } from '../../shared/api';
import type { Settings, SettingsPatch } from '../../shared/settings';
import type { EventBus } from './events';

/** Renderer-side settings cache. Every window receives changes made in any window. */
export class SettingsClient {
  private current: Settings;

  constructor(
    private api: ItzliApi,
    initial: Settings,
    private events: EventBus,
  ) {
    this.current = initial;
    api.onSettingsChanged((next) => this.accept(next));
  }

  get(): Settings {
    return this.current;
  }

  async update(patch: SettingsPatch): Promise<Settings> {
    const next = await this.api.updateSettings(patch);
    this.accept(next);
    return next;
  }

  private accept(next: Settings): void {
    const prev = this.current;
    if (JSON.stringify(prev) === JSON.stringify(next)) return;
    this.current = next;
    this.events.emit('settings:changed', { settings: next, prev });
  }
}
