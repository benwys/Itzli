import type { MountedSection } from './folds';

export interface ScrollPosition {
  line: number;
  offset: number;
}

export function viewportTop(preview: HTMLElement): number {
  return preview.getBoundingClientRect().top + preview.clientTop;
}

/** Visible sections are in both DOM and source order. */
export function capturePosition(preview: HTMLElement, visible: MountedSection[]): ScrollPosition {
  if (!preview.scrollTop || !visible.length) return { line: 0, offset: preview.scrollTop };
  const top = viewportTop(preview);
  let lo = 0;
  let hi = visible.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (visible[mid].element.getBoundingClientRect().bottom > top) hi = mid;
    else lo = mid + 1;
  }
  const { element, section } = visible[lo];
  return { line: section.lineStart, offset: top - element.getBoundingClientRect().top };
}

export function sectionAtLine(sections: MountedSection[], line: number): MountedSection | undefined {
  let lo = 0;
  let hi = sections.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (sections[mid].section.lineStart <= line) lo = mid + 1;
    else hi = mid;
  }
  return sections[Math.max(0, lo - 1)];
}
