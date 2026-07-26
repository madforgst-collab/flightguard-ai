// Faithful JS port of src/engine/predictDeparture.ts for the backend.
// Kept in sync by contract (identical formula + output shape).

const MIN = 60 * 1000;

export const RISK_THRESHOLDS = { now: 10, soon: 30 };

export function weatherPenalty(c) {
  return {
    clear: 0, clouds: 0, fog: 8, rain: 12, heavy_rain: 30, snow: 35, storm: 50,
  }[c] ?? 0;
}

export function defaultDeadlines(kind, international = false) {
  if (kind === 'train') return { boardingMinutesBefore: 5, checkInMinutesBefore: 5 };
  return international
    ? { boardingMinutesBefore: 40, checkInMinutesBefore: 60 }
    : { boardingMinutesBefore: 30, checkInMinutesBefore: 45 };
}

const add = (iso, m) => new Date(new Date(iso).getTime() + m * MIN).toISOString();
const sub = (iso, m) => add(iso, -m);
const diff = (a, b) => (new Date(a).getTime() - new Date(b).getTime()) / MIN;

function classify(minutes) {
  if (minutes <= 0) return 'miss';
  if (minutes <= RISK_THRESHOLDS.now) return 'now';
  if (minutes <= RISK_THRESHOLDS.soon) return 'soon';
  return 'safe';
}

export function predict(input, c, now = new Date().toISOString()) {
  const adjustedDeparture = add(input.departureTime, c.delayMinutes);
  const deadlineBefore = Math.min(c.boardingMinutesBefore, c.checkInMinutesBefore);
  const latestArrival = sub(sub(adjustedDeparture, deadlineBefore), c.userBufferMinutes);

  const travelMinutes = c.baseTravelMinutes * c.trafficFactor + c.weatherExtraMinutes;
  const onSite = c.securityWaitMinutes + c.walkingMinutes;
  const latestSafeDeparture = sub(sub(latestArrival, onSite), travelMinutes);

  const minutesUntilDepart = diff(latestSafeDeparture, now);
  const minutesUntilDepartureEvent = diff(adjustedDeparture, now);
  const risk = classify(minutesUntilDepart);

  const estimatedArrival = add(add(add(now, travelMinutes), c.securityWaitMinutes), c.walkingMinutes);
  const boardingTime = sub(adjustedDeparture, c.boardingMinutesBefore);
  const onTimeToBoard = new Date(estimatedArrival).getTime() <= new Date(boardingTime).getTime();

  const reasons = [];
  if (c.delayMinutes > 0) reasons.push(`Delayed ${c.delayMinutes}m — re-anchored.`);
  if (c.trafficFactor >= 1.2) reasons.push(`Traffic +${Math.round((c.trafficFactor - 1) * 100)}%.`);
  if (c.weatherExtraMinutes > 0) reasons.push(`Weather +${c.weatherExtraMinutes}m.`);
  if (c.securityWaitMinutes >= 30) reasons.push(`Security ~${c.securityWaitMinutes}m.`);

  return {
    ...c,
    computedAt: new Date().toISOString(),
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
    headline: risk === 'now' ? 'Leave now' : risk === 'miss' ? 'Safe window passed' : risk === 'soon' ? `Leave within ${Math.max(1, Math.round(minutesUntilDepart))} min` : 'You’re on track',
    detail: `Leave by ${new Date(latestSafeDeparture).toLocaleTimeString()}.`,
    reasons,
  };
}
