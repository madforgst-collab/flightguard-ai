import { useLangStore } from './store';
import { translate, type TParams } from './translate';
import type { Lang } from './langs';

export interface TFn {
  lang: Lang;
  /** Translate a key, with optional {{var}} interpolation params. */
  t: (key: string, params?: TParams) => string;
}

/** React hook for components: re-renders when the language changes. */
export function useT(): TFn {
  const lang = useLangStore((s) => s.lang);
  return {
    lang,
    t: (key: string, params?: TParams) => translate(lang, key, params),
  };
}
