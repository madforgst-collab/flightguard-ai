// ─────────────────────────────────────────────────────────────
// Slot extraction — PARTIAL by design (T5).
//
// The old parser was all-or-nothing: miss one field and the user got a
// generic "almost there". This module extracts whatever it can, merges
// across turns, and never re-asks for what it already has.
//
// destination is deliberately NOT in the schema: the engine never
// consumes it (the whole decision happens on the departure side).
//
// The demo runs these transparent rules; in production an LLM does the
// same extraction via function calling (see ai.ts) — same schema, and
// per the invariant the LLM never invents values, only extracts them.
// ─────────────────────────────────────────────────────────────

import type { TransportMode } from '@/types';
import { normalizeFlightNo } from './flightSearch';
import { findAirport } from './airports';

export interface TripSlots {
  date?: string; // yyyy-mm-dd
  originAirport?: string; // IATA
  flightNo?: string; // "CA 1234"
  departureTime?: string; // "HH:MM" 24h
  hasCheckedBag?: boolean;
  transportMode?: TransportMode;
  importance?: number; // 0..1
}

export type SlotKey = keyof TripSlots;
export type Intent = 'trip_entry' | 'flight_query' | 'smalltalk';

// ── Chinese airport aliases (demo-relevant majors) ─────────
const ZH_AIRPORTS: [RegExp, string][] = [
  [/大兴/, 'PKX'],
  [/首都/, 'PEK'],
  [/浦东/, 'PVG'],
  [/虹桥/, 'SHA'],
  [/白云/, 'CAN'],
  [/宝安/, 'SZX'],
  [/双流/, 'CTU'],
  [/萧山/, 'HGH'],
  [/咸阳/, 'XIY'],
  [/江北/, 'CKG'],
];

const pad = (n: number) => String(n).padStart(2, '0');
const dateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// ── Intent (T5): recommendation/search is a QUERY — unsupported, say so ──
const QUERY_RE =
  /推荐|哪个航班|哪班|有什么航班|帮我查|查询航班|查一下航班|recommend|suggest.*flight|which flight|find me a flight|search (for )?flights?/i;

export function classifyIntent(text: string): Intent {
  if (QUERY_RE.test(text)) return 'flight_query';
  const slots = extractSlots(text);
  return Object.keys(slots).length ? 'trip_entry' : 'smalltalk';
}

// ── Extraction ─────────────────────────────────────────────
export function extractSlots(text: string, now = new Date()): TripSlots {
  const out: TripSlots = {};
  const lower = text.toLowerCase();

  // flight number — validate through the L1 format layer
  const fm = text.match(/\b([A-Za-z]{2}|\d[A-Za-z]|[A-Za-z]\d)\s?(\d{2,4})\b/);
  if (fm) {
    const norm = normalizeFlightNo(fm[1] + fm[2]);
    if (norm) out.flightNo = `${norm.carrier} ${norm.number}`;
  }

  // date
  if (/后天|day after tomorrow/i.test(text)) {
    const d = new Date(now);
    d.setDate(d.getDate() + 2);
    out.date = dateStr(d);
  } else if (/明天|明晚|明早|tomorrow/i.test(text)) {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    out.date = dateStr(d);
  } else if (/今天|今晚|\btoday\b|tonight/i.test(text)) {
    out.date = dateStr(now);
  }
  const md = text.match(/(\d{1,2})月(\d{1,2})[日号]/);
  if (md) {
    const d = new Date(now.getFullYear(), Number(md[1]) - 1, Number(md[2]));
    if (d.getTime() < now.getTime() - 86400000) d.setFullYear(d.getFullYear() + 1);
    out.date = dateStr(d);
  } else {
    // Day-only form "28号/28日" → this month, or next month if already past.
    const dOnly = text.match(/(?<!月)(\d{1,2})\s*[日号]/);
    if (dOnly) {
      const d = new Date(now.getFullYear(), now.getMonth(), Number(dOnly[1]));
      if (d.getTime() < now.getTime() - 86400000) d.setMonth(d.getMonth() + 1);
      out.date = dateStr(d);
    }
  }
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) out.date = iso[0];

  // time-of-day
  const zh = text.match(/(上午|早上|中午|下午|晚上)?\s*(\d{1,2})\s*[点时]\s*(半|一刻|(\d{1,2})\s*分?)?/);
  const en = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (zh) {
    let h = Number(zh[2]);
    const part = zh[1];
    if ((part === '下午' || part === '晚上') && h < 12) h += 12;
    if (part === '中午' && h < 11) h += 12;
    if (!part && /明晚|今晚|晚上|下午/.test(text) && h < 12) h += 12;
    const m = zh[3] === '半' ? 30 : zh[3] === '一刻' ? 15 : zh[4] ? Number(zh[4]) : 0;
    if (h >= 0 && h <= 23) out.departureTime = `${pad(h)}:${pad(m)}`;
  } else if (en) {
    let h = Number(en[1]);
    const mer = en[3];
    if (mer === 'pm' && h < 12) h += 12;
    if (mer === 'am' && h === 12) h = 0;
    out.departureTime = `${pad(h)}:${pad(en[2] ? Number(en[2]) : 0)}`;
  } else {
    const part = lower.match(/\b(morning|afternoon|evening|night)\b/) ?? text.match(/(上午|早上|中午|下午|晚上)/);
    if (part) {
      const map: Record<string, number> = {
        morning: 9, afternoon: 15, evening: 19, night: 21,
        上午: 9, 早上: 8, 中午: 12, 下午: 15, 晚上: 19,
      };
      const h = map[part[1]];
      if (h !== undefined) out.departureTime = `${pad(h)}:00`;
    }
  }

  // origin airport: zh aliases → explicit IATA token (not the flight number)
  for (const [re, iata] of ZH_AIRPORTS) {
    if (re.test(text)) {
      out.originAirport = iata;
      break;
    }
  }
  if (!out.originAirport) {
    // Prefer an explicit "from X / 从 X" — unambiguous origin marker.
    const fromMatch = text.match(/(?:\bfrom|从)\s*([A-Za-z]{3})\b/i);
    if (fromMatch && findAirport(fromMatch[1])) {
      out.originAirport = fromMatch[1].toUpperCase();
    }
  }
  if (!out.originAirport) {
    // Bare IATA scan — skip common English words that collide with real
    // codes (DAY = Dayton, CAN we…, etc.). Ambiguity resolves to nothing
    // rather than to a guess (invariant 4).
    const STOP = new Set([
      'THE', 'AND', 'FOR', 'BAG', 'DAY', 'CAN', 'NOT', 'GET', 'OUT', 'NOW', 'SEE', 'WAY',
      'HAS', 'HAD', 'ARE', 'BUT', 'ALL', 'ANY', 'HOW', 'LET', 'MAY', 'NEW', 'OWN', 'SAY',
      'TOO', 'USE', 'YOU', 'WHO', 'WAS', 'PER', 'VIA', 'OFF', 'ETA',
    ]);
    const codes = text.toUpperCase().match(/\b[A-Z]{3}\b/g) ?? [];
    for (const c of codes) {
      if (STOP.has(c)) continue;
      if (out.flightNo && out.flightNo.startsWith(c.slice(0, 2))) continue;
      if (findAirport(c)) {
        out.originAirport = c;
        break;
      }
    }
  }

  // checked bag
  if (/托运|checked bag|check .*bag|bags? to check/i.test(text)) out.hasCheckedBag = true;
  else if (/无托运|不托运|只有随身|carry-?on only|no checked/i.test(text)) out.hasCheckedBag = false;

  // transport mode
  if (/网约车|滴滴|uber|lyft|ride/i.test(text)) out.transportMode = 'ride_share';
  else if (/打车|出租|taxi/i.test(text)) out.transportMode = 'taxi';
  else if (/开车|自驾|\bdrive\b|driving/i.test(text)) out.transportMode = 'drive';
  else if (/地铁|公交|轻轨|机场快线|transit|subway|metro|bus/i.test(text)) out.transportMode = 'transit';
  else if (/步行|走路|walk/i.test(text)) out.transportMode = 'walk';

  // importance
  if (/不能误|误不起|一定要赶上|国际转机|很重要|cannot miss|must not miss|can't miss|important/i.test(text))
    out.importance = 0.9;
  else if (/无所谓|不着急|改签方便|随便|flexible|easy to rebook|no big deal/i.test(text)) out.importance = 0.2;

  return out;
}

/** Merge: new non-empty values win; existing values are never erased. */
export function mergeSlots(prev: TripSlots, next: TripSlots): TripSlots {
  const out = { ...prev };
  for (const [k, v] of Object.entries(next)) {
    if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

export const ALL_SLOTS: SlotKey[] = [
  'date', 'departureTime', 'originAirport', 'flightNo', 'hasCheckedBag', 'transportMode', 'importance',
];

export function missingSlots(s: TripSlots): SlotKey[] {
  return ALL_SLOTS.filter((k) => s[k] === undefined);
}

/** Confidence from how much of the core anchor+σ information we hold. */
export function slotConfidence(s: TripSlots): { level: 'high' | 'med' | 'low'; missing: SlotKey[] } {
  const core: SlotKey[] = ['date', 'departureTime', 'originAirport', 'flightNo', 'transportMode'];
  const miss = core.filter((k) => s[k] === undefined);
  const level = miss.length <= 1 ? 'high' : miss.length === 2 ? 'med' : 'low';
  return { level, missing: missingSlots(s) };
}

// ── T7: question order by information value ────────────────
// Anchor slots (when do you actually take off) dominate everything —
// without them every distribution is anchored on a default. After
// that, ask the slot that shrinks the currently dominant variance
// segment: security → which airport; travel/ride → how you get there.
const SEGMENT_TO_SLOT: Record<string, SlotKey> = {
  security: 'originAirport',
  ride_wait: 'transportMode',
  travel: 'transportMode',
  walk: 'originAirport',
  checkin: 'hasCheckedBag',
};

export function nextQuestion(
  slots: TripSlots,
  varianceShares: { key: string; share: number }[] | undefined
): { slot: SlotKey; reasonSegment: string | null } | null {
  const miss = new Set(missingSlots(slots));
  if (miss.size === 0) return null;
  if (miss.has('departureTime')) return { slot: 'departureTime', reasonSegment: null };
  if (miss.has('date')) return { slot: 'date', reasonSegment: null };
  for (const seg of varianceShares ?? []) {
    const slot = SEGMENT_TO_SLOT[seg.key];
    if (slot && miss.has(slot)) return { slot, reasonSegment: seg.key };
  }
  for (const k of ['originAirport', 'flightNo', 'transportMode', 'hasCheckedBag', 'importance'] as SlotKey[]) {
    if (miss.has(k)) return { slot: k, reasonSegment: null };
  }
  return null;
}
