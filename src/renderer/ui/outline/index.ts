/**
 * Outline sidebar (owner: W5 / agy-b). SPEC §5.6, §7.3.3.
 * Renders heading tree (h1-h6), supports collapsing nodes and expand/collapse all,
 * active heading tracking, keyboard tree navigation, and optional live filtering.
 */
import type { HeadingInfo } from '../../core/markdown/types';
import type { AppContext } from '../../lib/context';
import { el } from '../../lib/dom';
import { setIcon } from '../../lib/icons';

export interface OutlineNode {
  heading: HeadingInfo;
  children: OutlineNode[];
}

/** Builds a nested heading tree from a flat document heading list. */
export function buildHeadingTree(headings: HeadingInfo[]): OutlineNode[] {
  const roots: OutlineNode[] = [];
  const stack: OutlineNode[] = [];

  for (const heading of headings) {
    const node: OutlineNode = { heading, children: [] };
    while (stack.length > 0 && stack[stack.length - 1].heading.level >= heading.level) {
      stack.pop();
    }
    if (stack.length > 0) {
      stack[stack.length - 1].children.push(node);
    } else {
      roots.push(node);
    }
    stack.push(node);
  }

  return roots;
}

function filterTree(nodes: OutlineNode[], query: string): OutlineNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;
  const out: OutlineNode[] = [];
  for (const node of nodes) {
    const filteredChildren = filterTree(node.children, q);
    if (node.heading.text.toLowerCase().includes(q) || filteredChildren.length > 0) {
      out.push({ heading: node.heading, children: filteredChildren });
    }
  }
  return out;
}

function collectCollapsibleIds(nodes: OutlineNode[], acc: string[] = []): string[] {
  for (const node of nodes) {
    if (node.children.length > 0) {
      acc.push(node.heading.id);
      collectCollapsibleIds(node.children, acc);
    }
  }
  return acc;
}

export function install(ctx: AppContext): void {
  const container = ctx.layout.rightSidebar;
  container.replaceChildren();

  const header = el('div', { cls: 'outline-header', parent: container });
  const titleEl = el('div', { cls: 'outline-title', parent: header });
  const actions = el('div', { cls: 'outline-actions', parent: header });

  const filterToggleBtn = el('button', {
    cls: ['clickable-icon', 'outline-action'],
    attr: { type: 'button', 'data-action': 'toggle-filter', 'aria-pressed': 'false' },
    parent: actions,
  });
  setIcon(filterToggleBtn, 'search');

  const toggleAllBtn = el('button', {
    cls: ['clickable-icon', 'outline-action'],
    attr: { type: 'button', 'data-action': 'toggle-all' },
    parent: actions,
  });
  setIcon(toggleAllBtn, 'minus');

  const filterBar = el('div', { cls: 'outline-filter', parent: container });
  filterBar.hidden = true;
  const filterInput = el('input', {
    cls: 'outline-filter-input',
    attr: { type: 'search', autocomplete: 'off', spellcheck: 'false' },
    parent: filterBar,
  });
  const filterClearBtn = el('button', {
    cls: ['clickable-icon', 'outline-filter-clear'],
    attr: { type: 'button', 'data-action': 'clear-filter' },
    parent: filterBar,
  });
  setIcon(filterClearBtn, 'x');
  filterClearBtn.hidden = true;

  const treeEl = el('div', { cls: 'outline-tree', attr: { role: 'tree' }, parent: container });

  let currentDocPath: string | null = ctx.doc.current()?.path ?? null;
  let headings: HeadingInfo[] = ctx.view?.getRenderResult()?.headings ?? [];
  let activeId: string | null = null;
  let focusedId: string | null = null;
  let lastLang = ctx.i18n.lang;
  let filterOpen = false;
  let filterQuery = '';
  const collapsedIds = new Set<string>();
  const itemById = new Map<string, { itemEl: HTMLElement; selfEl: HTMLElement }>();

  const getCollapsibleIds = (): string[] => collectCollapsibleIds(buildHeadingTree(headings));

  const areAllCollapsed = (): boolean => {
    const ids = getCollapsibleIds();
    return ids.length > 0 && ids.every((id) => collapsedIds.has(id));
  };

  const syncLabels = (): void => {
    const title = ctx.i18n.t('shell.outline.title');
    titleEl.textContent = title;
    treeEl.setAttribute('aria-label', title);
    filterInput.placeholder = ctx.i18n.t('shell.outline.filterPlaceholder');
    ctx.ui.setTooltip(filterToggleBtn, ctx.i18n.t('shell.outline.filterToggle'));
    ctx.ui.setTooltip(filterClearBtn, ctx.i18n.t('shell.outline.clearFilter'));
    syncToggleAllButton();
  };

  const syncToggleAllButton = (): void => {
    const ids = getCollapsibleIds();
    const hasCollapsible = ids.length > 0 && !filterQuery.trim();
    toggleAllBtn.disabled = !hasCollapsible;
    const allCollapsed = areAllCollapsed();
    setIcon(toggleAllBtn, allCollapsed ? 'plus' : 'minus');
    const label = allCollapsed ? ctx.i18n.t('shell.outline.expandAll') : ctx.i18n.t('shell.outline.collapseAll');
    ctx.ui.setTooltip(toggleAllBtn, label);
  };

  const applyActiveState = (scrollIntoView: boolean): void => {
    for (const [id, entry] of itemById) {
      const isActive = id === activeId;
      entry.selfEl.classList.toggle('is-active', isActive);
      if (isActive) {
        entry.selfEl.setAttribute('aria-current', 'location');
        if (scrollIntoView && !entry.itemEl.closest('.tree-item.is-collapsed > .tree-item-children')) {
          entry.selfEl.scrollIntoView?.({ block: 'nearest' });
        }
      } else {
        entry.selfEl.removeAttribute('aria-current');
      }
    }
  };

  const getVisibleSelfEls = (): HTMLElement[] => {
    const all = [...treeEl.querySelectorAll<HTMLElement>('.tree-item-self')];
    return all.filter((node) => !node.closest('.tree-item.is-collapsed > .tree-item-children'));
  };

  const syncRovingTabindex = (): void => {
    const visible = getVisibleSelfEls();
    let tabbable: HTMLElement | null = null;
    if (focusedId) {
      const candidate = itemById.get(focusedId)?.selfEl ?? null;
      if (candidate && visible.includes(candidate)) tabbable = candidate;
    }
    if (!tabbable && activeId) {
      const candidate = itemById.get(activeId)?.selfEl ?? null;
      if (candidate && visible.includes(candidate)) tabbable = candidate;
    }
    tabbable ??= visible[0] ?? null;

    for (const entry of itemById.values()) {
      entry.selfEl.setAttribute('tabindex', entry.selfEl === tabbable ? '0' : '-1');
    }
  };

  const focusSelf = (target: HTMLElement): void => {
    focusedId = target.dataset['headingId'] ?? null;
    syncRovingTabindex();
    target.focus();
  };

  const toggleNodeCollapsed = (id: string, itemEl: HTMLElement, selfEl: HTMLElement, force?: boolean): void => {
    const next = force ?? !collapsedIds.has(id);
    if (next) collapsedIds.add(id);
    else collapsedIds.delete(id);
    itemEl.classList.toggle('is-collapsed', next);
    selfEl.setAttribute('aria-expanded', String(!next));
    syncToggleAllButton();
    syncRovingTabindex();
  };

  const renderNodes = (nodes: OutlineNode[], parent: HTMLElement, filtering: boolean): void => {
    for (const node of nodes) {
      const hasChildren = node.children.length > 0;
      const isCollapsed = hasChildren && !filtering && collapsedIds.has(node.heading.id);

      const itemEl = el('div', {
        cls: ['tree-item', isCollapsed ? 'is-collapsed' : ''],
        attr: { role: 'none' },
        parent,
      });

      const selfEl = el('div', {
        cls: ['tree-item-self', 'is-clickable', hasChildren ? 'mod-collapsible' : ''],
        attr: {
          role: 'treeitem',
          tabindex: '-1',
          'aria-level': node.heading.level,
          'aria-expanded': hasChildren ? String(!isCollapsed) : null,
          'data-heading-id': node.heading.id,
          'data-heading-level': node.heading.level,
        },
        parent: itemEl,
      });

      if (hasChildren) {
        const iconEl = el('div', {
          cls: ['tree-item-icon', 'collapse-icon'],
          attr: {
            role: 'button',
            'aria-label': ctx.i18n.t('shell.outline.toggleSection'),
          },
          parent: selfEl,
        });
        setIcon(iconEl, 'chevron-down');
        iconEl.addEventListener('click', (e) => {
          e.stopPropagation();
          if (filtering) return;
          toggleNodeCollapsed(node.heading.id, itemEl, selfEl);
        });
      }

      el('div', { cls: 'tree-item-inner', text: node.heading.text, parent: selfEl });

      const jump = (): void => {
        focusedId = node.heading.id;
        syncRovingTabindex();
        ctx.view?.scrollToHeading(node.heading.id, { flash: true });
      };

      selfEl.addEventListener('focus', () => {
        if (focusedId !== node.heading.id) {
          focusedId = node.heading.id;
          syncRovingTabindex();
        }
      });
      selfEl.addEventListener('click', jump);
      selfEl.addEventListener('keydown', (e) => {
        const visible = getVisibleSelfEls();
        const idx = visible.indexOf(selfEl);
        switch (e.key) {
          case 'Enter':
          case ' ':
            e.preventDefault();
            jump();
            break;
          case 'ArrowDown':
            if (idx >= 0 && idx + 1 < visible.length) {
              e.preventDefault();
              focusSelf(visible[idx + 1]);
            }
            break;
          case 'ArrowUp':
            if (idx > 0) {
              e.preventDefault();
              focusSelf(visible[idx - 1]);
            }
            break;
          case 'ArrowRight':
            if (hasChildren && !filtering && collapsedIds.has(node.heading.id)) {
              e.preventDefault();
              toggleNodeCollapsed(node.heading.id, itemEl, selfEl, false);
            } else if (hasChildren) {
              const firstChild = itemEl.querySelector<HTMLElement>(
                ':scope > .tree-item-children > .tree-item > .tree-item-self',
              );
              if (firstChild) {
                e.preventDefault();
                focusSelf(firstChild);
              }
            }
            break;
          case 'ArrowLeft':
            if (hasChildren && !filtering && !collapsedIds.has(node.heading.id)) {
              e.preventDefault();
              toggleNodeCollapsed(node.heading.id, itemEl, selfEl, true);
            } else {
              const parentItem = itemEl.parentElement?.closest<HTMLElement>('.tree-item');
              const parentSelf = parentItem?.querySelector<HTMLElement>(':scope > .tree-item-self');
              if (parentSelf) {
                e.preventDefault();
                focusSelf(parentSelf);
              }
            }
            break;
          case 'Home':
            if (visible.length > 0) {
              e.preventDefault();
              focusSelf(visible[0]);
            }
            break;
          case 'End':
            if (visible.length > 0) {
              e.preventDefault();
              focusSelf(visible[visible.length - 1]);
            }
            break;
        }
      });

      itemById.set(node.heading.id, { itemEl, selfEl });

      if (hasChildren) {
        const childrenEl = el('div', {
          cls: 'tree-item-children',
          attr: { role: 'group' },
          parent: itemEl,
        });
        renderNodes(node.children, childrenEl, filtering);
      }
    }
  };

  const renderTree = (): void => {
    itemById.clear();
    treeEl.replaceChildren();

    const filtering = filterQuery.trim().length > 0;
    const tree = buildHeadingTree(headings);
    const visibleTree = filtering ? filterTree(tree, filterQuery) : tree;

    if (visibleTree.length === 0) {
      el('div', {
        cls: 'outline-empty',
        text: headings.length === 0 ? ctx.i18n.t('shell.outline.empty') : ctx.i18n.t('shell.outline.noMatches'),
        parent: treeEl,
      });
    } else {
      renderNodes(visibleTree, treeEl, filtering);
      applyActiveState(false);
      syncRovingTabindex();
    }

    syncToggleAllButton();
  };

  const setFilterOpen = (open: boolean): void => {
    filterOpen = open;
    filterBar.hidden = !open;
    filterToggleBtn.classList.toggle('is-active', open);
    filterToggleBtn.setAttribute('aria-pressed', String(open));
    if (open) {
      filterInput.focus();
      filterInput.select();
    } else if (filterQuery) {
      filterQuery = '';
      filterInput.value = '';
      filterClearBtn.hidden = true;
      renderTree();
    }
  };

  filterToggleBtn.addEventListener('click', () => setFilterOpen(!filterOpen));

  filterInput.addEventListener('input', () => {
    filterQuery = filterInput.value;
    filterClearBtn.hidden = filterQuery.length === 0;
    renderTree();
  });

  filterInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (filterQuery) {
        filterQuery = '';
        filterInput.value = '';
        filterClearBtn.hidden = true;
        renderTree();
      } else {
        setFilterOpen(false);
      }
    }
  });

  filterClearBtn.addEventListener('click', () => {
    filterQuery = '';
    filterInput.value = '';
    filterClearBtn.hidden = true;
    renderTree();
    filterInput.focus();
  });

  toggleAllBtn.addEventListener('click', () => {
    const ids = getCollapsibleIds();
    if (ids.length === 0) return;
    if (areAllCollapsed()) {
      collapsedIds.clear();
    } else {
      for (const id of ids) collapsedIds.add(id);
    }
    renderTree();
  });

  ctx.events.on('doc:loaded', ({ doc }) => {
    if (doc.path !== currentDocPath) {
      currentDocPath = doc.path;
      collapsedIds.clear();
      activeId = null;
      focusedId = null;
      if (filterQuery) {
        filterQuery = '';
        filterInput.value = '';
        filterClearBtn.hidden = true;
      }
    }
  });

  ctx.events.on('view:rendered', ({ result }) => {
    headings = result.headings;
    const validIds = new Set(headings.map((h) => h.id));
    for (const id of [...collapsedIds]) {
      if (!validIds.has(id)) collapsedIds.delete(id);
    }
    if (activeId && !validIds.has(activeId)) {
      activeId = null;
    }
    if (focusedId && !validIds.has(focusedId)) {
      focusedId = null;
    }
    renderTree();
  });

  ctx.events.on('view:activeHeading', ({ id }) => {
    activeId = id;
    applyActiveState(true);
    if (!focusedId || !itemById.has(focusedId)) {
      syncRovingTabindex();
    }
  });

  ctx.events.on('settings:changed', () => {
    syncLabels();
    if (ctx.i18n.lang !== lastLang) {
      lastLang = ctx.i18n.lang;
      const emptyEl = treeEl.querySelector<HTMLElement>('.outline-empty');
      if (emptyEl) {
        emptyEl.textContent =
          headings.length === 0 ? ctx.i18n.t('shell.outline.empty') : ctx.i18n.t('shell.outline.noMatches');
      }
      const toggleSectionLabel = ctx.i18n.t('shell.outline.toggleSection');
      treeEl.querySelectorAll<HTMLElement>('.tree-item-icon.collapse-icon').forEach((icon) => {
        icon.setAttribute('aria-label', toggleSectionLabel);
      });
    }
  });

  syncLabels();
  renderTree();
}
