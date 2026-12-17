// ===== Live-Erfassung: Datenmodell und Abgleich mit dem Video =====
// Während des Spiels werden auf dem Handy Ereignisse mit der Uhrzeit des Geräts getippt (live.html, später).
// Nach dem Spiel rechnet dieses Modul sie in Videozeit um und macht daraus Tags für die Tag-Ebene.
// Ohne DOM und ohne globalen Zustand, Plan und Begründungen in docs/live-tagging.md.
//
// Grundsatz: Uhrzeit und Video laufen beide in Echtzeit. Innerhalb eines durchgehenden Videoabschnitts gilt
//   Videozeit = Uhrzeit − Anpfiff (Uhrzeit) + Drittelbeginn (Videozeit).
// Der Anpfiff wird live mitgetippt und ist der Anker je Abschnitt; die Reaktionszeit beim Tippen hebt sich dadurch
// weitgehend auf. Den Drittelbeginn im Video liefert der Sync (state.periods) oder ein von Hand gesetzter Wert.
//
// Live-Datei (eine je Spiel und Gerät, gespeichert unter floortag-live:<Spiel>):
//   { v: 1, game, device, role: 'all', clockOffset: 0,
//     periods: [{ period, start, end }],          // Uhrzeit in Epoch-ms, end = null bis „Drittelende“
//     tags: [{ id, key, team, outcome, at, end }], // at/end in Epoch-ms; end nur bei Phasen (Torhüter raus)
//     seq }                                        // Zähler für die nächste Tag-ID

import { mergeTagLayer } from './merge.js';
import { padCounts } from './livepad.js';

export const LIVE_VERSION = 1;

// Was live getippt werden kann: Teilmenge des Katalogs in tags.js, gleiche Schlüssel und Ergebnisse.
// Bully: das Ergebnis ist das Team, das ihn gewinnt (wie im Katalog, teamFromOutcome).
export const LIVE_KEYS = {
  shot: { outcomes: ['on', 'off', 'blocked', 'goal'] },
  faceoff: { outcomes: ['home', 'guest'], teamFromOutcome: true },
  turnover: {},
  free_hit: {},
  counter: {},
  // Penalty ohne Ergebnis: das kommt beim Übernehmen aus dem Saisonmanager (smPenaltyOutcome in tags.js)
  penalty_shot: {},
  empty_net: { phase: true },
  // Überzahl des Teams (Phase): wird kein Tag, sondern setzt beim Übernehmen den Spielbeginn nach der
  // passenden Strafe des Gegners (state.ppStart, ppstart.js); Über- und Unterzahl selbst kommen aus den Strafen
  powerplay: { phase: true },
  // Szene markieren: ohne Team
  mark: { neutral: true }
};

const TEAMS = ['home', 'guest'];
const round1 = x => Math.round(x * 10) / 10;
const isTime = x => Number.isFinite(x) && x > 0;

// Zufällige Kennung eines Geräts (6 Zeichen), damit Tags mehrerer Erfasser verschiedene IDs bekommen
export function newDeviceId(random = Math.random) {
  let s = '';
  while (s.length < 6) s += Math.floor(random() * 36).toString(36);
  return s;
}

export function newLive(game, device) {
  return { v: LIVE_VERSION, game: Number(game), device, role: 'all', clockOffset: 0, periods: [], tags: [], seq: 0 };
}

// ----- Erfassen (alle Funktionen geben eine neue Live-Datei zurück, die alte bleibt unverändert) -----

const copy = live => ({ ...live, periods: live.periods.map(p => ({ ...p })), tags: live.tags.map(t => ({ ...t })) });

// Abschnitt, der gerade läuft (Anpfiff ohne Ende), sonst null
export function runningPeriod(live) {
  const last = live.periods[live.periods.length - 1];
  return last && last.end == null ? last.period : null;
}

// Anpfiff: nächster Abschnitt nach dem letzten (1, 2, 3, 4 Verlängerung, 5 Penaltyschießen), oder ein bestimmter.
// Ein laufender Abschnitt wird dabei beendet. Ein schon erfasster Abschnitt bekommt den neuen Anpfiff (korrigieren).
// Mit dem Drittelende kommt der Torhüter zurück: offene Phasen enden dort
function closePhases(live, at) {
  for (const t of live.tags) if (LIVE_KEYS[t.key].phase && t.end == null && t.at <= at) t.end = at;
}

export function startPeriod(live, at, period = null) {
  const out = copy(live);
  const last = out.periods[out.periods.length - 1];
  if (last && last.end == null) { last.end = at; closePhases(out, at); }
  const p = period || (last ? last.period + 1 : 1);
  const have = out.periods.find(x => x.period === p);
  if (have) { have.start = at; have.end = null; } else out.periods.push({ period: p, start: at, end: null });
  out.periods.sort((a, b) => a.period - b.period);
  return out;
}

export function endPeriod(live, at) {
  const out = copy(live), p = runningPeriod(out);
  if (p != null) { out.periods.find(x => x.period === p).end = at; closePhases(out, at); }
  return out;
}

// Tag tippen. Ungültige Angaben werfen, damit Fehler in der Oberfläche früh auffallen.
export function addLiveTag(live, { key, team = null, outcome = null }, at) {
  const def = LIVE_KEYS[key];
  if (!def) throw new Error(`Live nicht erfassbar: ${key}`);
  if (def.outcomes && !def.outcomes.includes(outcome)) throw new Error(`Unbekanntes Ergebnis für ${key}: ${outcome}`);
  const t = def.neutral ? null : def.teamFromOutcome ? outcome : team;
  if (!def.neutral && !TEAMS.includes(t)) throw new Error(`Team fehlt für ${key}`);
  const out = copy(live);
  out.seq = (out.seq || 0) + 1;
  const tag = { id: `l${out.seq}`, key, team: t, outcome: def.outcomes ? outcome : null, at };
  if (def.phase) tag.end = null;
  out.tags.push(tag);
  return { live: out, tag };
}

// Offene Phase eines Teams (Torhüter raus ohne Ende), sonst null
export function openLivePhase(live, key, team) {
  for (let i = live.tags.length - 1; i >= 0; i--) {
    const t = live.tags[i];
    if (t.key === key && t.team === team) return t.end == null ? t : null;
  }
  return null;
}

export function endLivePhase(live, id, at) {
  const out = copy(live), t = out.tags.find(x => x.id === id);
  if (t && LIVE_KEYS[t.key] && LIVE_KEYS[t.key].phase) t.end = at;
  return out;
}

// Rückgängig: zuletzt getippten Tag entfernen
export function undoLast(live) {
  if (!live.tags.length) return live;
  const out = copy(live);
  out.tags.pop();
  return out;
}

export function removeLiveTag(live, id) {
  const out = copy(live);
  out.tags = out.tags.filter(t => t.id !== id);
  return out;
}

// Live-Datei aus fremder Quelle (Speicher, Datei, Account) prüfen: nur bekannte Felder, Unbrauchbares fällt weg.
// Gibt null zurück, wenn es gar keine Live-Datei ist.
export function cleanLive(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== LIVE_VERSION || !Number.isFinite(Number(raw.game))) return null;
  const device = typeof raw.device === 'string' && /^[a-z0-9]{1,12}$/.test(raw.device) ? raw.device : 'x';
  const periods = (Array.isArray(raw.periods) ? raw.periods : [])
    .filter(p => p && Number.isInteger(p.period) && p.period >= 1 && p.period <= 5 && isTime(p.start))
    .map(p => ({ period: p.period, start: p.start, end: isTime(p.end) && p.end >= p.start ? p.end : null }))
    .filter((p, i, all) => all.findIndex(x => x.period === p.period) === i)
    .sort((a, b) => a.period - b.period);
  const tags = (Array.isArray(raw.tags) ? raw.tags : []).filter(t => {
    const def = t && LIVE_KEYS[t.key];
    if (!def || typeof t.id !== 'string' || !/^l\d{1,6}$/.test(t.id) || !isTime(t.at) || (!def.neutral && !TEAMS.includes(t.team))) return false;
    if (def.outcomes && !def.outcomes.includes(t.outcome)) return false;
    return !def.teamFromOutcome || t.outcome === t.team;
  }).map(t => {
    const def = LIVE_KEYS[t.key], out = { id: t.id, key: t.key, team: def.neutral ? null : t.team, outcome: def.outcomes ? t.outcome : null, at: t.at };
    if (def.phase) out.end = isTime(t.end) && t.end >= t.at ? t.end : null;
    return out;
  }).filter((t, i, all) => all.findIndex(x => x.id === t.id) === i);
  const seq = Math.max(Number.isInteger(raw.seq) ? raw.seq : 0, ...tags.map(t => Number(t.id.slice(1))));
  return {
    v: LIVE_VERSION, game: Number(raw.game), device, role: 'all',
    clockOffset: Number.isFinite(raw.clockOffset) ? raw.clockOffset : 0, periods, tags, seq
  };
}

// ----- Abgleich mit dem Video -----

// Abschnitt, in den eine Uhrzeit fällt: vom Anpfiff bis zum Ende bzw. bis zum nächsten Anpfiff.
// null vor dem ersten Anpfiff und in den Pausen.
export function livePeriodAt(live, at) {
  const ps = live.periods;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i], next = ps[i + 1];
    const until = p.end != null ? p.end : next ? next.start : Infinity;
    if (at >= p.start && at <= until) return p.period;
  }
  return null;
}

// Versatz je Abschnitt in Sekunden: Videozeit = Uhrzeit / 1000 + Versatz.
// periods: Drittelgrenzen aus dem Sync ({ 1: { start, end } } in Videosekunden),
// starts: von Hand gesetzte Drittelbeginne ({ 1: Videosekunde }), gehen vor.
export function liveOffsets(live, { periods = {}, starts = {} } = {}) {
  const out = {};
  for (const p of live.periods) {
    const manual = starts[p.period], sync = periods[p.period] && periods[p.period].start;
    const v = Number.isFinite(manual) ? manual : Number.isFinite(sync) ? sync : null;
    if (v == null) continue;
    out[p.period] = { offset: v - (p.start + (live.clockOffset || 0)) / 1000, from: Number.isFinite(manual) ? 'manual' : 'sync' };
  }
  return out;
}

// Rechnet die Live-Tags in Tags der Tag-Ebene um.
// options: periods und starts wie bei liveOffsets, fine (Feinversatz in s, für alle Abschnitte),
// duration (Videolänge in s, 0 = unbekannt), anchors (freie Anker aus dem Sync, nur für Warnungen).
// Rückgabe:
//   tags      Tags wie aus addTag in tags.js, ID „L<Gerät>-<Live-ID>“, damit ein zweiter Abgleich sie wiedererkennt
//   offsets   Versatz je Abschnitt (siehe liveOffsets)
//   skipped   [{ id, reason }] nicht übernommene Tags: pause (vor dem ersten Anpfiff bzw. in einer Pause),
//             no_start (Drittelbeginn im Video fehlt), before_video, after_video, outside_period (vor bzw. nach
//             den Drittelgrenzen im Sync, z. B. weil dem Video ein Stück fehlt)
//   warnings  [{ period, kind, diff? }] length: Drittel live und im Video verschieden lang (diff in s, Video − live),
//             anchors: im Sync gibt es freie Anker in diesem Abschnitt (Streamlücke?), dort nur ungefähr
//   missingStarts  Abschnitte mit Live-Tags, aber ohne Drittelbeginn im Video
export const LENGTH_TOLERANCE = 5;
export function liveToTags(live, { periods = {}, starts = {}, fine = 0, duration = 0, anchors = {} } = {}) {
  const offsets = liveOffsets(live, { periods, starts });
  const clock = live.clockOffset || 0;
  const toVideo = (p, at) => round1((at + clock) / 1000 + offsets[p].offset + fine);
  const tags = [], skipped = [], missing = new Set();
  for (const t of live.tags) {
    const p = livePeriodAt(live, t.at);
    if (p == null) { skipped.push({ id: t.id, reason: 'pause' }); continue; }
    if (!offsets[p]) { skipped.push({ id: t.id, reason: 'no_start' }); missing.add(p); continue; }
    const v = toVideo(p, t.at), sp = periods[p] || {};
    let reason = null;
    if (v < 0) reason = 'before_video';
    else if (duration > 0 && v > duration) reason = 'after_video';
    else if ((Number.isFinite(sp.start) && v < sp.start - 1) || (Number.isFinite(sp.end) && v > sp.end + 1)) reason = 'outside_period';
    if (reason) { skipped.push({ id: t.id, reason }); continue; }
    const tag = {
      id: `L${live.device}-${t.id}`, code: t.key, v, team: t.team, outcome: t.outcome,
      place: null, players: { home: null, guest: null }, comment: ''
    };
    if (LIVE_KEYS[t.key].phase) {
      // Ende im selben Abschnitt umrechnen; endet die Phase erst nach dem Drittelende, gilt sie bis zur Drittelgrenze
      const pe = t.end != null ? livePeriodAt(live, t.end) : null;
      tag.end = t.end == null ? null : pe === p ? toVideo(p, t.end) : Number.isFinite(sp.end) ? sp.end : null;
    }
    tags.push(tag);
  }
  const warnings = [];
  for (const p of live.periods) {
    const sp = periods[p.period];
    if (offsets[p.period] && p.end != null && sp && Number.isFinite(sp.start) && Number.isFinite(sp.end)) {
      const diff = round1((sp.end - sp.start) - (p.end - p.start) / 1000);
      if (Math.abs(diff) > LENGTH_TOLERANCE) warnings.push({ period: p.period, kind: 'length', diff });
    }
    if ((anchors[p.period] || []).length && live.tags.some(t => livePeriodAt(live, t.at) === p.period)) {
      warnings.push({ period: p.period, kind: 'anchors' });
    }
  }
  tags.sort((a, b) => a.v - b.v);
  return { tags, offsets, skipped, warnings, missingStarts: [...missing].sort((a, b) => a - b) };
}

// Übernimmt umgerechnete Live-Tags in die eigenen Tags, wiederholbar:
// - Gleiche ID (schon einmal übernommen): Zeit und Ende werden nachgezogen (z. B. nach geändertem Feinversatz),
//   alles, was man inzwischen nachgetragen hat (Spieler, Ort, Kommentar), bleibt.
// - Sonst wie beim Zusammenführen (mergeTagLayer): Ein eigener Tag mit gleichem Code und Team höchstens 1 s daneben
//   gilt als derselbe und bleibt, leere Angaben werden ergänzt.
// Gibt { tags, stats: { added, moved, unchanged, duplicates } } zurück, ownTags bleibt unverändert.
export function applyLiveTags(ownTags, liveTags) {
  const own = ownTags.map(t => ({ ...t, players: t.players ? { ...t.players } : t.players }));
  const byId = new Map(own.map(t => [t.id, t]));
  let moved = 0, unchanged = 0;
  const rest = [];
  for (const t of liveTags) {
    const o = byId.get(t.id);
    if (!o) { rest.push(t); continue; }
    const endChanged = 'end' in t && (o.end ?? null) !== (t.end ?? null);
    if (Math.abs(o.v - t.v) > 0.05 || endChanged) {
      o.v = t.v;
      if ('end' in t) o.end = t.end;
      moved++;
    } else unchanged++;
  }
  const { result, stats } = mergeTagLayer({ tags: own }, { tags: rest });
  const tags = result.tags.sort((a, b) => a.v - b.v);
  return { tags, stats: { added: stats.added, moved, unchanged, duplicates: stats.duplicates } };
}

// ----- Kurzstatistik für die Live-Seite -----

// Zählt je Team, optional nur für einen Abschnitt (null = alle; Tags in Pausen zählen nur bei „alle“ mit).
// { home: { shots, on, off, blocked, goal, faceoffs, turnovers }, guest: {…} }
export function liveSummary(live, period = null) {
  return padCounts(live.tags.filter(t => period == null || livePeriodAt(live, t.at) === period));
}

// Vorschlag für fehlende Drittelbeginne im Video: Läuft das Video zwischen zwei Abschnitten durch (Livestream ohne
// Schnitt), gilt der Versatz eines Abschnitts mit bekanntem Beginn auch für die anderen. Genommen wird der nächstgelegene.
// Gibt { <Abschnitt>: { v, from } } nur für Abschnitte ohne Beginn zurück; nie automatisch übernehmen.
export function suggestStarts(live, { periods = {}, starts = {} } = {}) {
  const offsets = liveOffsets(live, { periods, starts }), known = Object.keys(offsets).map(Number);
  const out = {};
  if (!known.length) return out;
  for (const p of live.periods) {
    if (offsets[p.period]) continue;
    const from = known.reduce((a, b) => (Math.abs(b - p.period) < Math.abs(a - p.period) ? b : a));
    out[p.period] = { v: round1((p.start + (live.clockOffset || 0)) / 1000 + offsets[from].offset), from };
  }
  return out;
}

// Feinversatz, mit dem die Live-Tags schon übernommen wurden: Median des Abstands der übernommenen Tags (gleiche ID)
// zu ihrer Zeit ohne Feinversatz, auf ganze Sekunden. So geht der Feinversatz beim Neuladen nicht verloren, und
// „erneut übernehmen“ schiebt nichts unbemerkt zurück. 0, wenn noch nichts übernommen ist.
export function appliedFine(live, ownTags, options = {}) {
  const own = new Map(ownTags.map(t => [t.id, t.v]));
  const diffs = liveToTags(live, { ...options, fine: 0 }).tags.filter(t => own.has(t.id)).map(t => own.get(t.id) - t.v).sort((a, b) => a - b);
  if (!diffs.length) return 0;
  const m = diffs.length % 2 ? diffs[(diffs.length - 1) / 2] : (diffs[diffs.length / 2 - 1] + diffs[diffs.length / 2]) / 2;
  return Math.round(m);
}
