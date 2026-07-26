import { clsx } from 'clsx';
import { LayoutDashboard, MessageCircle, ShieldCheck } from 'lucide-react';
import { useT } from '@/i18n/useT';

export type AppView = 'dashboard' | 'assistant';

// T4: demo keeps exactly two destinations, both fully wired. Anything
// that would be a dead control (trips, settings) is deleted, not hidden.
const NAV: { id: AppView; key: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', key: 'nav.dashboard', icon: LayoutDashboard },
  { id: 'assistant', key: 'nav.assistant', icon: MessageCircle },
];

export function Sidebar({ active, onNav }: { active: AppView; onNav: (id: AppView) => void }) {
  const { lang, t } = useT();
  const rtl = lang === 'ar';
  return (
    <aside className="hidden w-24 flex-col items-center gap-2 border-r border-white/5 bg-ink-900/60 py-5 backdrop-blur-xl md:flex">
      <div className="mb-6 flex h-11 w-11 items-center justify-center rounded-2xl bg-brand text-white shadow-glow">
        <ShieldCheck size={22} />
      </div>
      {NAV.map((n) => {
        const Icon = n.icon;
        const isActive = n.id === active;
        return (
          <button
            key={n.id}
            onClick={() => onNav(n.id)}
            className={clsx(
              'group relative flex w-20 flex-col items-center gap-1 rounded-2xl py-2.5 transition active:scale-95',
              isActive ? 'bg-brand/15 text-brand-400' : 'text-slate-500 hover:bg-white/5 hover:text-slate-200'
            )}
          >
            {isActive && (
              <span
                className={clsx(
                  'absolute start-0 top-1/2 h-8 w-1 -translate-y-1/2 bg-brand',
                  rtl ? 'rounded-l-full' : 'rounded-r-full'
                )}
              />
            )}
            <Icon size={20} />
            <span className="text-[10px] font-semibold leading-none">{t(n.key)}</span>
          </button>
        );
      })}
      <div className="mt-auto text-[10px] font-semibold uppercase tracking-widest text-slate-600">
        v1.0
      </div>
    </aside>
  );
}
