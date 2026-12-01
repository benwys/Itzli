import { el } from '../../lib/dom';

const SHOW_DELAY_MS = 300;
const VIEWPORT_MARGIN = 8;
const TOOLTIP_OFFSET = 6;
const TOOLTIP_ID = 'itzli-tooltip';

const tooltipTexts = new WeakMap<HTMLElement, string>();
const managedAriaLabel = new WeakSet<HTMLElement>();

let listenersInstalled = false;
let tooltipEl: HTMLElement | null = null;
let activeTarget: HTMLElement | null = null;
let showTimer: ReturnType<typeof setTimeout> | null = null;

function findTooltipTarget(node: EventTarget | null): HTMLElement | null {
  let cur = node instanceof Element ? node : null;
  while (cur) {
    if (cur instanceof HTMLElement && tooltipTexts.has(cur)) return cur;
    cur = cur.parentElement;
  }
  return null;
}

function positionTooltip(tip: HTMLElement, target: HTMLElement): void {
  const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
  const vh = window.innerHeight || document.documentElement.clientHeight || 768;
  const targetRect = target.getBoundingClientRect();

  tip.style.position = 'fixed';
  tip.style.left = '0px';
  tip.style.top = '0px';

  const tipRect = tip.getBoundingClientRect();
  const tipW = tipRect.width || tip.offsetWidth || 100;
  const tipH = tipRect.height || tip.offsetHeight || 28;

  let x = targetRect.left + (targetRect.width - tipW) / 2;
  let y = targetRect.bottom + TOOLTIP_OFFSET;

  if (y + tipH > vh - VIEWPORT_MARGIN && targetRect.top - TOOLTIP_OFFSET - tipH >= VIEWPORT_MARGIN) {
    y = targetRect.top - TOOLTIP_OFFSET - tipH;
  }

  x = Math.max(VIEWPORT_MARGIN, Math.min(x, Math.max(VIEWPORT_MARGIN, vw - tipW - VIEWPORT_MARGIN)));
  y = Math.max(VIEWPORT_MARGIN, Math.min(y, Math.max(VIEWPORT_MARGIN, vh - tipH - VIEWPORT_MARGIN)));

  tip.style.left = `${Math.round(x)}px`;
  tip.style.top = `${Math.round(y)}px`;
}

export function hideTooltip(): void {
  if (showTimer !== null) {
    clearTimeout(showTimer);
    showTimer = null;
  }
  if (activeTarget?.getAttribute('aria-describedby') === TOOLTIP_ID) {
    activeTarget.removeAttribute('aria-describedby');
  }
  activeTarget = null;
  if (tooltipEl) {
    tooltipEl.remove();
    tooltipEl = null;
  }
}

function renderTooltipNow(target: HTMLElement): void {
  if (!target.isConnected) {
    hideTooltip();
    return;
  }
  const text = tooltipTexts.get(target);
  if (!text) {
    hideTooltip();
    return;
  }
  if (!tooltipEl || !tooltipEl.isConnected) {
    tooltipEl = el('div', {
      cls: 'tooltip',
      attr: { id: TOOLTIP_ID, role: 'tooltip' },
      parent: document.body,
    });
  }
  tooltipEl.textContent = text;
  activeTarget = target;
  if (!target.hasAttribute('aria-describedby')) {
    target.setAttribute('aria-describedby', TOOLTIP_ID);
  }
  positionTooltip(tooltipEl, target);
}

function scheduleTooltip(target: HTMLElement, delayMs: number): void {
  if (activeTarget === target && tooltipEl?.isConnected) return;
  if (showTimer !== null) {
    clearTimeout(showTimer);
    showTimer = null;
  }
  if (delayMs <= 0) {
    renderTooltipNow(target);
    return;
  }
  showTimer = setTimeout(() => {
    showTimer = null;
    renderTooltipNow(target);
  }, delayMs);
}

function ensureTooltipListeners(): void {
  if (listenersInstalled) return;
  listenersInstalled = true;

  document.addEventListener('mouseover', (e) => {
    const target = findTooltipTarget(e.target);
    if (!target) {
      if (activeTarget || showTimer !== null) hideTooltip();
      return;
    }
    if (target === activeTarget && tooltipEl?.isConnected) return;
    scheduleTooltip(target, SHOW_DELAY_MS);
  });

  document.addEventListener('mouseout', (e) => {
    const target = findTooltipTarget(e.target);
    if (!target) return;
    const related = e.relatedTarget instanceof Node ? e.relatedTarget : null;
    if (related && target.contains(related)) return;
    hideTooltip();
  });

  document.addEventListener('focusin', (e) => {
    const target = findTooltipTarget(e.target);
    if (!target) return;
    scheduleTooltip(target, SHOW_DELAY_MS);
  });

  document.addEventListener('focusout', () => hideTooltip());
  window.addEventListener('mousedown', hideTooltip, true);
  window.addEventListener('keydown', hideTooltip, true);
  window.addEventListener('scroll', hideTooltip, true);
  window.addEventListener('blur', hideTooltip);
}

export function setTooltip(target: HTMLElement, text: string | null): void {
  ensureTooltipListeners();
  const normalized = text?.trim() ? text : null;
  if (normalized) {
    tooltipTexts.set(target, normalized);
    target.setAttribute('data-tooltip', normalized);
    const hasText = Boolean(target.textContent?.trim());
    if (!hasText && (!target.hasAttribute('aria-label') || managedAriaLabel.has(target))) {
      target.setAttribute('aria-label', normalized);
      managedAriaLabel.add(target);
    }
    if (activeTarget === target && tooltipEl?.isConnected) {
      tooltipEl.textContent = normalized;
      positionTooltip(tooltipEl, target);
    }
  } else {
    tooltipTexts.delete(target);
    target.removeAttribute('data-tooltip');
    if (managedAriaLabel.has(target)) {
      target.removeAttribute('aria-label');
      managedAriaLabel.delete(target);
    }
    if (activeTarget === target) hideTooltip();
  }
}
