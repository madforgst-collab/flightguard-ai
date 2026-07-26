// Time helpers — pure functions, no external date lib needed for the core.

import { currentLang } from '@/i18n/store';
import { langMeta } from '@/i18n/langs';

/** BCP-47 tag for the active language, used by Intl date/time formatting. */
function intlTag(): string {
  try {
    return langMeta(currentLang()).intl;
  } catch {
    return 'en-US';
  }
}

export const MIN = 60 * 1000;
export const HOUR = 60 * MIN;

export function nowIso(): string {
  return new Date().toISOString();
}

export function addMinutes(iso: string, minutes: number): string {
  return new Date(new Date(iso).getTime() + minutes * MIN).toISOString();
}

export function subMinutes(iso: string, minutes: number): string {
  return addMinutes(iso, -minutes);
}

export function diffMinutes(aIso: string, bIso: string): number {
  return (new Date(aIso).getTime() - new Date(bIso).getTime()) / MIN;
}

/** "17:35" in local time, formatted with the active language's locale. */
export function fmtClock(iso: string): string {
  return new Date(iso).toLocaleTimeString(intlTag(), { hour: '2-digit', minute: '2-digit' });
}

/** Compact duration like "1h 12m" or "47m". */
export function fmtDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

/** Signed countdown: "in 12m", "12m ago", "in 1h 4m". */
export function fmtCountdown(minutes: number): string {
  const abs = Math.abs(Math.round(minutes));
  const dur = fmtDuration(abs);
  if (abs < 1) return 'now';
  return minutes >= 0 ? `in ${dur}` : `${dur} ago`;
}

export function fmtDay(iso: string): string {
  return new Date(iso).toLocaleDateString(intlTag(), {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}
