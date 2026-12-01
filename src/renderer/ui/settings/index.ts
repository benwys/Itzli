/** Settings modal Ctrl+, and About command (SPEC §5.10, §7.3.3). Owner: W6 / agy-c. */
import type { AppContext } from '../../lib/context';
import { el } from '../../lib/dom';
import { setIcon } from '../../lib/icons';
import type { ModalHandle } from '../../lib/ui-types';
import { COMMAND_IDS } from '../commands';
import {
  renderAboutTab,
  renderAppearanceTab,
  renderGeneralTab,
  renderHotkeysTab,
  renderReadingTab,
  type SettingsTabId,
  type TabRenderResult,
} from './tabs';

interface TabDefinition {
  id: SettingsTabId;
  icon: string;
  labelKey: string;
  render(ctx: AppContext, container: HTMLElement): TabRenderResult;
}

const TABS: readonly TabDefinition[] = [
  { id: 'general', icon: 'settings', labelKey: 'settings.tab.general', render: renderGeneralTab },
  { id: 'reading', icon: 'book-open', labelKey: 'settings.tab.reading', render: renderReadingTab },
  { id: 'appearance', icon: 'paintbrush', labelKey: 'settings.tab.appearance', render: renderAppearanceTab },
  { id: 'hotkeys', icon: 'keyboard', labelKey: 'settings.tab.hotkeys', render: renderHotkeysTab },
  { id: 'about', icon: 'info', labelKey: 'settings.tab.about', render: renderAboutTab },
];

export function install(ctx: AppContext): void {
  let activeModal: { handle: ModalHandle; selectTab: (tab: SettingsTabId) => void } | null = null;
  let lastTab: SettingsTabId = 'general';

  const openSettings = (initialTab?: SettingsTabId): void => {
    const targetTab = initialTab ?? lastTab;
    if (activeModal && activeModal.handle.modalEl.isConnected) {
      if (initialTab) {
        activeModal.selectTab(initialTab);
      } else {
        activeModal.handle.close();
        activeModal = null;
      }
      return;
    }
    activeModal = null;

    let currentTab: SettingsTabId = targetTab;
    let currentTabState: TabRenderResult | null = null;
    let unsubSettings: (() => void) | null = null;
    let navItems = new Map<SettingsTabId, HTMLElement>();
    let headerEl: HTMLElement | null = null;
    let navTitleEl: HTMLElement | null = null;
    let tabContentEl: HTMLElement | null = null;

    const cleanupTab = (): void => {
      currentTabState?.cleanup?.();
      currentTabState = null;
    };

    const renderNavLabels = (): void => {
      headerEl?.setAttribute('aria-label', ctx.i18n.t('settings.modal.title'));
      if (navTitleEl) navTitleEl.textContent = ctx.i18n.t('settings.nav.title');
      for (const def of TABS) {
        const btn = navItems.get(def.id);
        if (!btn) continue;
        const label = btn.querySelector('.vertical-tab-nav-item-label');
        if (label) label.textContent = ctx.i18n.t(def.labelKey);
      }
    };

    const selectTab = (tabId: SettingsTabId): void => {
      currentTab = tabId;
      lastTab = tabId;
      for (const [id, itemEl] of navItems) {
        const active = id === tabId;
        itemEl.classList.toggle('is-active', active);
        itemEl.setAttribute('aria-selected', String(active));
        itemEl.setAttribute('tabindex', active ? '0' : '-1');
      }
      if (!tabContentEl) return;
      cleanupTab();
      tabContentEl.replaceChildren();
      tabContentEl.setAttribute('data-active-tab', tabId);
      const def = TABS.find((t) => t.id === tabId) ?? TABS[0];
      tabContentEl.setAttribute('aria-label', ctx.i18n.t(def.labelKey));
      currentTabState = def.render(ctx, tabContentEl);
      tabContentEl.scrollTop = 0;
    };

    const handle = ctx.ui.openModal({
      className: 'mod-settings',
      render(contentEl) {
        navItems = new Map();
        headerEl = el('div', {
          cls: 'vertical-tab-header',
          attr: { role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': ctx.i18n.t('settings.modal.title') },
          parent: contentEl,
        });

        const groupEl = el('div', { cls: 'vertical-tab-header-group', parent: headerEl });
        navTitleEl = el('div', {
          cls: 'vertical-tab-header-group-title',
          text: ctx.i18n.t('settings.nav.title'),
          parent: groupEl,
        });
        const itemsWrap = el('div', { cls: 'vertical-tab-header-group-items', parent: groupEl });

        for (const def of TABS) {
          const itemEl = el('div', {
            cls: 'vertical-tab-nav-item',
            attr: {
              role: 'tab',
              tabindex: def.id === currentTab ? '0' : '-1',
              'aria-selected': String(def.id === currentTab),
              'data-tab': def.id,
            },
            parent: itemsWrap,
          });
          const iconEl = el('span', {
            cls: 'vertical-tab-nav-item-icon',
            attr: { 'aria-hidden': 'true' },
            parent: itemEl,
          });
          setIcon(iconEl, def.icon);
          el('span', {
            cls: 'vertical-tab-nav-item-label',
            text: ctx.i18n.t(def.labelKey),
            parent: itemEl,
          });

          itemEl.addEventListener('click', () => selectTab(def.id));
          itemEl.addEventListener('keydown', (e) => {
            const idx = TABS.findIndex((t) => t.id === def.id);
            let nextIdx: number | null = null;
            if (e.key === 'ArrowDown') nextIdx = (idx + 1) % TABS.length;
            else if (e.key === 'ArrowUp') nextIdx = (idx - 1 + TABS.length) % TABS.length;
            else if (e.key === 'Home') nextIdx = 0;
            else if (e.key === 'End') nextIdx = TABS.length - 1;
            else if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              selectTab(def.id);
              return;
            }
            if (nextIdx !== null) {
              e.preventDefault();
              const nextDef = TABS[nextIdx];
              selectTab(nextDef.id);
              navItems.get(nextDef.id)?.focus();
            }
          });

          navItems.set(def.id, itemEl);
        }

        tabContentEl = el('div', {
          cls: 'vertical-tab-content',
          attr: { role: 'tabpanel' },
          parent: contentEl,
        });

        selectTab(currentTab);

        unsubSettings = ctx.events.on('settings:changed', ({ settings, prev }) => {
          if (settings.language !== prev.language) {
            renderNavLabels();
            selectTab(currentTab);
            return;
          }
          currentTabState?.sync?.(settings);
        });
      },
      onClose() {
        cleanupTab();
        unsubSettings?.();
        unsubSettings = null;
        if (activeModal?.handle === handle) {
          activeModal = null;
        }
      },
    });

    activeModal = { handle, selectTab };
  };

  ctx.commands.register({
    id: COMMAND_IDS.openSettings,
    name: () => ctx.i18n.t('commands.cmd.settings'),
    icon: 'settings',
    hotkeys: [{ key: ',', mod: true }],
    run: () => openSettings(),
  });

  ctx.commands.register({
    id: COMMAND_IDS.about,
    name: () => ctx.i18n.t('commands.cmd.about'),
    icon: 'info',
    run: () => openSettings('about'),
  });
}
