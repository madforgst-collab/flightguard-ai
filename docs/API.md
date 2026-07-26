# API Reference

Base URL: `VITE_API_BASE_URL` (default `http://localhost:8787`). All bodies JSON.
Auth: `Authorization: Bearer <jwt>`.

## `GET /health`
```json
{ "ok": true, "ts": "2026-07-24T..." }
```

## `POST /trips`
Create a trip from structured input **or** natural language.
```jsonc
// structured
{ "kind": "flight", "identifier": "UA 288",
  "departure_iso": "2026-07-25T15:00:00-07:00",
  "venue": "SFO", "transport_mode": "drive" }
// OR assistant
{ "text": "Flight UA 288 to SFO tomorrow afternoon" }
```
**200** → `{ "tripId": "…", "prediction": { … } }`

## `GET /trips/:id`
Returns trip + latest prediction.

## `GET /trips/:id/predict`
Force a recompute. Returns a `Prediction` object (see schema below).

## `POST /trips/:id/tick`
Push a new signal. Body: `{ "signal": "traffic", "value": 1.6 }` etc. Recomputes.

## `GET /trips/:id/packing`
Returns the generated packing list.

## `POST /assistant`
```json
{ "text": "my flight to Tokyo is tomorrow morning" }
```
**200** → `{ "reply": "…", "trip": { … } | null, "missing": ["identifier"] }`

## `POST /notify`
Trigger a push notification (server → FCM/APNs).
```json
{ "tripId": "…", "headline": "Leave now", "eta": "17:35" }
```

---

## `Prediction` schema (shared client/server)

```jsonc
{
  "computedAt": "ISO",
  "now": "ISO",
  "adjustedDeparture": "ISO",
  "latestArrival": "ISO",
  "travelMinutes": 47,
  "latestSafeDeparture": "ISO",     // ★ the number
  "minutesUntilDepart": 11,
  "minutesUntilDepartureEvent": 95,
  "estimatedArrival": "ISO",
  "boardingTime": "ISO",
  "onTimeToBoard": true,
  "risk": "safe|soon|now|miss",
  "headline": "Leave within 12 min",
  "detail": "…",
  "reasons": ["Heavy traffic: +40%…", "…"]
  // + echoed live conditions
}
```

## External integrations (server-side, keys hidden)

| Need | Provider |
| --- | --- |
| Distance / travel time | Google Distance Matrix |
| Geocoding / autocomplete | Google Places |
| Weather + penalty | OpenWeather |
| Delay detection | AviationStack / Amadeus / rail API |
| Assistant NL→trip | OpenAI (function calling) |
| Push | FCM / APNs / Web Push |
| Calendar auto-import | Google Calendar |
