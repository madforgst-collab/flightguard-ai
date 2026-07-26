# Roadmap

## MVP Scope (hackathon, ~build now)

**In (delivered in this repo):**
- [x] Core prediction engine (`predict`) — pure + tested
- [x] Continuous monitoring loop (5s recompute)
- [x] Risk states (safe / soon / now / miss) + UI
- [x] Live dashboard: giant countdown, travel, traffic, weather, boarding, ETA
- [x] Desktop/web notification: *"Leave now"* not *"you have a flight"*
- [x] One-click navigation (Google / Apple / Gaode / Uber / Taxi)
- [x] Add trip (manual + NL assistant)
- [x] Smart packing list
- [x] Smart Sleep Detection (late-sleeper buffer)
- [x] Polished Apple-HIG glassmorphism dark UI

**Out of MVP (mocked):** real traffic/weather/flight APIs (stubs ready), persistence,
auth.

## Demo script (judges, 3 min)
1. Open app → seeded flight, SAFE, giant "leave by 17:23".
2. Point at live traffic factor drifting every few seconds.
3. Force a delay / traffic spike → risk flips to 🟠 "Leave now", notification fires.
4. Ask the assistant: *"Flight UA 288 to SFO tomorrow afternoon"* → trip appears, no setup.
5. Show packing list + one-click Uber.

## Post-hackathon roadmap

### Phase 1 — Productionize (2–4 weeks)
- Real Google Distance Matrix + OpenWeather + Flight Status wiring.
- Postgres + Redis; `predict()` runs server-side per region (edge worker).
- Web Push (FCM/APNs) so alerts fire with app closed.
- Google Calendar import → auto-create trips from booking emails.

### Phase 2 — Intelligence (1–2 months)
- GPT fine-tune for NL intake; richer delay-impact explanations.
- Multi-leg trip chaining (flight → train → shuttle).
- Personalized buffers from historical on-time behaviour.
- Group trips ("leave now" for the whole family).

### Phase 3 — Commercial (3–6 months)
- B2B: airline "Will you make it?" widget; corporate travel-risk dashboard.
- Insurance: price "missed connection" products on our risk signal.
- Premium tier: unlimited trips, family sharing, API access.
- Mobile (React Native / Electron auto-update) for true background alerts.

## Success metrics
- **Retention:** % of users who keep ≥1 active trip after 7 days.
- **Saves:** # of "leave now" alerts that preceded an on-time arrival.
- **Magic moment:** time from first open to first auto-created trip via assistant.
