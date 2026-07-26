// Flight / train status service — detects delays that shift departure.
// Mock returns 0 most of the time with occasional delays; real integration
// would call a Flight Status API (e.g. AviationStack, Amadeus, or a rail API).

import type { TripInput } from '@/types';

export interface StatusReport {
  delayMinutes: number;
  onTime: boolean;
  note: string;
}

export async function getStatus(_input: TripInput): Promise<StatusReport> {
  const key = import.meta.env.VITE_FLIGHT_STATUS_API_KEY as string | undefined;
  if (key) {
    // Real call stub: fetch(`https://api.aviationstack.com/v1/flights?flight_iata=${input.identifier}`)
  }
  // Deterministic-by-minute mock: ~25% chance of a small delay.
  const minute = new Date().getMinutes();
  const delayed = minute % 4 === 0;
  const delayMinutes = delayed ? 20 + (minute % 3) * 10 : 0;
  return {
    delayMinutes,
    onTime: !delayed,
    note: delayed ? `Delayed ${delayMinutes}m — AI re-anchored your window.` : 'On time',
  };
}
