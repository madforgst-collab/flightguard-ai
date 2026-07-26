// FlightGuard AI — Express backend (API proxy + persistence + assistant).
// Run: cd server && npm i && npm start
import express from 'express';
import cors from 'cors';
import { randomUUID } from 'node:crypto';
import { predict } from './engine.js';
import { fetchConditions } from './conditions.js';

const app = express();
app.use(cors());
app.use(express.json());

const trips = new Map();

app.get('/health', (_req, res) => res.json({ ok: true, ts: new Date().toISOString() }));

// Create a trip (structured). NL intake is handled client-side.
app.post('/trips', async (req, res) => {
  const { kind, identifier, departure_iso, venue, transport_mode } = req.body;
  if (!kind || !departure_iso || !venue) {
    return res.status(400).json({ error: 'kind, departure_iso and venue are required' });
  }
  const input = {
    kind,
    identifier,
    departureTime: new Date(departure_iso).toISOString(),
    origin: req.body.origin || 'Home',
    venue,
    transportMode: transport_mode || 'drive',
  };
  const conditions = await fetchConditions(input);
  const prediction = predict(input, conditions);
  const id = randomUUID();
  trips.set(id, { id, input, conditions, prediction });
  res.json({ tripId: id, prediction });
});

app.get('/trips/:id', (req, res) => {
  const t = trips.get(req.params.id);
  if (!t) return res.status(404).json({ error: 'not found' });
  res.json(t);
});

// Force a recompute against live (or mock) conditions.
app.get('/trips/:id/predict', async (req, res) => {
  const t = trips.get(req.params.id);
  if (!t) return res.status(404).json({ error: 'not found' });
  const conditions = await fetchConditions(t.input);
  const prediction = predict(t.input, conditions);
  t.conditions = conditions;
  t.prediction = prediction;
  res.json(prediction);
});

// Packing list (rule-based port).
app.get('/trips/:id/packing', (req, res) => {
  const t = trips.get(req.params.id);
  if (!t) return res.status(404).json({ error: 'not found' });
  const intl = /(intl|IN|japan|china|uk|france|korea)/i.test(t.input.identifier + ' ' + t.input.venue);
  const base = ['Passport', 'Wallet & ID', 'Phone + charger', 'Power bank', 'Boarding pass / ticket', 'Medicine'];
  const extra = intl ? ['Visa / eTA', 'Travel adapter', 'Local currency'] : [];
  const kindExtra = t.input.kind === 'flight' ? ['Laptop', 'Headphones', 'Neck pillow'] : ['Book', 'Snack & water'];
  res.json([...base, ...extra, ...kindExtra].map((label, i) => ({ id: String(i), label, checked: false })));
});

// ── SMS reminders ──────────────────────────────────────────
// POST /reminders { phone, send_at_iso, body }
// Schedules an SMS (e.g. the pre-flight briefing at 20:00 the evening
// before departure). Delivery uses Twilio when TWILIO_ACCOUNT_SID /
// TWILIO_AUTH_TOKEN / TWILIO_FROM are set; otherwise the send is logged
// so the pipeline is testable without a paid account.
const reminders = new Map();

async function sendSms(phone, body) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM;
  if (!sid || !token || !from) {
    console.log(`[sms:dry-run] to=${phone}\n${body}`);
    return { delivered: false, dryRun: true };
  }
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: phone, From: from, Body: body }),
  });
  if (!res.ok) throw new Error(`Twilio ${res.status}: ${await res.text()}`);
  return { delivered: true, dryRun: false };
}

app.post('/reminders', (req, res) => {
  const { phone, send_at_iso, body } = req.body;
  if (!phone || !send_at_iso || !body) {
    return res.status(400).json({ error: 'phone, send_at_iso and body are required' });
  }
  const sendAt = new Date(send_at_iso);
  if (Number.isNaN(sendAt.getTime())) {
    return res.status(400).json({ error: 'send_at_iso is not a valid date' });
  }
  const id = randomUUID();
  reminders.set(id, { id, phone, sendAt, body, sent: false });
  res.json({ reminderId: id, scheduledFor: sendAt.toISOString() });
});

app.get('/reminders/:id', (req, res) => {
  const r = reminders.get(req.params.id);
  if (!r) return res.status(404).json({ error: 'not found' });
  res.json({ ...r, sendAt: r.sendAt.toISOString() });
});

app.delete('/reminders/:id', (req, res) => {
  res.json({ removed: reminders.delete(req.params.id) });
});

// Dispatcher: check every 30 s; fire anything due.
setInterval(async () => {
  const now = Date.now();
  for (const r of reminders.values()) {
    if (r.sent || r.sendAt.getTime() > now) continue;
    r.sent = true; // mark first — never double-send on a slow provider
    try {
      const out = await sendSms(r.phone, r.body);
      console.log(`[sms] reminder ${r.id} → ${r.phone} (${out.dryRun ? 'dry-run' : 'delivered'})`);
    } catch (err) {
      console.error(`[sms] reminder ${r.id} failed:`, err.message);
    }
  }
}, 30_000);

// Assistant — calls OpenAI if OPENAI_API_KEY set, else echoes the contract.
app.post('/assistant', async (req, res) => {
  const { text } = req.body;
  const key = process.env.OPENAI_API_KEY;
  if (key) {
    // Real implementation: chat.completions with extract_trip function calling.
    // const r = await fetch('https://api.openai.com/v1/chat/completions', { ... });
  }
  res.json({
    reply: 'Assistant parsed client-side in the demo. In production this endpoint runs GPT function-calling (see docs/PROMPT_ENGINEERING.md).',
    trip: null,
    echo: text,
  });
});

const PORT = process.env.PORT || 8787;
app.listen(PORT, () => console.log(`FlightGuard API on http://localhost:${PORT}`));
