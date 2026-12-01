import type { I18n } from '../../lib/i18n';
import type { UiServices } from '../../lib/ui-types';
import { closeMenus, showMenu } from './menu';
import { openModal } from './modal';
import { showNotice } from './notice';
import { openPrompt } from './prompt';
import { hideTooltip, setTooltip } from './tooltip';

export function createUiServices(i18n?: I18n): UiServices {
  const closeLabel = (): string => (i18n ? i18n.t('shell.modal.close') : 'Close');
  const emptyText = (): string => (i18n ? i18n.t('shell.prompt.empty') : 'No results');

  return {
    notice(opts) {
      showNotice(opts);
    },
    showMenu(items, at) {
      hideTooltip();
      showMenu(items, at);
    },
    closeMenus() {
      closeMenus(false);
    },
    openModal(opts) {
      hideTooltip();
      return openModal(opts, closeLabel);
    },
    openPrompt(opts) {
      hideTooltip();
      return openPrompt(opts, emptyText);
    },
    setTooltip,
  };
}
