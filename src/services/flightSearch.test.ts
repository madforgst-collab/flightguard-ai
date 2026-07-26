// Tests for the layered flight-lookup pipeline. Run: npm run test:engine
import { FlightLookupError, lookupFlight, normalizeFlightNo } from './flightSearch';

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

async function expectCode(p: Promise<unknown>, code: string): Promise<FlightLookupError | null> {
  try {
    await p;
    return null;
  } catch (e) {
    if (e instanceof FlightLookupError && e.code === code) return e;
    return null;
  }
}

// Fixed dates: 2026-08-04 is a Tuesday, 2026-08-03 a Monday.
const TUE = '2026-08-04T10:00:00.000Z';
const MON = '2026-08-03T10:00:00.000Z';

console.log('L1 — format validation (local, pre-network)');
assert(normalizeFlightNo('ca 1234')?.carrier === 'CA', 'lowercase + space normalizes');
assert(normalizeFlightNo('9C8888') !== null, 'digit-letter IATA carriers accepted (9C)');
assert(normalizeFlightNo('CA12E4') === null, 'letter inside the digits rejected (CA12E4)');
assert(normalizeFlightNo('1234') === null, 'bare number rejected');
assert(normalizeFlightNo('ABCD123') === null, '4-char carrier rejected');
assert((await expectCode(lookupFlight('CA12E4', TUE), 'INVALID_FORMAT')) !== null, 'pipeline throws INVALID_FORMAT');

console.log('L2 — codeshare resolution');
{
  const direct = await lookupFlight('DL 123', TUE);
  assert(direct.via === 'direct' && direct.marketing === 'DL 123', 'direct hit stays direct');
  const cs = await lookupFlight('af8412', TUE);
  assert(cs.via === 'codeshare', 'marketing number resolves via codeshare');
  assert(cs.operating === 'DL 123', `operating carrier surfaced (got ${cs.operating})`);
  assert(cs.marketing === 'AF 8412', 'marketing designator preserved for display');
}

console.log('L3 — schedule verification');
{
  // AF136 flies Mon/Wed/Fri; Tuesday must mismatch with alternatives.
  const err = await expectCode(lookupFlight('AF 136', TUE), 'SCHEDULE_MISMATCH');
  assert(err !== null, 'off-day query throws SCHEDULE_MISMATCH');
  assert((err?.alternativeDates.length ?? 0) > 0, 'alternative dates offered');
  const allOperating = (err?.alternativeDates ?? []).every((d) =>
    [1, 3, 5].includes(new Date(d + 'T12:00:00').getDay())
  );
  assert(allOperating, 'every alternative falls on an operating weekday');
  const onDay = await lookupFlight('AF 136', MON);
  assert(onDay.via === 'direct', 'same flight on an operating day resolves');
}

console.log('L4 — coverage fallback (never "not found")');
{
  assert(
    (await expectCode(lookupFlight('ZH 9876', TUE), 'DATA_NOT_COVERED')) !== null,
    'unindexed carrier degrades to DATA_NOT_COVERED'
  );
  assert(
    (await expectCode(lookupFlight('CA 9999', TUE), 'DATA_NOT_COVERED')) !== null,
    'unknown number on covered carrier also DATA_NOT_COVERED — absence of evidence ≠ nonexistence'
  );
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) throw new Error(`${fail} flight-lookup test(s) failed`);
