# FlightGuard AI — Architecture

This document is the full system design: architecture, folder structure, data
model, API, component tree, user flow, state, AI workflow, prompt engineering,
and scalability.

---

## 1. Project Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Electron shell (or browser)                                 │
│  ┌───────────────────────────────────────────────────────┐ │
│  │  React + TS + Tailwind  (Presentation + Orchestration)  │ │
│  │   • Dashboard, Countdown, Risk, Assistant, Packing      │ │
│  │   • Zustand store = single source of truth              │ │
│  │   • Monitoring loop (setInterval → tick())              │ │
│  └───────────────┬───────────────────────────┬─────────────┘ │
│                  │  /api (optional)           │  direct (demo) │
│                  ▼                            ▼               │
│        ┌──────────────────┐        ┌──────────────────────┐  │
│        │  Express backend  │        │  Client-side services │  │
│        │  • hides API keys │        │  • mock signal sim    │  │
│        │  • GPT assistant  │        │  • prediction engine  │  │
│        │  • persistence    │        │  (pure, portable)     │  │
│        └────────┬──────────┘        └──────────────────────┘  │
└─────────────────┼──────────────────────────────────────────┘
                  │
       ┌──────────┼───────────┬──────────────┬──────────────┐
       ▼          ▼           ▼              ▼              ▼
   Google       OpenWeather  Flight Status   OpenAI        Postgres /
   Maps / Dist  API          API             GPT           SQLite
   Matrix
```

**Key design decisions**

1. **The prediction engine is a pure function** (`predict(input, conditions, now)`).
   Same input → same output. This makes it testable, portable (runs in browser,
   Electron, or backend), and trivially cacheable.
2. **Signals are pluggable.** Each signal (traffic, weather, delay, security) has a
   service boundary. The demo satisfies the contract with a simulator; production
   swaps in real APIs with no UI changes.
3. **Backend is thin.** It proxies paid APIs (hides keys), runs the GPT assistant,
   and persists trips. The hard real-time logic stays client-side for instant UX.
4. **Optimistic, local-first.** The app works fully offline; the backend is an enhancer.

---

## 2. Folder Structure

```
flightguard-ai/
├── index.html
├── package.json                 # frontend deps + scripts
├── vite.config.ts
├── tsconfig.json / tsconfig.node.json
├── tailwind.config.js / postcss.config.js
├── .env.example
├── public/favicon.svg
├── src/
│   ├── main.tsx                 # React root
│   ├── App.tsx                  # layout + monitoring loop
│   ├── index.css                # Tailwind + glassmorphism
│   ├── vite-env.d.ts
│   ├── types.ts                 # domain model
│   ├── lib/
│   │   ├── time.ts              # clock / duration formatting
│   │   └── useNow.ts            # live re-render hook
│   ├── engine/
│   │   ├── predictDeparture.ts  # ★ the AI decision engine
│   │   └── predictDeparture.test.ts
│   ├── services/
│   │   ├── maps.ts              # distance / travel time
│   │   ├── weather.ts           # condition + penalty
│   │   ├── flights.ts           # delay detection
│   │   ├── conditions.ts        # aggregates signals + drift
│   │   ├── packing.ts           # rule-based packing list
│   │   ├── ai.ts                # NL → trip (heuristic + GPT schema)
│   │   └── notifications.ts     # desktop / web push
│   ├── store/
│   │   └── useTripStore.ts      # Zustand + tick()
│   └── components/
│       ├── ui/                  # GlassCard, RiskBadge, MetricCard, CountdownTimer
│       ├── layout/              # Sidebar, TopBar
│       ├── dashboard/           # Dashboard, TripList, TripCard, Weather/Traffic, Nav, Packing
│       ├── assistant/           # AssistantChat
│       ├── addtrip/             # AddTripModal
│       └── notifications/       # Toaster
├── docs/                        # this set of docs
└── server/                      # Express backend (see §4)
```

---

## 3. Database Schema

Two storage tiers:

- **Local (MVP):** `localStorage` / in-memory Zustand — enough for the demo.
- **Cloud (production):** Postgres (primary) + Redis (live signal cache).

```sql
-- Users (auth via Google / Apple)
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT UNIQUE,
  late_sleeper  BOOLEAN DEFAULT FALSE,   -- feeds Smart Sleep buffer
  tz            TEXT,
  created_at    TIMESTAMPTZ DEFAULT now()
);

-- A watched trip (flight or train)
CREATE TABLE trips (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID REFERENCES users(id),
  kind            TEXT NOT NULL CHECK (kind IN ('flight','train')),
  identifier      TEXT,                         -- UA 288 / G1234
  origin_json     JSONB NOT NULL,               -- {label, lat, lng}
  venue_json      JSONB NOT NULL,
  transport_mode  TEXT NOT NULL,
  departure_at    TIMESTAMPTZ NOT NULL,
  created_at      TIMESTAMPTZ DEFAULT now()
);

-- Live conditions snapshot + computed recommendation (time-series)
CREATE TABLE predictions (
  id            BIGSERIAL PRIMARY KEY,
  trip_id       UUID REFERENCES trips(id),
  computed_at   TIMESTAMPTZ DEFAULT now(),
  conditions    JSONB NOT NULL,               -- traffic, weather, security, delay
  latest_safe_departure TIMESTAMPTZ NOT NULL,
  risk          TEXT NOT NULL,
  headline      TEXT
);
CREATE INDEX ON predictions (trip_id, computed_at DESC);

-- Generated packing checklist
CREATE TABLE packing_items (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id    UUID REFERENCES trips(id),
  label      TEXT,
  category   TEXT,
  essential  BOOLEAN,
  checked    BOOLEAN DEFAULT FALSE
);

-- Assistant conversation
CREATE TABLE chat_messages (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID REFERENCES users(id),
  role       TEXT,
  text       TEXT,
  trip_id    UUID REFERENCES trips(id),
  created_at TIMESTAMPTZ DEFAULT now()
);
```

Redis usage: `pred:<tripId>` caches the last `LiveConditions` (TTL 60s) so the
monitoring loop rarely hits paid APIs.

---

## 4. API Design

Base: `/api`. Auth: `Authorization: Bearer <token>` (JWT).

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Liveness |
| `POST` | `/trips` | Create a trip (NL or structured) |
| `GET` | `/trips/:id` | Trip + latest prediction |
| `GET` | `/trips/:id/predict` | Force recompute (returns `Prediction`) |
| `POST` | `/trips/:id/tick` | Ingest new signal (traffic/weather/delay) |
| `GET` | `/trips/:id/packing` | Packing list |
| `POST` | `/assistant` | NL → trip + reply (GPT function-calling) |
| `POST` | `/notify` | Send push (web-push / FCM) |

**Example — `GET /trips/:id/predict`**

```json
{
  "latestSafeDeparture": "2026-07-24T17:23:00Z",
  "risk": "now",
  "headline": "Leave now",
  "travelMinutes": 47,
  "estimatedArrival": "2026-07-24T17:35:00Z",
  "boardingTime": "2026-07-24T18:10:00Z",
  "onTimeToBoard": true,
  "reasons": ["Heavy traffic: +40% travel time.", "Long security queue: ~35m wait."]
}
```

The contract is implemented client-side today (so the demo needs no server) and
mirrored by `server/` for production.

---

## 5. Component Tree

```
<App>
 ├─ <Sidebar/>
 ├─ <TopBar/>                      (Add trip · Late sleeper · Alerts)
 ├─ <TripList>                     (selectable list)
 │   └─ <TripCard/> × N            (risk badge, live "leave by")
 ├─ <Dashboard trip>               (selected trip)
 │   ├─ <GlassCard> HERO           (big countdown to latest safe departure)
 │   │   ├─ <RiskBadge/>
 │   │   ├─ <CountdownTimer/>
 │   │   └─ reasons chips
 │   ├─ Metrics grid
 │   │   ├─ <CountdownTimer> Departure
 │   │   ├─ <MetricCard> Boarding
 │   │   ├─ <MetricCard> Travel
 │   │   └─ <MetricCard> ETA
 │   ├─ <WeatherWidget/> + <TrafficWidget/>
 │   ├─ <NavigationButtons/>
 │   └─ <PackingList/>
 ├─ <AssistantChat/>               (NL → trip creation)
 ├─ <AddTripModal/>                (manual entry)
 └─ <Toaster/>                     (urgent in-app alert)
```

---

## 6. User Flow

```
            ┌────────────┐
            │  Onboard    │  (Google/Apple login, set sleep pattern)
            └─────┬──────┘
                  │
        ┌─────────┴──────────┐
   type to assistant      manual Add Trip
        └─────────┬──────────┘
                  ▼
        ┌────────────────────┐
        │  Create Trip        │  → fetch conditions, run predict()
        └─────────┬──────────┘
                  ▼
        ┌────────────────────┐
        │  Dashboard active   │  show latest safe departure + risk
        └─────────┬──────────┘
                  │  every 5s (monitoring loop)
                  ▼
        ┌────────────────────┐
        │  Recompute          │  traffic/weather/delay changed?
        └──┬─────────┬───────┘
           │ yes     │ no
           ▼         ▼
   risk escalates?   stay
           │
           ▼
   ┌──────────────┐   ┌──────────────┐
   │ Notification │   │ Update UI     │
   │ "Leave now"  │   │ live          │
   └──────────────┘   └──────────────┘
           │
           ▼
   user taps navigation → arrives on time
```

---

## 7. State Management

**Zustand** single store (`useTripStore`):

- `trips: Trip[]` — each holds `input`, `conditions`, `prediction`, `packing`.
- `selectedId`, `chat`, `lateSleeper`, `ready`.
- Actions: `init`, `addTrip`, `removeTrip`, `selectTrip`, `toggleNotifications`,
  `togglePacking`, `toggleLateSleeper`, `tick`, `sendChat`, `enableNotifications`.

**Data flow**

1. `tick()` fetches fresh `LiveConditions` for every trip, runs `predict()`, and
   updates `trips`. Notifications fire **only on escalation** to urgent risk.
2. Components are pure views of `trips`; live countdowns come from `useNow()`.
3. No prop-drilling — every component subscribes to the slice it needs.

Why Zustand over Redux/Context: minimal boilerplate, great perf for high-frequency
updates, trivial to also persist to `localStorage` via `persist` middleware.

---

## 8. AI Workflow

The "AI" is a **recommender over live signals**, not a chat gimmick.

```
Signal layer            Decision layer              Action layer
─────────────           ──────────────              ─────────────
trafficFactor    ─┐
weather penalty  ─┤
security wait    ─┼──►  predict()  ──► latestSafeDeparture
delayMinutes     ─┤           │               │
boarding/checkin ─┘           ▼               ▼
                       risk level        notification + UI
                       (safe/soon/        ("Leave now")
                        now/miss)
```

**Algorithm (plain language)**

1. `adjustedDeparture = departure + delayMinutes`
2. `deadlineBefore = min(boarding, checkIn)`; `latestArrival = adjustedDeparture − deadlineBefore − buffer`
3. `travelMinutes = baseTravel * trafficFactor + weatherExtra`
4. `latestSafeDeparture = latestArrival − (security + walking) − travelMinutes`
5. `minutesUntilDepart = latestSafeDeparture − now` → map to risk:
   - `≤ 0` → **miss** (black/red) · `≤ 10` → **now** (red) ·
     `≤ 30` → **soon** (yellow) · `> 30` → **safe** (green)

Because every signal is re-fetched each tick, the recommendation **moves** as the
world changes — exactly the behaviour that separates this from a fixed reminder.

**GPT is used for** natural-language intake (the assistant) and, optionally, for
packing-list generation and delay-impact explanations. The deterministic engine
stays the source of truth so the product never "hallucinates" a departure time.

---

## 9. Prompt Engineering

See [`docs/PROMPT_ENGINEERING.md`](PROMPT_ENGINEERING.md) — system prompt, function
schema, few-shot examples, and guardrails.

---

## 10. Future Scalability

- **Multi-leg trips:** chain predictions (flight → train → hotel shuttle).
- **Collaborative:** share a trip with family; one "leave now" for the group.
- **Calendar sync:** read Google Calendar to auto-create trips from confirmations.
- **Push everywhere:** APNs / FCM so the alert fires even if the app is closed.
- **Model upgrade:** swap heuristic parser → fine-tuned model; keep `predict()` as
  the verified oracle.
- **B2B:** airlines embed "will you make it?"; corporates get travel-risk dashboards;
  insurers price "missed connection" products on our risk signal.
- **Edge:** run `predict()` in a Cloudflare Worker per region for <10ms latency.

---

_See [`docs/ROADMAP.md`](ROADMAP.md) for the build plan and milestones._
