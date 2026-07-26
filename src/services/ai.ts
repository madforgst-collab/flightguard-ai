// AI Travel Assistant — natural-language → structured TripInput.
//
// The demo runs a transparent heuristic parser so it works with zero API
// keys. The real integration uses the GPT system prompt + function schema
// defined at the bottom (see docs/PROMPT_ENGINEERING.md). Both produce the
// exact same structured output, so swapping is a one-line change.

import type { TransportMode, TripInput, TripKind } from '@/types';

export interface ParseResult {
  trip?: TripInput;
  message: string;
  missing: string[]; // fields still needed before we can create the trip
}

const FLIGHT_RE = /\b([a-z]{2})\s?(\d{2,4})\b/i; // UA 288
const TRAIN_RE = /\b([gtdkcz]\s?\d{2,4})\b/i; // G1234, D321
const TIME_RE = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i;

function shiftDay(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

function setPartOfDay(d: Date, part: string): Date {
  const map: Record<string, number> = { morning: 9, afternoon: 15, evening: 19, tonight: 21, night: 22 };
  const h = map[part] ?? 15;
  d.setHours(h, 0, 0, 0);
  return d;
}

function setClock(d: Date, h: number, m: number): Date {
  d.setHours(h, m, 0, 0);
  return d;
}

/** Resolve a departure Date from free text. Returns null if not found. */
export function parseDepartureTime(text: string, base = new Date()): Date | null {
  const lower = text.toLowerCase();
  let day = new Date(base);

  if (/tomorrow/.test(lower)) day = shiftDay(base, 1);
  else if (/\btoday\b/.test(lower)) day = new Date(base);

  const partMatch = lower.match(/\b(morning|afternoon|evening|tonight|night)\b/);
  if (partMatch) return setPartOfDay(new Date(day), partMatch[1]);

  const t = lower.match(TIME_RE);
  if (t) {
    let h = parseInt(t[1], 10);
    const m = t[2] ? parseInt(t[2], 10) : 0;
    const mer = t[3]?.toLowerCase();
    if (mer === 'pm' && h < 12) h += 12;
    if (mer === 'am' && h === 12) h = 0;
    return setClock(new Date(day), h, m);
  }
  return null;
}

export function parseTripFromText(text: string): ParseResult {
  const lower = text.toLowerCase();
  const missing: string[] = [];

  // Kind
  const kind: TripKind = /train|rail|bullet/.test(lower) ? 'train' : 'flight';

  // Identifier
  let identifier: string | undefined;
  const f = lower.match(FLIGHT_RE);
  const tr = lower.match(TRAIN_RE);
  if (tr) identifier = tr[1].toUpperCase().replace(/\s/, '');
  else if (f) identifier = `${f[1].toUpperCase()} ${f[2]}`;

  // Venue / destination
  let venueLabel = 'Airport';
  const toMatch = lower.match(/to\s+([a-z]{3,}|[a-z]+\s?[a-z]+ airport)/i);
  if (toMatch) venueLabel = toMatch[1].toUpperCase();

  // Transport
  let transportMode: TransportMode = 'drive';
  if (/train|rail/.test(lower)) transportMode = 'transit';
  else if (/uber|ride|lyft/.test(lower)) transportMode = 'ride_share';
  else if (/taxi/.test(lower)) transportMode = 'taxi';
  else if (/transit|subway|metro|bus/.test(lower)) transportMode = 'transit';
  else if (/walk|on foot/.test(lower)) transportMode = 'walk';

  const departure = parseDepartureTime(text);
  if (!departure) missing.push('departure_time');
  if (kind === 'flight' && !identifier) missing.push('flight_number');
  if (!venueLabel || venueLabel === 'Airport') missing.push('destination');

  if (missing.length) {
    return {
      missing,
      message: `Almost there — I just need ${missing
        .map((m) => (m === 'destination' ? 'your destination' : m === 'flight number' ? 'the flight number' : 'when you depart'))
        .join(', ')}. Example: “Flight UA 288 to SFO tomorrow afternoon.”`,
    };
  }

  const trip: TripInput = {
    kind,
    identifier,
    departureTime: departure!.toISOString(),
    origin: { label: 'Home' },
    venue: { label: venueLabel },
    transportMode,
  };

  return {
    trip,
    missing: [],
    message: `✅ Created your ${kind} guardian${
      identifier ? ` for ${identifier}` : ''
    } to ${venueLabel}. I’ll keep watching traffic, weather and delays, and tell you the exact moment to leave.`,
  };
}

// ── Production GPT integration (prompt engineering) ──────────
export const ASSISTANT_SYSTEM_PROMPT = `You are FlightGuard AI, a travel decision engine.
Given a user's message, extract a trip and reply in 1–2 friendly sentences.
Always return structured JSON matching the extract_trip function. If a required
field is missing, set it to null and ask for it in "reply". Never invent times.`;

export const EXTRACT_TRIP_FUNCTION = {
  name: 'extract_trip',
  description: 'Extract a travel plan from natural language.',
  parameters: {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: ['flight', 'train'] },
      identifier: { type: 'string', nullable: true },
      departure_iso: { type: 'string', nullable: true, description: 'ISO 8601' },
      venue: { type: 'string' },
      transport_mode: {
        type: 'string',
        enum: ['drive', 'taxi', 'transit', 'walk', 'ride_share'],
      },
      reply: { type: 'string' },
      missing: { type: 'array', items: { type: 'string' } },
    },
    required: ['kind', 'venue', 'transport_mode', 'reply'],
  },
} as const;
