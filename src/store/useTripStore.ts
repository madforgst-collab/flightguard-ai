import { create } from 'zustand';
import type { ChatMessage, Trip, TripInput } from '@/types';
import { predict } from '@/engine/predictDeparture';
import { buildSegments, simulateCurves } from '@/engine/probabilistic';
import { applyDisplay, applyGuard, type GuardState } from '@/engine/guard';
import {
  EMPTY_SCENARIO,
  fetchConditions,
  smartSleepBuffer,
  type DemoScenario,
} from '@/services/conditions';
import { generatePacking } from '@/services/packing';
import {
  classifyIntent,
  mergeSlots,
  missingSlots,
  nextQuestion,
  type SlotKey,
  type TripSlots,
} from '@/services/slots';
import { extractWithChain, type ChainLevel } from '@/services/llm/chain';
import { explainDecisionLLM } from '@/services/llm/gemini';
import { guardNumbers, recordGuardHit, recordGuardPass } from '@/services/llm/numberGuard';
import { fmtClock } from '@/lib/time';
import { findAirport } from '@/services/airports';
import {
  notifyInfo,
  notifyLeaveNow,
  requestNotificationPermission,
} from '@/services/notifications';
import { translateCurrent } from '@/i18n/translate';
import { pushPhone } from '@/services/push';
import { fmtDay, nowIso } from '@/lib/time';

function uid(): string {
  return crypto.randomUUID();
}

const DEFAULT_IMPORTANCE = 0.5;

/** Build a fully-hydrated Trip from raw input + live conditions. */
async function hydrate(
  input: TripInput,
  lateSleeper: boolean,
  importance = DEFAULT_IMPORTANCE,
  scenario: DemoScenario | null = null
): Promise<Trip> {
  const conditions = await fetchConditions(input, new Date(), scenario);
  conditions.userBufferMinutes = smartSleepBuffer(lateSleeper);
  const curves = simulateCurves(buildSegments(conditions, input.transportMode));
  const prediction = predict(input, conditions, nowIso(), { importance, curves });
  const packing = generatePacking(input, input.venue.label);
  return {
    id: uid(),
    input,
    conditions,
    prediction,
    packing,
    createdAt: new Date().toISOString(),
    notificationsEnabled: true,
    importance,
    curves,
  };
}

// Trust-engineering state per trip (ratchet / hysteresis / alert budget).
// Module-scoped: it's derived control state, not renderable data.
const guards = new Map<string, GuardState>();

// ── Chat slot flow helpers ─────────────────────────────────
const ASK_KEY: Record<SlotKey, string> = {
  date: 'chat.askDate',
  departureTime: 'chat.askTime',
  originAirport: 'chat.askAirport',
  flightNo: 'chat.askFlight',
  hasCheckedBag: 'chat.askBag',
  transportMode: 'chat.askTransport',
  importance: 'chat.askImportance',
};

/** Human-readable echo of everything recognized so far (T5 rule 1). */
function composeFacts(slots: TripSlots): string {
  const parts: string[] = [];
  if (slots.flightNo) parts.push(slots.flightNo);
  if (slots.date) parts.push(fmtDay(slots.date + 'T12:00:00'));
  if (slots.departureTime) parts.push(slots.departureTime);
  if (slots.originAirport) {
    const a = findAirport(slots.originAirport);
    parts.push(a ? `${a.iata} ${a.name}` : slots.originAirport);
  }
  if (slots.transportMode) parts.push(translateCurrent('mode.' + slots.transportMode));
  if (slots.hasCheckedBag !== undefined)
    parts.push(translateCurrent(slots.hasCheckedBag ? 'chat.bagYes' : 'chat.bagNo'));
  if (slots.importance !== undefined)
    parts.push(translateCurrent(slots.importance >= 0.5 ? 'chat.impHigh' : 'chat.impLow'));
  return parts.join(' · ');
}

/** Any non-empty slot set becomes a runnable TripInput — defaults for
 *  the rest, missing keys recorded so σ widens (T6: never block). */
function inputFromSlots(slots: TripSlots, now = new Date()): TripInput {
  const time = slots.departureTime ?? '18:00';
  let date = slots.date;
  if (!date) {
    const candidate = new Date(now);
    const [h, m] = time.split(':').map(Number);
    candidate.setHours(h, m, 0, 0);
    if (candidate.getTime() < now.getTime() + 30 * 60000) candidate.setDate(candidate.getDate() + 1);
    date = `${candidate.getFullYear()}-${String(candidate.getMonth() + 1).padStart(2, '0')}-${String(candidate.getDate()).padStart(2, '0')}`;
  }
  const airport = slots.originAirport ? findAirport(slots.originAirport) : null;
  return {
    kind: 'flight',
    identifier: slots.flightNo,
    departureTime: new Date(`${date}T${time}:00`).toISOString(),
    origin: { label: 'Home' },
    venue: { label: airport ? `${airport.iata} — ${airport.name}` : translateCurrent('chat.venueTbd') },
    transportMode: slots.transportMode ?? 'drive',
    draftMissing: missingSlots(slots),
  };
}

interface StoreState {
  trips: Trip[];
  selectedId: string | null;
  chat: ChatMessage[];
  chatSlots: TripSlots;
  draftTripId: string | null;
  /** Which chain level served the last assistant turn (T11 visibility). */
  chainLevel: ChainLevel;
  lateSleeper: boolean;
  ready: boolean;
  demoOn: boolean;
  scenario: DemoScenario;

  toggleDemo: () => Promise<void>;
  injectScenario: (patch: Partial<DemoScenario>) => Promise<void>;
  resetDemo: () => Promise<void>;

  init: () => Promise<void>;
  addTrip: (input: TripInput, destinationHint?: string) => Promise<Trip>;
  removeTrip: (id: string) => void;
  selectTrip: (id: string) => void;
  toggleNotifications: (id: string) => void;
  togglePacking: (tripId: string, itemId: string) => void;
  toggleLateSleeper: () => void;
  setImportance: (tripId: string, importance: number) => void;
  tick: () => Promise<void>;
  sendChat: (text: string) => Promise<void>;
  enableNotifications: () => Promise<void>;
}

export const useTripStore = create<StoreState>((set, get) => ({
  trips: [],
  selectedId: null,
  chat: [
    {
      id: uid(),
      role: 'assistant',
      text: translateCurrent('assistant.greeting'),
      createdAt: new Date().toISOString(),
    },
  ],
  chatSlots: {},
  draftTripId: null,
  chainLevel: 2,
  lateSleeper: false,
  ready: false,
  demoOn: false,
  scenario: EMPTY_SCENARIO,

  toggleDemo: async () => {
    const demoOn = !get().demoOn;
    set({ demoOn, scenario: EMPTY_SCENARIO });
    if (demoOn) guards.clear(); // fresh guard state for a rehearsable run
    await get().tick();
  },

  injectScenario: async (patch) => {
    set((s) => ({ scenario: { ...s.scenario, ...patch } }));
    await get().tick();
  },

  // The escape hatch: one click back to the EXACT initial state —
  // scenario, ratchet, risk floor and alert budget all reset.
  resetDemo: async () => {
    set({ scenario: EMPTY_SCENARIO });
    guards.clear();
    await get().tick();
  },

  init: async () => {
    if (get().trips.length) return;
    // Demo seed (D6): 西红门 → PKX mocks to ~24 km / ~29 min — matching
    // the real-world drive. Departure +4 h (top of the 2–4 h window):
    // at importance 0.9 the head start is ~155 min, so the demo OPENS at
    // "leave in ~45 min · safe · P≥95%" — one incident injection then
    // visibly escalates it. (+2h40 would open already-late at this P.)
    const seed: TripInput = {
      kind: 'flight',
      identifier: 'CA 1234',
      departureTime: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
      origin: { label: '西红门' },
      venue: { label: 'PKX — 北京大兴国际机场' },
      transportMode: 'drive',
    };
    const trip = await hydrate(seed, get().lateSleeper, 0.9);
    set({ trips: [trip], selectedId: trip.id, ready: true });
  },

  addTrip: async (input, _destinationHint) => {
    const trip = await hydrate(input, get().lateSleeper);
    set((s) => ({
      trips: [trip, ...s.trips],
      selectedId: trip.id,
    }));
    return trip;
  },

  removeTrip: (id) =>
    set((s) => {
      guards.delete(id);
      if (s.draftTripId === id) {
        // Draft dismissed — chat starts a fresh slot collection.
        return {
          trips: s.trips.filter((t) => t.id !== id),
          selectedId: s.selectedId === id ? (s.trips.find((t) => t.id !== id)?.id ?? null) : s.selectedId,
          draftTripId: null,
          chatSlots: {},
        };
      }
      const trips = s.trips.filter((t) => t.id !== id);
      return {
        trips,
        selectedId: s.selectedId === id ? (trips[0]?.id ?? null) : s.selectedId,
      };
    }),

  selectTrip: (id) => set({ selectedId: id }),

  toggleNotifications: (id) =>
    set((s) => ({
      trips: s.trips.map((t) =>
        t.id === id ? { ...t, notificationsEnabled: !t.notificationsEnabled } : t
      ),
    })),

  togglePacking: (tripId, itemId) =>
    set((s) => ({
      trips: s.trips.map((t) =>
        t.id === tripId
          ? {
              ...t,
              packing: t.packing.map((p) =>
                p.id === itemId ? { ...p, checked: !p.checked } : p
              ),
            }
          : t
      ),
    })),

  toggleLateSleeper: () =>
    set((s) => {
      const lateSleeper = !s.lateSleeper;
      // Re-buffer existing trips.
      s.trips.forEach((t) => {
        t.conditions.userBufferMinutes = smartSleepBuffer(lateSleeper);
      });
      return { lateSleeper };
    }),

  tick: async () => {
    const { trips, lateSleeper, demoOn, scenario } = get();
    if (!trips.length) return;
    const next: Trip[] = [];
    for (const t of trips) {
      const conditions = await fetchConditions(t.input, new Date(), demoOn ? scenario : null);
      conditions.userBufferMinutes = smartSleepBuffer(lateSleeper);
      const now = nowIso();
      const curves = simulateCurves(buildSegments(conditions, t.input.transportMode));
      const raw = predict(t.input, conditions, now, { importance: t.importance, curves });

      // Guard: ratchet + hysteresis + alert budget between raw and displayed.
      const g = applyGuard(guards.get(t.id) ?? null, raw, now);
      // D1 debug trace: every recalculation logs its trigger + inputs so a
      // drifting LSDT can be attributed in seconds (dev console only).
      console.debug('[lsdt-recalc]', {
        trigger: 'tick-5s',
        demoOn,
        seed: 1337,
        trafficFactor: conditions.trafficFactor,
        securityWait: conditions.securityWaitMinutes,
        weather: conditions.weather,
        rawLsdt: raw.latestSafeDeparture,
        displayedLsdt: g.displayedLSDT,
      });
      guards.set(t.id, g.state);
      const prediction = applyDisplay(raw, g, now);

      const label = `${t.input.identifier ?? t.input.kind} · ${t.input.venue.label}`;
      if (t.notificationsEnabled && g.alert === 'urgent') {
        // Local notification first — it must fire regardless of the
        // phone channel. pushPhone is fire-and-forget by contract.
        await requestNotificationPermission();
        notifyLeaveNow(prediction, label);
        pushPhone(`⚠ ${label}`, translateCurrent(prediction.headlineKey, prediction.headlineParams), 'high');
      } else if (t.notificationsEnabled && g.alert === 'good_news') {
        await requestNotificationPermission();
        const goodNews = translateCurrent('notif.goodNews');
        notifyInfo(`✓ ${label}`, goodNews);
        pushPhone(`✓ ${label}`, goodNews);
      }
      next.push({ ...t, conditions, prediction, curves });
    }
    set({ trips: next });
  },

  setImportance: (tripId, importance) => {
    const t = get().trips.find((x) => x.id === tripId);
    if (!t) return;
    const now = nowIso();
    // Reuses cached curves: a slider drag is an O(grid) recombination,
    // never a fresh Monte Carlo — smooth and jitter-free by construction.
    const raw = predict(t.input, t.conditions, now, { importance, curves: t.curves });
    // Importance is an explicit user decision — reset the guard so the
    // recommendation re-anchors to the new preference immediately.
    const g = applyGuard(null, raw, now);
    guards.set(tripId, g.state);
    set((s) => ({
      trips: s.trips.map((x) =>
        x.id === tripId ? { ...x, importance, prediction: applyDisplay(raw, g, now) } : x
      ),
    }));
  },

  sendChat: async (text) => {
    const userMsg: ChatMessage = {
      id: uid(),
      role: 'user',
      text,
      createdAt: new Date().toISOString(),
    };
    set((s) => ({ chat: [...s.chat, userMsg] }));

    // Repetition guard (T5): two identical consecutive assistant replies
    // is a declared dead loop — switch strategy instead of repeating.
    const reply = (msg: string, tripCreated = false) => {
      const lastAssistant = [...get().chat].reverse().find((m) => m.role === 'assistant');
      const finalText =
        lastAssistant?.text === msg
          ? translateCurrent('chat.stuck', { facts: composeFacts(get().chatSlots) || '—' })
          : msg;
      set((s) => ({
        chat: [
          ...s.chat,
          { id: uid(), role: 'assistant', text: finalText, createdAt: new Date().toISOString(), tripCreated },
        ],
      }));
    };

    // Intent triage: queries/recommendations are out of scope — say so
    // explicitly and steer back to entry. No catch-all pretending.
    const intent = classifyIntent(text);
    if (intent === 'flight_query') {
      reply(translateCurrent('chat.noQuery'));
      return;
    }
    if (intent === 'smalltalk') {
      reply(translateCurrent('chat.smalltalk'));
      return;
    }

    // Partial extraction + cross-turn merge. Never re-ask what we hold.
    // Extraction goes through the degradation chain (T11): L1 when the
    // LLM is available and not force-locked; silent lossless L2 otherwise.
    const outcome = await extractWithChain(text);
    const slots = mergeSlots(get().chatSlots, outcome.slots);
    set({ chatSlots: slots, chainLevel: outcome.level });

    // Progressive certainty (T6): ANY non-empty slot set gets a curve —
    // missing info widens σ via draftMissing, it never blocks.
    const input = inputFromSlots(slots);
    const importance = slots.importance ?? DEFAULT_IMPORTANCE;
    const { draftTripId, lateSleeper, demoOn, scenario } = get();
    let tripCreated = false;
    const existing = draftTripId ? get().trips.find((t) => t.id === draftTripId) : undefined;
    const fresh = await hydrate(input, lateSleeper, importance, demoOn ? scenario : null);
    if (existing) {
      const updated: Trip = { ...fresh, id: existing.id, createdAt: existing.createdAt };
      guards.delete(existing.id); // slots changed the anchor — re-anchor cleanly
      set((s) => ({ trips: s.trips.map((t) => (t.id === existing.id ? updated : t)) }));
    } else {
      set((s) => ({ trips: [fresh, ...s.trips], selectedId: fresh.id, draftTripId: fresh.id }));
      tripCreated = true;
    }

    // Reply = echo of everything recognized + ONE highest-value question
    // (T7: ordered by which slot cuts the dominant variance segment).
    const trip = get().trips.find((t) => t.id === get().draftTripId);
    const q = nextQuestion(slots, trip?.curves?.varianceShares);
    const parts = [translateCurrent('chat.echo', { facts: composeFacts(slots) })];
    if (q) {
      parts.push(translateCurrent(ASK_KEY[q.slot]));
      if (q.reasonSegment) {
        parts.push(translateCurrent('chat.whyAsk', { seg: translateCurrent('seg.' + q.reasonSegment) }));
      }
    } else {
      parts.push(translateCurrent('chat.allSet'));
    }

    // J3 — L1-only decision explanation, number-guarded (SKILL.md §4).
    // Guard failure: LLM copy dropped, template copy above stands, hit
    // recorded (consecutive hits trip the chain back to L2).
    if (outcome.level === 1 && trip) {
      try {
        const p = trip.prediction;
        const payload = {
          lsdt: fmtClock(p.latestSafeDeparture),
          plateau: { from: fmtClock(p.latestSafeDeparture), to: fmtClock(p.latestArrival) },
          riskLevel: p.risk,
          varContribBySegment: trip.curves?.varianceShares ?? [],
          assumptions: p.reasonKeys.map((r) => translateCurrent(r.key, r.params)),
        };
        const copy = await explainDecisionLLM(payload);
        const g = guardNumbers(copy, payload);
        if (g.ok) {
          recordGuardPass();
          parts.push(copy.trim());
        } else {
          recordGuardHit(g.violations);
        }
      } catch {
        /* silent — the template reply above is complete on its own */
      }
    }
    reply(parts.join('\n'), tripCreated);
  },

  enableNotifications: async () => {
    await requestNotificationPermission();
  },
}));
