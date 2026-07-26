// Google AI (Gemini) client — L1 of the degradation chain (T10).
//
// Key handling contract:
//   - stored ONLY in browser localStorage (web equivalent of
//     electron-store): never in the repo, never logged, never in any
//     telemetry. The repo carries only .env.example placeholders.
//   - the app is FULLY functional with no key (L1 simply unavailable).
//
// The system prompt comes from SKILL.md (skillPrompt.ts) — the single
// source. No prompt text lives in this file.

import type { TripSlots } from '@/services/slots';
import type { TransportMode } from '@/types';
import { normalizeFlightNo } from '@/services/flightSearch';
import { findAirport } from '@/services/airports';
import { SKILL_PROMPT } from './skillPrompt';

const KEY_STORAGE = 'flightguard.gemini.key';
/** Tunable (spec: thresholds are guesses — keep them adjustable). */
export const LLM_TIMEOUT_MS = 3000;
export const GEMINI_MODEL = 'gemini-2.0-flash';

export function getGeminiKey(): string | null {
  try {
    return localStorage.getItem(KEY_STORAGE);
  } catch {
    return null;
  }
}

export function setGeminiKey(key: string): void {
  try {
    if (key) localStorage.setItem(KEY_STORAGE, key);
    else localStorage.removeItem(KEY_STORAGE);
  } catch {
    /* storage unavailable — L1 stays off */
  }
}

export type LlmFailure = 'no_key' | 'no_skill' | 'timeout' | 'network' | 'quota' | 'bad_output';

export class LlmError extends Error {
  constructor(public readonly kind: LlmFailure) {
    super(kind);
  }
}

async function callGemini(userText: string, signal: AbortSignal): Promise<string> {
  const key = getGeminiKey();
  if (!key) throw new LlmError('no_key');
  if (!SKILL_PROMPT) throw new LlmError('no_skill');
  let res: Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          system_instruction: { parts: [{ text: SKILL_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: { response_mime_type: 'application/json' },
        }),
      }
    );
  } catch (e) {
    throw new LlmError(signal.aborted ? 'timeout' : 'network');
  }
  if (res.status === 429) throw new LlmError('quota');
  if (!res.ok) throw new LlmError('network');
  const data = await res.json();
  const text: unknown = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== 'string') throw new LlmError('bad_output');
  return text;
}

/** Cheap connectivity probe for the settings dialog. */
export async function testGeminiConnectivity(): Promise<{ ok: boolean; reason?: LlmFailure }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), LLM_TIMEOUT_MS);
  try {
    const key = getGeminiKey();
    if (!key) return { ok: false, reason: 'no_key' };
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}?key=${encodeURIComponent(key)}`,
      { signal: ctrl.signal }
    );
    if (res.status === 429) return { ok: false, reason: 'quota' };
    return res.ok ? { ok: true } : { ok: false, reason: 'network' };
  } catch {
    return { ok: false, reason: ctrl.signal.aborted ? 'timeout' : 'network' };
  } finally {
    clearTimeout(t);
  }
}

// ── J1 output validation ───────────────────────────────────
// SKILL.md §2 schema uses 'car' | 'taxi' | 'transit' | 'self_drive'
// and importance 'low' | 'mid' | 'high'; the engine uses its own
// enums/numbers. Every field is validated strictly — an invalid value
// is DROPPED, never guessed (invariant 4). L2 wins on conflict anyway.
const TRANSPORT_MAP: Record<string, TransportMode> = {
  car: 'drive',
  self_drive: 'drive',
  drive: 'drive',
  taxi: 'taxi',
  ride_share: 'ride_share',
  transit: 'transit',
  walk: 'walk',
};
const IMPORTANCE_MAP: Record<string, number> = { low: 0.2, mid: 0.5, high: 0.9 };

function validateSlots(parsed: Record<string, unknown>, now = new Date()): TripSlots {
  const out: TripSlots = {};
  const d = parsed.date;
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const ts = Date.parse(d + 'T12:00:00');
    // Plausibility bounds: yesterday … +1 year. Outside → dropped.
    if (ts > now.getTime() - 2 * 86400000 && ts < now.getTime() + 366 * 86400000) out.date = d;
  }
  const ap = parsed.originAirport;
  if (typeof ap === 'string' && findAirport(ap)) out.originAirport = ap.toUpperCase();
  const fl = parsed.flightNo;
  if (typeof fl === 'string') {
    const n = normalizeFlightNo(fl);
    if (n) out.flightNo = `${n.carrier} ${n.number}`;
  }
  const tm = parsed.departureTime;
  if (typeof tm === 'string') {
    const m = /^(\d{1,2}):(\d{2})$/.exec(tm);
    if (m && Number(m[1]) < 24 && Number(m[2]) < 60) {
      out.departureTime = `${m[1].padStart(2, '0')}:${m[2]}`;
    }
  }
  if (typeof parsed.hasCheckedBag === 'boolean') out.hasCheckedBag = parsed.hasCheckedBag;
  const mode = parsed.transportMode;
  if (typeof mode === 'string' && TRANSPORT_MAP[mode]) out.transportMode = TRANSPORT_MAP[mode];
  const imp = parsed.importance;
  if (typeof imp === 'string' && imp in IMPORTANCE_MAP) out.importance = IMPORTANCE_MAP[imp];
  else if (typeof imp === 'number' && imp >= 0 && imp <= 1) out.importance = imp;
  // destination or any unknown key: silently dropped — not in the schema.
  return out;
}

/** J1 — LLM slot extraction (SKILL.md §2). Schema-validated, never guessed. */
export async function extractSlotsLLM(userText: string): Promise<TripSlots> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), LLM_TIMEOUT_MS);
  try {
    const raw = await callGemini(`[J1 槽位抽取] 用户输入：${userText}`, ctrl.signal);
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // SKILL.md §2.5: unparseable extraction counts as {} — L2 carries on.
      throw new LlmError('bad_output');
    }
    return validateSlots(parsed);
  } finally {
    clearTimeout(t);
  }
}

/**
 * J3 — decision explanation (SKILL.md §4). Returns raw copy; the CALLER
 * must run guardNumbers() against the same payload before showing it —
 * the guard is part of J3, not optional post-processing.
 */
export async function explainDecisionLLM(payload: {
  lsdt: string;
  plateau: { from: string; to: string };
  riskLevel: string;
  varContribBySegment: { key: string; share: number }[];
  assumptions: string[];
}): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), LLM_TIMEOUT_MS);
  try {
    return await callGemini(`[J3 决策解释] payload：${JSON.stringify(payload)}`, ctrl.signal);
  } finally {
    clearTimeout(t);
  }
}

/** J5 — unstructured intel parsing (SKILL.md §6). Raw call; validation
 *  lives in intel.ts and is mandatory before anything reaches a human. */
export async function parseIntelLLM(sourceText: string): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), LLM_TIMEOUT_MS);
  try {
    return await callGemini(`[J5 情报解析] 原文：${sourceText}`, ctrl.signal);
  } finally {
    clearTimeout(t);
  }
}
