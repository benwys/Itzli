import { DICTIONARIES, type Dict } from '../i18n';
import type { LanguageSetting } from '../../shared/settings';

export type Lang = 'en' | 'pl';

export interface I18n {
  readonly lang: Lang;
  /**
   * Translates `key`, substituting `{name}` placeholders. With a numeric `count` variable the plural
   * form `key.<category>` (Intl.PluralRules: one/few/many/other) is used when present.
   */
  t(key: string, vars?: Record<string, string | number>): string;
  setLang(lang: Lang): void;
  /** Formats a number for the current language (e.g. "1 234"). */
  formatNumber(n: number): string;
}

export function resolveLang(setting: LanguageSetting, locale: string): Lang {
  if (setting === 'pl' || setting === 'en') return setting;
  return locale.toLowerCase().startsWith('pl') ? 'pl' : 'en';
}

export function createI18n(initial: Lang): I18n {
  let lang = initial;
  let rules = new Intl.PluralRules(lang);
  const lookup = (key: string): string | undefined => DICTIONARIES[lang][key] ?? DICTIONARIES.en[key];
  return {
    get lang() {
      return lang;
    },
    t(key, vars) {
      let template: string | undefined;
      const count = vars?.['count'];
      if (typeof count === 'number') template = lookup(`${key}.${rules.select(count)}`) ?? lookup(`${key}.other`);
      template ??= lookup(key);
      if (template === undefined) {
        if (import.meta.env?.DEV) console.warn(`[itzli] missing i18n key: ${key}`);
        return key;
      }
      return template.replace(/\{(\w+)\}/g, (m, name: string) => {
        const v = vars?.[name];
        if (v === undefined) return m;
        return typeof v === 'number' ? new Intl.NumberFormat(lang).format(v) : v;
      });
    },
    setLang(next) {
      lang = next;
      rules = new Intl.PluralRules(lang);
    },
    formatNumber(n) {
      return new Intl.NumberFormat(lang).format(n);
    },
  };
}

export type { Dict };
