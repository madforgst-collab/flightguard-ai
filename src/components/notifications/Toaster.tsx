import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, X, Navigation } from 'lucide-react';
import { useTripStore } from '@/store/useTripStore';
import { fmtClock } from '@/lib/time';
import { useT } from '@/i18n/useT';

export function Toaster() {
  const trips = useTripStore((s) => s.trips);
  const [hidden, setHidden] = useState<string | null>(null);
  const { t } = useT();

  const urgent = trips
    .filter((t) => t.notificationsEnabled && (t.prediction.risk === 'now' || t.prediction.risk === 'miss'))
    .sort((a, b) => a.prediction.minutesUntilDepart - b.prediction.minutesUntilDepart)[0];

  const show = urgent && urgent.id !== hidden ? urgent : null;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.96 }}
          className="glass-strong fixed bottom-5 start-5 z-40 flex max-w-sm items-start gap-3 border-risk-miss/40 p-4"
        >
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-risk-miss/20 text-risk-miss">
            <AlertTriangle size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-bold text-white">
              {show.prediction.risk === 'miss' ? t('toaster.atRisk') : t('toaster.leaveNow')} ·{' '}
              {show.input.identifier ?? show.input.venue.label}
            </div>
            <div className="mt-0.5 text-sm text-slate-300">
              {t(show.prediction.headlineKey, show.prediction.headlineParams)} — ETA{' '}
              {fmtClock(show.prediction.estimatedArrival)}.
            </div>
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                show.input.venue.label
              )}`}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-brand-400 hover:underline"
            >
              <Navigation size={13} /> {t('toaster.openNav')}
            </a>
          </div>
          <button onClick={() => setHidden(show.id)} className="rounded-lg p-1 text-slate-400 hover:bg-white/10">
            <X size={15} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
