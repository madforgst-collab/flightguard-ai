// Phone push via ntfy.sh — the OPTIONAL third leg of the demo.
//
// Failure doctrine (this channel is the only external dependency in
// the whole demo, so it is quarantined):
//   - fire-and-forget: NEVER awaited, 2 s hard timeout, silent catch.
//   - local notifications and all UI state changes are computed BEFORE
//     and INDEPENDENTLY of this call. If ntfy is down, the screen still
//     jumps to LEAVE NOW; only the phone stays quiet.
//   - the topic is a random long string persisted in localStorage —
//     on the public ntfy instance, anyone who knows a topic name can
//     subscribe to it. Never use a guessable name.
//
// Abort line: if this is flaky 24 h before the pitch, cut it and say
// "push is wired; venue network" — one lost beat beats 5 s of silence.

const TOPIC_KEY = 'flightguard.ntfy.topic';

export function pushTopic(): string {
  let topic = localStorage.getItem(TOPIC_KEY);
  if (!topic) {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    topic = 'fg-' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(TOPIC_KEY, topic);
  }
  return topic;
}

/** Fire-and-forget phone push. Returns immediately; failures are silent. */
export function pushPhone(title: string, body: string, priority: 'high' | 'default' = 'default'): void {
  try {
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 2000);
    void fetch(`https://ntfy.sh/${pushTopic()}`, {
      method: 'POST',
      body,
      headers: {
        Title: title,
        Priority: priority === 'high' ? 'urgent' : 'default',
        Tags: priority === 'high' ? 'rotating_light' : 'airplane',
      },
      signal: ctrl.signal,
    }).catch(() => {
      /* silent — the demo never waits for, or reports on, this channel */
    });
  } catch {
    /* localStorage/fetch unavailable — degrade to nothing */
  }
}
