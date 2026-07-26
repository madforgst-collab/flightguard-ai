import { Check, Luggage } from 'lucide-react';
import { clsx } from 'clsx';
import type { PackingItem } from '@/types';
import { useT } from '@/i18n/useT';

export function PackingList({
  items,
  onToggle,
}: {
  items: PackingItem[];
  onToggle: (id: string) => void;
}) {
  const { t } = useT();
  const done = items.filter((i) => i.checked).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-slate-300">
          <Luggage size={16} className="text-brand-400" />
          <span className="text-sm font-semibold">{t('pack.title')}</span>
        </div>
        <span className="text-xs text-slate-400">
          {done}/{items.length}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} />
      </div>
      <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {items.map((it) => (
          <li key={it.id}>
            <button
              onClick={() => onToggle(it.id)}
              className={clsx(
                'flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition',
                it.checked
                  ? 'border-white/5 bg-white/5 text-slate-500 line-through'
                  : 'border-white/10 bg-white/[0.03] text-slate-200 hover:bg-white/10'
              )}
            >
              <span
                className={clsx(
                  'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                  it.checked ? 'border-brand bg-brand text-white' : 'border-white/20',
                  !it.checked && it.essential && 'border-risk-now/60'
                )}
              >
                {it.checked && <Check size={11} />}
              </span>
              <span className="truncate">{t('pack.' + it.id)}</span>
              {!it.checked && it.essential && (
                <span className="ml-auto text-[10px] font-semibold text-risk-now">{t('pack.must')}</span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
