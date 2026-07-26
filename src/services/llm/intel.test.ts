// Tests for the J5 intel validator (SKILL.md §6) — T13 case T10.
// Run: npm run test:engine
import { validateIntel } from './intel';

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

const SOURCE = '受雷雨天气影响，本场进出港航班平均延误 45 分钟，请旅客合理安排出行时间。';

console.log('J5 — valid suggestion passes with forced confirmation (T10)');
{
  const v = validateIntel(
    {
      type: 'delay_announcement',
      targetSegment: 'deadline',
      shiftMinutes: 45,
      confidence: 'mid',
      sourceQuote: '平均延误 45 分钟',
      requiresConfirmation: false, // the model tries to skip confirmation…
    },
    SOURCE
  );
  assert(v !== null, 'valid suggestion accepted');
  assert(v?.shiftMinutes === 45, 'shiftMinutes grounded in source (45)');
  assert(v?.sourceQuote === '平均延误 45 分钟', 'sourceQuote carried');
  assert(v?.requiresConfirmation === true, '…but requiresConfirmation is FORCED true');
}

console.log('J5 — ungrounded numbers become null, never estimated');
{
  const v = validateIntel(
    { type: 'delay_announcement', targetSegment: 'deadline', shiftMinutes: 60, confidence: 'high', sourceQuote: '平均延误 45 分钟' },
    SOURCE
  );
  assert(v !== null && v.shiftMinutes === null, '60 not in source → shiftMinutes null');
}

console.log('J5 — no verbatim citation → discarded wholesale');
{
  const fabricated = validateIntel(
    { type: 'weather', targetSegment: 'drive', shiftMinutes: 45, confidence: 'mid', sourceQuote: '高速公路封闭' },
    SOURCE
  );
  assert(fabricated === null, 'quote not in source → null');
  const empty = validateIntel(
    { type: 'weather', targetSegment: 'drive', shiftMinutes: null, confidence: 'mid', sourceQuote: '' },
    SOURCE
  );
  assert(empty === null, 'empty quote → null');
}

console.log('J5 — schema violations discarded, not repaired');
{
  assert(validateIntel({ type: 'strike', targetSegment: 'drive', sourceQuote: '平均延误 45 分钟' }, SOURCE) === null, 'unknown type → null');
  assert(validateIntel({ type: 'weather', targetSegment: 'runway', sourceQuote: '平均延误 45 分钟' }, SOURCE) === null, 'unknown segment → null');
  assert(validateIntel('not an object', SOURCE) === null, 'non-object → null');
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) throw new Error(`${fail} intel test(s) failed`);
