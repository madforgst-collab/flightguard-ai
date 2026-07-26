// Tests for the probabilistic decision engine. Run: npm run test:engine
import {
  buildSegments,
  costRatio,
  simulateCurves,
  solveDeparture,
  solveFromCurves,
} from './probabilistic';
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

const conditions: LiveConditions = {
  distanceMeters: 30000,
  baseTravelMinutes: 35,
  trafficFactor: 1.4,
  weather: 'rain',
  weatherExtraMinutes: 12,
  incidentExtraMinutes: 0,
  venueTier: 2,
  securityWaitMinutes: 25,
  walkingMinutes: 12,
  checkInMinutesBefore: 45,
  boardingMinutesBefore: 30,
  delayMinutes: 0,
  userBufferMinutes: 10,
};

console.log('costRatio()');
assert(Math.abs(costRatio(0) - 60) < 1e-9, 'importance 0 → r = 60');
assert(Math.abs(costRatio(1) - 1000) < 1e-9, 'importance 1 → r = 1000');
assert(costRatio(0.5) > 60 && costRatio(0.5) < 1000, 'midpoint strictly between');

console.log('solveDeparture() — structure');
const segs = buildSegments(conditions, 'drive');
const low = solveDeparture(segs, 0);
const mid = solveDeparture(segs, 0.5);
const high = solveDeparture(segs, 1);

assert(low.probMakeIt > 0 && high.probMakeIt < 1, 'probabilities are proper');
assert(
  low.headStartMinutes <= mid.headStartMinutes && mid.headStartMinutes <= high.headStartMinutes,
  `head-start monotone in importance (${low.headStartMinutes} ≤ ${mid.headStartMinutes} ≤ ${high.headStartMinutes})`
);
assert(high.probMakeIt >= mid.probMakeIt, 'P(make it) rises with importance');
assert(high.probMakeIt >= 0.95, `high importance is conservative (P=${high.probMakeIt.toFixed(3)})`);
assert(mid.headStartMinutes > mid.p50, 'leaves earlier than the median journey');

const shareSum = mid.varianceShares.reduce((a, s) => a + s.share, 0);
assert(Math.abs(shareSum - 1) < 1e-9, 'variance shares sum to 1');
assert(mid.dominantLabel === 'security', `security dominates variance (got ${mid.dominantLabel})`);

console.log('solveDeparture() — determinism');
const again = solveDeparture(segs, 0.5);
assert(
  again.headStartMinutes === mid.headStartMinutes && again.probMakeIt === mid.probMakeIt,
  'same seed → identical result (no MC jitter between ticks)'
);

console.log('curves — A/B are cost-ratio-independent, recombination is exact');
const curves = simulateCurves(segs);
const viaCurvesA = solveFromCurves(curves, 0.3);
const viaCurvesB = solveFromCurves(curves, 0.9);
const oneShotA = solveDeparture(segs, 0.3);
assert(
  viaCurvesA.headStartMinutes === oneShotA.headStartMinutes &&
    viaCurvesA.probMakeIt === oneShotA.probMakeIt,
  'cached-curve solve ≡ one-shot solve (slider drag never resamples)'
);
// Changing r must not mutate A/B — verify by recombining the FIRST ratio again.
const viaCurvesA2 = solveFromCurves(curves, 0.3);
assert(
  viaCurvesA2.headStartMinutes === viaCurvesA.headStartMinutes,
  'A/B untouched by intermediate solves at other ratios'
);
assert(
  viaCurvesB.headStartMinutes > viaCurvesA.headStartMinutes,
  'recombination preserves monotonicity in importance'
);
// C(x) = A + r·B exactly at every grid point for an arbitrary ratio.
{
  const r = viaCurvesB.costRatio;
  let exact = true;
  for (let x = 0; x <= curves.maxX; x += 17) {
    if (Math.abs(viaCurvesB.cost[x] - (curves.A[x] + r * curves.B[x])) > 1e-12) exact = false;
  }
  assert(exact, 'cost curve is a pure linear combination A + r·B');
}

console.log('curves — plateau');
assert(
  viaCurvesA.plateau.from <= viaCurvesA.headStartMinutes &&
    viaCurvesA.headStartMinutes <= viaCurvesA.plateau.to,
  'plateau band contains the argmin'
);
assert(viaCurvesA.plateau.to > viaCurvesA.plateau.from, 'plateau is an interval, not a point');

console.log('solveDeparture() — ride-hail adds tail');
const taxiSegs = buildSegments(conditions, 'ride_share');
const taxi = solveDeparture(taxiSegs, 0.5);
assert(taxi.headStartMinutes > mid.headStartMinutes, 'ride-hail wait pushes departure earlier');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) throw new Error(`${fail} probabilistic test(s) failed`);
