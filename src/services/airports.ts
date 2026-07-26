// Airport data layer — static table (OurAirports + OpenFlights tz),
// bundled and offline. See scripts/build-airports.mjs for provenance.
//
// Tiering (there is NO "unsupported" tier — coverage is global, only
// confidence differs, and the UI shows the confidence):
//   T1 — hand-tuned demo airports: curated security medians + tight σ
//   T2 — large_airport: priors by size class, medium σ
//   T3 — everything else INCLUDING airports absent from the table:
//        wide σ, conservative output.

import table from '../data/airports.json';

export interface Airport {
  ident: string;
  type: string;
  name: string;
  lat: number;
  lng: number;
  isoCountry: string;
  isoRegion: string;
  municipality: string;
  icao: string;
  iata: string;
  /** IANA zone name (e.g. "Asia/Shanghai") — never a numeric offset. */
  tz: string;
}

export type AirportTier = 1 | 2 | 3;

type Row = [string, string, string, number, number, string, string, string, string, string, string];

function toAirport(r: Row): Airport {
  return {
    ident: r[0],
    type: r[1],
    name: r[2],
    lat: r[3],
    lng: r[4],
    isoCountry: r[5],
    isoRegion: r[6],
    municipality: r[7],
    icao: r[8],
    iata: r[9],
    tz: r[10],
  };
}

// Lazy indices — built on first lookup.
let byIata: Map<string, Airport> | null = null;
let byIcao: Map<string, Airport> | null = null;
let all: Airport[] | null = null;

function ensureIndex(): void {
  if (byIata) return;
  all = (table.rows as Row[]).map(toAirport);
  byIata = new Map();
  byIcao = new Map();
  for (const a of all) {
    if (a.iata) byIata.set(a.iata, a);
    if (a.icao) byIcao.set(a.icao, a);
  }
}

/**
 * Resolve free text to an airport: exact IATA → exact ICAO → name /
 * municipality substring. Returns null when nothing matches — the
 * caller treats that as an EXPLICIT unknown (tier 3, no tz claims),
 * never a silent guess.
 */
export function findAirport(query: string): Airport | null {
  ensureIndex();
  const q = query.trim().toUpperCase();
  if (!q) return null;
  const code = q.replace(/[^A-Z0-9]/g, '');
  if (code.length === 3 && byIata!.has(code)) return byIata!.get(code)!;
  if (code.length === 4 && byIcao!.has(code)) return byIcao!.get(code)!;
  // Try a leading IATA token like "SFO — San Francisco Intl".
  const lead = q.slice(0, 3);
  if (/^[A-Z]{3}$/.test(lead) && byIata!.has(lead)) return byIata!.get(lead)!;
  const ql = query.trim().toLowerCase();
  return (
    all!.find(
      (a) => a.name.toLowerCase().includes(ql) || (a.municipality && a.municipality.toLowerCase() === ql)
    ) ?? null
  );
}

// ── T1: hand-tuned demo airports ───────────────────────────
export interface T1Params {
  securityMedianMinutes: number;
  securityP90Mult: number;
  walkingMinutes: number;
}

export const T1_AIRPORTS: Record<string, T1Params> = {
  SFO: { securityMedianMinutes: 22, securityP90Mult: 1.7, walkingMinutes: 12 },
  PEK: { securityMedianMinutes: 28, securityP90Mult: 1.6, walkingMinutes: 16 },
  PVG: { securityMedianMinutes: 26, securityP90Mult: 1.6, walkingMinutes: 15 },
  JFK: { securityMedianMinutes: 25, securityP90Mult: 1.8, walkingMinutes: 13 },
};

export function airportTier(a: Airport | null): AirportTier {
  if (a && a.iata && T1_AIRPORTS[a.iata]) return 1;
  if (a && a.type === 'large_airport') return 2;
  return 3; // includes "not in table" — degraded, never unsupported
}

// σ widening per tier lives in the engine (probabilistic.TIER_SECURITY_P90).

// ── IANA-safe time helpers (Intl only — no manual offset math) ──
/** Format an instant as HH:MM in the airport's zone. DST-correct. */
export function clockInTz(iso: string, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: tz,
  }).format(new Date(iso));
}

/** Table size — exposed for tests/telemetry. */
export function airportCount(): number {
  ensureIndex();
  return all!.length;
}
