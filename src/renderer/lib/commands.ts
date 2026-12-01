export interface Hotkey {
  /** KeyboardEvent.key, case-insensitive for letters (e.g. 'o', ',', '=', 'F5', 'Escape'). */
  key: string;
  /** Ctrl on Linux/Windows, Cmd on macOS. */
  mod?: boolean;
  shift?: boolean;
  alt?: boolean;
}

export interface Command {
  id: string;
  /** Localized name (called on every render, so language switches apply immediately). */
  name: () => string;
  icon?: string;
  hotkeys?: Hotkey[];
  /** Hidden from the command palette when false (default true). */
  palette?: boolean;
  /** Command is available only when this returns true. */
  when?: () => boolean;
  run: () => void | Promise<void>;
}

const IS_MAC = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);

export function hotkeyMatches(h: Hotkey, e: KeyboardEvent): boolean {
  const mod = IS_MAC ? e.metaKey : e.ctrlKey;
  if (Boolean(h.mod) !== mod || Boolean(h.shift) !== e.shiftKey || Boolean(h.alt) !== e.altKey) return false;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const want = h.key.length === 1 ? h.key.toLowerCase() : h.key;
  if (key === want) return true;
  // Shifted punctuation (e.g. Ctrl+Shift+= produces '+') and layout-independent letters.
  if (h.key.length === 1 && /^[a-z]$/i.test(h.key) && e.code === `Key${h.key.toUpperCase()}`) return true;
  return false;
}

export function formatHotkey(h: Hotkey): string {
  const parts: string[] = [];
  if (h.mod) parts.push(IS_MAC ? '⌘' : 'Ctrl');
  if (h.alt) parts.push(IS_MAC ? '⌥' : 'Alt');
  if (h.shift) parts.push(IS_MAC ? '⇧' : 'Shift');
  const key = h.key === ' ' ? 'Space' : h.key.length === 1 ? h.key.toUpperCase() : h.key;
  parts.push(key);
  return parts.join(IS_MAC ? '' : ' + ');
}

export class CommandRegistry {
  private commands = new Map<string, Command>();
  private listeners = new Set<(id: string) => void>();

  register(cmd: Command): () => void {
    if (this.commands.has(cmd.id)) console.warn(`[itzli] command ${cmd.id} re-registered`);
    this.commands.set(cmd.id, cmd);
    return () => this.commands.delete(cmd.id);
  }

  get(id: string): Command | undefined {
    return this.commands.get(id);
  }

  list(): Command[] {
    return [...this.commands.values()];
  }

  isAvailable(cmd: Command): boolean {
    try {
      return cmd.when ? cmd.when() : true;
    } catch {
      return false;
    }
  }

  /** Runs a command if it exists and is available. Returns true when it ran. */
  run(id: string): boolean {
    const cmd = this.commands.get(id);
    if (!cmd || !this.isAvailable(cmd)) return false;
    for (const l of this.listeners) l(id);
    void Promise.resolve()
      .then(() => cmd.run())
      .catch((err: unknown) => console.error(`[itzli] command ${id} failed`, err));
    return true;
  }

  /** Called after every executed command (used for the palette's recently-used list). */
  onRun(listener: (id: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  findByEvent(e: KeyboardEvent): Command | undefined {
    for (const cmd of this.commands.values()) {
      if (cmd.hotkeys?.some((h) => hotkeyMatches(h, e)) && this.isAvailable(cmd)) return cmd;
    }
    return undefined;
  }
}
