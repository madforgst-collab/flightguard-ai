import { useState } from 'react';
import { Languages, Check } from 'lucide-react';
import { useLangStore } from '@/i18n/store';
import { LANGS } from '@/i18n/langs';
import { useT } from '@/i18n/useT';

/**
 * Language switcher for the six official UN languages. Selecting a language
 * updates the persisted store, which re-renders every `useT()` consumer and
 * flips <html dir> for RTL (Arabic).
 */
export function LanguageSwitcher() {
  const { lang, t } = useT();
  const setLang = useLangStore((s) => s.setLang);
  const [open, setOpen] = useState(false);
  const current = LANGS.find((l) => l.code === lang) ?? LANGS[2];

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="btn-ghost"
        title={t('common.open')}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <Languages size={16} />
        <span className="hidden sm:inline">{current.nativeName}</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            role="listbox"
            className="absolute end-0 z-50 mt-2 w-44 rounded-xl border border-white/10 bg-ink-800/95 p-1 shadow-card backdrop-blur-xl"
          >
            {LANGS.map((l) => (
              <button
                key={l.code}
                role="option"
                aria-selected={l.code === lang}
                onClick={() => {
                  setLang(l.code);
                  setOpen(false);
                }}
                className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition ${
                  l.code === lang ? 'bg-brand/15 text-brand-400' : 'text-slate-200 hover:bg-white/5'
                }`}
              >
                <span className="text-base leading-none">{l.flag}</span>
                <span className="flex-1 text-start">{l.nativeName}</span>
                {l.code === lang && <Check size={14} className="text-brand-400" />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
