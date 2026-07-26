import { AnimatePresence, motion } from 'framer-motion';
import { CarFront, CloudLightning, PlaneTakeoff, RotateCcw, Waves } from 'lucide-react';
import { useTripStore } from '@/store/useTripStore';
import { useT } from '@/i18n/useT';

/**
 * Scenario injector — the demo's control surface.
 *
 * While demo mode is on, the mock's autonomous drift is FROZEN: the
 * world changes only when the presenter presses a button. Every value
 * is hard-coded and rehearsable; nothing here touches the network.
 *
 * The pairing matters on stage:
 *   +22 min accident  → punches through the 8-min hysteresis, curve
 *                       jumps, risk escalates, phone rings. The aha.
 *   +3 min noise      → NOTHING moves. Five seconds that demo the
 *                       trust engineering no competitor demos.
 *   Reset             → the escape hatch: identical initial state,
 *                       scenario + ratchet + risk floor + alert budget.
 */
export function DemoPanel() {
  const demoOn = useTripStore((s) => s.demoOn);
  const scenario = useTripStore((s) => s.scenario);
  const injectScenario = useTripStore((s) => s.injectScenario);
  const resetDemo = useTripStore((s) => s.resetDemo);
  const { t } = useT();

  return (
    <AnimatePresence>
      {demoOn && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          className="glass-strong mx-6 mt-4 flex flex-wrap items-center gap-2 border-brand/20 p-3"
        >
          <span className="mr-1 text-xs font-bold uppercase tracking-wide text-brand-400">
            {t('demo.scenario')}
          </span>

          <button
            onClick={() => injectScenario({ incidentExtraMinutes: scenario.incidentExtraMinutes + 22 })}
            className="btn-ghost !py-1.5 text-xs"
          >
            <CarFront size={14} />
            {t('demo.accident')}
          </button>
          <button
            onClick={() => injectScenario({ forcedDelayMinutes: (scenario.forcedDelayMinutes ?? 0) + 40 })}
            className="btn-ghost !py-1.5 text-xs"
          >
            <PlaneTakeoff size={14} />
            {t('demo.delay')}
          </button>
          <button
            onClick={() => injectScenario({ forcedWeather: 'storm' })}
            className="btn-ghost !py-1.5 text-xs"
          >
            <CloudLightning size={14} />
            {t('demo.storm')}
          </button>
          <button
            onClick={() => injectScenario({ incidentExtraMinutes: scenario.incidentExtraMinutes + 3 })}
            className="btn-ghost !py-1.5 text-xs"
            title={t('demo.noiseTitle')}
          >
            <Waves size={14} />
            {t('demo.noise')}
          </button>

          <div className="mx-1 h-5 w-px bg-white/10" />

          <button onClick={resetDemo} className="btn-ghost !border-risk-soon/40 !py-1.5 text-xs !text-risk-soon">
            <RotateCcw size={14} />
            {t('demo.reset')}
          </button>

          {/* Active injections, visible so the audience can follow */}
          <div className="ms-auto flex flex-wrap gap-1.5">
            {scenario.incidentExtraMinutes > 0 && (
              <span className="chip !border-risk-now/40 !text-risk-now">
                {t('demo.chipIncident', { m: scenario.incidentExtraMinutes })}
              </span>
            )}
            {scenario.forcedDelayMinutes != null && scenario.forcedDelayMinutes > 0 && (
              <span className="chip !border-risk-soon/40 !text-risk-soon">
                {t('demo.chipDelayed', { m: scenario.forcedDelayMinutes })}
              </span>
            )}
            {scenario.forcedWeather && (
              <span className="chip !border-brand/40 !text-brand-400">
                {t('cond.' + scenario.forcedWeather)}
              </span>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
