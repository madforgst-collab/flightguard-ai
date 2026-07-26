// Maps / Distance Matrix service.
// Uses Google Distance Matrix when VITE_GOOGLE_MAPS_API_KEY is set,
// otherwise returns a realistic simulated route so the demo runs offline.

import type { TransportMode } from '@/types';

export interface RouteEstimate {
  distanceMeters: number;
  baseTravelMinutes: number; // free-flow
}

const SPEED_BY_MODE: Record<TransportMode, number> = {
  drive: 850, // m/min ~ 50 km/h
  taxi: 820,
  ride_share: 830,
  transit: 550,
  walk: 80,
};

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 0xffffffff;
}

export async function getRoute(
  originLabel: string,
  venueLabel: string,
  mode: TransportMode
): Promise<RouteEstimate> {
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  if (key) {
    // Real call would go here; kept as a documented stub for the hackathon.
    // const url = `https://maps.googleapis.com/maps/api/distancematrix/json?...`;
    // return await fetch(url).then(r => r.json())...
  }
  // Deterministic mock distance 22–55 km based on the pair — the
  // realistic range for city-center → major-airport trips (D4a: 8 km
  // produced absurd 17-minute runs to a 46 km airport).
  const r = hash(originLabel + '→' + venueLabel);
  const distanceMeters = 22000 + Math.round(r * 33000);
  const speed = SPEED_BY_MODE[mode];
  const baseTravelMinutes = Math.max(6, Math.round(distanceMeters / speed));
  return { distanceMeters, baseTravelMinutes };
}
