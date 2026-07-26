import { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Download } from 'lucide-react';
import { downloadPosterSvg } from '@/services/posterExport';
import type { Trip } from '@/types';
import { GlassCard } from '@/components/ui/GlassCard';
import { SectionTitle } from '@/components/ui/MetricCard';
import { PLATEAU_EPSILON, solveFromCurves } from '@/engine/probabilistic';
import { diffMinutes, fmtClock } from '@/lib/time';
import { useNow } from '@/lib/useNow';
import { useT } from '@/i18n/useT';

// ── Layout ─────────────────────────────────────────────────
const W = 560;
const H = 216;
const ML = 46;
const MR = 14;
const MT = 16;
const MB = 28;
const PW = W - ML - MR; // plot width
const PH = H - MT - MB; // plot height
const SAMPLES = 121; // fixed count → path string structure stable → animatable

const DH = 84; // density strip height
const DPH = DH - 26;

const BRAND = '#7aa2ff';
const ORANGE = '#f97316';
const INK_MUTED = '#7c8aa5';
const GRID = 'rgba(255,255,255,0.06)';

/** Linear interpolation into the integer-indexed cost grid. */
function sampleAt(arr: Float64Array, x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = arr[Math.min(i, arr.length - 1)];
  const b = arr[Math.min(i + 1, arr.length - 1)];
  return a + (b - a) * f;
}

/**
 * The money chart: expected loss C(t) over departure time.
 * The valley is ASYMMETRIC — shallow on the early side (waiting is cheap),
 * steep on the late side (missing is not). That asymmetry IS the pitch.
 * Slider drags recombine cached A/B curves in O(grid); the Monte Carlo
 * never re-runs on interaction, so the valley never jitters.
 */
export function CostCurveCard({ trip }: { trip: Trip }) {
  const now = useNow(5000);
  const nowIso = now.toISOString();
  const { t } = useT();
  const [hover, setHover] = useState<{ px: number; t: string; cost: number; pMiss: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const model = useMemo(() => {
    if (!trip.curves) return null;
    const solved = solveFromCurves(trip.curves, trip.importance);
    const { cost, plateau, headStartMinutes } = solved;
    const anchor = trip.prediction.latestArrival; // clock time at head-start 0

    // Window around the valley (head-start coords; larger x = earlier clock).
    const lo = Math.max(0, plateau.from - 45);
    const hi = Math.min(trip.curves.maxX, plateau.to + 45);
    const yCap = cost[headStartMinutes] + 40; // walls exit the top — honest, not clipped flat

    const px = (x: number) => ML + ((hi - x) / (hi - lo)) * PW; // early left → late right
    const py = (c: number) => MT + PH - (Math.min(c, yCap) / yCap) * PH;

    let d = '';
    for (let s = 0; s < SAMPLES; s++) {
      const x = hi - (s / (SAMPLES - 1)) * (hi - lo);
      d += `${s === 0 ? 'M' : 'L'}${px(x).toFixed(1)},${py(sampleAt(cost, x)).toFixed(1)}`;
    }

    // Clock-time ticks every 30 min inside the window.
    const ticks: { px: number; label: string }[] = [];
    const early = Date.parse(anchor) - hi * 60000;
    const first = Math.ceil(early / (30 * 60000)) * 30 * 60000;
    for (let ts = first; ts <= Date.parse(anchor) - lo * 60000; ts += 30 * 60000) {
      const x = (Date.parse(anchor) - ts) / 60000;
      ticks.push({ px: px(x), label: fmtClock(new Date(ts).toISOString()) });
    }

    const nowX = diffMinutes(anchor, nowIso); // head-start of "now"
    return { solved, anchor, lo, hi, yCap, px, py, d, ticks, cost, nowX };
  }, [trip.curves, trip.importance, trip.prediction.latestArrival, nowIso]);

  const density = useMemo(() => {
    if (!trip.curves) return null;
    const { density: dens, p50, p90, maxX } = trip.curves;
    const lo = Math.max(0, Math.floor(p50) - 70);
    const hi = Math.min(maxX, Math.floor(p50) + 100);
    const px = (m: number) => ML + ((m - lo) / (hi - lo)) * PW;
    let d = `M${ML},${DPH + 12}`;
    for (let s = 0; s < SAMPLES; s++) {
      const m = lo + (s / (SAMPLES - 1)) * (hi - lo);
      d += `L${px(m).toFixed(1)},${(12 + DPH - sampleAt(dens, m) * DPH).toFixed(1)}`;
    }
    d += `L${ML + PW},${DPH + 12}Z`;
    return { d, px, p50, p90, lo, hi };
  }, [trip.curves]);

  if (!model || !density) return null;
  const { solved, anchor, px, py, d, ticks, cost, nowX, lo, hi } = model;

  const onMove = (e: React.MouseEvent) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = ((e.clientX - rect.left) / rect.width) * W;
    if (sx < ML || sx > ML + PW) return setHover(null);
    const x = hi - ((sx - ML) / PW) * (hi - lo);
    setHover({
      px: sx,
      t: new Date(Date.parse(anchor) - x * 60000).toISOString(),
      cost: sampleAt(cost, x),
      pMiss: sampleAt(trip.curves!.B, x),
    });
  };

  const optPx = px(solved.headStartMinutes);
  const comfortPx = px(solved.plateau.to); // plateau LEFT end = comfortable departure
  const lsdtPx = px(solved.plateau.from); // plateau RIGHT end = latest safe departure
  const inWindowNow = nowX >= lo && nowX <= hi;

  return (
    <GlassCard>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <SectionTitle>{t('curve.title')}</SectionTitle>
        <div className="flex items-baseline gap-3">
          <span className="text-[11px] text-slate-500">{t('curve.subtitle')}</span>
          <button
            onClick={() => downloadPosterSvg(trip)}
            className="text-[11px] font-semibold text-brand-400 hover:underline"
            title={t('curve.exportPoster')}
          >
            <Download size={11} className="mr-1 inline" />
            {t('curve.exportPoster')}
          </button>
        </div>
      </div>

      <div className="relative mt-3">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="w-full"
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
          role="img"
          aria-label={t('curve.ariaMain')}
        >
          {/* grid */}
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1={ML} x2={ML + PW} y1={MT + PH * f} y2={MT + PH * f} stroke={GRID} />
          ))}
          <line x1={ML} x2={ML + PW} y1={MT + PH} y2={MT + PH} stroke="rgba(255,255,255,0.12)" />

          {/* plateau band: C ≤ C* + ε — an honest interval, not fake precision */}
          <motion.rect
            animate={{ x: px(solved.plateau.to), width: lsdtPx - px(solved.plateau.to) }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            y={MT}
            height={PH}
            fill="rgba(122,162,255,0.09)"
          />

          {/* the curve */}
          <motion.path
            animate={{ d }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            fill="none"
            stroke={BRAND}
            strokeWidth={2}
          />

          {/* miss-risk zone: right of the latest-safe boundary */}
          <motion.rect
            animate={{ x: lsdtPx, width: Math.max(0, ML + PW - lsdtPx) }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            y={MT}
            height={PH}
            fill="rgba(239,68,68,0.07)"
          />
          <text x={ML + PW - 6} y={MT + PH - 8} textAnchor="end" fontSize={11} fontWeight={700} fill="#ef4444">
            {t('curve.riskZone')}
          </text>

          {/* plateau ends: comfortable (left) · latest safe (right, accent) */}
          <motion.g animate={{ x: comfortPx }} transition={{ duration: 0.6, ease: 'easeOut' }}>
            <line x1={0} x2={0} y1={MT} y2={MT + PH} stroke={BRAND} strokeWidth={1.5} />
            <text x={-6} y={MT + 12} textAnchor="end" fontSize={11} fontWeight={600} fill="#e2e8f0">
              {t('curve.comfortable')} {fmtClock(new Date(Date.parse(anchor) - solved.plateau.to * 60000).toISOString())}
            </text>
          </motion.g>
          <motion.g animate={{ x: optPx }} transition={{ duration: 0.6, ease: 'easeOut' }}>
            <circle cx={0} cy={py(cost[solved.headStartMinutes])} r={4.5} fill={BRAND} stroke="#0b1020" strokeWidth={2} />
          </motion.g>
          <motion.g animate={{ x: lsdtPx }} transition={{ duration: 0.6, ease: 'easeOut' }}>
            <line x1={0} x2={0} y1={MT} y2={MT + PH} stroke={ORANGE} strokeWidth={1.5} strokeDasharray="4 4" />
            <text x={-6} y={MT + 26} textAnchor="end" fontSize={11} fontWeight={700} fill={ORANGE}>
              {t('curve.latestSafe')} {fmtClock(new Date(Date.parse(anchor) - solved.plateau.from * 60000).toISOString())}
            </text>
          </motion.g>

          {/* "now" cursor */}
          {inWindowNow && (
            <g>
              <line x1={px(nowX)} x2={px(nowX)} y1={MT} y2={MT + PH} stroke="rgba(255,255,255,0.5)" strokeWidth={1} strokeDasharray="2 3" />
              <text x={px(nowX)} y={MT + PH + 20} textAnchor="middle" fontSize={10} fill="#cbd5e1">
                {t('curve.now')}
              </text>
            </g>
          )}

          {/* axes */}
          {ticks.map((t) => (
            <text key={t.label} x={t.px} y={MT + PH + 20} textAnchor="middle" fontSize={10} fill={INK_MUTED} style={{ fontVariantNumeric: 'tabular-nums' }}>
              {t.label}
            </text>
          ))}
          <text x={ML - 8} y={MT + 6} textAnchor="end" fontSize={10} fill={INK_MUTED}>
            {t('curve.loss')}
          </text>
          <text x={ML - 8} y={MT + PH} textAnchor="end" fontSize={10} fill={INK_MUTED}>
            {t('curve.zero')}
          </text>

          {/* hover crosshair */}
          {hover && (
            <line x1={hover.px} x2={hover.px} y1={MT} y2={MT + PH} stroke="rgba(255,255,255,0.25)" strokeWidth={1} />
          )}
        </svg>

        {hover && (
          <div
            className="pointer-events-none absolute top-1 z-10 rounded-lg border border-white/10 bg-ink-800/95 px-2.5 py-1.5 text-[11px] text-slate-200 shadow-card"
            style={{ left: `${Math.min(92, Math.max(8, (hover.px / W) * 100))}%`, transform: 'translateX(-50%)' }}
          >
            <div className="font-semibold text-white">{t('curve.leaveAt', { time: fmtClock(hover.t) })}</div>
            <div>{t('curve.expectedLoss', { cost: hover.cost.toFixed(0) })}</div>
            <div>{t('curve.pMiss', { p: (hover.pMiss * 100).toFixed(1) })}</div>
          </div>
        )}
      </div>

      <p className="mt-1 text-xs leading-relaxed text-slate-400">
        {t('curve.asymmetric', { n: PLATEAU_EPSILON })}
      </p>

      {/* Journey-time distribution — this is what shifts when the world changes */}
      <div className="mt-4 border-t border-white/5 pt-3">
        <SectionTitle>{t('curve.distTitle')}</SectionTitle>
        <svg viewBox={`0 0 ${W} ${DH}`} className="mt-2 w-full" role="img" aria-label={t('curve.ariaDist')}>
          <motion.path
            animate={{ d: density.d }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            fill="rgba(122,162,255,0.18)"
            stroke={BRAND}
            strokeWidth={1.5}
          />
          {(
            [
              // D5: labels staggered vertically so close p50/p90 lines
              // can never render their text on top of each other.
              { m: density.p50, label: t('curve.median', { m: Math.round(density.p50) }), y: 18 },
              { m: density.p90, label: t('curve.p90', { m: Math.round(density.p90) }), y: 32 },
            ] as const
          ).map(({ m, label, y }) => (
            <motion.g key={label.slice(0, 3)} animate={{ x: density.px(m) }} transition={{ duration: 0.6, ease: 'easeOut' }}>
              <line x1={0} x2={0} y1={10} y2={DPH + 12} stroke="rgba(255,255,255,0.35)" strokeWidth={1} strokeDasharray="3 3" />
              <text x={4} y={y} fontSize={10} fill="#cbd5e1" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {label}
              </text>
            </motion.g>
          ))}
          <line x1={ML} x2={ML + PW} y1={DPH + 12} y2={DPH + 12} stroke="rgba(255,255,255,0.12)" />
        </svg>
      </div>
    </GlassCard>
  );
}
