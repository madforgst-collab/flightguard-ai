import { motion } from 'framer-motion';
import { Clock, Timer, Navigation, ShieldAlert, Bell, BellOff } from 'lucide-react';
import type { Trip } from '@/types';
import { GlassCard } from '@/components/ui/GlassCard';
import { RiskBadge } from '@/components/ui/RiskBadge';
import { MetricCard, SectionTitle } from '@/components/ui/MetricCard';
import { CountdownTimer } from '@/components/ui/CountdownTimer';
import { WeatherWidget } from './WeatherWidget';
import { TrafficWidget } from './TrafficWidget';
import { ImportanceSlider } from './ImportanceSlider';
import { CostCurveCard } from './CostCurveCard';
import { NavigationButtons } from './NavigationButtons';
import { RemindersCard } from './RemindersCard';
import { PackingList } from './PackingList';
import { useTripStore } from '@/store/useTripStore';
import { fmtClock, fmtDuration } from '@/lib/time';
import { useT } from '@/i18n/useT';

const RISK_COLOR: Record<string, string> = {
  safe: '#22c55e',
  soon: '#facc15',
  now: '#f97316',
  miss: '#ef4444',
};

export function Dashboard({ trip }: { trip: Trip }) {
  const toggleNotifications = useTripStore((s) => s.toggleNotifications);
  const togglePacking = useTripStore((s) => s.togglePacking);
  const { t } = useT();
  const p = trip.prediction;
  const color = RISK_COLOR[p.risk];
  const urgent = p.risk === 'now' || p.risk === 'miss';

  return (
    <section className="space-y-5">
      {/* HERO — the recommendation */}
      <GlassCard glow={p.risk} className="relative overflow-hidden">
        {urgent && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="absolute inset-0 -z-10 bg-gradient-to-br from-risk-miss/10 to-transparent"
          />
        )}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm text-slate-400">
              <span className="font-semibold text-white">
                {trip.input.identifier ?? trip.input.kind}
              </span>
              <span>→ {trip.input.venue.label}</span>
              <span className="text-slate-500">· {trip.input.origin.label}</span>
              <span
                className={
                  'chip !py-0.5 text-[10px] ' +
                  (p.venueTier === 1
                    ? '!border-risk-safe/40 !text-risk-safe'
                    : p.venueTier === 2
                      ? '!border-brand/40 !text-brand-400'
                      : '!border-risk-soon/40 !text-risk-soon')
                }
                title={t('conf.title')}
              >
                {t(p.venueTier === 1 ? 'conf.high' : p.venueTier === 2 ? 'conf.med' : 'conf.low')}
              </span>
            </div>
            <h2 className="mt-1 text-2xl font-bold text-white">
              {urgent ? t('dashboard.leaveNow') : t(p.headlineKey, p.headlineParams)}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <RiskBadge risk={p.risk} size="lg" />
            <button
              onClick={() => toggleNotifications(trip.id)}
              className="btn-ghost !px-3"
              title={trip.notificationsEnabled ? t('topbar.alertsTitle') : t('topbar.alertsTitle')}
            >
              {trip.notificationsEnabled ? <Bell size={16} /> : <BellOff size={16} />}
            </button>
          </div>
        </div>

        <div className="my-6">
          <CountdownTimer
            targetIso={p.latestSafeDeparture}
            caption={t('dashboard.latestSafeDeparture')}
            color={color}
            urgent={urgent}
          />
        </div>

        <p className="text-sm text-slate-300">{t(p.detailKey, p.detailParams)}</p>

        <div className="mt-4 flex flex-wrap gap-2">
          {p.reasonKeys.map((r, i) => (
            <span key={i} className="chip">
              {t(r.key, r.params)}
            </span>
          ))}
        </div>

        {p.delayMinutes > 0 && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-risk-soon/30 bg-risk-soon/10 px-3 py-2 text-xs text-risk-soon">
            <ShieldAlert size={14} />
            {t('dashboard.delayed', { dur: fmtDuration(p.delayMinutes) })}
          </div>
        )}
      </GlassCard>

      {/* COUNTDOWN METRICS */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <GlassCard className="items-center justify-center !p-4">
          <SectionTitle>{t('trips.departs')}</SectionTitle>
          <div className="mt-2">
            <CountdownTimer targetIso={trip.input.departureTime} caption="" />
          </div>
        </GlassCard>
        <GlassCard className="!p-4">
          <MetricCard
            icon={<Clock size={15} />}
            label={t('dashboard.boardingCloses')}
            value={fmtClock(p.boardingTime)}
            sub={t('dashboard.gateAt', { time: fmtClock(p.adjustedDeparture) })}
          />
        </GlassCard>
        <GlassCard className="!p-4">
          <MetricCard
            icon={<Timer size={15} />}
            label={t('dashboard.travelTime')}
            value={fmtDuration(p.travelMinutes)}
            sub={t('dashboard.onSite', { dur: fmtDuration(p.securityWaitMinutes + p.walkingMinutes) })}
          />
        </GlassCard>
        <GlassCard className="!p-4">
          <MetricCard
            icon={<Navigation size={15} />}
            label={t('dashboard.estArrival')}
            value={fmtClock(p.estimatedArrival)}
            sub={p.onTimeToBoard ? t('dashboard.onTime') : t('dashboard.riskLate')}
            accent={p.onTimeToBoard ? undefined : RISK_COLOR.miss}
          />
        </GlassCard>
      </div>

      {/* THE DECISION CURVE — the technical heart of the demo */}
      <CostCurveCard trip={trip} />

      {/* DECISION PREFERENCE */}
      <ImportanceSlider trip={trip} />

      {/* LIVE CONDITIONS */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <GlassCard>
          <div className="flex items-baseline justify-between">
            <SectionTitle>{t('dashboard.weather')}</SectionTitle>
            <span className="text-[10px] text-slate-500">{t('weather.demoData')}</span>
          </div>
          <div className="mt-3">
            {/* Demo temp: plausible for a Beijing July evening (was a
                hardcoded 14 — never came from the weather service). */}
            <WeatherWidget
              condition={p.weather}
              tempC={31}
              extraMinutes={p.weatherExtraMinutes}
              summary={t('cond.' + p.weather)}
            />
          </div>
        </GlassCard>
        <GlassCard>
          <SectionTitle>{t('dashboard.traffic')}</SectionTitle>
          <div className="mt-3">
            <TrafficWidget
              trafficFactor={p.trafficFactor}
              baseTravelMinutes={p.baseTravelMinutes}
              travelMinutes={p.travelMinutes}
            />
          </div>
        </GlassCard>
      </div>

      {/* NAVIGATION */}
      <GlassCard>
        <SectionTitle>{t('dashboard.nav')}</SectionTitle>
        <div className="mt-3">
          <NavigationButtons originLabel={trip.input.origin.label} venueLabel={trip.input.venue.label} />
        </div>
      </GlassCard>

      {/* REMINDERS — Apple Calendar + phone briefing */}
      <RemindersCard trip={trip} />

      {/* PACKING */}
      <GlassCard>
        <SectionTitle>{t('dashboard.packing')}</SectionTitle>
        <div className="mt-3">
          <PackingList items={trip.packing} onToggle={(id) => togglePacking(trip.id, id)} />
        </div>
      </GlassCard>
    </section>
  );
}
