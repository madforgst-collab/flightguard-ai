import { useState } from 'react';
import { CalendarPlus, Smartphone } from 'lucide-react';
import type { Trip } from '@/types';
import { GlassCard } from '@/components/ui/GlassCard';
import { SectionTitle } from '@/components/ui/MetricCard';
import { downloadTripIcs } from '@/services/calendar';
import { composeBriefing } from '@/services/briefing';
import { pushPhone } from '@/services/push';
import { useT } from '@/i18n/useT';

/**
 * Reminder channels. The calendar path is the real integration: the
 * .ics carries a briefing event at 20:00 the evening before departure,
 * so the phone alarms natively — no third-party service in the loop.
 * The push button proves the same briefing over ntfy immediately.
 * (Server-side SMS via Twilio lives in server/index.js /reminders.)
 */
export function RemindersCard({ trip }: { trip: Trip }) {
  const { t } = useT();
  const [pushed, setPushed] = useState(false);

  const sendToPhone = () => {
    const b = composeBriefing(trip);
    pushPhone(b.title, b.body); // fire-and-forget by contract
    setPushed(true);
    setTimeout(() => setPushed(false), 3000);
  };

  return (
    <GlassCard>
      <SectionTitle>{t('remind.title')}</SectionTitle>
      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={() => downloadTripIcs(trip)} className="btn-primary">
          <CalendarPlus size={16} />
          {t('remind.addCalendar')}
        </button>
        <button onClick={sendToPhone} className="btn-ghost" disabled={pushed}>
          <Smartphone size={16} />
          {pushed ? t('remind.pushSent') : t('remind.pushNow')}
        </button>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-slate-400">{t('remind.calendarHint')}</p>
    </GlassCard>
  );
}
