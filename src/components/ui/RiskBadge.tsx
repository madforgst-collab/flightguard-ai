import { clsx } from 'clsx';
import type { RiskLevel } from '@/types';
import { RISK_META } from '@/engine/predictDeparture';
import { useT } from '@/i18n/useT';

export function RiskBadge({ risk, size = 'md' }: { risk: RiskLevel; size?: 'sm' | 'md' | 'lg' }) {
  const { t } = useT();
  const meta = RISK_META[risk];
  const dot =
    risk === 'now' || risk === 'miss'
      ? 'relative flex h-2.5 w-2.5'
      : 'h-2.5 w-2.5';
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-2 rounded-full border font-semibold',
        size === 'lg' ? 'px-4 py-2 text-sm' : size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs',
        risk === 'safe' && 'border-risk-safe/40 bg-risk-safe/10 text-risk-safe',
        risk === 'soon' && 'border-risk-soon/40 bg-risk-soon/10 text-risk-soon',
        risk === 'now' && 'border-risk-now/40 bg-risk-now/10 text-risk-now',
        risk === 'miss' && 'border-risk-miss/60 bg-ink-950 text-risk-miss'
      )}
    >
      <span className={dot}>
        {(risk === 'now' || risk === 'miss') && (
          <span
            className="absolute inline-flex h-full w-full rounded-full opacity-75 animate-pulse-ring"
            style={{ background: meta.color }}
          />
        )}
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full" style={{ background: meta.color }} />
      </span>
      {t('risk.' + risk)}
    </span>
  );
}
