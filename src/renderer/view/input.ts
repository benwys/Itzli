import { FONT_SIZE_MAX, FONT_SIZE_MIN } from '../../shared/settings';
import type { AppContext } from '../lib/context';
import { isEditableTarget } from '../lib/dom';

export function setupViewInput(ctx: AppContext): void {
  let selected = '';
  ctx.events.on('selection:changed', ({ text }) => {
    selected = text;
  });
  const reportSelection = (): void => {
    if (ctx.view.getMode() !== 'reading') return;
    const selection = document.getSelection();
    const root = ctx.view.getReadingRoot();
    const text =
      root?.isConnected &&
      selection?.anchorNode &&
      selection.focusNode &&
      root.contains(selection.anchorNode) &&
      root.contains(selection.focusNode)
        ? selection.toString()
        : '';
    if (text === selected) return;
    ctx.events.emit('selection:changed', { text });
  };
  document.addEventListener('selectionchange', reportSelection);
  ctx.events.on('view:modeChanged', ({ mode }) => {
    if (mode === 'reading') reportSelection();
    else if (selected) ctx.events.emit('selection:changed', { text: '' });
  });
  ctx.events.on('view:rendered', reportSelection);

  ctx.layout.root.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing || isEditableTarget(event.target)) return;
    if (!event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.key.toLowerCase() !== 'a') return;
    if (ctx.view.getMode() !== 'reading') return;
    const sizer = ctx.view.getReadingRoot()?.querySelector(':scope > .markdown-preview-sizer');
    const selection = document.getSelection();
    if (!sizer || !selection) return;
    const range = document.createRange();
    range.selectNodeContents(sizer);
    selection.removeAllRanges();
    selection.addRange(range);
    event.preventDefault();
  });

  let requested: number | null = null;
  let saving = false;
  const save = async (): Promise<void> => {
    saving = true;
    try {
      while (requested !== null) {
        const fontSize: number = requested;
        if (fontSize !== ctx.settings.get().fontSize) await ctx.settings.update({ fontSize });
        if (fontSize === requested) requested = null;
      }
    } catch (error) {
      requested = null;
      console.error('[itzli] failed to change the reading font size', error);
    } finally {
      saving = false;
    }
  };

  ctx.layout.content.addEventListener(
    'wheel',
    (event) => {
      if (!event.ctrlKey || !event.deltaY || !ctx.view.getReadingRoot()) return;
      event.preventDefault();
      const next = (requested ?? ctx.settings.get().fontSize) - Math.sign(event.deltaY);
      requested = Math.max(FONT_SIZE_MIN, Math.min(FONT_SIZE_MAX, next));
      if (!saving) void save();
    },
    { passive: false },
  );
}

export function setupReadingKeys(root: HTMLElement): void {
  root.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing || isEditableTarget(event.target)) return;
    if (event.altKey || event.metaKey || (event.ctrlKey && event.key !== 'Home' && event.key !== 'End')) return;
    if (
      event.target instanceof Element &&
      event.target.closest('a, button, input, summary, [role="button"], audio, video')
    ) {
      return;
    }
    const page = root.clientHeight * 0.9;
    switch (event.key) {
      case 'ArrowDown':
        root.scrollTop += 40;
        break;
      case 'ArrowUp':
        root.scrollTop -= 40;
        break;
      case 'PageDown':
        root.scrollTop += page;
        break;
      case 'PageUp':
        root.scrollTop -= page;
        break;
      case ' ':
        root.scrollTop += event.shiftKey ? -page : page;
        break;
      case 'Home':
        root.scrollTop = 0;
        break;
      case 'End':
        root.scrollTop = root.scrollHeight;
        break;
      default:
        return;
    }
    event.preventDefault();
  });
}

const flashTimers = new WeakMap<Element, number>();

export function flashTarget(element: Element): void {
  window.clearTimeout(flashTimers.get(element));
  element.classList.add('is-flashing');
  flashTimers.set(
    element,
    window.setTimeout(() => {
      element.classList.remove('is-flashing');
      flashTimers.delete(element);
    }, 1000),
  );
}
