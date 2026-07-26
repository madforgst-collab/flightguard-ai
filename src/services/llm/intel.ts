// J5 — unstructured intel parsing (SKILL.md §6). The ONE duty where the
// LLM is irreplaceable — and the one whose accuracy is unproven, so its
// output NEVER reaches the engine directly:
//
//   LLM raw JSON → validateIntel() (this file, deterministic)
//     → human confirmation UI (requiresConfirmation is FORCED true)
//       → rule layer (trustedDelay: min(0.6 × announced, 45), >4 h ignored)
//         → engine
//
// Hard constraints enforced HERE, not trusted from the model:
//   - sourceQuote must be a verbatim substring of the source text;
//     a claim that cannot cite its source is discarded wholesale.
//   - shiftMinutes must appear in the source text; otherwise null
//     (the model may not derive or estimate — invariant 5).
//   - requiresConfirmation is always true, whatever the model said.

export type IntelType = 'delay_announcement' | 'security_surge' | 'weather' | 'closure';
export type IntelSegment = 'drive' | 'security' | 'checkin' | 'walk' | 'deadline';
export type IntelConfidence = 'low' | 'mid' | 'high';

export interface IntelSuggestion {
  type: IntelType;
  targetSegment: IntelSegment;
  shiftMinutes: number | null;
  confidence: IntelConfidence;
  sourceQuote: string;
  requiresConfirmation: true;
}

const TYPES = new Set<IntelType>(['delay_announcement', 'security_surge', 'weather', 'closure']);
const SEGMENTS = new Set<IntelSegment>(['drive', 'security', 'checkin', 'walk', 'deadline']);
const CONFIDENCES = new Set<IntelConfidence>(['low', 'mid', 'high']);

/**
 * Validate a raw J5 suggestion against the source text it claims to
 * summarize. Returns null when the suggestion is unusable (discard —
 * never "repair" into something plausible).
 */
export function validateIntel(raw: unknown, sourceText: string): IntelSuggestion | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;

  if (typeof r.type !== 'string' || !TYPES.has(r.type as IntelType)) return null;
  if (typeof r.targetSegment !== 'string' || !SEGMENTS.has(r.targetSegment as IntelSegment)) return null;
  const confidence: IntelConfidence =
    typeof r.confidence === 'string' && CONFIDENCES.has(r.confidence as IntelConfidence)
      ? (r.confidence as IntelConfidence)
      : 'low';

  // No verbatim citation → the whole suggestion is discarded.
  if (typeof r.sourceQuote !== 'string' || r.sourceQuote.trim().length === 0) return null;
  if (!sourceText.includes(r.sourceQuote)) return null;

  // shiftMinutes must literally appear in the source text — else null.
  let shiftMinutes: number | null = null;
  if (typeof r.shiftMinutes === 'number' && Number.isFinite(r.shiftMinutes)) {
    const sourceNums = new Set((sourceText.match(/\d+/g) ?? []).map((d) => String(Number(d))));
    if (sourceNums.has(String(r.shiftMinutes))) shiftMinutes = r.shiftMinutes;
  }

  return {
    type: r.type as IntelType,
    targetSegment: r.targetSegment as IntelSegment,
    shiftMinutes,
    confidence,
    sourceQuote: r.sourceQuote,
    requiresConfirmation: true, // forced — the model has no say here
  };
}
