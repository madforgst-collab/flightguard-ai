// ─────────────────────────────────────────────────────────────
// FlightGuard AI — Core Prediction Engine
//
// This is the heart of the product. Given live conditions it computes
// the single most important number for a traveler:
//
//        the LATEST SAFE DEPARTURE TIME
//
// …and a risk level that tells them whether to relax, leave soon,
// leave now, or that they are likely to miss the trip.
//
// The engine is a pure function: same inputs → same output. That makes
// it trivially testable and lets the UI recalculate continuously as
// traffic / weather / delays change.
// ─────────────────────────────────────────────────────────────

import type {
  LiveConditions,
  Prediction,
  ReasonKey,
  RiskLevel,
  TripInput,
  WeatherCondition,
} from '../types';
import type { TParams } from '../i18n/translate';
import {
  addMinutes,
  diffMinutes,
  fmtClock,
  fmtDuration,
  nowIso,
  subMinutes,
} from '../lib/time';
import { buildSegments, solveFromCurves, simulateCurves, type CostCurves } from './probabilistic';

/** Risk thresholds in minutes before latest safe departure. */
export const RISK_THRESHOLDS = {
  now: 10, // <= 10 min → leave immediately (red)
  soon: 30, // <= 30 min → leave soon (yellow)
  // > 30 min → safe (green); <= 0 → miss (black)
} as const;

export const RISK_META: Record<RiskLevel, { color: string; ring: string }> = {
  safe: { color: '#22c55e', ring: 'glow-safe' },
  soon: { color: '#facc15', ring: 'glow-soon' },
  now: { color: '#f97316', ring: 'glow-now' },
  miss: { color: '#ef4444', ring: 'glow-miss' },
};

// ── Delay-announcement trust policy ────────────────────────
// Airline delay announcements systematically drift (a "+40 min" often
// becomes +20 or +90). We therefore never take an announcement at face
// value when SHRINKING the user's safety margin:
//   trusted = min(TRUST_FACTOR × announced, TRUST_CAP_MIN)
// and announcements made more than TRUST_HORIZON_MIN before departure
// are ignored entirely (too far out to be reliable). Tunable.
export const DELAY_TRUST = {
  factor: 0.6,
  capMin: 45,
  horizonMin: 240, // ignore announcements > 4 h before departure
} as const;

/** How much of an announced delay the engine actually banks on. */
export function trustedDelay(announcedMin: number, minutesToDeparture: number): number {
  if (announcedMin <= 0) return 0;
  if (minutesToDeparture > DELAY_TRUST.horizonMin) return 0;
  return Math.min(DELAY_TRUST.factor * announcedMin, DELAY_TRUST.capMin);
}

export function classifyRisk(minutesUntilDepart: number): RiskLevel {
  if (minutesUntilDepart <= 0) return 'miss';
  if (minutesUntilDepart <= RISK_THRESHOLDS.now) return 'now';
  if (minutesUntilDepart <= RISK_THRESHOLDS.soon) return 'soon';
  return 'safe';
}

// ── Probability-driven risk (D2) ───────────────────────────
// The label must agree with the on-screen probability: "safe" next to
// "78% chance to make boarding" is a contradiction. Tunable thresholds:
export const PROB_RISK_THRESHOLDS = { safe: 0.95, soon: 0.85 } as const;

export function probRisk(probMakeIt?: number): RiskLevel {
  if (probMakeIt === undefined) return 'safe'; // deterministic mode: no prob signal
  if (probMakeIt >= PROB_RISK_THRESHOLDS.safe) return 'safe';
  if (probMakeIt >= PROB_RISK_THRESHOLDS.soon) return 'soon';
  return 'now';
}

const RISK_SEVERITY: Record<RiskLevel, number> = { safe: 0, soon: 1, now: 2, miss: 3 };

/** Final risk = the worse of time-margin risk and probability risk.
 *  Pure probability would never escalate as the clock runs out (P at the
 *  recommended time is constant); pure time ignores a thin P. Max keeps
 *  both the LEAVE-NOW demo moment and label/probability consistency. */
export function combineRisk(a: RiskLevel, b: RiskLevel): RiskLevel {
  return RISK_SEVERITY[a] >= RISK_SEVERITY[b] ? a : b;
}

/** Headline as an i18n key + params (locale-agnostic). */
export function headlineFor(risk: RiskLevel, minutes: number): { key: string; params?: TParams } {
  switch (risk) {
    case 'safe':
      return minutes > 90 ? { key: 'headline.onTrack' } : { key: 'headline.safeRelax' };
    case 'soon':
      return { key: 'headline.leaveWithin', params: { min: Math.max(1, Math.round(minutes)) } };
    case 'now':
      return { key: 'headline.leaveNow' };
    case 'miss':
      return { key: 'headline.windowPassed' };
    default:
      return { key: 'headline.onTrack' };
  }
}

/** Build localized reason chips as i18n keys + params. */
function buildReasons(c: LiveConditions, travelMinutes: number): ReasonKey[] {
  const out: ReasonKey[] = [];
  if (c.delayMinutes > 0) {
    out.push({ key: 'reason.delayed', params: { dur: fmtDuration(c.delayMinutes) } });
  }
  if (c.incidentExtraMinutes > 0) {
    out.push({ key: 'reason.incident', params: { dur: fmtDuration(c.incidentExtraMinutes) } });
  }
  if (c.trafficFactor >= 1.5) {
    out.push({ key: 'reason.heavyTraffic', params: { pct: Math.round((c.trafficFactor - 1) * 100) } });
  } else if (c.trafficFactor >= 1.2) {
    out.push({
      key: 'reason.moderateTraffic',
      params: { dur: fmtDuration((c.trafficFactor - 1) * c.baseTravelMinutes) },
    });
  }
  if (c.weatherExtraMinutes > 0) {
    out.push({ key: 'reason.weather', params: { dur: fmtDuration(c.weatherExtraMinutes) } });
  }
  if (c.securityWaitMinutes >= 30) {
    out.push({ key: 'reason.security', params: { dur: fmtDuration(c.securityWaitMinutes) } });
  }
  if (c.userBufferMinutes > 0) {
    out.push({ key: 'reason.buffer', params: { dur: fmtDuration(c.userBufferMinutes) } });
  }
  out.push({
    key: 'reason.travel',
    params: {
      travel: fmtDuration(travelMinutes),
      onsite: fmtDuration(c.securityWaitMinutes + c.walkingMinutes),
    },
  });
  return out;
}

/**
 * The decision engine.
 *
 * @param input      user trip (departure time, venue, transport)
 * @param conditions live signals (traffic, weather, security, delays…)
 * @param now        reference "now" (defaults to real clock; injectable for tests)
 */
export function predict(
  input: TripInput,
  conditions: LiveConditions,
  now: string = nowIso(),
  opts?: { importance?: number; curves?: CostCurves }
): Prediction {
  // Delay announcements are discounted (see DELAY_TRUST) — we shift the
  // anchor by what we TRUST, not by what the airline announced.
  const bankedDelay = trustedDelay(
    conditions.delayMinutes,
    diffMinutes(input.departureTime, now)
  );
  const adjustedDeparture = addMinutes(input.departureTime, bankedDelay);

  // The binding on-site deadline is the EARLIER of boarding-close and
  // check-in/platform-close, minus the AI safety buffer.
  const deadlineBefore = Math.min(
    conditions.boardingMinutesBefore,
    conditions.checkInMinutesBefore
  );
  const latestArrival = subMinutes(
    subMinutes(adjustedDeparture, deadlineBefore),
    conditions.userBufferMinutes
  );

  // Travel time scales with traffic, weather and incident penalties.
  const travelMinutes =
    conditions.baseTravelMinutes * conditions.trafficFactor +
    conditions.weatherExtraMinutes +
    conditions.incidentExtraMinutes;

  // Deterministic fallback: leave early enough to clear security + walk
  // to gate, then travel. Probabilistic mode replaces this with the
  // cost-optimal head-start from the Monte Carlo engine.
  const onSiteMinutes = conditions.securityWaitMinutes + conditions.walkingMinutes;
  let latestSafeDeparture = subMinutes(subMinutes(latestArrival, onSiteMinutes), travelMinutes);
  let probMakeIt: number | undefined;
  let dominantUncertainty: string | undefined;
  let usedCostRatio: number | undefined;
  if (opts?.importance !== undefined) {
    // MC runs once per conditions change; a cached curve makes the
    // slider a pure O(grid) recombination — no resampling jitter.
    const curves =
      opts.curves ?? simulateCurves(buildSegments(conditions, input.transportMode));
    const solved = solveFromCurves(curves, opts.importance);
    latestSafeDeparture = subMinutes(latestArrival, solved.headStartMinutes);
    probMakeIt = solved.probMakeIt;
    dominantUncertainty = solved.dominantLabel;
    usedCostRatio = solved.costRatio;
  }

  const minutesUntilDepart = diffMinutes(latestSafeDeparture, now);
  const minutesUntilDepartureEvent = diffMinutes(adjustedDeparture, now);
  const risk = combineRisk(classifyRisk(minutesUntilDepart), probRisk(probMakeIt));

  // ETA anchor (D4b): arrival if leaving at the RECOMMENDED time — not
  // "if leaving this second", which is meaningless 66 hours out (and was
  // read as a timezone bug: 00:48 + travel + security + walk = 01:38).
  // Once the recommended moment has passed, the anchor becomes now.
  const etaAnchor =
    new Date(now).getTime() > new Date(latestSafeDeparture).getTime() ? now : latestSafeDeparture;
  const estimatedArrival = addMinutes(
    addMinutes(addMinutes(etaAnchor, travelMinutes), conditions.securityWaitMinutes),
    conditions.walkingMinutes
  );
  const boardingTime = subMinutes(adjustedDeparture, conditions.boardingMinutesBefore);
  const onTimeToBoard = new Date(estimatedArrival).getTime() <= new Date(boardingTime).getTime();

  const detail = buildDetail(risk, minutesUntilDepart, latestSafeDeparture, estimatedArrival, boardingTime, onTimeToBoard);
  const headline = headlineFor(risk, minutesUntilDepart);

  return {
    ...conditions,
    computedAt: nowIso(),
    now,
    adjustedDeparture,
    latestArrival,
    travelMinutes,
    latestSafeDeparture,
    minutesUntilDepart,
    minutesUntilDepartureEvent,
    estimatedArrival,
    boardingTime,
    onTimeToBoard,
    risk,
    headlineKey: headline.key,
    headlineParams: headline.params,
    detailKey: detail.key,
    detailParams: detail.params,
    reasonKeys: buildReasons(conditions, travelMinutes),
    probMakeIt,
    dominantUncertainty,
    costRatio: usedCostRatio,
  };
}

function buildDetail(
  risk: RiskLevel,
  _minutes: number,
  leaveBy: string,
  eta: string,
  board: string,
  onTime: boolean
): { key: string; params: TParams } {
  const leave = fmtClock(leaveBy);
  const ev = fmtClock(eta);
  const bd = fmtClock(board);
  if (risk === 'miss') {
    return onTime
      ? { key: 'detail.missOnTime', params: { leave, board: bd } }
      : { key: 'detail.missLate', params: { eta: ev, board: bd } };
  }
  if (risk === 'now') {
    return { key: 'detail.now', params: { leave, eta: ev, board: bd } };
  }
  if (risk === 'soon') {
    return { key: 'detail.soon', params: { leave, eta: ev, board: bd } };
  }
  if (risk === 'safe') {
    return { key: 'detail.safe', params: { leave, board: bd } };
  }
  return { key: 'detail.soon', params: { leave } };
}

// ── Weather → travel penalty ───────────────────────────────
export function weatherPenalty(condition: WeatherCondition): number {
  switch (condition) {
    case 'clear':
    case 'clouds':
      return 0;
    case 'fog':
      return 8;
    case 'rain':
      return 12;
    case 'heavy_rain':
      return 30;
    case 'snow':
      return 35;
    case 'storm':
      return 50;
  }
}

// ── Defaults per trip kind ─────────────────────────────────
export function defaultDeadlines(kind: 'flight' | 'train', international = false) {
  if (kind === 'train') {
    return { boardingMinutesBefore: 5, checkInMinutesBefore: 5 };
  }
  return international
    ? { boardingMinutesBefore: 40, checkInMinutesBefore: 60 }
    : { boardingMinutesBefore: 30, checkInMinutesBefore: 45 };
}
