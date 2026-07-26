// Apple Calendar integration — via the iCalendar standard (RFC 5545).
//
// Apple exposes no public web API for writing into Calendar (iCloud
// CalDAV would require the user's Apple ID credentials — off the table).
// The sanctioned path for a web app is an .ics file: one click, the OS
// imports it, and the VALARMs fire as native notifications on iPhone,
// Mac and Watch — no third-party service, works offline.
//
// The file carries two events:
//   1. The flight itself, with an alarm at the recommended departure.
//   2. "Pre-flight briefing" at 20:00 the evening before, alarming at
//      event time with the 4-item briefing in the description.

import type { Trip } from '@/types';
import { composeBriefing, eveningBefore } from './briefing';
import { translateCurrent as t } from '@/i18n/translate';

/** RFC 5545 text escaping: backslash, semicolon, comma, newline. */
function esc(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold lines to ≤74 octets with CRLF + space continuation (RFC 5545 §3.1). */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = ' ' + rest.slice(74);
  }
  out.push(rest);
  return out.join('\r\n');
}

/** Floating local time YYYYMMDDTHHMMSS — interpreted in the device's zone. */
function icsLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`;
}

function vevent(fields: Record<string, string>, alarms: { at: Date; text: string }[]): string[] {
  const lines = ['BEGIN:VEVENT'];
  for (const [k, v] of Object.entries(fields)) lines.push(fold(`${k}:${v}`));
  for (const a of alarms) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      fold(`DESCRIPTION:${esc(a.text)}`),
      // Absolute trigger must be UTC per RFC 5545.
      `TRIGGER;VALUE=DATE-TIME:${a.at.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
      'END:VALARM'
    );
  }
  lines.push('END:VEVENT');
  return lines;
}

export function buildTripIcs(trip: Trip): string {
  const b = composeBriefing(trip);
  const p = trip.prediction;
  const label = `${trip.input.identifier ?? trip.input.kind} → ${trip.input.venue.label}`;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const depart = new Date(p.adjustedDeparture);
  const departEnd = new Date(depart.getTime() + 30 * 60000);
  const brief = eveningBefore(trip);
  const briefEnd = new Date(brief.getTime() + 15 * 60000);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FlightGuard AI//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...vevent(
      {
        UID: `${trip.id}-flight@flightguard.ai`,
        DTSTAMP: stamp,
        DTSTART: icsLocal(depart),
        DTEND: icsLocal(departEnd),
        SUMMARY: esc(`✈ ${label}`),
        DESCRIPTION: esc(b.body),
        LOCATION: esc(trip.input.venue.label),
      },
      [{ at: new Date(p.latestSafeDeparture), text: t('brief.alarmLeave', { trip: label }) }]
    ),
    ...vevent(
      {
        UID: `${trip.id}-briefing@flightguard.ai`,
        DTSTAMP: stamp,
        DTSTART: icsLocal(brief),
        DTEND: icsLocal(briefEnd),
        SUMMARY: esc(b.title),
        DESCRIPTION: esc(b.body),
      },
      [{ at: brief, text: b.body }]
    ),
    'END:VCALENDAR',
  ];
  return lines.join('\r\n') + '\r\n';
}

/** Trigger a browser download of the .ics — opening it imports into Apple Calendar. */
export function downloadTripIcs(trip: Trip): void {
  const blob = new Blob([buildTripIcs(trip)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `flightguard-${(trip.input.identifier ?? 'trip').replace(/\s+/g, '')}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
