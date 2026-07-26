// ─────────────────────────────────────────────────────────────
// FlightGuard AI — domain types
// ─────────────────────────────────────────────────────────────

import type { CostCurves } from './engine/probabilistic';
import type { TParams } from './i18n/translate';

/** A translated reason chip: an i18n key plus optional {{var}} params. */
export interface ReasonKey {
  key: string;
  params?: TParams;
}

export type TransportMode = 'drive' | 'taxi' | 'transit' | 'walk' | 'ride_share';

export type TripKind = 'flight' | 'train';

export type RiskLevel = 'safe' | 'soon' | 'now' | 'miss';

export type WeatherCondition =
  | 'clear'
  | 'clouds'
  | 'rain'
  | 'heavy_rain'
  | 'snow'
  | 'storm'
  | 'fog';

export interface LocationRef {
  label: string; // "SFO — San Francisco Intl"
  placeId?: string; // Google Places id when available
  lat?: number;
  lng?: number;
}

/** Raw inputs the user provides (or the AI assistant extracts). */
export interface TripInput {
  kind: TripKind;
  identifier?: string; // flight number e.g. "UA 288" or train number "G1234"
  departureTime: string; // ISO 8601 — scheduled departure
  origin: LocationRef; // where the user starts (home)
  venue: LocationRef; // airport / station
  transportMode: TransportMode;
  /** Chat-draft trips: slot keys the user has not provided yet. Missing
   *  info widens σ (progressive certainty) — it never blocks. */
  draftMissing?: string[];
}

/** Live, computed signals that feed the prediction engine. */
export interface LiveConditions {
  distanceMeters: number;
  baseTravelMinutes: number; // free-flow travel time
  trafficFactor: number; // 1.0 = free flow, 1.6 = heavy
  weather: WeatherCondition;
  weatherExtraMinutes: number; // additional travel time from weather
  incidentExtraMinutes: number; // road incident / closure penalty (0 = none)
  /** Airport confidence tier: 1 hand-tuned · 2 large-airport prior · 3 wide-σ default.
   *  There is no "unsupported" — unknown airports land on 3. */
  venueTier: 1 | 2 | 3;
  /** ≥1. Widens travel/security p90 when trip info is incomplete (chat
   *  drafts): missing slots never block a curve — they widen it. */
  priorWidening?: number;
  securityWaitMinutes: number; // queue at venue
  walkingMinutes: number; // venue entrance → gate/platform
  checkInMinutesBefore: number; // deadline before departure (train: 5, dom flight: 45, intl: 60)
  boardingMinutesBefore: number; // gate closes before departure
  delayMinutes: number; // flight/train delay, 0 if on time
  userBufferMinutes: number; // AI safety buffer (sleep/behavior aware)
}

export interface Prediction extends LiveConditions {
  computedAt: string; // ISO
  now: string; // ISO reference "now"
  adjustedDeparture: string; // departure shifted by delay
  latestArrival: string; // latest you may arrive at venue
  travelMinutes: number; // base * traffic + weather
  latestSafeDeparture: string; // THE number — leave by this time
  minutesUntilDepart: number; // latestSafeDeparture - now (can be negative)
  minutesUntilDepartureEvent: number; // actual departure - now
  estimatedArrival: string; // if you leave right now → gate/platform arrival
  boardingTime: string; // gate closes / platform deadline
  onTimeToBoard: boolean; // estimatedArrival <= boardingTime
  risk: RiskLevel;

  // i18n — the engine is locale-agnostic: it emits i18n keys + params,
  // and the UI resolves them with the active language at render time.
  headlineKey: string;
  headlineParams?: TParams;
  detailKey: string;
  detailParams?: TParams;
  reasonKeys: ReasonKey[];

  // Probabilistic mode (set when an importance/cost-ratio is provided):
  probMakeIt?: number; // P(arrive before deadline) leaving at the recommended time
  dominantUncertainty?: string; // segment KEY (e.g. 'security'); translate via 'seg.'+key
  costRatio?: number; // c_miss / c_wait actually used
}

export interface PackingItem {
  id: string;
  label: string;
  category: 'document' | 'tech' | 'health' | 'comfort' | 'other';
  essential: boolean;
  checked: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  tripCreated?: boolean;
}

export interface Trip {
  id: string;
  input: TripInput;
  conditions: LiveConditions;
  prediction: Prediction;
  packing: PackingItem[];
  createdAt: string;
  notificationsEnabled: boolean;
  /** 0 = cheap to rebook … 1 = must not miss. Maps to cost ratio c_miss/c_wait. */
  importance: number;
  /** Precomputed A/B cost curves — MC runs once per conditions change;
   *  slider drags recombine in O(grid) with zero resampling jitter. */
  curves?: CostCurves;
}
