// Tests for the number guard (T12) — T13 key case 4: a number in the
// copy that is absent from the payload must be intercepted.
// Run: npm run test:engine
import { guardNumbers, guardStats, recordGuardHit, recordGuardPass, resetGuardStats } from './numberGuard';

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

const payload = {
  latestSafeDeparture: '18:42',
  travelMinutes: 141,
  securityWaitMinutes: 25,
  probMakeIt: 0.916,
  boardingTime: '20:15',
};

console.log('guard — grounded copy passes');
{
  const r = guardNumbers('Leave by 18:42 — travel takes 141 min, security about 25 min.', payload);
  assert(r.ok, 'all numbers present in payload → pass');
}

console.log('guard — invented number intercepted (T13 case 4)');
{
  const r = guardNumbers('Leave by 18:42, roughly 37 minutes of buffer.', payload);
  assert(!r.ok, 'number absent from payload → blocked');
  assert(r.violations.includes('37'), `violation names the invented number (got ${r.violations})`);
}

console.log('guard — formatting variants tolerated');
{
  assert(guardNumbers('boarding closes 20:15', payload).ok, 'clock time matches');
  assert(guardNumbers('a 91.6% chance', payload).ok, 'percent digits match 0.916 parts');
  assert(guardNumbers('leave at 18:42, i.e. 042 window', payload).ok, 'leading zeros normalized');
}

console.log('guard — hit accounting feeds degradation');
{
  resetGuardStats();
  recordGuardHit(['37']);
  recordGuardHit(['99']);
  assert(guardStats().consecutive === 2, 'consecutive hits accumulate');
  recordGuardPass();
  assert(guardStats().consecutive === 0 && guardStats().total === 2, 'a pass resets the streak, total persists');
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) throw new Error(`${fail} number-guard test(s) failed`);
