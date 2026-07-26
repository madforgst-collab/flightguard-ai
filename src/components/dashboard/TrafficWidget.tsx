import { Car } from 'lucide-react';
import { clsx } from 'clsx';
import { useT } from '@/i18n/useT';

function level(f: number): { key: string; color: string; pct: number } {
  if (f < 1.05) return { key: 'traffic.light', color: '#22c55e', pct: 25 };
  if (f < 1.3) return { key: 'traffic.moderate', color: '#facc15', pct: 55 };
  if (f < 1.6) return { key: 'traffic.heavy', color: '#f97316', pct: 80 };
  return { key: 'traffic.gridlock', color: '#ef4444', pct: 100 };
}

export function TrafficWidget({
  trafficFactor,
  baseTravelMinutes,
  travelMinutes,
}: {
  trafficFactor: number;
  baseTravelMinutes: number;
  travelMinutes: number;
}) {
  const { t } = useT();
  const lv = level(trafficFactor);
  // D3: free flow is the lower bound by definition — never show a
  // negative "slower than free flow", and never show now < free flow.
  const pct = Math.round((trafficFactor - 1) * 100);
  const nowMinutes = Math.max(Math.round(travelMinutes), baseTravelMinutes);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/10 text-brand-400">
          <Car size={22} />
        </div>
        <div>
          <div className="font-bold text-white">{t('traffic.level', { level: t(lv.key) })}</div>
          <div className="text-xs text-slate-400">
            {pct > 0 ? t('traffic.slower', { pct }) : t('traffic.atFreeFlow')}
          </div>
        </div>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className={clsx('h-full rounded-full transition-all duration-700')}
          style={{ width: `${lv.pct}%`, background: lv.color }}
        />
      </div>
      <div className="flex justify-between text-xs text-slate-400">
        <span>{t('traffic.freeFlow', { m: baseTravelMinutes })}</span>
        <span className="text-slate-200">{t('traffic.now', { m: nowMinutes })}</span>
      </div>
    </div>
  );
}
