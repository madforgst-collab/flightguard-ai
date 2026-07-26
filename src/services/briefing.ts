// Pre-flight briefing — the ONE message composed once and delivered over
// every reminder channel (calendar alarm, phone push, server-side SMS).
// Content contract (per product spec):
//   1. recommended departure time
//   2. check-in counter close time
//   3. takeoff time
//   4. essential packing items (Smart Packing, essential = true)

import type { Trip } from '@/types';
import { fmtClock, fmtDay, subMinutes } from '@/lib/time';
import { translateCurrent as t } from '@/i18n/translate';

export interface Briefing {
  title: string;
  lines: string[];
  /** Plain-text body (calendar description, SMS, push). */
  body: string;
  /** When the evening-before reminder should fire: 20:00 local, day before departure. */
  remindAt: Date;
}

/** Check-in counter close = adjusted departure − check-in deadline. */
export function checkInCloseIso(trip: Trip): string {
  return subMinutes(trip.prediction.adjustedDeparture, trip.conditions.checkInMinutesBefore);
}

/** 20:00 local time on the evening before the (adjusted) departure. */
export function eveningBefore(trip: Trip): Date {
  const d = new Date(trip.prediction.adjustedDeparture);
  d.setDate(d.getDate() - 1);
  d.setHours(20, 0, 0, 0);
  return d;
}

export function composeBriefing(trip: Trip): Briefing {
  const p = trip.prediction;
  const label = `${trip.input.identifier ?? trip.input.kind} → ${trip.input.venue.label}`;
  const essentials = trip.packing
    .filter((it) => it.essential)
    .map((it) => t('pack.' + it.id))
    .join(', ');

  const lines = [
    t('brief.leaveBy', { time: `${fmtDay(p.latestSafeDeparture)} ${fmtClock(p.latestSafeDeparture)}` }),
    t('brief.checkinCloses', { time: fmtClock(checkInCloseIso(trip)) }),
    t('brief.takeoff', { time: `${fmtDay(p.adjustedDeparture)} ${fmtClock(p.adjustedDeparture)}` }),
    t('brief.bring', { items: essentials }),
  ];

  return {
    title: t('brief.title', { trip: label }),
    lines,
    body: lines.join('\n'),
    remindAt: eveningBefore(trip),
  };
}
