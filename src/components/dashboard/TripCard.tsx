import { clsx } from 'clsx';
import { Plane, Train, Trash2 } from 'lucide-react';
import type { Trip } from '@/types';
import { RiskBadge } from '@/components/ui/RiskBadge';
import { useNow } from '@/lib/useNow';
import { fmtClock, fmtDuration } from '@/lib/time';
import { RISK_META } from '@/engine/predictDeparture';
import { useT } from '@/i18n/useT';

export function TripCard({
  trip,
  selected,
  onClick,
  onRemove,
}: {
  trip: Trip;
  selected: boolean;
  onClick: () => void;
  onRemove: () => void;
}) {
  const now = useNow(1000);
  const mins = (new Date(trip.prediction.latestSafeDeparture).getTime() - now.getTime()) / 60000;
  const Icon = trip.input.kind === 'train' ? Train : Plane;
  const meta = RISK_META[trip.prediction.risk];
  const { lang, t } = useT();
  const rtl = lang === 'ar';

  return (
    <button
      onClick={onClick}
      className={clsx(
        'group relative w-full rounded-2xl border p-4 text-left transition',
        selected
          ? 'border-brand/50 bg-brand/[0.07]'
          : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
      )}
    >
      <span
        className={clsx(
          'absolute start-0 top-4 h-[calc(100%-2rem)] w-1',
          rtl ? 'rounded-l-full' : 'rounded-r-full'
        )}
        style={{ background: meta.color, opacity: selected ? 1 : 0.4 }}
      />
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-white">
          <Icon size={16} className="text-brand-400" />
          <span className="font-semibold">
            {trip.input.identifier ?? (trip.input.kind === 'train' ? t('tripCard.train') : t('tripCard.flight'))}
          </span>
          <span className="text-slate-400">→ {trip.input.venue.label}</span>
        </div>
        <RiskBadge risk={trip.prediction.risk} size="sm" />
      </div>
      <div className="mt-3 flex items-end justify-between">
        <div>
          <div className="text-[11px] uppercase tracking-wide text-slate-500">{t('trips.leaveBy')}</div>
          <div className="font-mono text-lg font-bold text-white">
            {fmtClock(trip.prediction.latestSafeDeparture)}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">{t('trips.departs')}</div>
          <div className="text-sm font-semibold text-slate-300">
            {fmtClock(trip.input.departureTime)}
          </div>
        </div>
      </div>
      <div className="mt-2 text-xs text-slate-400">
        {mins > 0
          ? t('trips.safeWindow', { dur: t('time.in', { dur: fmtDuration(mins) }) })
          : t('trips.pastWindow')}
      </div>
      <span
        role="button"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        className="absolute end-3 top-3 rounded-lg p-1.5 text-slate-500 hover:bg-white/10 hover:text-risk-miss"
        title={t('tripCard.remove')}
      >
        <Trash2 size={14} />
      </span>
    </button>
  );
}
