// ===== Zeitleiste für „Wie live erfassen“ (Relive) =====
// Zeigt die Tags eines Abschnitts (bzw. des ganzen Videos) als Marken, „erfasst bis“ (letzter Tag) und,
// aufgeklappt, eine Spur je Code. Ohne DOM: liefert Modell und Markup, relive.js zeichnet und reagiert auf Klicks.
import { esc, fmt } from './format.js';

// Reihenfolge der Spuren: wie die Knöpfe, danach alles andere aus dem Katalog
export const TRACK_ORDER = ['shot', 'faceoff', 'turnover', 'free_hit', 'counter', 'penalty_shot', 'empty_net', 'mark'];
export const LEAD = 3; // Sekunden vor einem Tag bzw. Anpfiff, damit man die Szene von Anfang an sieht

const clamp01 = x => Math.min(1, Math.max(0, x));

// tags: [{ id, code, team, v, end? }], range: { a, b } in Videosekunden
// extra: { pp: [{ team, a, b }], events: [{ id, kind, team, v, text }] } (Überzahl, Saisonmanager)
// Liefert { a, b, markers, rows, last, done } mit x/w als Anteil 0–1 der Leiste.
export function trackModel(tags, { a, b }, { labelOf = c => c, pp = [], events = [] } = {}) {
  const span = Math.max(1, b - a), x = v => clamp01((v - a) / span);
  const inRange = t => (t.end != null ? t.end >= a && t.v <= b : t.v >= a && t.v <= b);
  const markers = tags.filter(t => t && Number.isFinite(t.v) && inRange(t)).sort((p, q) => p.v - q.v)
    .map(t => ({ id: t.id, code: t.code, team: t.team || null, outcome: t.outcome ?? null, v: t.v, x: x(t.v),
      w: t.end != null && t.end > t.v ? x(t.end) - x(t.v) : 0 }));
  const codes = [...new Set(markers.map(m => m.code))]
    .sort((p, q) => (TRACK_ORDER.indexOf(p) + 1 || 99) - (TRACK_ORDER.indexOf(q) + 1 || 99));
  const rows = codes.map(code => ({ code, label: labelOf(code), count: markers.filter(m => m.code === code).length,
    markers: markers.filter(m => m.code === code) }));
  const bands = pp.filter(p => p.b > a && p.a < b).map(p => ({ team: p.team, x: x(p.a), w: x(p.b) - x(p.a) }));
  if (bands.length) rows.push({ code: 'pp', label: 'Überzahl', count: bands.length, bands });
  const evs = events.filter(e => e.v >= a && e.v <= b).map(e => ({ ...e, x: x(e.v) }));
  if (evs.length) rows.push({ code: 'sm', label: 'Saisonmanager', count: evs.length, events: evs });
  const last = markers.length ? Math.max(...markers.map(m => m.v)) : null;
  return { a, b, markers, rows, last, done: last == null ? 0 : x(last) };
}

// Bereich der Leiste: der Abschnitt an der Stelle v (Anpfiff bis Ende bzw. geschätztes Ende), sonst das ganze Video.
// periods: { p: { start, end } }, endOf(p): geschätztes Ende, wenn keins gesetzt ist
export function trackRange(periods, v, duration, endOf = () => null) {
  for (const [p, s] of Object.entries(periods || {})) {
    if (!s || s.start == null) continue;
    const end = s.end != null ? s.end : endOf(Number(p)) || s.start + 1800;
    if (v >= s.start - LEAD && v <= end) return { p: Number(p), a: s.start, b: end };
  }
  return { p: null, a: 0, b: Math.max(1, duration || 0) };
}

// Sprungziele: Anpfiff je Abschnitt (mit Vorlauf) und der letzte Tag insgesamt
export function jumpTargets(periods, tags, names) {
  const out = [];
  for (const [p, s] of Object.entries(periods || {}).sort((x, y) => x[0] - y[0])) {
    if (s && s.start != null) out.push({ p: Number(p), label: names(Number(p)), v: Math.max(0, s.start - LEAD) });
  }
  const vs = (tags || []).filter(t => t && Number.isFinite(t.v)).map(t => t.v);
  return { periods: out, last: vs.length ? Math.max(...vs) : null };
}

const teamCls = t => (t === 'home' || t === 'guest' ? t : 'neutral');
const pct = x => `${Math.round(x * 10000) / 100}%`;

// Markup einer Leiste: Marken, optional „erfasst bis“ und Abspielkopf (data-track-head, wird im Takt verschoben)
function bar(markers, { done = 0, head = null, text = m => '' } = {}) {
  let h = done ? `<div class="rt-done" style="width:${pct(done)}"></div>` : '';
  for (const m of markers) {
    h += m.w ? `<button type="button" class="rt-band ${teamCls(m.team)}" style="left:${pct(m.x)};width:${pct(Math.max(m.w, .01))}" data-track-v="${m.v}" title="${esc(text(m))}"></button>`
      : `<button type="button" class="rt-pin ${teamCls(m.team)}" style="left:${pct(m.x)}" data-track-v="${m.v}" title="${esc(text(m))}"></button>`;
  }
  if (head != null) h += `<div class="rt-head" data-track-head style="left:${pct(head)}"></div>`;
  return h;
}

// Ganze Zeitleiste: Kopf mit Sprüngen, Hauptleiste, aufgeklappt eine Spur je Code
// model aus trackModel; opts: { title, jumps, current, now, open, text(marker) }
export function trackHtml(model, { title, jumps, current = null, now = null, open = false, text = () => '' }) {
  const head = now == null ? null : clamp01((now - model.a) / Math.max(1, model.b - model.a));
  const btns = jumps.periods.map(j => `<button type="button" class="btn ghost small${j.p === current ? ' active' : ''}" data-track-jump="${j.v}"${j.p === current ? ' aria-current="true"' : ''}>${esc(j.label)}</button>`).join('');
  const last = jumps.last != null ? `<button type="button" class="btn ghost small" data-track-jump="${Math.max(0, jumps.last - 1)}">Weiter bei ${fmt(jumps.last)}</button>` : '';
  let h = `<div class="rt-top"><div class="rt-jumps" role="group" aria-label="Springen">${btns}${last}</div>`
    + `<button type="button" class="btn ghost small" data-track-toggle aria-expanded="${open}">${open ? 'Spuren zuklappen' : 'Alle Spuren'}</button></div>`
    + `<div class="rt-title"><span>${esc(title)}</span><span>${model.markers.length ? `${model.markers.length} Tags · erfasst bis ${fmt(model.last)}` : 'noch keine Tags'}</span></div>`
    + `<div class="rt-bar" data-track-bar>${bar(model.markers, { done: model.done, head, text })}</div>`;
  if (open) {
    h += '<div class="rt-rows">' + model.rows.map(r => {
      let inner = '';
      if (r.markers) inner = bar(r.markers, { text });
      else if (r.bands) inner = r.bands.map(b => `<div class="rt-band ${teamCls(b.team)}" style="left:${pct(b.x)};width:${pct(Math.max(b.w, .01))}"></div>`).join('');
      else if (r.events) inner = r.events.map(e => `<button type="button" class="rt-ev ${e.kind} ${teamCls(e.team)}" style="left:${pct(e.x)}" data-track-v="${e.v}" title="${esc(e.text)}"></button>`).join('');
      if (head != null) inner += `<div class="rt-head" data-track-head style="left:${pct(head)}"></div>`;
      return `<div class="rt-row"><span class="rt-label">${esc(r.label)} <small>${r.count}</small></span><div class="rt-bar small" data-track-bar>${inner}</div></div>`;
    }).join('') + '</div>' + (model.rows.length ? '' : '<p class="note">In diesem Abschnitt gibt es noch keine Tags.</p>');
  }
  return h;
}
