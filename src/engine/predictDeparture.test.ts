// Minimal zero-dependency test runner. Run: npm run test:engine
import { predict, weatherPenalty, defaultDeadlines, trustedDelay, DELAY_TRUST } from './predictDeparture';
import type { LiveConditions, TripInput } from '../types';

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

const base: LiveConditions = {
  distanceMeters: 30000,
  baseTravelMinutes: 35,
  trafficFactor: 1.4,
  weather: 'rain',
  weatherExtraMinutes: weatherPenalty('rain'),
  incidentExtraMinutes: 0,
  venueTier: 2,
  securityWaitMinutes: 25,
  walkingMinutes: 12,
  checkInMinutesBefore: 45,
  boardingMinutesBefore: 30,
  delayMinutes: 0,
  userBufferMinutes: 10,
};

const input: TripInput = {
  kind: 'flight',
  identifier: 'UA 288',
  departureTime: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(), // +3h
  origin: { label: 'Home' },
  venue: { label: 'SFO' },
  transportMode: 'drive',
};

console.log('predict() — rainy, heavy traffic, +3h to departure');
const p = predict(input, base);
assert(p.risk === 'safe', `risk is safe (got ${p.risk})`);
// window = 180 − boarding deadline − buffer − (security + walk) − travel(base×traffic + weather)
const expectedWindow =
  180 -
  Math.min(base.boardingMinutesBefore, base.checkInMinutesBefore) -
  base.userBufferMinutes -
  (base.securityWaitMinutes + base.walkingMinutes) -
  (base.baseTravelMinutes * base.trafficFactor + base.weatherExtraMinutes);
assert(
  Math.abs(p.minutesUntilDepart - expectedWindow) < 1,
  `leave window ≈ ${Math.round(expectedWindow)}m (got ${Math.round(p.minutesUntilDepart)})`
);
assert(
  new Date(p.latestSafeDeparture) < new Date(p.adjustedDeparture),
  'latest departure is before departure'
);

console.log('predict() — same trip but departure is now +25m');
const soonInput: TripInput = { ...input, departureTime: new Date(Date.now() + 25 * 60 * 1000).toISOString() };
const p2 = predict(soonInput, base);
assert(['now', 'miss'].includes(p2.risk), `risk escalates to now/miss (got ${p2.risk})`);

console.log('predict() — delay pushes departure later');
const delayed = predict(input, { ...base, delayMinutes: 60 });
assert(
  new Date(delayed.adjustedDeparture).getTime() > new Date(p.adjustedDeparture).getTime(),
  'adjusted departure moves later with delay'
);

console.log('probability-driven risk (D2)');
{
  // Low importance → P ≈ 0.7 < 0.85: label must NOT read "safe" even
  // with 3 h of margin — the probability drives it to danger.
  const low = predict(input, base, undefined, { importance: 0 });
  assert(low.probMakeIt !== undefined && low.probMakeIt < 0.85, `low importance P < 0.85 (got ${low.probMakeIt?.toFixed(3)})`);
  assert(low.risk === 'now', `label follows probability (got ${low.risk})`);
  // Deterministic mode (no probability signal) keeps time-margin behavior.
  assert(predict(input, base).risk === 'safe', 'no prob signal → time-margin risk unchanged');
}

console.log('trustedDelay() — announcement discounting');
assert(trustedDelay(40, 120) === 24, 'banks 0.6 × announced (40 → 24)');
assert(trustedDelay(100, 120) === DELAY_TRUST.capMin, `caps at ${DELAY_TRUST.capMin} min`);
assert(trustedDelay(40, 300) === 0, 'ignores announcements > 4 h before departure');
assert(trustedDelay(0, 60) === 0, 'no announcement → no shift');

console.log('weatherPenalty()');
assert(weatherPenalty('clear') === 0, 'clear adds 0');
assert(weatherPenalty('storm') === 50, 'storm adds 50');

console.log('defaultDeadlines()');
assert(defaultDeadlines('train').boardingMinutesBefore === 5, 'train boards 5m before');
assert(defaultDeadlines('flight', true).checkInMinutesBefore === 60, 'intl check-in 60m');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) throw new Error(`${fail} engine test(s) failed`);
