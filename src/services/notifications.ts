// Desktop / browser notifications. In Electron this maps to the
// Main process Notification API; in the browser it uses the Web API.

import type { Prediction } from '@/types';
import { fmtClock } from '@/lib/time';
import { translateCurrent } from '@/i18n/translate';

export function notificationsSupported(): boolean {
  return typeof Notification !== 'undefined';
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!notificationsSupported()) return 'denied';
  if (Notification.permission === 'granted') return 'granted';
  return Notification.requestPermission();
}

/** The signature notification: "Leave now" instead of "You have a flight". */
export function notifyLeaveNow(p: Prediction, tripLabel: string): void {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const headline = translateCurrent(p.headlineKey, p.headlineParams);
  const riskLabel = translateCurrent('risk.' + p.risk);
  const body = [
    headline,
    translateCurrent('notif.leaveBy', {
      time: fmtClock(p.latestSafeDeparture),
      eta: fmtClock(p.estimatedArrival),
    }),
    translateCurrent('notif.security', { m: p.securityWaitMinutes, board: fmtClock(p.boardingTime) }),
    translateCurrent('notif.risk', { risk: riskLabel }),
  ].join('\n');
  new Notification(`⚠ ${tripLabel} — ${headline}`, { body, tag: tripLabel, silent: false });
}

export function notifyInfo(title: string, body: string): void {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  new Notification(title, { body, tag: title });
}
