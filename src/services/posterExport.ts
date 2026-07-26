// Poster export — a static, print-grade rendering of the decision curve.
//
// Requirements (from the poster spec): dark background, large type, no
// UI controls, VECTOR output. An SVG is resolution-independent, so it
// satisfies the ≥300 dpi requirement at any print size; the 4:3 canvas
// maps to the ~30%-height slot of the 800×2000 mm roll-up banner.

import type { Trip } from '@/types';
import { solveFromCurves, PLATEAU_EPSILON } from '@/engine/probabilistic';
import { fmtClock } from '@/lib/time';
import { translateCurrent as t } from '@/i18n/translate';

const W = 1600;
const H = 1200;
const ML = 130;
const MR = 60;
const MT = 200;
const MB = 320;
const PW = W - ML - MR;
const PH = H - MT - MB;
const SAMPLES = 241;

const BG = '#070a12';
const BRAND = '#7aa2ff';
const ORANGE = '#f97316';
const RED = '#ef4444';
const INK = '#e2e8f0';
const MUTED = '#94a3b8';

function sampleAt(arr: Float64Array, x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = arr[Math.min(i, arr.length - 1)];
  const b = arr[Math.min(i + 1, arr.length - 1)];
  return a + (b - a) * f;
}

function escXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function buildPosterSvg(trip: Trip): string | null {
  if (!trip.curves) return null;
  const solved = solveFromCurves(trip.curves, trip.importance);
  const { cost, plateau, headStartMinutes } = solved;
  const anchor = trip.prediction.latestArrival;
  const label = `${trip.input.identifier ?? trip.input.kind} → ${trip.input.venue.label}`;

  const lo = Math.max(0, plateau.from - 55);
  const hi = Math.min(trip.curves.maxX, plateau.to + 55);
  const yCap = cost[headStartMinutes] + 40;
  const px = (x: number) => ML + ((hi - x) / (hi - lo)) * PW;
  const py = (c: number) => MT + PH - (Math.min(c, yCap) / yCap) * PH;
  const clockAt = (x: number) => fmtClock(new Date(Date.parse(anchor) - x * 60000).toISOString());

  let d = '';
  for (let s = 0; s < SAMPLES; s++) {
    const x = hi - (s / (SAMPLES - 1)) * (hi - lo);
    d += `${s === 0 ? 'M' : 'L'}${px(x).toFixed(1)},${py(sampleAt(cost, x)).toFixed(1)}`;
  }

  const comfortX = px(plateau.to);
  const lsdtX = px(plateau.from);
  const font = 'font-family="Helvetica Neue, Helvetica, Arial, sans-serif"';

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`,
    `<rect width="${W}" height="${H}" fill="${BG}"/>`,
    // Title block
    `<text x="${ML}" y="90" ${font} font-size="54" font-weight="700" fill="#ffffff">${escXml(t('curve.title'))}</text>`,
    `<text x="${ML}" y="145" ${font} font-size="34" fill="${MUTED}">${escXml(label)} · ${escXml(t('curve.subtitle'))}</text>`,
    // Plateau band
    `<rect x="${comfortX}" y="${MT}" width="${lsdtX - comfortX}" height="${PH}" fill="rgba(122,162,255,0.10)"/>`,
    // Risk zone
    `<rect x="${lsdtX}" y="${MT}" width="${ML + PW - lsdtX}" height="${PH}" fill="rgba(239,68,68,0.08)"/>`,
    `<text x="${ML + PW - 16}" y="${MT + PH - 24}" ${font} font-size="34" font-weight="700" fill="${RED}" text-anchor="end">${escXml(t('curve.riskZone'))}</text>`,
    // Grid baseline
    `<line x1="${ML}" x2="${ML + PW}" y1="${MT + PH}" y2="${MT + PH}" stroke="rgba(255,255,255,0.25)" stroke-width="2"/>`,
    // Curve
    `<path d="${d}" fill="none" stroke="${BRAND}" stroke-width="6" stroke-linejoin="round"/>`,
    // Comfortable (plateau left end)
    `<line x1="${comfortX}" x2="${comfortX}" y1="${MT}" y2="${MT + PH}" stroke="${BRAND}" stroke-width="3"/>`,
    `<text x="${comfortX}" y="${MT - 18}" ${font} font-size="36" font-weight="700" fill="${INK}" text-anchor="middle">${escXml(t('curve.comfortable'))} ${clockAt(plateau.to)}</text>`,
    // Latest safe (plateau right end, accent)
    `<line x1="${lsdtX}" x2="${lsdtX}" y1="${MT}" y2="${MT + PH}" stroke="${ORANGE}" stroke-width="4" stroke-dasharray="10 8"/>`,
    `<text x="${lsdtX}" y="${MT + PH + 64}" ${font} font-size="40" font-weight="700" fill="${ORANGE}" text-anchor="middle">${escXml(t('curve.latestSafe'))} ${clockAt(plateau.from)}</text>`,
    // Axis clock labels (window edges)
    `<text x="${ML}" y="${MT + PH + 64}" ${font} font-size="30" fill="${MUTED}">${clockAt(hi)}</text>`,
    `<text x="${ML + PW}" y="${MT + PH + 64}" ${font} font-size="30" fill="${MUTED}" text-anchor="end">${clockAt(lo)}</text>`,
    // Footnote
    `<text x="${ML}" y="${H - 100}" ${font} font-size="32" fill="${MUTED}">${escXml(t('curve.asymmetric', { n: PLATEAU_EPSILON }))}</text>`,
    `<text x="${ML}" y="${H - 52}" ${font} font-size="32" fill="${BRAND}">FlightGuard AI</text>`,
    `</svg>`,
  ];
  return parts.join('\n');
}

export function downloadPosterSvg(trip: Trip): void {
  const svg = buildPosterSvg(trip);
  if (!svg) return;
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `flightguard-curve-${(trip.input.identifier ?? 'trip').replace(/\s+/g, '')}.svg`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
