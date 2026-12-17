// ===== Beginn von Über- und Unterzahl in Videozeit =====
// Bei einer Strafe steht die Uhr: Die Phase beginnt in Spielzeit beim Pfiff, gespielt wird aber erst später.
// Der Beginn lässt sich pro Strafe setzen (state.ppStart, Sync-Ebene). Sonst wird geschätzt:
// Strafe + Durchschnitt der bereits gesetzten Abstände in diesem Video, ohne gesetzte Abstände die Einstellung (state.ppDelay).
import { state } from './state.js';
import { events, gameSec, periodLength } from './game.js';
import { timeOf, videoTimeAt } from './sync.js';
import { powerPlayPhases } from './phases.js';

// Gesetzte Abstände zwischen Pfiff und Spielbeginn in diesem Video (Sekunden).
// Nur Abstände, deren Beginn vor dem Ende der eigenen Phase liegt: Ein Beginn nach der Drittelpause
// (Strafe kurz vor Drittelende) oder nach einer folgenden Strafe ist kein typischer Abstand und würde
// den Durchschnitt für alle anderen Strafen verzerren.
export function ppGaps() {
  const gaps = [], phases = powerPlayPhases();
  for (const e of events()) {
    const set = state.ppStart[e.event_id], t = timeOf(e);
    if (set == null || t == null || set < t) continue;
    const end = phaseEndOf(e, phases);
    if (end != null && set < end) gaps.push(set - t);
  }
  return gaps;
}

// Videozeit, zu der die mit dieser Strafe beginnende Phase endet (null ohne Phase oder Zeit)
export function phaseEndOf(e, phases = powerPlayPhases()) {
  const ph = phaseOfPenalty(e, phases);
  return ph ? videoTimeAt(ph.p, ph.to) : null;
}

// Wie liegt ein gesetzter Beginn zur Phase? 'ok', 'nextPeriod' (nach dem Drittelende: die Überzahl
// beginnt erst im nächsten Abschnitt) oder 'afterEnd' (nach dem Ende der Phase, z. B. nach der nächsten Strafe)
export function ppStartPlacement(e, phases = powerPlayPhases()) {
  const set = state.ppStart[e.event_id], ph = phaseOfPenalty(e, phases);
  if (set == null || !ph) return 'ok';
  const end = videoTimeAt(ph.p, ph.to);
  if (end == null || set < end) return 'ok';
  return ph.to >= periodLength(ph.p) ? 'nextPeriod' : 'afterEnd';
}

// Gesetzter Beginn einer Strafe aus dem vorigen Abschnitt, der erst nach dessen Ende liegt
// (Strafe kurz vor Drittelende, gespielt wird erst nach der Pause). Gilt für die Fortsetzung der Phase bei 0:00.
function carriedStart(ph) {
  if (ph.from !== 0 || ph.p < 2) return null;
  const prev = ph.p - 1, prevEnd = videoTimeAt(prev, periodLength(prev));
  if (prevEnd == null) return null;
  const sets = events().filter(e => e.event_type === 'penalty' && Math.floor(e.period) === prev)
    .map(e => state.ppStart[e.event_id]).filter(v => v != null && v > prevEnd);
  return sets.length ? Math.max(...sets) : null;
}
// Geschätzter Abstand zwischen Pfiff und Spielbeginn in Sekunden
export function ppDelayEstimate() {
  const gaps = ppGaps();
  return gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : state.ppDelay;
}

// Strafen, mit denen eine Phase beginnt (gleicher Abschnitt, gleiche Spielzeit)
function penaltiesAt(p, g) {
  return events().filter(e => e.event_type === 'penalty' && Math.floor(e.period) === p && gameSec(e) === g);
}

// Beginnt mit dieser Strafe eine Über- oder Unterzahlphase? Liefert die Phase oder null
export function phaseOfPenalty(e, phases = powerPlayPhases()) {
  if (e.event_type !== 'penalty') return null;
  return phases.find(ph => ph.p === Math.floor(e.period) && ph.from === gameSec(e)) || null;
}

// Strafe am Drittelende (Spielzeit = Drittellänge): Die Phase beginnt erst mit dem nächsten Abschnitt bei 0:00,
// also beim Anpfiff, der als Drittelbeginn schon gesetzt ist. Liefert diese Phase oder null
export function phaseAfterBreak(e, phases = powerPlayPhases()) {
  if (e.event_type !== 'penalty') return null;
  const p = Math.floor(e.period);
  if (gameSec(e) < periodLength(p)) return null;
  return phases.find(ph => ph.p === p + 1 && ph.from === 0) || null;
}

// Beginn für eine Strafe: { v, set } oder null ohne Videozeit
export function ppStartOf(e, delay = ppDelayEstimate()) {
  const set = state.ppStart[e.event_id];
  if (set != null) return { v: set, set: true };
  const t = timeOf(e);
  return t == null ? null : { v: t + delay, set: false };
}

// Videozeit, ab der eine Phase im Clip beginnt; raw = Beginn laut Interpolation (Pfiff), end = Ende der Phase
// Liefert end, wenn die Phase in diesem Abschnitt gar nicht gespielt wird (Beginn erst nach der Drittelpause).
export function phaseStart(ph, raw, end, delay = ppDelayEstimate()) {
  const pens = penaltiesAt(ph.p, ph.from);
  if (!pens.length) {
    // Teil nach der Drittelpause oder nach Ablauf einer Strafe; nach der Pause ggf. der gesetzte Beginn
    const c = carriedStart(ph);
    return c != null && c > raw && c < end ? c : raw;
  }
  const e = pens.find(x => state.ppStart[x.event_id] != null) || pens[0];
  const s = ppStartOf(e, delay);
  if (!s) return raw;
  if (s.set) {
    if (s.v < end) return Math.max(s.v, raw);
    // Beginn nach dem Ende der Phase: nach dem Drittelende gehört er in den nächsten Abschnitt,
    // sonst ist er unplausibel (Hinweis in der Strafen-Zeile) und es gilt der Pfiff
    return ph.to >= periodLength(ph.p) ? end : raw;
  }
  return s.v < end - 3 ? Math.max(s.v, raw) : raw; // Phase kürzer als der Abstand: beim Pfiff lassen
}

// Beginn setzen (null = wieder schätzen); nie vor der Strafe
export function setPpStart(e, v) {
  if (v == null) { delete state.ppStart[e.event_id]; return; }
  const t = timeOf(e);
  state.ppStart[e.event_id] = Math.round(Math.max(v, t ?? 0) * 10) / 10;
}

// ===== Überzahl getippt (Live-Erfassung, Relive) =====
// Der Tipp „Überzahl“ legt keine eigene Phase an: Über- und Unterzahl kommen aus den Strafen im Saisonmanager.
// Er setzt nur den Spielbeginn nach der passenden Strafe des Gegners, also genau den Teil, der sonst geschätzt wird.
export const PP_END_TOLERANCE = 15; // Sekunden, ab denen ein getipptes Ende als abweichend gilt

// Ende der Überzahl in Videozeit, auch über anschließende Abschnitte desselben Teams (z. B. 5:3 → 5:4)
function runEnd(ph, phases) {
  let to = ph.to;
  for (const x of phases) if (x.p === ph.p && x.team === ph.team && x.from === to) to = x.to;
  return videoTimeAt(ph.p, to);
}

// Strafe des Gegners, nach der team bei Videozeit v in Überzahl spielt: höchstens 2 s nach v gepfiffen,
// v vor dem Ende der Überzahl; von mehreren die letzte. Liefert { e, end, set } oder null.
export function powerplayPenalty(team, v, phases = powerPlayPhases()) {
  let best = null;
  for (const e of events()) {
    if (e.event_type !== 'penalty' || e.event_team === team) continue;
    const ph = phaseOfPenalty(e, phases) || phaseAfterBreak(e, phases), t = timeOf(e);
    if (!ph || ph.team !== team || t == null || t > v + 2) continue;
    const end = runEnd(ph, phases);
    if (end == null || v >= end) continue;
    if (!best || t > best.t) best = { e, t, end };
  }
  return best && { e: best.e, end: best.end, set: state.ppStart[best.e.event_id] != null };
}

// Getippte Überzahlen übernehmen: [{ team, v, end }] → { set, unmatched, endOff }
// set: Beginne gesetzt; unmatched: ohne passende Strafe; endOff: getipptes Ende weicht von den Strafen ab
export function applyPowerplayStarts(list) {
  const phases = powerPlayPhases(), out = { set: 0, unmatched: 0, endOff: 0 };
  for (const x of list) {
    const c = powerplayPenalty(x.team, x.v, phases);
    if (!c) { out.unmatched++; continue; }
    setPpStart(c.e, x.v);
    out.set++;
    if (x.end != null && Math.abs(x.end - c.end) > PP_END_TOLERANCE) out.endOff++;
  }
  return out;
}
