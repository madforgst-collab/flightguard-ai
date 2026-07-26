import { Plus } from 'lucide-react';
import { useTripStore } from '@/store/useTripStore';
import { TripCard } from './TripCard';
import { useT } from '@/i18n/useT';

export function TripList({ onAdd }: { onAdd: () => void }) {
  const trips = useTripStore((s) => s.trips);
  const selectedId = useTripStore((s) => s.selectedId);
  const selectTrip = useTripStore((s) => s.selectTrip);
  const removeTrip = useTripStore((s) => s.removeTrip);
  const { t } = useT();

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-500">{t('trips.title')}</h3>
        <button onClick={onAdd} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white" title={t('trips.addTitle')}>
          <Plus size={16} />
        </button>
      </div>
      {trips.length === 0 && (
        <p className="px-1 text-sm text-slate-500">{t('trips.empty')}</p>
      )}
      {trips.map((t) => (
        <TripCard
          key={t.id}
          trip={t}
          selected={t.id === selectedId}
          onClick={() => selectTrip(t.id)}
          onRemove={() => removeTrip(t.id)}
        />
      ))}
    </div>
  );
}
