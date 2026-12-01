import { el } from '../lib/dom';

export function enterPrintLayout(preview: HTMLElement, name: string, includeFileName: boolean): () => void {
  const { classList } = document.body;
  const wasLight = classList.contains('theme-light');
  const wasDark = classList.contains('theme-dark');
  classList.remove('theme-dark');
  classList.add('theme-light', 'is-printing');

  const header = preview.querySelector<HTMLElement>(':scope > .markdown-preview-sizer > .mod-header');
  const originalTitle = header?.querySelector<HTMLElement>(':scope > .inline-title');
  const titleWasHidden = originalTitle?.hidden ?? false;
  const insertedTitle =
    header && !originalTitle && includeFileName
      ? el('div', { cls: 'inline-title', text: name, attr: { dir: 'auto' }, parent: header, prepend: true })
      : null;
  if (originalTitle) originalTitle.hidden = !includeFileName;
  const details = Array.from(preview.querySelectorAll<HTMLDetailsElement>('details:not([open])'));
  for (const element of details) element.open = true;
  const images = Array.from(preview.querySelectorAll<HTMLImageElement>('img[loading="lazy"]'));
  for (const image of images) image.loading = 'eager';

  return () => {
    classList.remove('is-printing');
    classList.toggle('theme-light', wasLight);
    classList.toggle('theme-dark', wasDark);
    insertedTitle?.remove();
    if (originalTitle) originalTitle.hidden = titleWasHidden;
    for (const element of details) element.open = false;
    for (const image of images) image.loading = 'lazy';
  };
}
