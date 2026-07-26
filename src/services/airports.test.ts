// Tests for the airport data layer (T0). Run: npm run test:engine
import { airportCount, airportTier, findAirport } from './airports';
import { buildSegments, TIER_SECURITY_P90 } from '../engine/probabilistic';
import type { LiveConditions } from '../types';

let pass = 0;
let fail = 0;
function assert(cond: boolean, msg: string) {
  if (cond) {
    pass++;
    console.log(`  ✓ ${msg}`);
  } else {
    fail++;
    console.error(`  ✗ ${msg}`);
  }
}

console.log('table integrity');
assert(airportCount() > 3500, `table has scheduled-service airports (${airportCount()})`);

// The human-verification sample, asserted: 5 China + 5 DST regions.
const EXPECT: [string, string][] = [
  ['PEK', 'Asia/Shanghai'],
  ['PVG', 'Asia/Shanghai'],
  ['CAN', 'Asia/Shanghai'],
  ['SZX', 'Asia/Shanghai'],
  ['CTU', 'Asia/Shanghai'],
  ['JFK', 'America/New_York'],
  ['LHR', 'Europe/London'],
  ['CDG', 'Europe/Paris'],
  ['SYD', 'Australia/Sydney'],
  ['AKL', 'Pacific/Auckland'],
];
console.log('timezones — IANA names, DST-aware regions correct');
for (const [iata, tz] of EXPECT) {
  const a = findAirport(iata);
  assert(a?.tz === tz, `${iata} → ${tz} (got ${a?.tz ?? 'null'})`);
}
{
  const a = findAirport('PEK')!;
  assert(a.tz.includes('/') && !/^[-+0-9]/.test(a.tz), 'tz is an IANA name, never a numeric offset');
}

console.log('lookup');
assert(findAirport('ZBAA')?.iata === 'PEK', 'ICAO lookup works (ZBAA → PEK)');
assert(findAirport('SFO — San Francisco Intl')?.iata === 'SFO', 'leading-IATA label resolves');
assert(findAirport('Totally Unknown Airfield 42') === null, 'no match → explicit null, never a guess');

console.log('tiers — no unsupported tier');
assert(airportTier(findAirport('SFO')) === 1, 'SFO is hand-tuned T1');
assert(airportTier(findAirport('PEK')) === 1, 'PEK is hand-tuned T1');
assert(airportTier(findAirport('LHR')) === 2, 'large_airport → T2');
assert(airportTier(null) === 3, 'unknown airport → T3 (degraded, still works)');

console.log('tier → σ wiring');
const cond = (venueTier: 1 | 2 | 3): LiveConditions => ({
  distanceMeters: 30000,
  baseTravelMinutes: 35,
  trafficFactor: 1.2,
  weather: 'clear',
  weatherExtraMinutes: 0,
  incidentExtraMinutes: 0,
  venueTier,
  securityWaitMinutes: 25,
  walkingMinutes: 12,
  checkInMinutesBefore: 45,
  boardingMinutesBefore: 30,
  delayMinutes: 0,
  userBufferMinutes: 10,
});
const p90For = (t: 1 | 2 | 3) => buildSegments(cond(t), 'drive').find((s) => s.key === 'security')!.p90;
assert(p90For(1) < p90For(2) && p90For(2) < p90For(3), 'security tail widens T1 < T2 < T3');
assert(TIER_SECURITY_P90[3] > TIER_SECURITY_P90[1], 'unknown airports get the conservative tail');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) throw new Error(`${fail} airport test(s) failed`);
