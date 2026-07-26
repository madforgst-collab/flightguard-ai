import { useEffect, useState } from 'react';
import { Sidebar, type AppView } from '@/components/layout/Sidebar';
import { TopBar } from '@/components/layout/TopBar';
import { TripList } from '@/components/dashboard/TripList';
import { Dashboard } from '@/components/dashboard/Dashboard';
import { AssistantChat } from '@/components/assistant/AssistantChat';
import { AddTripModal } from '@/components/addtrip/AddTripModal';
import { DemoPanel } from '@/components/demo/DemoPanel';
import { Toaster } from '@/components/notifications/Toaster';
import { useTripStore } from '@/store/useTripStore';
import { useT } from '@/i18n/useT';

export default function App() {
  const [addOpen, setAddOpen] = useState(false);
  const [view, setView] = useState<AppView>('dashboard');
  const init = useTripStore((s) => s.init);
  const tick = useTripStore((s) => s.tick);
  const ready = useTripStore((s) => s.ready);
  const trips = useTripStore((s) => s.trips);
  const selectedId = useTripStore((s) => s.selectedId);
  const { t } = useT();

  // Continuous AI monitoring — recalculate every few seconds in the demo
  // (production cadence: align to live-traffic API push intervals).
  useEffect(() => {
    void init();
  }, [init]);

  useEffect(() => {
    if (!ready) return;
    const id = setInterval(() => void tick(), 5000);
    return () => clearInterval(id);
  }, [ready, tick]);

  const selected = trips.find((t) => t.id === selectedId) ?? trips[0] ?? null;

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar active={view} onNav={setView} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onAddTrip={() => setAddOpen(true)} />
        <DemoPanel />
        {view === 'assistant' ? (
          /* Assistant as the main view — fully usable on any screen size */
          <main className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col">
            <AssistantChat />
          </main>
        ) : (
          <div className="flex min-h-0 flex-1">
            {/* Trip list */}
            <div className="hidden w-[300px] shrink-0 overflow-y-auto border-r border-white/5 p-4 lg:block">
              <TripList onAdd={() => setAddOpen(true)} />
            </div>

            {/* Dashboard */}
            <main className="min-w-0 flex-1 overflow-y-auto p-6">
              {selected ? (
                <Dashboard trip={selected} />
              ) : (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <div className="text-xl font-semibold text-white">{t('app.noActiveTrip')}</div>
                  <p className="mt-2 max-w-sm text-sm text-slate-400">{t('app.noActiveTripDesc')}</p>
                </div>
              )}
            </main>

            {/* Assistant side panel (wide screens) */}
            <aside className="hidden w-[360px] shrink-0 border-l border-white/5 xl:block">
              <AssistantChat />
            </aside>
          </div>
        )}
      </div>

      <AddTripModal open={addOpen} onClose={() => setAddOpen(false)} />
      <Toaster />
    </div>
  );
}
