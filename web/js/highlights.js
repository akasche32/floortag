// ===== Torszenen aus dem Saisonmanager als Sync-Vorschlag =====
// Im Tablet-Modus tippt das Sekretariat jeden Schuss mit Uhrzeit an. Der Saisonmanager rechnet daraus über den
// Streamstart bei YouTube Szenen im Video (games/{id}/highlights.json, Proxy: api/game.php?id=…&highlights=1).
// Eine Szene reicht vom Vorlauf vor dem Antippen bis kurz danach: kalibriert 12 s davor, sonst 15 s
// (StreamTimeline im Saisonmanager). Ohne Kalibrierung fehlt der Versatz zwischen Halle und Bild,
// das Video läuft 10 bis 30 s hinterher, die Szene liegt also zu früh.
// Vorschläge werden nie automatisch übernommen, gesetzt wird bewusst (siehe main.js).

// Sekunden vom Beginn der Szene bis zum Antippen
export const TAP_LEAD = { calibrated: 12, uncalibrated: 15 };
// Geschätzter Abstand vom Tor bis zum Antippen am Tablet
export const TAP_LAG = 4;
// Versatz ohne Kalibrierung und ohne gesetztes Tor. Gemessen in 58868 und 58879 (12.12.2026, 22 Tore): Tor im Mittel
// etwa beim Antippen − TAP_LAG (Median −2 s), je Drittel aber verschieden (1. Dr. rund +9, 3. Dr. rund −11 s).
export const STREAM_LAG = 0;
// Widersprechen sich gesetzte Tore eines Abschnitts um mehr als so viele Sekunden, passen die Szenen nicht zum Video
// (in 58868 und 58879 lagen die Abstände innerhalb eines Drittels höchstens 11 s auseinander)
export const SPREAD_MAX = 30;
// Spielraum, um den Szenen über das Videoende hinausreichen dürfen, bevor sie als unpassend gelten
const END_SLACK = 60;

// Zeitpunkt des Antippens je Tor (event_id → Videosekunde), nur wenn die Szenen zu diesem Video gehören
export function tapTimes(hl, videoId) {
  if (!hl || !videoId || hl.video_id !== videoId || !Array.isArray(hl.scenes)) return null;
  const lead = hl.calibrated ? TAP_LEAD.calibrated : TAP_LEAD.uncalibrated, taps = {};
  for (const s of hl.scenes) {
    if (s && Number.isFinite(s.start) && s.event_id != null) taps[s.event_id] = { v: s.start + lead, period: s.period };
  }
  return Object.keys(taps).length ? taps : null;
}

const median = xs => {
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// Vorschläge für die Tore aus dem Saisonmanager.
// goals: Tore des Spiels ({ event_id, period }), placed/missing: wie im Zustand.
// Der Versatz zwischen Halle und Bild springt oft in der Drittelpause (Stream verbindet sich neu, in 58868 um
// etwa 10 s je Pause), innerhalb eines Drittels ist er ziemlich stabil. Deshalb je Abschnitt: Median der gesetzten
// Tore im selben Abschnitt, sonst aller gesetzten Tore, sonst kalibriert 0 bzw. unkalibriert STREAM_LAG.
// Rückgabe null ohne passende Szenen, sonst
// { calibrated, from, samples, total, uncovered, mismatch, items: [{ id, v, offset, from }] }
// mit items nur für Tore, die weder gesetzt noch „nicht im Video“ sind. from je Tor: period | other | calibrated | default,
// insgesamt placed (es gibt gesetzte Tore) | calibrated | default; uncovered = Abschnitte mit offenen Toren,
// aber ohne eigenes gesetztes Tor (nur, wenn es gesetzte Tore gibt), uncoveredPeriods = welche.
// mismatch: null oder { kind: 'duration', last, duration } (Szenen reichen über das Videoende, z. B. 58962: dem Video
// fehlen Stücke, die Szenen rechnen mit der Uhrzeit seit Streamstart) bzw. { kind: 'spread', period, spread }
// (gesetzte Tore eines Abschnitts widersprechen sich um mehr als SPREAD_MAX). duration: Videolänge, 0 = unbekannt.
export function goalSuggestions({ hl, videoId, goals, placed = {}, missing = {}, duration = 0 }) {
  const taps = tapTimes(hl, videoId);
  if (!taps) return null;
  const matched = goals.filter(e => taps[e.event_id] && Math.floor(e.period) === taps[e.event_id].period);
  if (!matched.length) return null;
  const base = e => taps[e.event_id].v - TAP_LAG;
  const r1 = x => Math.round(x * 10) / 10;
  const done = matched.filter(e => placed[e.event_id] != null && !missing[e.event_id]);
  const diffs = done.map(e => ({ p: Math.floor(e.period), d: placed[e.event_id] - base(e) }));
  const fallback = hl.calibrated ? { offset: 0, from: 'calibrated' } : { offset: STREAM_LAG, from: 'default' };
  const all = diffs.length ? { offset: r1(median(diffs.map(x => x.d))), from: 'other' } : fallback;
  const byPeriod = new Map();
  const offsetFor = p => {
    if (!byPeriod.has(p)) {
      const own = diffs.filter(x => x.p === p).map(x => x.d);
      byPeriod.set(p, own.length ? { offset: r1(median(own)), from: 'period' } : all);
    }
    return byPeriod.get(p);
  };
  const items = matched
    .filter(e => placed[e.event_id] == null && !missing[e.event_id])
    .map(e => {
      const o = offsetFor(Math.floor(e.period));
      return { id: e.event_id, v: Math.max(0, r1(base(e) + o.offset)), offset: o.offset, from: o.from };
    });
  let mismatch = null;
  const last = Math.max(...hl.scenes.filter(sc => sc && Number.isFinite(sc.start)).map(sc => sc.start));
  if (duration > 0 && last > duration + END_SLACK) mismatch = { kind: 'duration', last, duration };
  else {
    for (const p of new Set(diffs.map(x => x.p))) {
      const ds = diffs.filter(x => x.p === p).map(x => x.d), spread = Math.max(...ds) - Math.min(...ds);
      if (spread > SPREAD_MAX && (!mismatch || spread > mismatch.spread)) mismatch = { kind: 'spread', period: p, spread: Math.round(spread) };
    }
  }
  const periodOf = id => Math.floor(matched.find(e => e.event_id === id).period);
  const uncoveredPeriods = diffs.length ? [...new Set(items.filter(i => i.from === 'other').map(i => periodOf(i.id)))].sort((a, b) => a - b) : [];
  const uncovered = uncoveredPeriods.length;
  return {
    calibrated: !!hl.calibrated, from: diffs.length ? 'placed' : fallback.from,
    samples: diffs.length, total: matched.length, uncovered, uncoveredPeriods, mismatch, items
  };
}

// „im 2. und 3. Drittel“, „in der Verlängerung“, „im 3. Drittel und in der Verlängerung“
export function periodsText(ps) {
  const thirds = ps.filter(p => p <= 3), parts = [];
  if (thirds.length) parts.push(`im ${thirds.map(p => `${p}.`).join(thirds.length === 2 ? ' und ' : ', ').replace(/, (\d\.)$/, ' und $1')} Drittel`);
  if (ps.some(p => p === 4)) parts.push('in der Verlängerung');
  return parts.join(' und ');
}

// Text zur Herkunft des Versatzes für die Oberfläche
export function offsetText(sg) {
  const sec = n => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(Math.round(n))} s`;
  if (sg.from === 'placed') {
    const offs = [...new Set(sg.items.map(i => Math.round(i.offset)))];
    const val = offs.length === 1 ? `Versatz ${sec(offs[0])}` : 'Versatz je Drittel';
    const src = sg.samples === 1 ? 'deinem gesetzten Tor' : `deinen ${sg.samples} gesetzten Toren`;
    if (!sg.uncovered) return `${val} aus ${src}`;
    const where = sg.uncoveredPeriods ? periodsText(sg.uncoveredPeriods) : (sg.uncovered === 1 ? 'in einem Drittel' : 'in mehreren Dritteln');
    return `${val} aus ${src}; ${where} fehlt noch ein gesetztes Tor, dort nur ungefähr, weil sich der Versatz in der Pause oft ändert – setz dort ${sg.uncovered === 1 ? 'eins' : 'je eins'}`;
  }
  if (sg.from === 'calibrated') return 'kalibriert, auf wenige Sekunden genau';
  return 'nicht kalibriert, nur ungefähr; setz ein Tor pro Drittel selbst, dann passen sich die übrigen an';
}

// Torszenen über den Proxy; nur für Spiele im Tablet-Modus, sonst gibt es keine
export async function fetchHighlights(game) {
  if (!game || !game.tablet_capture) return null;
  const res = await fetch(`api/game.php?id=${encodeURIComponent(game.id)}&highlights=1`);
  if (!res.ok || !(res.headers.get('Content-Type') || '').includes('application/json')) return null;
  return res.json();
}
