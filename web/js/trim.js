// ===== Szene eines Tags trimmen (Vorbild: Clip-Editor in Spiideo) =====
// Ohne DOM: Ausschnitt der Leiste und Markup. Bedienung (Klicks, Ziehen) in trimview.js, Daten in tags.js
// (tagRange, trimTag, resetTrim). Kurze Tags: Beginn und Ende der Szene um den Zeitpunkt des Tags;
// Phasen (Torhüter raus): Beginn und Ende der Phase selbst.
import { esc, fmt } from './format.js';

export const TRIM_PAD = 5; // Sekunden Rand links und rechts der Szene; „+5 s“ erweitert ihn je Seite
const clamp01 = x => Math.min(1, Math.max(0, x));
const pct = x => `${Math.round(clamp01(x) * 10000) / 100}%`;
const secs = s => `${Math.round(s * 10) / 10}`.replace('.', ',') + ' s';

// Ausschnitt der Leiste in Videosekunden: Szene und Tag mit Rand, links nie unter 0
export function trimWindow(range, v, widen = { l: 0, r: 0 }) {
  const a = Math.max(0, Math.min(range.start, v) - TRIM_PAD - (widen.l || 0));
  const b = Math.max(range.end, v) + TRIM_PAD + (widen.r || 0);
  return { a, b: Math.max(b, a + 1) };
}

// Beschreibung der Szene für die Zeile im Nachtrag: „12:30–12:43 · 13 s · 8 s vorher, 5 s danach“
export function trimSummary(range, v, phase) {
  const len = secs(range.end - range.start);
  if (phase) return `${fmt(range.start)}–${fmt(range.end)} · ${len}`;
  return `${fmt(range.start)}–${fmt(range.end)} · ${len} · ${secs(v - range.start)} vorher, ${secs(range.end - v)} danach`;
}

// Editor: Knöpfe wie Spiideo ({← { } →}), Leiste mit zwei Griffen, Zeiten mit ±1 s, Standard
// opts: { id, v, range, win, phase, custom, std: { pre, post }, now }
export function trimHtml({ id, v, range, win, phase = false, custom = false, std = null, now = null }) {
  const x = t => (t - win.a) / Math.max(1, win.b - win.a);
  const head = now == null ? '' : `<div class="tm-head" data-trim-head style="left:${pct(x(now))}"></div>`;
  const tag = phase ? '' : `<div class="tm-tag" style="left:${pct(x(v))}" title="Tag bei ${fmt(v)}"></div>`;
  const edge = (e, label) => {
    const t = e === 'start' ? range.start : range.end;
    const rel = phase ? '' : ` <small>${e === 'start' ? `${secs(v - t)} vorher` : `${secs(t - v)} danach`}</small>`;
    return `<span class="tm-edge"><span class="tm-lbl">${label}</span>`
      + `<button type="button" class="btn ghost small" data-trim="nudge" data-edge="${e}" data-d="-1" aria-label="${label} 1 s früher">−1 s</button>`
      + `<span class="tm-time" data-trim-time="${e}">${fmt(t)}${rel}</span>`
      + `<button type="button" class="btn ghost small" data-trim="nudge" data-edge="${e}" data-d="1" aria-label="${label} 1 s später">+1 s</button></span>`;
  };
  const reset = phase ? '' : `<button type="button" class="btn ghost small" data-trim="reset"${custom ? '' : ' disabled'}>Standard${std ? ` (${secs(std.pre)} / ${secs(std.post)})` : ''}</button>`;
  return `<div class="trim" data-trim-id="${esc(id)}" data-a="${win.a}" data-b="${win.b}">
    <div class="tm-top" role="group" aria-label="Grenzen setzen">
      <button type="button" class="btn ghost small" data-trim="go" data-edge="start" title="Zum Beginn springen">{←</button>
      <button type="button" class="btn small" data-trim="here" data-edge="start" title="Beginn auf die aktuelle Videozeit setzen">{ Beginn hier</button>
      <button type="button" class="btn small" data-trim="here" data-edge="end" title="Ende auf die aktuelle Videozeit setzen">Ende hier }</button>
      <button type="button" class="btn ghost small" data-trim="go" data-edge="end" title="Zum Ende springen">→}</button>
      <button type="button" class="btn ghost small" data-trim="play">Szene abspielen</button>
    </div>
    <div class="tm-strip">
      <button type="button" class="btn ghost small" data-trim="widen" data-side="l" aria-label="Ausschnitt 5 s nach vorn erweitern">+5 s</button>
      <div class="tm-bar" data-trim-bar>
        <div class="tm-sel" data-trim-sel style="left:${pct(x(range.start))};width:${pct(x(range.end) - x(range.start))}"></div>
        ${tag}
        <div class="tm-handle" data-trim-handle="start" style="left:${pct(x(range.start))}" role="slider" aria-label="Beginn" aria-valuetext="${fmt(range.start)}" tabindex="0"></div>
        <div class="tm-handle" data-trim-handle="end" style="left:${pct(x(range.end))}" role="slider" aria-label="Ende" aria-valuetext="${fmt(range.end)}" tabindex="0"></div>
        ${head}
      </div>
      <button type="button" class="btn ghost small" data-trim="widen" data-side="r" aria-label="Ausschnitt 5 s nach hinten erweitern">+5 s</button>
    </div>
    <div class="tm-times">${edge('start', 'Beginn')}<span class="tm-len" data-trim-len>${secs(range.end - range.start)}</span>${edge('end', 'Ende')}${reset}</div>
  </div>`;
}
