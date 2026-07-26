# AI Workflow (runtime)

How a single trip is computed and kept alive, end to end.

## A. Trip creation

```
user text ─► heuristic parser (offline)  ┐
                                          ├─► TripInput
user form  ─► AddTripModal               ┘
                                          │
                                          ▼
                              fetchConditions(input)
                                ├─ maps.getRoute()        → distance, base travel
                                ├─ weather.getWeather()    → condition + penalty
                                ├─ flights.getStatus()     → delayMinutes
                                └─ deadlines (flight/train) → boarding/check-in
                                          │
                                          ▼
                              predict(input, conditions)
                                          │
                                          ▼
                              Trip { prediction, packing }
```

## B. Continuous monitoring loop

```
setInterval(tick, 5000)            // App.tsx
   │
   ▼
for each trip:
   conditions = fetchConditions(trip.input)   // fresh signals (+ drift)
   prediction = predict(trip.input, conditions)
   │
   ├─ update store.trips  → UI re-renders, countdown live
   │
   └─ if risk escalated to now/miss AND notifications on:
          notifyLeaveNow(prediction)         // desktop + in-app Toaster
```

## C. Risk state machine

```
        minutesUntilDepart = latestSafeDeparture − now
   ┌────────────────────────────────────────────────────────┐
   │  > 30   │ 11..30  │ 1..10   │ ≤ 0                        │
   │  SAFE   │ SOON    │ NOW     │ MISS                       │
   │  🟢     │ 🟡      │ 🟠      │ 🔴                         │
   └────────────────────────────────────────────────────────┘
        notify only on  NOW/MISS  transition (no spam)
```

## D. Why it feels "alive"

- **Traffic drift:** `trafficFactor` is sampled from an hour-of-day congestion
  curve plus a ±0.175 random walk that changes every 90s → the number visibly moves.
- **Weather penalty:** rain/snow/storm add fixed minutes; heavy rain alone pushes
  many trips from SAFE → SOON.
- **Delay detection:** when the (mock) status reports a delay, `adjustedDeparture`
  slides and the whole window re-anchors automatically — the headline updates to
  *"Delayed 20m — AI re-anchored your window."*

## E. Smart features

| Feature | Mechanism |
| --- | --- |
| Smart Sleep Detection | `lateSleeper` → larger `userBufferMinutes` (20 vs 10). |
| Weather Prediction | `weatherPenalty()` adds minutes; UI surfaces "leave earlier". |
| Flight Delay Detection | `delayMinutes` shifts departure; risk recomputed. |
| Intelligent Packing | `generatePacking()` rules by destination + kind + international. |
| AI Assistant | `parseTripFromText()` (or GPT) → auto-creates the trip. |
