// Aggregates every live signal into a single LiveConditions object that
// the prediction engine consumes. This is the integration seam: each helper
// is swappable for a real API. The mock adds a slow "drift" so the dashboard
// updates continuously — proving the AI recalculates in real time.

import type { LiveConditions, TripInput, WeatherCondition } from '@/types';
import { getRoute } from './maps';
import { getWeather } from './weather';
import { getStatus } from './flights';
import { defaultDeadlines, weatherPenalty } from '@/engine/predictDeparture';
import { airportTier, findAirport, T1_AIRPORTS } from './airports';

/**
 * Demo scenario overrides. When active, the mock's 90-second drift is
 * FROZEN — the world only changes when the presenter injects a change.
 * This is what makes the demo deterministic and rehearsable.
 */
export interface DemoScenario {
  incidentExtraMinutes: number; // "accident on the highway: +22 min"
  securityDeltaMinutes: number;
  forcedDelayMinutes: number | null; // official flight delay
  forcedWeather: WeatherCondition | null;
}

export const EMPTY_SCENARIO: DemoScenario = {
  incidentExtraMinutes: 0,
  securityDeltaMinutes: 0,
  forcedDelayMinutes: null,
  forcedWeather: null,
};

/** Demo mode pins the clock to this hour (evening rush — visually alive). */
const DEMO_HOUR = 17;

// Hour-of-day congestion curve (0.85 free flow → 1.8 gridlock).
const CONGESTION = [
  0.85, 0.8, 0.8, 0.8, 0.85, 0.95, // 0–5
  1.15, 1.4, 1.65, 1.5, 1.25, 1.1, // 6–11
  1.15, 1.2, 1.1, 1.05, 1.15, 1.35, // 12–17
  1.7, 1.8, 1.55, 1.3, 1.1, 0.95, // 18–23
];

function drift(now: Date): number {
  // Changes roughly every 90s → visible live updates during the demo.
  const bucket = Math.floor(now.getTime() / 90000);
  const r = Math.sin(bucket * 12.9898) * 43758.5453;
  return (r - Math.floor(r) - 0.5) * 0.35; // ±0.175
}

function securityBase(hour: number, kind: 'flight' | 'train'): number {
  const peak = hour >= 6 && hour <= 9 ? 18 : hour >= 16 && hour <= 20 ? 22 : 8;
  return kind === 'flight' ? peak + 12 : peak;
}

export async function fetchConditions(
  input: TripInput,
  now = new Date(),
  scenario: DemoScenario | null = null
): Promise<LiveConditions> {
  const [route, weather, status] = await Promise.all([
    getRoute(input.origin.label, input.venue.label, input.transportMode),
    getWeather(input.venue.label, now),
    getStatus(input),
  ]);

  const frozen = scenario !== null; // demo mode: no autonomous drift
  const d = frozen ? 0 : drift(now);
  // Demo clock pin: the hour is frozen too, so congestion/security don't
  // jump at hour boundaries mid-presentation (D1).
  const hour = frozen ? DEMO_HOUR : now.getHours();
  // Free flow is a lower bound BY DEFINITION — the factor never dips
  // below 1 (D3: "faster than free flow" is a contradiction).
  const trafficFactor = Math.max(1, +(CONGESTION[hour] + d).toFixed(2));
  const deadlines = defaultDeadlines(input.kind, input.identifier?.startsWith('IN') ?? false);

  // Airport confidence tier — T1 hand-tuned medians override the
  // hour-of-day heuristic; unknown airports land on tier 3 (wide σ).
  const airport = input.kind === 'flight' ? findAirport(input.venue.label) : null;
  const venueTier = input.kind === 'flight' ? airportTier(airport) : 2;
  const t1 = airport?.iata ? T1_AIRPORTS[airport.iata] : undefined;
  const baseSecurity = t1 ? t1.securityMedianMinutes : securityBase(hour, input.kind);
  const securityWaitMinutes = Math.max(
    3,
    Math.round(baseSecurity + d * 12 + (scenario?.securityDeltaMinutes ?? 0))
  );
  const walkingMinutes = t1
    ? t1.walkingMinutes
    : input.kind === 'flight'
      ? 12
      : 6;
  // Demo mode: weather is whatever was injected, else FIXED clear —
  // the live minute-bucket weather mock must never leak into a frozen
  // demo (it produces ±12–30 min jumps that punch through hysteresis).
  const weatherCondition = frozen ? (scenario?.forcedWeather ?? 'clear') : weather.condition;
  const weatherExtraMinutes = frozen
    ? weatherPenalty(scenario?.forcedWeather ?? 'clear')
    : weather.extraMinutes;
  const delayMinutes = frozen
    ? (scenario?.forcedDelayMinutes ?? 0)
    : status.delayMinutes;

  return {
    distanceMeters: route.distanceMeters,
    baseTravelMinutes: route.baseTravelMinutes,
    trafficFactor,
    weather: weatherCondition,
    weatherExtraMinutes,
    incidentExtraMinutes: scenario?.incidentExtraMinutes ?? 0,
    venueTier,
    // Progressive certainty: each unresolved ANCHOR slot widens σ by 15%.
    // (Airport/transport gaps already widen via venueTier / mode default.)
    priorWidening:
      1 +
      0.15 *
        (input.draftMissing?.filter((k) => ['date', 'departureTime', 'flightNo'].includes(k)).length ?? 0),
    securityWaitMinutes,
    walkingMinutes,
    checkInMinutesBefore: deadlines.checkInMinutesBefore,
    boardingMinutesBefore: deadlines.boardingMinutesBefore,
    delayMinutes,
    userBufferMinutes: 10, // AI sleep-aware buffer (see smartSleepBuffer)
  };
}

/**
 * Smart Sleep Detection — if the user typically sleeps late, recommend an
 * earlier buffer. In production this reads a sleep-history signal; here it
 * accepts an optional "lateSleeper" flag.
 */
export function smartSleepBuffer(lateSleeper: boolean): number {
  return lateSleeper ? 20 : 10;
}
