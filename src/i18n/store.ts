import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { isLang, LANGS, type Lang } from './langs';

function detectLang(): Lang {
  if (typeof navigator !== 'undefined') {
    const nav = navigator.language?.slice(0, 2).toLowerCase();
    if (isLang(nav)) return nav;
  }
  return 'en';
}

/** Reflect the active language on <html> for CSS RTL + a11y. */
export function applyLang(l: Lang): void {
  if (typeof document === 'undefined') return;
  const meta = LANGS.find((x) => x.code === l) ?? LANGS[2];
  document.documentElement.lang = meta.intl;
  document.documentElement.dir = meta.rtl ? 'rtl' : 'ltr';
}

interface LangState {
  lang: Lang;
  setLang: (l: Lang) => void;
}

// Node-safe storage: the engine tests import this module without localStorage.
const safeStorage = createJSONStorage(() => {
  if (typeof localStorage !== 'undefined') return localStorage;
  return { getItem: () => null, setItem: () => {}, removeItem: () => {} } as unknown as Storage;
});

export const useLangStore = create<LangState>()(
  persist(
    (set) => ({
      lang: detectLang(),
      setLang: (l) => {
        set({ lang: l });
        applyLang(l);
      },
    }),
    {
      name: 'flightguard-lang',
      storage: safeStorage,
      onRehydrateStorage: () => (state) => {
        if (state) applyLang(state.lang);
      },
    }
  )
);

/** Non-hook accessor for use inside services (engine output, notifications). */
export function currentLang(): Lang {
  try {
    return useLangStore.getState().lang;
  } catch {
    return 'en';
  }
}
