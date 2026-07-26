// Number guard (T12) — MANDATORY code-layer enforcement, not optional
// post-processing. Invariant 5: the LLM never produces numbers, times,
// probabilities or durations. Any number appearing in LLM copy must
// exist in the payload we handed it; otherwise the copy is discarded
// and template copy is used instead. Every hit is recorded — consecutive
// hits are a degradation trigger (see chain.ts).

/** Digit sequences, normalized (leading zeros stripped, '015' ≡ '15'). */
function digitSeqs(s: string): string[] {
  return (s.match(/\d+/g) ?? []).map((d) => String(Number(d)));
}

/** Collect every number that legitimately exists in the payload,
 *  including formatting variants: "15:00" → 15, 0; "2026-07-28" → parts;
 *  probabilities 0.916 → the 91.6 / 92 percent renderings. */
export function payloadNumberSet(payload: unknown): Set<string> {
  const out = new Set(digitSeqs(JSON.stringify(payload)));
  const walk = (v: unknown): void => {
    if (typeof v === 'number' && Number.isFinite(v)) {
      if (v > 0 && v < 1) {
        // Probability → percentage variants (one decimal, rounded, floored).
        for (const p of [(v * 100).toFixed(1), (v * 100).toFixed(0), String(Math.floor(v * 100))]) {
          for (const d of digitSeqs(p)) out.add(d);
        }
      }
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(payload);
  return out;
}

export interface GuardResult {
  ok: boolean;
  /** Numbers found in the text that do NOT exist in the payload. */
  violations: string[];
}

/** Assert every number in `text` exists in `payload`. */
export function guardNumbers(text: string, payload: unknown): GuardResult {
  const allowed = payloadNumberSet(payload);
  const violations = [...new Set(digitSeqs(text))].filter((n) => !allowed.has(n));
  return { ok: violations.length === 0, violations };
}

// ── Hit recording (debug + degradation signal) ─────────────
let totalHits = 0;
let consecutiveHits = 0;

export function recordGuardHit(violations: string[]): void {
  totalHits++;
  consecutiveHits++;
  // Debug only — never telemetry. Violating numbers are logged so a dev
  // can see WHAT the model invented; user-visible copy already fell back.
  console.warn(`[number-guard] hit #${totalHits} — invented numbers:`, violations);
}

export function recordGuardPass(): void {
  consecutiveHits = 0;
}

export function guardStats(): { total: number; consecutive: number } {
  return { total: totalHits, consecutive: consecutiveHits };
}

export function resetGuardStats(): void {
  totalHits = 0;
  consecutiveHits = 0;
}
