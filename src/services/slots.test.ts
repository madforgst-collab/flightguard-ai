// Tests for partial slot extraction (T5) — zh + en, merge, ordering.
// Run: npm run test:engine
import {
  classifyIntent,
  extractSlots,
  mergeSlots,
  missingSlots,
  nextQuestion,
  slotConfidence,
} from './slots';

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

const NOW = new Date('2026-07-25T10:00:00');

console.log('extraction — Chinese, partial (T13 case 1)');
{
  // "28号北京大兴到西安咸阳的航班" → date + ORIGIN airport; destination ignored.
  const s = extractSlots('28号北京大兴到西安咸阳的航班', NOW);
  assert(s.date === '2026-07-28', `date extracted (got ${s.date})`);
  assert(s.originAirport === 'PKX', `origin = Daxing PKX (got ${s.originAirport})`);
  assert(!('destination' in s), 'destination is NOT in the schema');
}

console.log('extraction — Chinese, rich sentence');
{
  const s = extractSlots('明天下午3点 CA1234 从首都机场出发，有托运，打车去', NOW);
  assert(s.date === '2026-07-26', 'tomorrow resolves');
  assert(s.departureTime === '15:00', `下午3点 → 15:00 (got ${s.departureTime})`);
  assert(s.flightNo === 'CA 1234', `flight number normalized (got ${s.flightNo})`);
  assert(s.originAirport === 'PEK', '首都 → PEK');
  assert(s.hasCheckedBag === true, '托运 detected');
  assert(s.transportMode === 'taxi', '打车 → taxi');
}

console.log('extraction — English + half-hour + importance');
{
  const s = extractSlots('MU5100 day after tomorrow 8:30am from PVG, cannot miss it', NOW);
  assert(s.date === '2026-07-27', 'day after tomorrow resolves');
  assert(s.departureTime === '08:30', `8:30am parsed (got ${s.departureTime})`);
  assert(s.originAirport === 'PVG', 'IATA token resolves via airport table');
  assert(s.importance === 0.9, 'cannot miss → high importance');
  const zh = extractSlots('晚上8点半的航班', NOW);
  assert(zh.departureTime === '20:30', `8点半晚上 → 20:30 (got ${zh.departureTime})`);
}

console.log('merge — never erase, never re-ask');
{
  const a = extractSlots('明天下午3点的航班', NOW);
  const b = mergeSlots(a, extractSlots('CA1234，从大兴走', NOW));
  assert(b.date === '2026-07-26' && b.departureTime === '15:00', 'earlier slots retained');
  assert(b.flightNo === 'CA 1234' && b.originAirport === 'PKX', 'new slots merged in');
  assert(!missingSlots(b).includes('date'), 'date no longer missing after merge');
}

console.log('intent triage');
assert(classifyIntent('帮我推荐一个明天去上海的航班') === 'flight_query', '推荐 → query intent');
assert(classifyIntent('which flight should I take to NYC?') === 'flight_query', 'recommend (en) → query');
assert(classifyIntent('明天下午3点 CA1234') === 'trip_entry', 'slots present → trip entry');
assert(classifyIntent('你好呀') === 'smalltalk', 'no slots, no query → smalltalk');

console.log('question ordering (T7) — anchor first, then variance-driven');
{
  const noAnchor = nextQuestion({ originAirport: 'PEK' }, undefined);
  assert(noAnchor?.slot === 'departureTime', 'missing time → asked first');
  const anchored = nextQuestion(
    { date: '2026-07-26', departureTime: '15:00' },
    [
      { key: 'security', share: 0.6 },
      { key: 'travel', share: 0.4 },
    ]
  );
  assert(anchored?.slot === 'originAirport', 'security-dominant → ask the airport');
  assert(anchored?.reasonSegment === 'security', 'reason segment exposed for the UI');
  const travelDominant = nextQuestion(
    { date: '2026-07-26', departureTime: '15:00', originAirport: 'PEK' },
    [
      { key: 'security', share: 0.6 },
      { key: 'travel', share: 0.4 },
    ]
  );
  assert(travelDominant?.slot === 'transportMode', 'next variance-cutting slot when airport known');
}

console.log('confidence (T6 UI)');
{
  assert(slotConfidence({}).level === 'low', 'empty → low');
  assert(
    slotConfidence({ date: '2026-07-26', departureTime: '15:00', originAirport: 'PEK', flightNo: 'CA 1234' })
      .level === 'high',
    '1 core slot missing → high'
  );
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) throw new Error(`${fail} slot test(s) failed`);
