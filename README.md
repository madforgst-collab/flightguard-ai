# ✈️ FlightGuard AI

> **AI predicts the latest safe departure time — so you never miss your flight or train.**

FlightGuard AI is not a reminder app. A reminder says _"you have a flight at 6pm."_
FlightGuard AI says _"leave now — traffic just spiked, you'll reach the gate at 17:35,
boarding closes 18:10, risk: HIGH."_

It is a **travel decision engine**: it continuously recomputes the single number that
actually matters — *the latest moment you can leave and still make it* — from live
traffic, weather, security queues, boarding deadlines, and delays.

---

## Why this wins a hackathon

| Judging criterion | How FlightGuard AI answers it |
| --- | --- |
| Real user pain point | People miss flights because of traffic/queues/weather, **not** because they forgot. |
| AI is necessary | The departure time is a *prediction* that must be recomputed as conditions change. |
| Fully working demo | Runs offline with realistic simulated signals; zero API keys required. |
| Excellent UX | Apple-HIG glassmorphism dark UI, giant live countdown, clear risk states. |
| Commercial potential | B2C SaaS + B2B (airlines, corporates, travel insurers). |

---

## Quick start

```bash
# 1. Install (Node ≥ 18)
npm install

# 2. Run the demo (no keys needed — uses realistic mock signals)
npm run dev

# 3. (optional) verify the prediction engine math
npm run test:engine
```

Open http://localhost:5173. The app seeds a demo flight and begins **continuous
monitoring** — watch the traffic factor and risk level drift every few seconds.

### Use real APIs (optional)
```bash
cp .env.example .env.local   # fill keys to enable live traffic / weather / flights / GPT
```

---

## What's inside

- **Core prediction engine** (`src/engine/predictDeparture.ts`) — pure, tested function.
- **Continuous monitoring** — recomputes every 5s as live conditions change.
- **Risk states** — 🟢 Safe · 🟡 Leave Soon · 🟠 Leave Now · 🔴 At Risk.
- **Desktop / web notifications** — *"Leave now"* instead of *"You have a flight."*
- **One-click navigation** — Google Maps, Apple Maps, Gaode, Uber, Taxi.
- **AI Travel Assistant** — *"Flight UA 288 to SFO tomorrow afternoon"* → trip created automatically.
- **Smart packing** — generated from destination + trip type.
- **Smart Sleep Detection** — late sleepers get a larger safety buffer.

## Project layout

```
src/
  engine/      prediction core (the "AI")
  services/    maps · weather · flights · conditions · packing · ai · notifications
  store/       Zustand state + monitoring loop
  components/  ui · layout · dashboard · assistant · addtrip · notifications
  lib/         time + live-clock helpers
docs/          architecture · API · AI workflow · prompt engineering · roadmap
server/        Express backend (API proxy + persistence + GPT)
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full design.

---

## Tech stack

Electron · React · TypeScript · TailwindCSS · Zustand · Framer Motion ·
Node/Express · OpenAI · Google Maps / Distance Matrix · OpenWeather · Flight Status API.
