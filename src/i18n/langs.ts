// The six official languages of the United Nations, plus UI metadata.
// Order here is the order shown in the language switcher.

export type Lang = 'ar' | 'zh' | 'en' | 'fr' | 'es' | 'ru';

export interface LangMeta {
  code: Lang;
  /** Name shown in English (used for a11y / fallback). */
  englishName: string;
  /** Endonym — the language's name in its own language. */
  nativeName: string;
  flag: string;
  rtl?: boolean;
  /** BCP-47 tag passed to Intl for date/number formatting. */
  intl: string;
}

export const LANGS: LangMeta[] = [
  { code: 'ar', englishName: 'Arabic', nativeName: 'العربية', flag: '🇸🇦', rtl: true, intl: 'ar' },
  { code: 'zh', englishName: 'Chinese', nativeName: '中文', flag: '🇨🇳', intl: 'zh-CN' },
  { code: 'en', englishName: 'English', nativeName: 'English', flag: '🇬🇧', intl: 'en-US' },
  { code: 'fr', englishName: 'French', nativeName: 'Français', flag: '🇫🇷', intl: 'fr-FR' },
  { code: 'es', englishName: 'Spanish', nativeName: 'Español', flag: '🇪🇸', intl: 'es-ES' },
  { code: 'ru', englishName: 'Russian', nativeName: 'Русский', flag: '🇷🇺', intl: 'ru-RU' },
];

export const SUPPORTED_LANGS: Lang[] = LANGS.map((l) => l.code);

export function isLang(value: string | null | undefined): value is Lang {
  return !!value && (SUPPORTED_LANGS as string[]).includes(value);
}

export function langMeta(code: Lang): LangMeta {
  return LANGS.find((l) => l.code === code) ?? LANGS[2];
}
