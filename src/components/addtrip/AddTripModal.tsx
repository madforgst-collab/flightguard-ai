import { useState } from 'react';
import { X, Plane, Train, AlertTriangle, CalendarSearch, GitMerge } from 'lucide-react';
import { clsx } from 'clsx';
import type { TransportMode, TripInput, TripKind } from '@/types';
import { useTripStore } from '@/store/useTripStore';
import { FlightLookupError, lookupFlight } from '@/services/flightSearch';
import { fmtDay } from '@/lib/time';
import { useT } from '@/i18n/useT';

/** Layered lookup feedback — one state per pipeline outcome. */
type FlightIssue =
  | { kind: 'format' }
  | { kind: 'schedule'; dates: string[] }
  | { kind: 'not_covered' }
  | { kind: 'codeshare'; operating: string };

const MODES: { id: TransportMode; key: string }[] = [
  { id: 'drive', key: 'mode.drive' },
  { id: 'taxi', key: 'mode.taxi' },
  { id: 'ride_share', key: 'mode.ride_share' },
  { id: 'transit', key: 'mode.transit' },
  { id: 'walk', key: 'mode.walk' },
];

// default datetime-local value = 3h from now
function defaultLocal(): string {
  const d = new Date(Date.now() + 3 * 3600 * 1000);
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function AddTripModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const addTrip = useTripStore((s) => s.addTrip);
  const { t } = useT();
  const [kind, setKind] = useState<TripKind>('flight');
  const [identifier, setIdentifier] = useState('');
  const [departure, setDeparture] = useState(defaultLocal());
  const [venue, setVenue] = useState('');
  const [origin, setOrigin] = useState('Home');
  const [mode, setMode] = useState<TransportMode>('drive');
  const [issue, setIssue] = useState<FlightIssue | null>(null);

  if (!open) return null;

  const createTrip = async (id?: string) => {
    const input: TripInput = {
      kind,
      identifier: id ?? (identifier.trim() || undefined),
      departureTime: new Date(departure).toISOString(),
      origin: { label: origin.trim() || 'Home' },
      venue: { label: venue.trim() || (kind === 'train' ? t('addTrip.station') : t('addTrip.airport')) },
      transportMode: mode,
    };
    await addTrip(input);
    setIssue(null);
    onClose();
  };

  const submit = async () => {
    // Trains and empty flight numbers go straight through.
    if (kind !== 'flight' || !identifier.trim()) return createTrip();
    // L4 degraded path: user already saw DATA_NOT_COVERED and explicitly
    // chose to continue with manually entered details.
    if (issue?.kind === 'not_covered') return createTrip();

    try {
      const resolved = await lookupFlight(identifier, new Date(departure).toISOString());
      if (resolved.via === 'codeshare' && resolved.operating) {
        // L2: silently resolved — create with the marketing number the
        // user knows, surface the operating carrier as an info note.
        setIssue({ kind: 'codeshare', operating: resolved.operating });
        return createTrip(resolved.marketing);
      }
      return createTrip(resolved.marketing);
    } catch (e) {
      if (!(e instanceof FlightLookupError)) throw e;
      if (e.code === 'INVALID_FORMAT') setIssue({ kind: 'format' });
      else if (e.code === 'SCHEDULE_MISMATCH') setIssue({ kind: 'schedule', dates: e.alternativeDates });
      else setIssue({ kind: 'not_covered' });
    }
  };

  /** Schedule chip: adopt an offered operating date, keep the chosen time. */
  const adoptDate = (isoDate: string) => {
    setDeparture(isoDate + 'T' + departure.slice(11));
    setIssue(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="glass-strong relative z-10 w-full max-w-lg p-6">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-white">{t('addTrip.title')}</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <span className="label">{t('addTrip.tripType')}</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setKind('flight')}
                className={clsx('btn', kind === 'flight' ? 'bg-brand text-white' : 'btn-ghost')}
              >
                <Plane size={16} /> {t('addTrip.flight')}
              </button>
              <button
                onClick={() => setKind('train')}
                className={clsx('btn', kind === 'train' ? 'bg-brand text-white' : 'btn-ghost')}
              >
                <Train size={16} /> {t('addTrip.train')}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">{kind === 'train' ? t('addTrip.trainNo') : t('addTrip.flightNo')}</label>
              <input
                className="input"
                placeholder={kind === 'train' ? t('addTrip.placeholderTrain') : t('addTrip.placeholderFlight')}
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  setIssue(null); // re-validate from scratch on any edit
                }}
              />
            </div>
            <div>
              <label className="label">{t('addTrip.departure')}</label>
              <input
                type="datetime-local"
                className="input"
                value={departure}
                onChange={(e) => setDeparture(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">{t('addTrip.from')}</label>
              <input className="input" value={origin} onChange={(e) => setOrigin(e.target.value)} />
            </div>
            <div>
              <label className="label">{kind === 'train' ? t('addTrip.station') : t('addTrip.airport')}</label>
              <input
                className="input"
                placeholder={kind === 'train' ? t('addTrip.placeholderStation') : t('addTrip.placeholderAirport')}
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
              />
            </div>
          </div>

          {/* Layered flight-lookup feedback — one treatment per root cause */}
          {issue?.kind === 'format' && (
            <div className="flex items-start gap-2 rounded-xl border border-risk-miss/30 bg-risk-miss/10 px-3 py-2 text-xs text-risk-miss">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              {t('flight.errFormat')}
            </div>
          )}
          {issue?.kind === 'schedule' && (
            <div className="rounded-xl border border-risk-soon/30 bg-risk-soon/10 px-3 py-2 text-xs text-risk-soon">
              <div className="flex items-start gap-2">
                <CalendarSearch size={14} className="mt-0.5 shrink-0" />
                {t('flight.errSchedule', { date: fmtDay(new Date(departure).toISOString()) })}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {issue.dates.map((d) => (
                  <button
                    key={d}
                    onClick={() => adoptDate(d)}
                    className="chip !border-risk-soon/40 !text-risk-soon transition hover:!bg-risk-soon/20"
                  >
                    {fmtDay(d + 'T12:00:00')}
                  </button>
                ))}
              </div>
            </div>
          )}
          {issue?.kind === 'not_covered' && (
            <div className="flex items-start gap-2 rounded-xl border border-brand/30 bg-brand/10 px-3 py-2 text-xs text-slate-200">
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-brand-400" />
              {t('flight.errNotCovered')}
            </div>
          )}
          {issue?.kind === 'codeshare' && (
            <div className="flex items-start gap-2 rounded-xl border border-risk-safe/30 bg-risk-safe/10 px-3 py-2 text-xs text-risk-safe">
              <GitMerge size={14} className="mt-0.5 shrink-0" />
              {t('flight.codeshare', { op: issue.operating })}
            </div>
          )}

          <div>
            <span className="label">{t('addTrip.howGetThere')}</span>
            <div className="flex flex-wrap gap-2">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setMode(m.id)}
                  className={clsx(
                    'rounded-xl border px-3 py-2 text-sm transition',
                    mode === m.id
                      ? 'border-brand/60 bg-brand/15 text-white'
                      : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10'
                  )}
                >
                  {t(m.key)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button onClick={onClose} className="btn-ghost">{t('addTrip.cancel')}</button>
          <button onClick={submit} className="btn-primary">
            {issue?.kind === 'not_covered' ? t('addTrip.manualContinue') : t('addTrip.create')}
          </button>
        </div>
      </div>
    </div>
  );
}
