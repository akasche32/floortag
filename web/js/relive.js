// ===== „Wie live erfassen“ (Relive) in der Spielansicht =====
// Dieselben großen Knöpfe wie auf live.html (livepad.js), aber neben dem laufenden Video: Jeder Tipp wird sofort
// ein Tag an der aktuellen Videozeit, ohne Uhrzeit und ohne Abgleich. Gedacht fürs schnelle Erfassen in einem
// Durchgang, zum Üben vor dem ersten Einsatz in der Halle und fürs Tablet (Video und Knöpfe nebeneinander).
// Nur Modus Analyse und nur für freigeschaltete Accounts (wie die Live-Erfassung, features.js).
import { state, ui } from './state.js';
import { addTag, openPhase, updateTag, smPenaltyOutcome } from './tags.js';
import { periodAtVideo, timeOf, suggestEnd, videoTimeAt } from './sync.js';
import { powerplayPenalty, setPpStart, phaseStart, ppDelayEstimate } from './ppstart.js';
import { powerPlayPhases } from './phases.js';
import { events, describe } from './game.js';
import { codeOf, findTag, tagRange, trimTag, resetTrim, codeLead } from './tags.js';
import { trimWindow, trimSummary, trimHtml } from './trim.js';
import { mountTrim, moveTrimHead } from './trimview.js';
import { trackModel, trackRange, jumpTargets, trackHtml, videoEnd, stepTo, LEAD } from './relivetrack.js';
import { fmt, fmtGame, esc } from './format.js';
import { padTeamHtml, padMarkHtml, padTap, padText, padCounts, countText, periodName, SWAP_KEY, swapText, undoHtml, showPpButton } from './livepad.js';

const UNDO_MAX = 30;
const PAD_KEYS = ['shot', 'faceoff', 'turnover'];

// section: Bereich #relive, entry: Einstieg mit Knopf; track: Zeitleiste #reliveTrack; player: { ready, now, seek, duration }; names(): { home, guest } (lang),
// short(team): Kurzname; commit(): speichern und neu zeichnen; commitSync(): Sync-Ebene speichern (Beginn nach Strafen);
// toast(text); available(): darf Relive gezeigt werden
export function mountRelive({ section, entry, track, player, names, short, commit, commitSync, toast, available }) {
  const $ = s => section.querySelector(s);
  let on = false, undo = [], shownPeriod;

  const hasPeriods = () => Object.values(state.periods || {}).some(p => p && p.start != null);

  function open() {
    if (!available()) return;
    on = true; undo = []; shownPeriod = undefined;
    const n = names();
    $('#reliveTeams').innerHTML = padTeamHtml('home', n.home, { heading: 'h3', idPrefix: 'relive' })
      + padTeamHtml('guest', n.guest, { heading: 'h3', idPrefix: 'relive' });
    $('#reliveMark').innerHTML = padMarkHtml();
    showSwap(readSwap());
    section.hidden = false;
    track.hidden = false;
    document.body.classList.add('relive');
    render();
    fitVideo();
    // Hochkant (Handy, Tablet): Video oben an den Rand, darunter die Knöpfe
    const stage = document.querySelector('main > .stage');
    if (stage) window.scrollTo({ top: stage.getBoundingClientRect().top + window.scrollY - 8, behavior: 'smooth' });
  }
  function close() {
    if (!on) return;
    on = false; undo = [];
    section.hidden = true;
    track.hidden = true;
    document.body.classList.remove('relive');
    const wrap = document.querySelector('.player-wrap');
    if (wrap) wrap.style.removeProperty('width');
  }

  // Tablet hochkant: Video so groß, dass alles bis „Rückgängig“ ohne Scrollen ins Bild passt. Gemessen statt
  // geschätzt, weil Safari je nach Gerät, Leisten und Textgröße andere Höhen meldet (iPad 810 × 1080: per CSS-Formel
  // blieben 190 px leer). Mit aufgeklappten Spuren bzw. Trimm-Editor bleibt die Größe, die Seite scrollt dann.
  const PORTRAIT = window.matchMedia('(orientation: portrait) and (min-width: 700px)');
  let fitting = 0;
  function fitVideo() {
    const wrap = document.querySelector('.player-wrap'), bottom = section.querySelector('.live-bottom');
    if (!on || !wrap || !bottom) return;
    if (!PORTRAIT.matches) { wrap.style.removeProperty('width'); return; }
    if (track.querySelector('.rt-rows, .rt-trim')) return;
    const h = wrap.getBoundingClientRect().height;
    const end = bottom.getBoundingClientRect().bottom + window.scrollY; // Ende von „Rückgängig“ auf der Seite
    const rest = end - h + 8;                                            // alles außer dem Video, mit Rand
    const max = wrap.parentElement.getBoundingClientRect().width;
    const w = Math.max(Math.min(max, 288), Math.min(max, (window.innerHeight - rest) * 16 / 9));
    if (Math.abs(w - wrap.getBoundingClientRect().width) > 2) wrap.style.width = `${Math.floor(w)}px`;
  }
  const refit = () => { clearTimeout(fitting); fitting = setTimeout(fitVideo, 60); };
  window.addEventListener('resize', refit);
  PORTRAIT.addEventListener?.('change', refit);
  // Höhe der Knöpfe bzw. Zeitleiste ändert sich (Umbruch, neue Zeile): neu messen
  if (window.ResizeObserver) { const ro = new ResizeObserver(refit); ro.observe(section); ro.observe(track); }

  function tap(t) {
    if (!player.ready()) { toast('Lade zuerst das Video, dann tippst du mit.'); return; }
    const v = player.now(), snapshot = JSON.parse(JSON.stringify(state.tags));
    if (t.key === 'powerplay') { tapPowerplay(t.team, v); return; }
    // Penalty: Ergebnis aus dem Saisonmanager (verwandelte stehen dort, verschossene nicht)
    if (t.key === 'penalty_shot') t = { ...t, outcome: smPenaltyOutcome(t.team, v) };
    let text = padText(t, short);
    if (t.key === 'empty_net') {
      const openTag = openPhase('empty_net', t.team);
      if (openTag) { updateTag(openTag.id, { end: v }); text = `Torhüter ${short(t.team)} wieder drin`; }
      else addTag({ code: 'empty_net', v, team: t.team });
    } else addTag({ code: t.key, v, team: t.team, outcome: t.outcome }); // markierte Szene: neutral, ohne Team (Katalog)
    if (hasPeriods() && !periodAtVideo(v)) text += ' (außerhalb der Drittel)';
    undo.push({ tags: snapshot, text, when: fmt(v) });
    if (undo.length > UNDO_MAX) undo.shift();
    ui.tagId = null;
    commit();
    if (navigator.vibrate) navigator.vibrate(25);
    toast(`${text} · ${fmt(v)}`);
  }

  function undoLast() {
    const u = undo.pop();
    if (!u) return;
    if (u.ppStart) { state.ppStart = u.ppStart; commitSync(); }
    else { state.tags = u.tags; ui.tagId = null; commit(); }
    toast(`Zurückgenommen: ${u.text}`);
  }

  // Überzahl: kein eigener Tag. Über- und Unterzahl kommen aus den Strafen; der Tipp setzt den Spielbeginn
  // nach der passenden Strafe des Gegners (sonst geschätzt). Läuft sie schon, nennt ein Tipp nur das Ende.
  const other = team => (team === 'home' ? 'guest' : 'home');
  function ppRunning(team, v) {
    const c = powerplayPenalty(team, v);
    return !!(c && c.set && state.ppStart[c.e.event_id] <= v + 0.5);
  }
  function tapPowerplay(team, v) {
    if (ppRunning(other(team), v)) { toast(`${short(team)} spielt hier in Unterzahl (aus den Strafen).`); return; }
    const c = powerplayPenalty(team, v);
    if (!c) {
      // Kurz nach dem Ende getippt (Ende der Überzahl): sagen, wann sie laut Strafen endete
      const late = powerplayPenalty(team, v - 30);
      if (late && late.end <= v) toast(`Überzahl ${short(team)} ist laut Saisonmanager bei ${fmt(late.end)} zu Ende.`);
      else toast(`Keine Strafe gegen ${short(other(team))} passt zu dieser Stelle. Überzahl entsteht aus den Strafen im Saisonmanager.`);
      return;
    }
    if (ppRunning(team, v) && v - state.ppStart[c.e.event_id] > 2) {
      toast(`Überzahl ${short(team)} endet laut Saisonmanager bei ${fmt(c.end)}.`);
      return;
    }
    const before = { ...state.ppStart };
    setPpStart(c.e, v);
    const at = periodAtVideo(timeOf(c.e));
    const text = `Überzahl ${short(team)} ab hier`;
    undo.push({ ppStart: before, text, when: fmt(v) });
    if (undo.length > UNDO_MAX) undo.shift();
    commitSync();
    if (navigator.vibrate) navigator.vibrate(25);
    toast(`${text} · ${fmt(v)} (Strafe ${short(other(team))}${at ? `, ${periodName(at.p)} ${fmtGame(Math.round(at.g))}` : ''})`);
  }
  function renderPp() {
    if (!player.ready()) return;
    const v = player.now(), run = { home: ppRunning('home', v), guest: ppRunning('guest', v) };
    for (const team of ['home', 'guest']) {
      showPpButton(section.querySelector(`.live-team[data-team="${team}"] [data-key="powerplay"]`), run[team], run[other(team)]);
    }
  }

  // Abschnitt und Spielzeit an der aktuellen Stelle; ändert sich nur der Text, reicht tick()
  function where() {
    if (!player.ready()) return { p: null, text: 'Video noch nicht geladen', clock: '' };
    const v = player.now(), at = periodAtVideo(v);
    return {
      p: at ? at.p : null,
      text: at ? `${periodName(at.p)} · Spielzeit etwa ${fmtGame(Math.max(0, Math.round(at.g)))}`
        : hasPeriods() ? 'Außerhalb der Drittel' : 'Drittel noch nicht gesetzt',
      clock: `Video ${fmt(v)}`
    };
  }

  function render() {
    if (!on) return;
    const w = where();
    shownPeriod = w.p;
    $('#reliveState').textContent = w.text;
    $('#reliveClock').textContent = w.clock;
    const items = state.tags
      .filter(t => PAD_KEYS.includes(t.code) && (w.p == null || (periodAtVideo(t.v) || {}).p === w.p))
      .map(t => ({ key: t.code, team: t.team, outcome: t.outcome }));
    const sum = padCounts(items);
    for (const team of ['home', 'guest']) {
      const box = section.querySelector(`.live-team[data-team="${team}"]`);
      if (!box) continue;
      box.querySelector('[data-count]').textContent = countText(sum[team], w.p ? periodName(w.p) : 'Gesamt');
      const en = box.querySelector('[data-key="empty_net"]'), openTag = openPhase('empty_net', team);
      en.textContent = openTag ? 'Torhüter wieder drin' : 'Torhüter raus';
      en.classList.toggle('active', !!openTag);
      en.setAttribute('aria-pressed', openTag ? 'true' : 'false');
    }
    renderPp();
    renderTrack();
    $('#reliveUndo').disabled = !undo.length;
    $('#reliveUndo').innerHTML = undoHtml(undo[undo.length - 1]);
  }

  function tick() {
    if (!on) return;
    const w = where();
    if (w.p !== shownPeriod) { render(); return; }
    $('#reliveState').textContent = w.text;
    $('#reliveClock').textContent = w.clock;
    renderPp();
    moveHead();
  }

  // ----- Zeitleiste: Tags im Abschnitt an der aktuellen Stelle, Sprünge, Spuren je Code -----
  const TRACK_KEY = 'floortag:relive-track', SCOPE_KEY = 'floortag:relive-scope';
  let trackOpen = false, scope = 'period', range = null;
  // Tipp auf einen Punkt: Szene dieses Tags unter der Zeitleiste trimmen
  let trimId = null, widen = { l: 0, r: 0 };
  function trimBox(now) {
    const tag = trimId && findTag(trimId), r = tag && tagRange(tag);
    if (!r) return '';
    const def = codeOf(tag.code);
    return `<div class="rt-trim"><p class="rt-trim-head"><strong>${esc(tagText(tag))}</strong> <span class="rt-trim-sum">${esc(trimSummary(r, tag.v, def.phase))}</span>`
      + ` <button type="button" class="btn ghost small" data-trim-close>Schließen</button></p>`
      + trimHtml({ id: tag.id, v: tag.v, range: r, win: trimWindow(r, tag.v, widen), phase: !!def.phase,
        custom: tag.pre != null || tag.post != null, std: def.duration ? null : codeLead(def.key), now }) + '</div>';
  }
  mountTrim(track, {
    tagOf: id => findTag(id), rangeOf: tag => tagRange(tag),
    trim: (id, edge) => { trimTag(id, edge); commit(); },
    reset: id => { resetTrim(id); commit(); },
    widen: side => { widen = { ...widen, [side]: widen[side] + 5 }; renderTrack(); },
    player: { now: () => player.now(), seek: t => player.seek(t), play: () => player.play && player.play() }
  });
  try { trackOpen = localStorage.getItem(TRACK_KEY) === '1'; scope = localStorage.getItem(SCOPE_KEY) === 'all' ? 'all' : 'period'; } catch (e) { /* nur Anzeige */ }
  // Ohne Videolänge (iPad, Video lief nach dem Neuladen noch nicht) reicht die Leiste bis hinter den letzten Tag
  const end = () => videoEnd(player.duration(), state.periods, state.tags);
  const rangeAt = v => trackRange(state.periods, v, end(), suggestEnd, scope);
  const tagText = t => {
    const s = padText({ key: t.code, team: t.team, outcome: t.outcome }, short);
    return `${s === t.code ? `${(codeOf(t.code) || {}).label || t.code}${t.team ? ` ${short(t.team)}` : ''}` : s} · ${fmt(t.v)}`;
  };
  function ppBands() {
    const out = [], delay = ppDelayEstimate();
    for (const ph of powerPlayPhases()) {
      const raw = videoTimeAt(ph.p, ph.from), b = videoTimeAt(ph.p, ph.to);
      if (raw == null || b == null || b <= raw) continue;
      const a = phaseStart(ph, raw, b, delay);
      if (a < b) out.push({ team: ph.team, a, b });
    }
    return out;
  }
  function smEvents() {
    return events().filter(e => e.event_type === 'goal' || e.event_type === 'penalty')
      .map(e => ({ id: e.event_id, kind: e.event_type, team: e.event_team, v: timeOf(e), text: `${describe(e).text} · ${fmt(timeOf(e) ?? 0)}` }))
      .filter(e => e.v != null);
  }
  function renderTrack() {
    if (!on) { track.innerHTML = ''; return; }
    const v = player.ready() ? player.now() : 0;
    range = rangeAt(v);
    const model = trackModel(state.tags, range, { labelOf: c => (codeOf(c) || {}).label || c, pp: trackOpen ? ppBands() : [], events: trackOpen ? smEvents() : [] });
    const jumps = jumpTargets(state.periods, state.tags, periodName);
    if (trimId && !findTag(trimId)) trimId = null;
    track.innerHTML = trackHtml(model, { title: range.p != null ? periodName(range.p) : 'Ganzes Video', jumps, current: range.p, now: v, open: trackOpen, scope, text: tagText, names: { home: short('home'), guest: short('guest') }, sel: trimId })
      + trimBox(player.ready() ? v : null)
      + (jumps.periods.length ? '' : '<p class="note">Setz im Modus Sync die Drittelgrenzen, dann springst du hier von Drittel zu Drittel.</p>');
    refit(); // Höhe der Zeitleiste kann sich geändert haben (zugeklappt, Umbruch)
  }
  // Im Takt nur den Abspielkopf verschieben; neuer Abschnitt → neu zeichnen
  function moveHead() {
    if (!player.ready()) return;
    const v = player.now(), r = rangeAt(v);
    if (!range || r.p !== range.p || r.a !== range.a || r.b !== range.b) { renderTrack(); return; }
    const x = Math.min(1, Math.max(0, (v - range.a) / Math.max(1, range.b - range.a)));
    track.querySelectorAll('[data-track-head]').forEach(h => { h.style.left = `${x * 100}%`; });
    moveTrimHead(track, v);
  }
  track.addEventListener('click', e => {
    if (e.target.closest('[data-trim]')) return; // Trimm-Editor (trimview.js)
    if (e.target.closest('[data-trim-close]')) { trimId = null; renderTrack(); return; }
    if (e.target.closest('[data-track-scope]')) {
      scope = scope === 'all' ? 'period' : 'all';
      try { if (scope === 'all') localStorage.setItem(SCOPE_KEY, 'all'); else localStorage.removeItem(SCOPE_KEY); } catch (err) { /* nur Anzeige */ }
      renderTrack();
      return;
    }
    if (e.target.closest('[data-track-toggle]')) {
      trackOpen = !trackOpen;
      try { if (trackOpen) localStorage.setItem(TRACK_KEY, '1'); else localStorage.removeItem(TRACK_KEY); } catch (err) { /* nur Anzeige */ }
      renderTrack();
      return;
    }
    // Springen geht erst, wenn das Video geladen ist
    if (!player.ready()) return;
    const jump = e.target.closest('[data-track-jump]');
    if (jump) { player.seek(Number(jump.dataset.trackJump)); setTimeout(render, 300); return; }
    const step = e.target.closest('[data-track-step]');
    if (step) {
      const code = step.dataset.code, now = player.now();
      const vs = code === 'sm' ? smEvents().map(x => x.v) : code === 'pp' ? ppBands().map(x => x.a) : state.tags.filter(t => t.code === code).map(t => t.v);
      const to = stepTo(vs, now, Number(step.dataset.trackStep));
      if (to == null) toast(Number(step.dataset.trackStep) > 0 ? 'Danach kommt keiner mehr.' : 'Davor kommt keiner mehr.');
      else { player.seek(Math.max(0, to - LEAD)); setTimeout(render, 300); }
      return;
    }
    const pin = e.target.closest('[data-track-v]');
    if (pin) {
      // Tag: springen und darunter zum Trimmen öffnen (zweiter Tipp auf denselben Punkt schließt)
      if (pin.dataset.trackId) { trimId = trimId === pin.dataset.trackId ? null : pin.dataset.trackId; widen = { l: 0, r: 0 }; }
      player.seek(Math.max(0, Number(pin.dataset.trackV) - LEAD)); setTimeout(render, 300); return;
    }
    const bar = e.target.closest('[data-track-bar]');
    if (bar && range) {
      const r = bar.getBoundingClientRect();
      player.seek(range.a + (e.clientX - r.left) / r.width * (range.b - range.a));
      setTimeout(render, 300);
    }
  });

  // Nach jedem renderAll: Einstieg zeigen oder verstecken, Relive verlassen, wenn es nicht mehr passt
  function update() {
    const ok = available();
    entry.hidden = !ok;
    if (on && !ok) close();
    else render();
  }

  // Seiten tauschen wie auf live.html: nur die Anzeige, je Spiel gemerkt
  const swapKey = () => SWAP_KEY(state.game && state.game.id);
  function readSwap() { try { return localStorage.getItem(swapKey()) === '1'; } catch (e) { return false; } }
  function showSwap(on) {
    $('#reliveTeams').classList.toggle('swapped', on);
    $('#reliveSwap').setAttribute('aria-pressed', String(on));
    return on;
  }
  function toggleSwap() {
    const on = showSwap(!$('#reliveTeams').classList.contains('swapped'));
    try { if (on) localStorage.setItem(swapKey(), '1'); else localStorage.removeItem(swapKey()); } catch (e) { /* nur Anzeige */ }
    toast(swapText(on, short('home'), short('guest')));
  }

  section.addEventListener('click', e => {
    if (e.target.closest('#reliveDone')) { close(); return; }
    if (e.target.closest('#reliveSwap')) { toggleSwap(); return; }
    if (e.target.closest('#reliveUndo')) { undoLast(); return; }
    const t = padTap(e.target.closest('button[data-key]'));
    if (t) tap(t);
  });
  entry.addEventListener('click', e => { if (e.target.closest('#reliveBtn')) open(); });
  setInterval(tick, 500);

  return { open, close, update, isOn: () => on };
}
