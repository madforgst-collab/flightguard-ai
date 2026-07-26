// Mock signal aggregator (server side). Swap each helper for a real API.
import { weatherPenalty, defaultDeadlines } from './engine.js';

const SPEED = { drive: 850, taxi: 820, ride_share: 830, transit: 550, walk: 80 };

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 0xffffffff;
}

export async function fetchConditions(input) {
  const distance = 8000 + Math.round(hash(input.origin + '→' + input.venue) * 34000);
  const baseTravel = Math.max(6, Math.round(distance / (SPEED[input.transportMode] || 850)));
  const hour = new Date().getHours();
  const congestion = [0.85,0.8,0.8,0.8,0.85,0.95,1.15,1.4,1.65,1.5,1.25,1.1,1.15,1.2,1.1,1.05,1.15,1.35,1.7,1.8,1.55,1.3,1.1,0.95][hour];
  const weather = 'rain';
  const d = defaultDeadlines(input.kind, /IN/i.test(input.identifier || ''));
  return {
    distanceMeters: distance,
    baseTravelMinutes: baseTravel,
    trafficFactor: +(congestion + (Math.random() - 0.5) * 0.2).toFixed(2),
    weather,
    weatherExtraMinutes: weatherPenalty(weather),
    securityWaitMinutes: 20,
    walkingMinutes: input.kind === 'flight' ? 12 : 6,
    checkInMinutesBefore: d.checkInMinutesBefore,
    boardingMinutesBefore: d.boardingMinutesBefore,
    delayMinutes: 0,
    userBufferMinutes: 10,
  };
}
