import { Sun, Cloud, CloudRain, CloudSnow, CloudLightning, CloudFog } from 'lucide-react';
import type { WeatherCondition } from '@/types';
import { fmtDuration } from '@/lib/time';
import { useT } from '@/i18n/useT';

const ICON: Record<WeatherCondition, typeof Sun> = {
  clear: Sun,
  clouds: Cloud,
  rain: CloudRain,
  heavy_rain: CloudRain,
  snow: CloudSnow,
  storm: CloudLightning,
  fog: CloudFog,
};

export function WeatherWidget({
  condition,
  tempC,
  extraMinutes,
  summary,
}: {
  condition: WeatherCondition;
  tempC: number;
  extraMinutes: number;
  summary: string;
}) {
  const { t } = useT();
  const Icon = ICON[condition];
  return (
    <div className="flex items-center gap-4">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/10 text-brand-400">
        <Icon size={24} />
      </div>
      <div className="min-w-0">
        <div className="flex items-baseline gap-2">
          <span className="text-lg font-bold text-white">{tempC}°C</span>
          <span className="truncate text-xs text-slate-400">{summary}</span>
        </div>
        <div className="text-xs text-slate-500">
          {t('weather.penalty')}:{' '}
          <span className={extraMinutes > 0 ? 'text-risk-soon' : 'text-risk-safe'}>
            +{fmtDuration(extraMinutes)}
          </span>
        </div>
      </div>
    </div>
  );
}
