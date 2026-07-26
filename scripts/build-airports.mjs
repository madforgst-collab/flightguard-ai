#!/usr/bin/env node
// T0 pipeline — build the static airport table.
//
//   node scripts/build-airports.mjs <airports.csv> <openflights.dat>
//
// Sources:
//   - OurAirports airports.csv (public domain, daily) — the master table.
//     Filter: scheduled_service == "yes" and NOTHING else (Chinese
//     regional airports are often typed medium/small — type is kept as
//     a column for tiering, never used as a filter).
//   - OpenFlights airports.dat — IANA timezone names. Join ICAO → IATA.
//     (OurAirports' `ident` and `icao_code` are different fields; we
//     join on icao_code.)
//   - Fallback 1: tz-lookup(lat, lng) geo reverse lookup.
//   - Fallback 2: none — an airport with no resolvable IANA zone FAILS
//     the build loudly. Silent UTC/local defaults are forbidden: this
//     product's entire value is "what time", a wrong zone is a wrong
//     product. Numeric UTC offsets are likewise forbidden (no DST info).
//
// Output: src/data/airports.json — compact columnar rows, offline-ready.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import tzlookup from 'tz-lookup';

const [, , airportsCsv, openflightsDat] = process.argv;
if (!airportsCsv || !openflightsDat) {
  console.error('usage: node scripts/build-airports.mjs <airports.csv> <openflights.dat>');
  process.exit(1);
}

// Minimal RFC-4180 CSV parser (handles quoted commas/quotes).
function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQ = false;
      } else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

// ── OpenFlights: ICAO/IATA → IANA tz ───────────────────────
const tzByIcao = new Map();
const tzByIata = new Map();
for (const line of readFileSync(openflightsDat, 'utf8').split('\n')) {
  if (!line.trim()) continue;
  const f = parseCsvLine(line);
  const iata = f[4];
  const icao = f[5];
  const tz = f[11];
  if (!tz || !tz.includes('/')) continue; // IANA names only — never offsets
  if (icao && icao !== '\\N') tzByIcao.set(icao, tz);
  if (iata && iata !== '\\N') tzByIata.set(iata, tz);
}

// ── OurAirports master ─────────────────────────────────────
const lines = readFileSync(airportsCsv, 'utf8').split('\n');
const header = parseCsvLine(lines[0]);
const col = Object.fromEntries(header.map((h, i) => [h, i]));
for (const need of ['ident', 'type', 'name', 'latitude_deg', 'longitude_deg', 'iso_country', 'iso_region', 'municipality', 'icao_code', 'iata_code', 'scheduled_service']) {
  if (!(need in col)) throw new Error(`OurAirports column missing: ${need}`);
}

const FIELDS = ['ident', 'type', 'name', 'lat', 'lng', 'iso_country', 'iso_region', 'municipality', 'icao_code', 'iata_code', 'tz'];
const rows = [];
let tzFromJoin = 0;
let tzFromGeo = 0;
const failures = [];

for (let i = 1; i < lines.length; i++) {
  if (!lines[i].trim()) continue;
  const f = parseCsvLine(lines[i]);
  if (f[col.scheduled_service] !== 'yes') continue; // the ONLY filter

  const lat = Number(f[col.latitude_deg]);
  const lng = Number(f[col.longitude_deg]);
  const icao = f[col.icao_code];
  const iata = f[col.iata_code];

  // Join priority: ICAO → IATA → geo fallback → loud failure.
  let tz = (icao && tzByIcao.get(icao)) || (iata && tzByIata.get(iata)) || null;
  if (tz) tzFromJoin++;
  else {
    try {
      tz = tzlookup(lat, lng);
      tzFromGeo++;
    } catch {
      failures.push(`${f[col.ident]} (${f[col.name]}) lat=${lat} lng=${lng}`);
      continue;
    }
  }
  if (!tz || !tz.includes('/')) {
    failures.push(`${f[col.ident]} resolved non-IANA tz: ${tz}`);
    continue;
  }

  rows.push([
    f[col.ident],
    f[col.type],
    f[col.name],
    Math.round(lat * 1000) / 1000,
    Math.round(lng * 1000) / 1000,
    f[col.iso_country],
    f[col.iso_region],
    f[col.municipality],
    icao || '',
    iata || '',
    tz,
  ]);
}

if (failures.length) {
  console.error(`FATAL: ${failures.length} airport(s) with unresolvable timezone:`);
  for (const x of failures) console.error('  ' + x);
  process.exit(1); // explicit failure — silent defaults are forbidden
}

const outPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'airports.json');
writeFileSync(outPath, JSON.stringify({ fields: FIELDS, rows }));
console.log(`airports: ${rows.length} (scheduled service only)`);
console.log(`tz join: ${tzFromJoin} via OpenFlights, ${tzFromGeo} via geo fallback`);
console.log(`wrote ${outPath} (${(JSON.stringify({ fields: FIELDS, rows }).length / 1024).toFixed(0)} KB)`);

// ── Human-verification sample: 5 China + 5 DST regions + 10 random ──
const pick = (pred, n) => rows.filter(pred).slice(0, n);
const byIata = new Map(rows.map((r) => [r[9], r]));
const wanted = ['PEK', 'PVG', 'CAN', 'SZX', 'CTU', 'JFK', 'LHR', 'CDG', 'SYD', 'AKL'];
console.log('\nVerification sample (IATA · name · tz):');
for (const w of wanted) {
  const r = byIata.get(w);
  console.log(r ? `  ${w} · ${r[2]} · ${r[10]}` : `  ${w} · MISSING`);
}
for (const r of pick((r) => r[9] && r[1] === 'medium_airport', 10)) {
  console.log(`  ${r[9]} · ${r[2]} · ${r[10]}`);
}
