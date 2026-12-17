// ===== „Wie live erfassen“ (Relive) in der Spielansicht =====
// Dieselben großen Knöpfe wie auf live.html (livepad.js), aber neben dem laufenden Video: Jeder Tipp wird sofort
// ein Tag an der aktuellen Videozeit, ohne Uhrzeit und ohne Abgleich. Gedacht fürs schnelle Erfassen in einem
// Durchgang, zum Üben vor dem ersten Einsatz in der Halle und fürs Tablet (Video und Knöpfe nebeneinander).
// Nur Modus Analyse und nur für freigeschaltete Accounts (wie die Live-Erfassung, features.js).
import { state, ui } from './state.js';
import { addTag, openPhase, updateTag, smPenaltyOutcome } from './tags.js';
import { periodAtVideo } from './sync.js';
import { fmt, fmtGame } from './format.js';
import { padTeamHtml, padMarkHtml, padTap, padText, padCounts, countText, periodName, SWAP_KEY, swapText, undoHtml } from './livepad.js';

const UNDO_MAX = 30;
const PAD_KEYS = ['shot', 'faceoff', 'turnover'];

// section: Bereich #relive, entry: Einstieg mit Knopf; player: { ready, now }; names(): { home, guest } (lang),
// short(team): Kurzname; commit(): speichern und neu zeichnen; toast(text); available(): darf Relive gezeigt werden
export function mountRelive({ section, entry, player, names, short, commit, toast, available }) {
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
    document.body.classList.add('relive');
    render();
    // Hochkant (Handy, Tablet): Video oben an den Rand, darunter die Knöpfe
    const stage = document.querySelector('main > .stage');
    if (stage) window.scrollTo({ top: stage.getBoundingClientRect().top + window.scrollY - 8, behavior: 'smooth' });
  }
  function close() {
    if (!on) return;
    on = false; undo = [];
    section.hidden = true;
    document.body.classList.remove('relive');
  }

  function tap(t) {
    if (!player.ready()) { toast('Lade zuerst das Video, dann tippst du mit.'); return; }
    const v = player.now(), snapshot = JSON.parse(JSON.stringify(state.tags));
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
    state.tags = u.tags;
    ui.tagId = null;
    commit();
    toast(`Zurückgenommen: ${u.text}`);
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
    $('#reliveUndo').disabled = !undo.length;
    $('#reliveUndo').innerHTML = undoHtml(undo[undo.length - 1]);
  }

  function tick() {
    if (!on) return;
    const w = where();
    if (w.p !== shownPeriod) { render(); return; }
    $('#reliveState').textContent = w.text;
    $('#reliveClock').textContent = w.clock;
  }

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
