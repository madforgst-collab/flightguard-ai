import { useState } from 'react';
import { FlaskConical, Moon, Plus, Sparkles } from 'lucide-react';
import { useTripStore } from '@/store/useTripStore';
import { AiSettingsModal } from '@/components/settings/AiSettingsModal';
import { useT } from '@/i18n/useT';
import { LanguageSwitcher } from './LanguageSwitcher';

export function TopBar({ onAddTrip }: { onAddTrip: () => void }) {
  const [aiOpen, setAiOpen] = useState(false);
  const lateSleeper = useTripStore((s) => s.lateSleeper);
  const toggleLateSleeper = useTripStore((s) => s.toggleLateSleeper);
  const demoOn = useTripStore((s) => s.demoOn);
  const toggleDemo = useTripStore((s) => s.toggleDemo);
  const { t } = useT();

  return (
    <header className="flex items-center justify-between gap-4 border-b border-white/5 px-6 py-4">
      <div>
        <h1 className="text-lg font-bold text-white">
          FlightGuard <span className="text-grad">AI</span>
        </h1>
        <p className="text-xs text-slate-400">{t('brand.tagline')}</p>
      </div>

      <div className="flex items-center gap-2">
        <LanguageSwitcher />
        <button onClick={() => setAiOpen(true)} className="btn-ghost" title={t('aiset.title')}>
          <Sparkles size={16} />
          <span className="hidden sm:inline">AI</span>
        </button>
        <AiSettingsModal open={aiOpen} onClose={() => setAiOpen(false)} />
        <button
          onClick={toggleDemo}
          className={`btn-ghost ${demoOn ? '!border-brand/50 !bg-brand/15 !text-brand-400' : ''}`}
          title={t('topbar.demoTitle')}
        >
          <FlaskConical size={16} />
          <span className="hidden sm:inline">{t('topbar.demo')}</span>
        </button>
        <button
          onClick={toggleLateSleeper}
          className={`btn-ghost ${lateSleeper ? '!border-brand/50 !bg-brand/15 !text-brand-400' : ''}`}
          title={t('topbar.sleepTitle')}
        >
          <Moon size={16} />
          <span className="hidden sm:inline">{t('topbar.lateSleeper')}</span>
        </button>
        <button onClick={onAddTrip} className="btn-primary">
          <Plus size={16} />
          {t('topbar.addTrip')}
        </button>
      </div>
    </header>
  );
}
