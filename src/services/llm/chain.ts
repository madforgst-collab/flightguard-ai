// T11 — three-level degradation chain. The LLM is NEVER a dependency.
//
//   L1  LLM available   → NL slot extraction (+ later: dynamic copy)
//   L2  LLM unavailable → deterministic parser + template copy
//   L3  parse fails     → the structured Add-trip form (always present)
//
// Degradation is SILENT and lossless: no error dialogs, the user just
// sees slightly simpler behavior. Triggers: no key, SKILL.md missing,
// network failure, timeout (3 s), quota exhausted, consecutive
// number-guard hits. Demo runs on L2/L3 by default via the force-L2
// switch (persisted, for rehearsal lockdown).

import type { TripSlots } from '@/services/slots';
import { extractSlots } from '@/services/slots';
import { extractSlotsLLM, getGeminiKey, LlmError, type LlmFailure } from './gemini';
import { SKILL_PROMPT } from './skillPrompt';
import { guardStats } from './numberGuard';

/** Tunable (spec: thresholds are unvalidated guesses — keep adjustable). */
export const GUARD_CONSECUTIVE_LIMIT = 3;

const FORCE_L2_STORAGE = 'flightguard.forceL2';

export function isForceL2(): boolean {
  try {
    // Default ON: the demo runs deterministic by design; L1 is opt-in.
    return (localStorage.getItem(FORCE_L2_STORAGE) ?? '1') === '1';
  } catch {
    return true;
  }
}

export function setForceL2(on: boolean): void {
  try {
    localStorage.setItem(FORCE_L2_STORAGE, on ? '1' : '0');
  } catch {
    /* ignore */
  }
}

export type ChainLevel = 1 | 2;

export interface ChainOutcome {
  slots: TripSlots;
  level: ChainLevel;
  /** Why L1 was skipped or failed (null when L1 succeeded / L2 forced). */
  degradedBecause: LlmFailure | 'forced' | 'guard_tripped' | null;
}

function l1Available(): { ok: boolean; why: ChainOutcome['degradedBecause'] } {
  if (isForceL2()) return { ok: false, why: 'forced' };
  if (!getGeminiKey()) return { ok: false, why: 'no_key' };
  if (!SKILL_PROMPT) return { ok: false, why: 'no_skill' };
  if (guardStats().consecutive >= GUARD_CONSECUTIVE_LIMIT) return { ok: false, why: 'guard_tripped' };
  return { ok: true, why: null };
}

/**
 * Extract slots through the chain. L1 result is UNIONED with the
 * deterministic extraction (L2 runs regardless — its output is the
 * trusted floor; L1 can only add slots L2 missed, never override).
 * Lossless by construction: worst case equals plain L2.
 */
export async function extractWithChain(text: string, now = new Date()): Promise<ChainOutcome> {
  const l2 = extractSlots(text, now);
  const gate = l1Available();
  if (!gate.ok) return { slots: l2, level: 2, degradedBecause: gate.why };

  try {
    const l1 = await extractSlotsLLM(text);
    // L2 values win on conflict — deterministic beats generative.
    const merged: TripSlots = { ...l1, ...l2 };
    return { slots: merged, level: 1, degradedBecause: null };
  } catch (e) {
    const why: ChainOutcome['degradedBecause'] = e instanceof LlmError ? e.kind : 'network';
    return { slots: l2, level: 2, degradedBecause: why }; // silent, lossless
  }
}
