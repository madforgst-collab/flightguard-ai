# FlightGuard AI — Backend

Thin Express API that the frontend can use in production. The demo app runs fully
**client-side** (realistic mock signals), so this server is optional — it exists to
show the production integration seams: hide paid API keys, run GPT, persist trips.

## Run

```bash
cd server
npm i
cp ../.env.example .env        # set OPENAI_API_KEY etc. (optional)
npm start                      # http://localhost:8787
```

Vite proxies `/api` → `localhost:8787` (see `vite.config.ts`).

## Routes

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Liveness |
| POST | `/trips` | Create trip (structured) |
| GET | `/trips/:id` | Trip + latest prediction |
| GET | `/trips/:id/predict` | Force recompute |
| GET | `/trips/:id/packing` | Packing list |
| POST | `/assistant` | NL → trip (GPT) |

## Plugging real APIs

Each `fetchConditions()` helper in `conditions.js` is a seam:
- `distance` → Google Distance Matrix
- `weather` → OpenWeather
- `delayMinutes` → AviationStack / Amadeus / rail API
- `/assistant` → OpenAI function calling (`extract_trip`)

The `predict()` formula lives in `engine.js` and matches `src/engine/predictDeparture.ts`
exactly — the backend is the verified oracle; the client mirrors it for instant UX.
