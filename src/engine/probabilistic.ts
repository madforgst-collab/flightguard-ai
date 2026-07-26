// ─────────────────────────────────────────────────────────────
// FlightGuard AI — Probabilistic Decision Engine
//
// The deterministic engine answers "how long does the trip take?"
// This module answers the real question: "when should I leave, given
// that every segment is UNCERTAIN and missing the flight costs far
// more than waiting at the gate?"
//
// Model:
//   T = Σ segment durations, each ~ LogNormal fitted from a median
//       (BEST_GUESS) and a pessimistic quantile (PESSIMISTIC).
//   Monte Carlo convolution (n = 10 000, seeded → deterministic).
//   Optimal head-start x* minimizes
//       C(x) = c_wait · E[(x − T)⁺] + c_miss · P(T > x)
//   whose first-order condition is  f(x)/F(x) = c_wait/c_miss.
//   We minimize the sampled cost directly — no distributional
//   assumptions needed beyond the fitted segments.
//
// The only user input is the cost RATIO c_miss/c_wait ("importance"),
// not a confidence percentage nobody can answer.
// ─────────────────────────────────────────────────────────────

import type { LiveConditions, TransportMode } from '../types';

export const MC_SAMPLES = 10_000;
const Z90 = 1.2816; // 90th-percentile z-score

/** Security-tail width per airport confidence tier (see LiveConditions.venueTier). */
export const TIER_SECURITY_P90: Record<1 | 2 | 3, number> = { 1: 1.7, 2: 1.9, 3: 2.4 };

// ── Seeded PRNG (mulberry32) + Box-Muller normal ───────────
// Seeded so consecutive recalculations don't jitter from MC noise —
// the recommendation only moves when the CONDITIONS move.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalPair(rand: () => number): [number, number] {
  const u = Math.max(rand(), 1e-12);
  const v = rand();
  const r = Math.sqrt(-2 * Math.log(u));
  return [r * Math.cos(2 * Math.PI * v), r * Math.sin(2 * Math.PI * v)];
}

// ── Segment model ──────────────────────────────────────────
export interface Segment {
  key: 'ride_wait' | 'travel' | 'checkin' | 'security' | 'walk';
  label: string;
  median: number; // minutes — maps to API BEST_GUESS
  p90: number; // minutes — maps to API PESSIMISTIC
}

/** LogNormal(μ, σ) from median and p90:  μ = ln m,  σ = ln(p90/m)/z90 */
function lognormalParams(median: number, p90: number): { mu: number; sigma: number } {
  const m = Math.max(median, 0.1);
  const p = Math.max(p90, m * 1.01);
  return { mu: Math.log(m), sigma: Math.log(p / m) / Z90 };
}

/** Analytic variance of LogNormal — used for "where is the uncertainty". */
function lognormalVariance(mu: number, sigma: number): number {
  const s2 = sigma * sigma;
  return (Math.exp(s2) - 1) * Math.exp(2 * mu + s2);
}

/**
 * Build uncertain segments from live conditions.
 * The medians reuse the deterministic estimates; the p90s encode the
 * structural fact that SECURITY and RIDE-HAIL WAIT carry the fat tails,
 * not the drive itself.
 */
export function buildSegments(c: LiveConditions, mode: TransportMode): Segment[] {
  const widen = Math.max(1, c.priorWidening ?? 1);
  const travelMedian =
    c.baseTravelMinutes * c.trafficFactor + c.weatherExtraMinutes + c.incidentExtraMinutes;
  // Travel tail widens with congestion and weather, but stays moderate.
  const travelP90 =
    (travelMedian * (1.25 + 0.15 * Math.max(0, c.trafficFactor - 1.2)) +
      0.5 * c.weatherExtraMinutes) *
    widen;

  const segments: Segment[] = [];
  if (mode === 'taxi' || mode === 'ride_share') {
    segments.push({ key: 'ride_wait', label: 'ride_wait', median: 4, p90: 12 });
  }
  segments.push({ key: 'travel', label: 'travel', median: travelMedian, p90: travelP90 });
  // Security queue: the fat-tailed segment. The p90 multiplier widens
  // with the airport confidence tier — hand-tuned airports get a tight
  // tail, unknown airports a conservative one. Never "unsupported".
  const secMult = TIER_SECURITY_P90[c.venueTier] ?? TIER_SECURITY_P90[3];
  segments.push({
    key: 'security',
    label: 'security',
    median: c.securityWaitMinutes,
    p90: (c.securityWaitMinutes * secMult + 5) * widen,
  });
  segments.push({ key: 'walk', label: 'walk', median: c.walkingMinutes, p90: c.walkingMinutes * 1.3 + 2 });
  return segments;
}

// ── Importance slider → cost ratio ─────────────────────────
/**
 * importance ∈ [0,1] → r = c_miss/c_wait on a log scale, 60 … 1000.
 * 0 ≈ "domestic hop, rebooking is cheap"     (r = 60  → P ≈ 0.7)
 * 1 ≈ "international connection, can't miss" (r = 1000 → P ≈ 0.99)
 * The floor matters: a naive r of ~5 is "rational" but yields P ≈ 1% —
 * no human treats missing a flight as merely five minutes of waiting.
 */
export function costRatio(importance: number): number {
  const s = Math.min(1, Math.max(0, importance));
  return 60 * Math.pow(1000 / 60, s);
}

// ── Monte Carlo → cost-ratio-independent curves ────────────
//
// C(x)/c_wait = A(x) + r·B(x) where
//   A(x) = E[(x−T)⁺]   (expected wait)   — independent of r
//   B(x) = P(T > x)    (miss probability) — independent of r
//
// So the expensive MC runs ONCE per conditions change; a slider drag
// is a linear recombination over ~400 grid points. Smooth, no
// resampling jitter — the valley never jumps under the user's finger.

export interface CostCurves {
  maxX: number; // grid is x = 0 … maxX minutes of head-start
  A: Float64Array; // E[(x−T)⁺] per grid point
  B: Float64Array; // P(T > x) per grid point
  density: Float64Array; // per-minute histogram of T, normalized to max = 1
  p50: number;
  p90: number;
  varianceShares: { key: Segment['key']; label: string; share: number }[];
  dominantLabel: string;
}

export interface ProbabilisticResult {
  headStartMinutes: number; // x* — leave this many minutes before the hard deadline
  probMakeIt: number; // F(x*) — P(arrive before deadline) leaving at LSDT
  costRatio: number;
  cost: Float64Array; // C(x)/c_wait over the grid — the demo curve
  plateau: { from: number; to: number }; // head-start band where C ≤ C* + ε
  p50: number; // median total time
  p90: number;
  varianceShares: { key: Segment['key']; label: string; share: number }[];
  dominantLabel: string; // segment contributing most variance
}

/** Plateau tolerance: within ε waiting-minutes of the optimum counts as optimal. */
export const PLATEAU_EPSILON = 2;

/** Run the Monte Carlo once and precompute A/B (+ density for the viz). */
export function simulateCurves(segments: Segment[], seed = 1337): CostCurves {
  const rand = mulberry32(seed);
  const params = segments.map((s) => lognormalParams(s.median, s.p90));

  const totals = new Float64Array(MC_SAMPLES);
  for (let i = 0; i < MC_SAMPLES; i += 2) {
    for (let k = 0; k < params.length; k++) {
      const [z1, z2] = normalPair(rand);
      const { mu, sigma } = params[k];
      totals[i] += Math.exp(mu + sigma * z1);
      if (i + 1 < MC_SAMPLES) totals[i + 1] += Math.exp(mu + sigma * z2);
    }
  }
  const sorted = Array.from(totals).sort((a, b) => a - b);
  const n = sorted.length;
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + sorted[i];

  const maxX = Math.ceil(sorted[n - 1]) + 30;
  const A = new Float64Array(maxX + 1);
  const B = new Float64Array(maxX + 1);
  const density = new Float64Array(maxX + 1);
  let lo = 0; // count of samples ≤ x (nondecreasing along the grid)
  for (let x = 0; x <= maxX; x++) {
    while (lo < n && sorted[lo] <= x) lo++;
    A[x] = (lo * x - prefix[lo]) / n;
    B[x] = (n - lo) / n;
  }
  for (let i = 0; i < n; i++) {
    const bin = Math.min(maxX, Math.round(totals[i]));
    density[bin] += 1;
  }
  const peak = Math.max(...density) || 1;
  for (let x = 0; x <= maxX; x++) density[x] /= peak;

  const vars = params.map((p) => lognormalVariance(p.mu, p.sigma));
  const totalVar = vars.reduce((a, b) => a + b, 0) || 1;
  const varianceShares = segments
    .map((s, i) => ({ key: s.key, label: s.label, share: vars[i] / totalVar }))
    .sort((a, b) => b.share - a.share);

  return {
    maxX,
    A,
    B,
    density,
    p50: sorted[Math.floor(n * 0.5)],
    p90: sorted[Math.floor(n * 0.9)],
    varianceShares,
    dominantLabel: varianceShares[0]?.label ?? 'travel',
  };
}

/** O(grid) recombination — cheap enough to run on every slider frame. */
export function solveFromCurves(curves: CostCurves, importance: number): ProbabilisticResult {
  const r = costRatio(importance);
  const { maxX, A, B } = curves;
  const cost = new Float64Array(maxX + 1);
  let bestX = 0;
  let bestCost = Infinity;
  for (let x = 0; x <= maxX; x++) {
    cost[x] = A[x] + r * B[x];
    if (cost[x] < bestCost) {
      bestCost = cost[x];
      bestX = x;
    }
  }
  // Plateau: contiguous band around x* with C ≤ C* + ε. Report an honest
  // interval, not false single-minute precision.
  let from = bestX;
  let to = bestX;
  while (from > 0 && cost[from - 1] <= bestCost + PLATEAU_EPSILON) from--;
  while (to < maxX && cost[to + 1] <= bestCost + PLATEAU_EPSILON) to++;

  return {
    headStartMinutes: bestX,
    probMakeIt: 1 - B[bestX],
    costRatio: r,
    cost,
    plateau: { from, to },
    p50: curves.p50,
    p90: curves.p90,
    varianceShares: curves.varianceShares,
    dominantLabel: curves.dominantLabel,
  };
}

/** Convenience wrapper: one-shot solve (MC + recombination). */
export function solveDeparture(
  segments: Segment[],
  importance: number,
  seed = 1337
): ProbabilisticResult {
  return solveFromCurves(simulateCurves(segments, seed), importance);
}
