import type { AppContext } from './context';
import { isEditableTarget } from './dom';

/** Global hotkey dispatcher: keydown → command registry. Plain keys are ignored while typing in inputs. */
export function installHotkeys(ctx: AppContext): void {
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    const cmd = ctx.commands.findByEvent(e);
    if (!cmd) return;
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1;
    if (plain && isEditableTarget(e.target)) return;
    e.preventDefault();
    ctx.commands.run(cmd.id);
  });
}
