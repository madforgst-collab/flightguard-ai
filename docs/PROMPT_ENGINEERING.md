# Prompt Engineering — AI Travel Assistant

The assistant turns free text (*"my flight to Tokyo is tomorrow morning"*) into a
structured `TripInput`. We use **GPT function-calling** so the model returns
verifiable JSON, and the deterministic engine remains the source of truth for the
departure time.

---

## System prompt

```
You are FlightGuard AI, a precise travel decision engine.

Rules:
- Extract the trip from the user's message. Never invent a flight number, time, or place.
- If a required field is missing, set it to null and ask for it in `reply`.
- Always call the `extract_trip` function. Do NOT answer in prose instead of calling it.
- Keep `reply` to 1–2 friendly sentences. No markdown.
- Transport mode defaults to "drive" unless the user says train/transit/taxi/uber/walk.
- Times are interpreted in the user's local timezone.
```

## Function schema

```json
{
  "name": "extract_trip",
  "description": "Extract a travel plan from natural language.",
  "parameters": {
    "type": "object",
    "properties": {
      "kind": { "type": "string", "enum": ["flight", "train"] },
      "identifier": { "type": "string", "nullable": true },
      "departure_iso": { "type": "string", "nullable": true },
      "venue": { "type": "string" },
      "transport_mode": { "type": "string", "enum": ["drive","taxi","transit","walk","ride_share"] },
      "reply": { "type": "string" },
      "missing": { "type": "array", "items": { "type": "string" } }
    },
    "required": ["kind", "venue", "transport_mode", "reply"]
  }
}
```

(Implemented in `src/services/ai.ts` as `ASSISTANT_SYSTEM_PROMPT` + `EXTRACT_TRIP_FUNCTION`.)

---

## Few-shot examples

**User:** "Flight UA 288 to SFO tomorrow afternoon"
**→**
```json
{
  "kind": "flight",
  "identifier": "UA 288",
  "departure_iso": "2026-07-25T15:00:00-07:00",
  "venue": "SFO",
  "transport_mode": "drive",
  "reply": "On it — I'll watch UA 288 to SFO and tell you exactly when to leave.",
  "missing": []
}
```

**User:** "I have a train to Beijing tonight"
**→**
```json
{
  "kind": "train",
  "identifier": null,
  "departure_iso": "2026-07-24T19:00:00+08:00",
  "venue": "Beijing",
  "transport_mode": "transit",
  "reply": "Got the train to Beijing tonight — what's the train number so I can track delays?",
  "missing": ["identifier"]
}
```

---

## Guardrails

1. **Never fabricate times.** If ambiguous, ask; the engine only trusts concrete inputs.
2. **Deterministic oracle.** GPT only *creates* the trip; `predict()` computes the
   departure time. This prevents hallucinated "leave by" values.
3. **Constrain output** via the schema + `temperature: 0` for extraction calls.
4. **Fallback.** If the API is unavailable, the client-side heuristic parser
   (`parseTripFromText`) handles the common phrasings so the demo never breaks.
5. **PII.** Trip data stays on-device unless the user enables cloud sync.
