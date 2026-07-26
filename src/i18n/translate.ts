import { dictionaries } from './translations';
import { type Lang } from './langs';
import { currentLang } from './store';

export type TValue = string | number;
export type TParams = Record<string, TValue>;

/**
 * Translate `key` for `lang`, interpolating {{var}} placeholders from `params`.
 * Falls back to English, then to the raw key (so missing keys are visible, not blank).
 */
export function translate(lang: Lang, key: string, params?: TParams): string {
  const dict = dictionaries[lang] ?? dictionaries.en;
  let str: string = dict[key] ?? dictionaries.en[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      str = str.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), String(v));
    }
  }
  return str;
}

/** Convenience: translate with whatever language is currently active. */
export function translateCurrent(key: string, params?: TParams): string {
  return translate(currentLang(), key, params);
}
