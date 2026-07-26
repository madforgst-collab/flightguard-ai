// ─────────────────────────────────────────────────────────────
// Flight lookup pipeline — layered error handling.
//
// Design rule: a blanket "flight not found" is FORBIDDEN. "No result"
// has four distinct root causes, each with its own layer, error code
// and UI treatment:
//
//   L1 format    → INVALID_FORMAT    (local regex, no network spent)
//   L2 codeshare → silent resolve to the operating carrier, retry
//   L3 schedule  → SCHEDULE_MISMATCH (exists, not flying that date —
//                                     offer the nearest operating dates)
//   L4 coverage  → DATA_NOT_COVERED  (the user may be HOLDING a boarding
//                                     pass; never claim nonexistence —
//                                     degrade to manual entry)
//
// The module is locale-agnostic: errors carry codes + data, the UI
// translates. The mock tables below are the seam where a real provider
// (aviationstack / FlightAware / Amadeus) plugs in unchanged.
// ─────────────────────────────────────────────────────────────

export type FlightLookupCode = 'INVALID_FORMAT' | 'SCHEDULE_MISMATCH' | 'DATA_NOT_COVERED';

export class FlightLookupError extends Error {
  constructor(
    public readonly code: FlightLookupCode,
    /** SCHEDULE_MISMATCH: nearest operating dates (ISO yyyy-mm-dd), closest first. */
    public readonly alternativeDates: string[] = []
  ) {
    super(code);
    this.name = 'FlightLookupError';
  }
}

export interface ResolvedFlight {
  /** Normalized marketing designator the user typed, e.g. "AF 8412". */
  marketing: string;
  /** Operating designator if resolved via codeshare, e.g. "DL 123". */
  operating?: string;
  via: 'direct' | 'codeshare';
  route?: string;
}

// ── L1: format ─────────────────────────────────────────────
// IATA designator: 2 alphanumerics (≥1 letter, e.g. CA, 9C) or 3-letter
// ICAO, then a 1–4 digit flight number. "CA12E4" fails: the tail after
// the carrier code must be digits only.
const FLIGHT_RE = /^([A-Z]{2}|[A-Z]\d|\d[A-Z]|[A-Z]{3})(\d{1,4})$/;

export function normalizeFlightNo(raw: string): { carrier: string; number: string } | null {
  const compact = raw.toUpperCase().replace(/\s+/g, '');
  const m = FLIGHT_RE.exec(compact);
  return m ? { carrier: m[1], number: m[2] } : null;
}

// ── Mock data source (real-API seam) ───────────────────────
// Real impl: GET https://api.aviationstack.com/v1/flights?flight_iata=…
// `weekdays` uses JS getDay(): 0 = Sunday … 6 = Saturday.
interface ScheduledFlight {
  weekdays: number[];
  route: string;
}

const PRIMARY_DB: Record<string, ScheduledFlight> = {
  CA1234: { weekdays: [0, 1, 2, 3, 4, 5, 6], route: 'PEK → SHA' },
  UA288: { weekdays: [0, 1, 2, 3, 4, 5, 6], route: 'SFO → EWR' },
  MU5100: { weekdays: [0, 1, 2, 3, 4, 5, 6], route: 'SHA → PEK' },
  DL123: { weekdays: [0, 1, 2, 3, 4, 5, 6], route: 'ATL → CDG' },
  CZ3101: { weekdays: [0, 1, 2, 3, 4, 5, 6], route: 'CAN → PEK' },
  KE85: { weekdays: [0, 1, 2, 3, 4, 5, 6], route: 'ICN → JFK' },
  // Non-daily services — exercise the schedule layer.
  AF136: { weekdays: [1, 3, 5], route: 'CDG → PVG' }, // Mon/Wed/Fri
  UA857: { weekdays: [2, 4, 6], route: 'SFO → PVG' }, // Tue/Thu/Sat
  HU7995: { weekdays: [0, 2, 4], route: 'PEK → BRU' }, // Sun/Tue/Thu
};

// Marketing → operating designator. Real impl: a codeshare table from
// the schedules feed (SSIM) or a cloud mapping service.
const CODESHARES: Record<string, string> = {
  AF8412: 'DL123',
  MU4924: 'CA1234',
  KL4805: 'MU5100',
  DL7861: 'KE85',
};

// Carriers the primary provider indexes. Anything outside is a KNOWN
// blind spot (L4), not a nonexistent flight.
const COVERED_CARRIERS = new Set(['CA', 'UA', 'MU', 'DL', 'CZ', 'KE', 'AF', 'HU', 'KL']);

function display(carrier: string, number: string): string {
  return `${carrier} ${number}`;
}

function queryPrimary(key: string, date: Date): 'hit' | 'wrong_day' | 'miss' {
  const f = PRIMARY_DB[key];
  if (!f) return 'miss';
  return f.weekdays.includes(date.getDay()) ? 'hit' : 'wrong_day';
}

/** Nearest operating dates within −3…+7 days, closest first (max 3). */
function alternativeDates(key: string, around: Date): string[] {
  const f = PRIMARY_DB[key];
  if (!f) return [];
  const out: { offset: number; iso: string }[] = [];
  for (let off = -3; off <= 7; off++) {
    if (off === 0) continue;
    const d = new Date(around);
    d.setDate(d.getDate() + off);
    if (f.weekdays.includes(d.getDay())) {
      out.push({ offset: Math.abs(off), iso: d.toISOString().slice(0, 10) });
    }
  }
  return out
    .sort((a, b) => a.offset - b.offset)
    .slice(0, 3)
    .map((x) => x.iso);
}

// ── The pipeline ───────────────────────────────────────────
export async function lookupFlight(raw: string, dateIso: string): Promise<ResolvedFlight> {
  // L1 — local validation. Fails BEFORE any network cost.
  const parsed = normalizeFlightNo(raw);
  if (!parsed) throw new FlightLookupError('INVALID_FORMAT');
  const key = parsed.carrier + parsed.number;
  const date = new Date(dateIso);

  // Primary query.
  if (queryPrimary(key, date) === 'hit') {
    return { marketing: display(parsed.carrier, parsed.number), via: 'direct', route: PRIMARY_DB[key].route };
  }

  // L2 — codeshare resolution: silently swap to the operating carrier
  // and retry before concluding anything.
  const operated = CODESHARES[key];
  if (operated && queryPrimary(operated, date) === 'hit') {
    const op = normalizeFlightNo(operated)!;
    return {
      marketing: display(parsed.carrier, parsed.number),
      operating: display(op.carrier, op.number),
      via: 'codeshare',
      route: PRIMARY_DB[operated].route,
    };
  }

  // L3 — schedule verification: date-unconstrained query. If the flight
  // (or its operating leg) exists on other dates, this is a schedule
  // mismatch — offer the nearest operating dates.
  for (const candidate of [key, operated].filter(Boolean) as string[]) {
    if (PRIMARY_DB[candidate]) {
      throw new FlightLookupError('SCHEDULE_MISMATCH', alternativeDates(candidate, date));
    }
  }

  // L4 — coverage fallback. Format is valid, codeshare and schedule are
  // ruled out. The flight may well exist (the user may be holding a
  // boarding pass) — NEVER claim it doesn't. Degrade to manual entry.
  // Covered carrier or not, absence of evidence is not evidence of
  // absence — the distinction only affects logging/telemetry.
  void COVERED_CARRIERS.has(parsed.carrier);
  throw new FlightLookupError('DATA_NOT_COVERED');
}
