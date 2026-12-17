// ===== Zeitleiste für „Wie live erfassen“ (Relive) =====
// Zeigt die Tags eines Abschnitts bzw. des ganzen Videos als Punkte: Heimteam über der Mittellinie, Gastteam darunter,
// ohne Team auf der Linie (wie die Tore auf der Zeitleiste der Spielansicht). Dazu „erfasst bis“ (letzter Tag) und,
// aufgeklappt, eine Spur je Code mit ◀ ▶ zum vorigen bzw. nächsten Tag dieses Codes (ähnlich Spiideo).
// Ohne DOM: liefert Modell und Markup, relive.js zeichnet und reagiert auf Klicks.
import { esc, fmt } from './format.js';

// Reihenfolge der Spuren: wie die Knöpfe, danach alles andere aus dem Katalog
export const TRACK_ORDER = ['shot', 'faceoff', 'turnover', 'free_hit', 'counter', 'penalty_shot', 'empty_net', 'mark'];
export const LEAD = 3; // Sekunden vor einem Tag bzw. Anpfiff, damit man die Szene von Anfang an sieht

const clamp01 = x => Math.min(1, Math.max(0, x));
const side = team => (team === 'home' ? 'home' : team === 'guest' ? 'guest' : 'neutral');

// tags: [{ id, code, team, outcome, v, end? }], range: { a, b } in Videosekunden
// extra: { pp: [{ team, a, b }], events: [{ id, kind, team, v, text }] } (Überzahl, Saisonmanager)
// Liefert { a, b, markers, rows, last, done } mit x/w als Anteil 0–1 der Leiste.
// Jede Spur trägt counts { home, guest, neutral }.
export function trackModel(tags, { a, b }, { labelOf = c => c, pp = [], events = [] } = {}) {
  const span = Math.max(1, b - a), x = v => clamp01((v - a) / span);
  const inRange = t => (t.end != null ? t.end >= a && t.v <= b : t.v >= a && t.v <= b);
  const markers = tags.filter(t => t && Number.isFinite(t.v) && inRange(t)).sort((p, q) => p.v - q.v)
    .map(t => ({ id: t.id, code: t.code, team: t.team || null, outcome: t.outcome ?? null, v: t.v, x: x(t.v),
      w: t.end != null && t.end > t.v ? x(t.end) - x(t.v) : 0 }));
  const count = list => ({ home: list.filter(m => side(m.team) === 'home').length,
    guest: list.filter(m => side(m.team) === 'guest').length, neutral: list.filter(m => side(m.team) === 'neutral').length });
  const codes = [...new Set(markers.map(m => m.code))]
    .sort((p, q) => (TRACK_ORDER.indexOf(p) + 1 || 99) - (TRACK_ORDER.indexOf(q) + 1 || 99));
  const rows = codes.map(code => {
    const list = markers.filter(m => m.code === code);
    return { code, label: labelOf(code), count: list.length, counts: count(list), markers: list };
  });
  const bands = pp.filter(p => p.b > a && p.a < b).map(p => ({ team: p.team, v: p.a, x: x(p.a), w: x(p.b) - x(p.a) }));
  if (bands.length) rows.push({ code: 'pp', label: 'Überzahl', count: bands.length, counts: count(bands), bands });
  const evs = events.filter(e => e.v >= a && e.v <= b).map(e => ({ ...e, x: x(e.v) }));
  if (evs.length) rows.push({ code: 'sm', label: 'Tore, Strafen', count: evs.length, counts: count(evs), events: evs });
  const last = markers.length ? Math.max(...markers.map(m => m.v)) : null;
  return { a, b, markers, rows, last, done: last == null ? 0 : x(last) };
}

// Ende des Videos für die Leiste: Videolänge, sonst (Video noch nicht gestartet, z. B. iPad nach dem Neuladen)
// hinter dem letzten Tag bzw. Drittelende, damit vorhandene Tags auch ohne Länge zu sehen sind
export function videoEnd(duration, periods, tags) {
  if (duration > 0) return duration;
  const ends = [1];
  for (const s of Object.values(periods || {})) if (s) ends.push(s.end ?? (s.start != null ? s.start + 1800 : 0));
  for (const t of tags || []) if (t && Number.isFinite(t.v)) ends.push((t.end ?? t.v) + 30);
  return Math.max(...ends);
}

// Bereich der Leiste: scope 'period' = Abschnitt an der Stelle v (Anpfiff bis Ende bzw. geschätztes Ende),
// außerhalb der Abschnitte und bei scope 'all' das ganze Video (0 bis end).
// periods: { p: { start, end } }, endOf(p): geschätztes Ende, wenn keins gesetzt ist
export function trackRange(periods, v, end, endOf = () => null, scope = 'period') {
  if (scope !== 'all') {
    for (const [p, s] of Object.entries(periods || {})) {
      if (!s || s.start == null) continue;
      const e = s.end != null ? s.end : endOf(Number(p)) || s.start + 1800;
      if (v >= s.start - LEAD && v <= e) return { p: Number(p), a: s.start, b: e };
    }
  }
  return { p: null, a: 0, b: Math.max(1, end || 0) };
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

// ◀ ▶ einer Spur: voriger bzw. nächster Zeitpunkt aus vs relativ zur Stelle now.
// Nach einem Sprung steht das Video LEAD Sekunden vor dem Tag; der zählt dann nicht mehr als „nächster“.
export function stepTo(vs, now, dir) {
  const sorted = [...vs].filter(Number.isFinite).sort((p, q) => p - q);
  if (dir > 0) return sorted.find(v => v > now + LEAD + 0.5) ?? null;
  return [...sorted].reverse().find(v => v < now - 0.5) ?? null;
}

const pct = x => `${Math.round(x * 10000) / 100}%`;

// Markup einer Leiste: Punkte bzw. Bänder je Seite, optional „erfasst bis“ und Abspielkopf
// (data-track-head, wird im Takt verschoben)
function bar(items, { done = 0, head = null, text = () => '', sel = null } = {}) {
  let h = done ? `<div class="rt-done" style="width:${pct(done)}"></div>` : '';
  for (const m of items) {
    const cls = side(m.team), t = esc(text(m));
    if (m.kind) h += `<button type="button" class="rt-ev ${m.kind} ${cls}" style="left:${pct(m.x)}" data-track-v="${m.v}" title="${t}" aria-label="${t}"></button>`;
    else {
      // Tags tragen ihre ID (Trimmen in Relive), Überzahl-Bänder nicht; sel = gerade getrimmter Tag
      const id = m.id ? ` data-track-id="${esc(m.id)}"` : '', on = m.id && m.id === sel ? ' sel' : '';
      if (m.w) h += `<button type="button" class="rt-band ${cls}${on}" style="left:${pct(m.x)};width:${pct(Math.max(m.w, .006))}" data-track-v="${m.v}"${id} title="${t}" aria-label="${t}"></button>`;
      else h += `<button type="button" class="rt-pin ${cls}${on}" style="left:${pct(m.x)}" data-track-v="${m.v}"${id} title="${t}" aria-label="${t}"></button>`;
    }
  }
  if (head != null) h += `<div class="rt-head" data-track-head style="left:${pct(head)}"></div>`;
  return h;
}
const countText = c => [c.home && `${c.home} H`, c.guest && `${c.guest} G`, c.neutral && `${c.neutral}`].filter(Boolean).join(' · ');

// Ganze Zeitleiste: Kopf mit Sprüngen, Hauptleiste, aufgeklappt eine Spur je Code
// model aus trackModel; opts: { title, jumps, current, now, open, scope, text(marker), names: { home, guest } }
export function trackHtml(model, { title, jumps, current = null, now = null, open = false, scope = 'period', text = () => '', names = {}, sel = null }) {
  const head = now == null ? null : clamp01((now - model.a) / Math.max(1, model.b - model.a));
  const btns = jumps.periods.map(j => `<button type="button" class="btn ghost small${j.p === current ? ' active' : ''}" data-track-jump="${j.v}"${j.p === current ? ' aria-current="true"' : ''}>${esc(j.label)}</button>`).join('');
  const last = jumps.last != null ? `<button type="button" class="btn ghost small" data-track-jump="${Math.max(0, jumps.last - 1)}">Weiter bei ${fmt(jumps.last)}</button>` : '';
  const legend = names.home ? `<span class="rt-legend"><i class="home"></i>${esc(names.home)} <i class="guest"></i>${esc(names.guest)}</span>` : '';
  let h = `<div class="rt-top"><div class="rt-jumps" role="group" aria-label="Springen">${btns}${last}</div>`
    + `<div class="rt-tools"><button type="button" class="btn ghost small" data-track-scope aria-pressed="${scope === 'all'}">${scope === 'all' ? 'Nur Drittel' : 'Ganzes Video'}</button>`
    + `<button type="button" class="btn ghost small" data-track-toggle aria-expanded="${open}">${open ? 'Spuren zuklappen' : 'Alle Spuren'}</button></div></div>`
    + `<div class="rt-title"><span>${esc(title)}${legend}</span><span>${model.markers.length ? `${model.markers.length} Tags · erfasst bis ${fmt(model.last)}` : 'noch keine Tags'}</span></div>`
    + `<div class="rt-bar" data-track-bar>${bar(model.markers, { done: model.done, head, text, sel })}</div>`;
  if (open) {
    h += '<div class="rt-rows">' + model.rows.map(r => {
      const items = r.markers || r.bands || r.events;
      const nav = d => `<button type="button" class="rt-step" data-track-step="${d}" data-code="${esc(r.code)}" aria-label="${d > 0 ? 'Nächster' : 'Voriger'}: ${esc(r.label)}">${d > 0 ? '▶' : '◀'}</button>`;
      return `<div class="rt-row"><span class="rt-label" title="${esc(r.label)}">${esc(r.label)} <small>${countText(r.counts)}</small></span>`
        + `${nav(-1)}<div class="rt-bar small" data-track-bar>${bar(items, { head, sel, text: r.events ? e => e.text : r.bands ? b => `Überzahl ${b.team === 'home' ? names.home || 'Heim' : names.guest || 'Gast'} · ${fmt(b.v)}` : text })}</div>${nav(1)}</div>`;
    }).join('') + '</div>' + (model.rows.length ? '' : `<p class="note">${scope === 'all' ? 'Im Video' : 'In diesem Abschnitt'} gibt es noch keine Tags.</p>`);
  }
  return h;
}
