// Weather service — feeds the engine's weather penalty.
// Mock generator with a daily curve; swap for OpenWeather in production.

import type { WeatherCondition } from '@/types';
import { weatherPenalty } from '@/engine/predictDeparture';

export interface WeatherReport {
  condition: WeatherCondition;
  tempC: number;
  extraMinutes: number;
  summary: string;
}

function pick(date: Date): WeatherCondition {
  const seed = (date.getHours() * 31 + date.getMinutes()) % 7;
  // Bias toward mild conditions for realism.
  if (seed === 0) return 'rain';
  if (seed === 1) return 'heavy_rain';
  if (seed === 2) return 'clouds';
  if (seed === 5) return 'fog';
  return 'clear';
}

export async function getWeather(_venueLabel: string, when = new Date()): Promise<WeatherReport> {
  const key = import.meta.env.VITE_OPENWEATHER_API_KEY as string | undefined;
  if (key) {
    // Real call stub: fetch(`https://api.openweathermap.org/data/2.5/weather?q=...&appid=${key}`)
  }
  const condition = pick(when);
  const extra = weatherPenalty(condition);
  return {
    condition,
    tempC: 12 + (when.getHours() % 12),
    extraMinutes: extra,
    summary:
      condition === 'heavy_rain'
        ? 'Heavy rain — leave earlier'
        : condition === 'rain'
        ? 'Light rain slowing traffic'
        : condition === 'snow'
        ? 'Snow on roads'
        : condition === 'storm'
        ? 'Storm warning'
        : condition === 'fog'
        ? 'Fog reducing visibility'
        : condition === 'clouds'
        ? 'Overcast'
        : 'Clear skies',
  };
}
