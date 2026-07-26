// ─────────────────────────────────────────────────────────────
// FlightGuard AI — Trust Engineering ("the guard")
//
// Raw recalculation flip-flops with traffic noise:
//   10:02 "15 min left" → 10:04 "LEAVE NOW" → 10:06 "12 min left"
// One reversal and the user never trusts the product again.
//
// Three constraints, all CONDITIONAL on the departure anchor D:
//
// 1. CONDITIONAL RATCHET — while D is unchanged and we're inside the
//    decision window, the displayed LSDT may only move EARLIER.
//    If D itself moves (official delay), we re-anchor: the deadline
//    genuinely changed, holding the old recommendation would be wrong
//    in the other direction.
//
// 2. HYSTERESIS — outside the window, or for earlier-moves inside it,
//    the display only changes when the new estimate deviates more than
//    DELTA minutes. Sub-δ noise is absorbed silently. The ratchet is
//    window-scoped on purpose: an unlimited ratchet gets monotonically
//    eaten by noise over a long planning horizon.
//
// 3. ALERT BUDGET — at most MAX_ALERTS proactive interruptions per
//    trip. Risk state never downgrades within one anchor ("LEAVE NOW"
//    stays LEAVE NOW until the deadline itself moves).
// ─────────────────────────────────────────────────────────────

import type { Prediction, RiskLevel } from '../types';
import { classifyRisk, combineRisk, headlineFor, probRisk } from './predictDeparture';
import { diffMinutes, fmtClock } from '../lib/time';
import type { TParams } from '../i18n/translate';

export const HYSTERESIS_MINUTES = 8;
export const DECISION_WINDOW_MINUTES = 180; // ratchet active within 3h of the recommendation
export const MAX_ALERTS = 3;

const SEVERITY: Record<RiskLevel, number> = { safe: 0, soon: 1, now: 2, miss: 3 };

export interface GuardState {
  anchor: string; // adjustedDeparture ISO the recommendation is conditioned on
  displayedLSDT: string; // what the user actually sees
  riskFloor: RiskLevel; // never downgrade below this within one anchor
  alertsUsed: number;
}

export type GuardAlert = 'urgent' | 'good_news' | null;

export interface GuardResult {
  state: GuardState;
  displayedLSDT: string;
  risk: RiskLevel;
  alert: GuardAlert; // non-null → we are allowed to interrupt the user
  reanchored: boolean;
}

export function initGuard(p: Prediction): GuardState {
  return {
    anchor: p.adjustedDeparture,
    displayedLSDT: p.latestSafeDeparture,
    riskFloor: 'safe',
    alertsUsed: 0,
  };
}

/**
 * Reconcile a fresh raw prediction with what the user currently sees.
 * Pure function — trivially testable.
 */
export function applyGuard(prev: GuardState | null, raw: Prediction, nowIso: string): GuardResult {
  if (!prev) {
    const state = initGuard(raw);
    const risk = combineRisk(
      classifyRisk(diffMinutes(state.displayedLSDT, nowIso)),
      probRisk(raw.probMakeIt)
    );
    state.riskFloor = risk;
    return { state, displayedLSDT: state.displayedLSDT, risk, alert: null, reanchored: false };
  }

  let displayed = prev.displayedLSDT;
  let reanchored = false;
  let alert: GuardAlert = null;
  let anchor = prev.anchor;
  let riskFloor = prev.riskFloor;
  let alertsUsed = prev.alertsUsed;

  const anchorMoved = Math.abs(diffMinutes(raw.adjustedDeparture, prev.anchor)) >= 1;

  if (anchorMoved) {
    // The deadline itself changed (official delay / schedule change):
    // re-anchor and allow the recommendation to move in EITHER direction.
    const gained = diffMinutes(raw.latestSafeDeparture, prev.displayedLSDT);
    anchor = raw.adjustedDeparture;
    displayed = raw.latestSafeDeparture;
    riskFloor = 'safe'; // deadline moved — old urgency no longer applies
    reanchored = true;
    if (gained >= HYSTERESIS_MINUTES && alertsUsed < MAX_ALERTS) {
      alert = 'good_news'; // "delay confirmed — you gained 40 minutes"
      alertsUsed++;
    }
  } else {
    const deviation = diffMinutes(raw.latestSafeDeparture, prev.displayedLSDT); // + = later
    const minutesToDisplayed = diffMinutes(prev.displayedLSDT, nowIso);
    const inWindow = minutesToDisplayed <= DECISION_WINDOW_MINUTES;

    if (inWindow) {
      // Ratchet: only earlier, and only when meaningfully earlier.
      if (deviation <= -HYSTERESIS_MINUTES) displayed = raw.latestSafeDeparture;
    } else {
      // Planning horizon: soft update in both directions, hysteresis-gated.
      if (Math.abs(deviation) >= HYSTERESIS_MINUTES) displayed = raw.latestSafeDeparture;
    }
  }

  // Risk from the DISPLAYED recommendation (time margin AND probability
  // — see D2), floored within one anchor.
  const computed = combineRisk(
    classifyRisk(diffMinutes(displayed, nowIso)),
    probRisk(raw.probMakeIt)
  );
  const risk = SEVERITY[computed] >= SEVERITY[riskFloor] ? computed : riskFloor;
  if (SEVERITY[risk] > SEVERITY[riskFloor]) riskFloor = risk;

  // Urgent alert: escalation into now/miss, budget-gated.
  const escalated =
    (risk === 'now' || risk === 'miss') && SEVERITY[risk] > SEVERITY[prev.riskFloor] && !reanchored;
  if (escalated && alertsUsed < MAX_ALERTS) {
    alert = 'urgent';
    alertsUsed++;
  }

  return {
    state: { anchor, displayedLSDT: displayed, riskFloor, alertsUsed },
    displayedLSDT: displayed,
    risk,
    alert,
    reanchored,
  };
}

/**
 * Overlay the guarded (displayed) recommendation onto a raw prediction
 * so the whole UI renders one consistent story.
 */
export function applyDisplay(raw: Prediction, g: GuardResult, nowIso: string): Prediction {
  const minutesUntilDepart = diffMinutes(g.displayedLSDT, nowIso);
  const headline = headlineFor(g.risk, minutesUntilDepart);
  const sameAsRaw = g.risk === raw.risk && g.displayedLSDT === raw.latestSafeDeparture;
  const detail: { key: string; params?: TParams } = sameAsRaw
    ? { key: raw.detailKey, params: raw.detailParams }
    : { key: 'detail.heldSteady', params: { time: fmtClock(g.displayedLSDT) } };
  return {
    ...raw,
    latestSafeDeparture: g.displayedLSDT,
    minutesUntilDepart,
    risk: g.risk,
    headlineKey: headline.key,
    headlineParams: headline.params,
    detailKey: detail.key,
    detailParams: detail.params,
  };
}
