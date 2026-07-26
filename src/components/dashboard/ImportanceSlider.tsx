import { Scale } from 'lucide-react';
import type { Trip } from '@/types';
import { GlassCard } from '@/components/ui/GlassCard';
import { SectionTitle } from '@/components/ui/MetricCard';
import { useTripStore } from '@/store/useTripStore';
import { useT } from '@/i18n/useT';

/**
 * The single free parameter of the decision engine, elicited as a
 * scenario slider — NOT a confidence percentage nobody can answer.
 * Both ends are labeled by situation; the consequence is shown live.
 */
export function ImportanceSlider({ trip }: { trip: Trip }) {
  const setImportance = useTripStore((s) => s.setImportance);
  const { t } = useT();
  const p = trip.prediction;

  return (
    <GlassCard>
      <div className="flex items-center justify-between">
        <SectionTitle>{t('importance.title')}</SectionTitle>
        <Scale size={15} className="text-slate-500" />
      </div>

      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(trip.importance * 100)}
        onChange={(e) => setImportance(trip.id, Number(e.target.value) / 100)}
        className="mt-4 w-full accent-brand"
        aria-label="Trip importance"
      />
      <div className="mt-1 flex justify-between text-[11px] text-slate-500">
        <span>{t('importance.easy')}</span>
        <span>{t('importance.must')}</span>
      </div>

      {p.probMakeIt !== undefined && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="chip !border-brand/40 !bg-brand/10 !text-brand-400">
            {t('importance.chance', { pct: Math.round(p.probMakeIt * 100) })}
          </span>
          {p.dominantUncertainty && (
            <span className="chip">
              {t('importance.uncertainty', { seg: t('seg.' + p.dominantUncertainty) })}
            </span>
          )}
        </div>
      )}
      <p className="mt-3 text-xs leading-relaxed text-slate-400">{t('importance.explain')}</p>
    </GlassCard>
  );
}
