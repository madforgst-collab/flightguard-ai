// Tests for trust engineering (ratchet / hysteresis / alert budget).
// Run: npm run test:engine
import { applyGuard, HYSTERESIS_MINUTES, MAX_ALERTS } from './guard';
import type { Prediction } from '../types';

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

const NOW = '2026-07-25T10:00:00.000Z';
const iso = (minFromNow: number) => new Date(Date.parse(NOW) + minFromNow * 60000).toISOString();

/** Minimal raw prediction — guard only reads these two anchors. */
function raw(lsdtMin: number, departMin = 150): Prediction {
  return {
    adjustedDeparture: iso(departMin),
    latestSafeDeparture: iso(lsdtMin),
  } as Prediction;
}

console.log('guard — ratchet inside decision window');
let g = applyGuard(null, raw(60), NOW);
assert(g.displayedLSDT === iso(60), 'init shows the raw recommendation');

g = applyGuard(g.state, raw(60 + HYSTERESIS_MINUTES + 4), NOW);
assert(g.displayedLSDT === iso(60), 'later estimate is IGNORED (ratchet)');

g = applyGuard(g.state, raw(60 - 3), NOW);
assert(g.displayedLSDT === iso(60), `−3 min is absorbed (hysteresis δ=${HYSTERESIS_MINUTES})`);

g = applyGuard(g.state, raw(60 - 12), NOW);
assert(g.displayedLSDT === iso(48), '−12 min moves the recommendation earlier');

console.log('guard — risk never downgrades within one anchor');
g = applyGuard(g.state, raw(5), NOW); // escalates into "now"
assert(g.risk === 'now', 'escalates to now');
assert(g.alert === 'urgent', 'urgent alert fired');
const afterUrgent = g.state;
g = applyGuard(afterUrgent, raw(45), NOW); // raw says relax again
assert(g.risk === 'now', 'LEAVE NOW never retreats while deadline unchanged');

console.log('guard — re-anchor on official delay');
g = applyGuard(g.state, raw(100, 150 + 60), NOW); // departure +60 min
assert(g.reanchored, 're-anchors when departure moves');
assert(g.displayedLSDT === iso(100), 'recommendation may move LATER after re-anchor');
assert(g.risk === 'safe', 'risk floor resets with the new deadline');
assert(g.alert === 'good_news', 'good-news alert fired');

console.log('guard — planning horizon (outside window) soft-updates both ways');
let far = applyGuard(null, raw(600, 800), NOW);
far = applyGuard(far.state, raw(620, 800), NOW);
assert(far.displayedLSDT === iso(620), 'later update allowed outside decision window');
far = applyGuard(far.state, raw(617, 800), NOW);
assert(far.displayedLSDT === iso(620), 'sub-δ noise still absorbed outside window');

console.log('guard — alert budget');
let b = applyGuard(null, raw(60, 700), NOW);
let alerts = 0;
// Alternate delay re-anchors (good news) to try to farm alerts.
for (let i = 1; i <= 6; i++) {
  b = applyGuard(b.state, raw(60 + i * 30, 700 + i * 30), NOW);
  if (b.alert) alerts++;
}
assert(alerts <= MAX_ALERTS, `at most ${MAX_ALERTS} interruptions (got ${alerts})`);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) throw new Error(`${fail} guard test(s) failed`);
