// ===== Seite „Live erfassen“ (live.html) =====
// Während des Spiels tippen, was passiert; gespeichert wird die Uhrzeit des Geräts (Logik in livesync.js).
// Läuft nach dem ersten Laden eines Spiels ohne Netz weiter: Teamnamen liegen unter floortag-livegame:<Spiel>,
// die Live-Datei unter floortag-live:<Spiel>, jeder Tipp wird sofort gespeichert.
// Nur für freigeschaltete Accounts (Beta, features.js). Abgleich mit dem Account über livestore.js, ohne Netz über live-sw.js.

import {
  newLive, newDeviceId, cleanLive, startPeriod, endPeriod, addLiveTag, removeLiveTag, runningPeriod,
  openLivePhase, endLivePhase, livePeriodAt, liveSummary
} from './livesync.js';
import { padTeamHtml, padMarkHtml, padTap, padText, countText, periodName, SWAP_KEY, swapText, undoHtml, showPpButton } from './livepad.js';
import { esc } from './format.js';
import { hasFeature } from './features.js';
import { rememberReturn } from './account.js';
import { pushLive, liveHash } from './livestore.js';

const $ = s => document.querySelector(s);
const LIVE_KEY = id => `floortag-live:${id}`;
const GAME_KEY = id => `floortag-livegame:${id}`;
const DEVICE_KEY = 'floortag-live-device';
const UNDO_MAX = 30;

let game = null;  // { id, home, guest, homeShort, guestShort, date, league }
let live = null;
let undo = [];    // frühere Stände mit Beschreibung, nur für diese Sitzung
let toastTimer = 0;

// ----- Speicher -----

function deviceId() {
  let d = localStorage.getItem(DEVICE_KEY);
  if (!d) { d = newDeviceId(); localStorage.setItem(DEVICE_KEY, d); }
  return d;
}
function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
}
function save() {
  try { localStorage.setItem(LIVE_KEY(game.id), JSON.stringify(live)); } catch (e) { toast('Speichern ist fehlgeschlagen. Sichere die Live-Datei über „Liste“.'); }
  schedulePush();
}

// ----- Abgleich mit dem Account (api/live.php) -----
// Nach jeder Änderung mit kurzer Pause hochladen; ohne Netz beim nächsten Tipp, bei „online“ bzw. beim Verlassen der Seite.
// Welcher Stand schon am Account liegt, steht als Prüfsumme unter floortag-live-sent:<Spiel>.
const SENT_KEY = id => `floortag-live-sent:${id}`;
let pushTimer = 0, pushing = false;
let pushInfo = { at: null, problem: null }; // problem: 'offline' oder Fehlermeldung des Servers
function schedulePush(delay = 2000) {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(pushNow, delay);
}
async function pushNow({ keepalive = false } = {}) {
  if (!game || !live || (!live.tags.length && !live.periods.length) || pushing) return;
  const g = game.id, h = liveHash(live);
  if (localStorage.getItem(SENT_KEY(g)) === h) { renderSync(); return; }
  pushing = true;
  try {
    await pushLive(live, { keepalive });
    localStorage.setItem(SENT_KEY(g), h);
    pushInfo = { at: Date.now(), problem: null };
  } catch (e) {
    pushInfo = { at: pushInfo.at, problem: e.status ? e.message : 'offline' };
  } finally { pushing = false; }
  if (game && game.id === g) {
    renderSync();
    if (liveHash(live) !== h && !pushInfo.problem) schedulePush(); // währenddessen getippt
  }
}
function renderSync() {
  const el = $('#liveSync');
  if (!el || !game) return;
  const sent = localStorage.getItem(SENT_KEY(game.id)) === liveHash(live);
  el.classList.toggle('live-sync-warn', !sent && !!pushInfo.problem);
  el.textContent = !live.tags.length && !live.periods.length ? ''
    : sent ? `Am Account gesichert${pushInfo.at ? ` um ${clockTime(pushInfo.at)}` : ''}.`
      : pushInfo.problem === 'offline' ? 'Noch nicht am Account: kein Netz. Wird nachgeholt, gespeichert ist alles auf diesem Gerät.'
        : pushInfo.problem ? `Noch nicht am Account: ${pushInfo.problem}`
          : 'Wird gleich am Account gesichert …';
}

// Nur Teamnamen und Eckdaten des Spiels, keine Spieler
function gameInfo(d) {
  return {
    id: Number(d.id), home: d.home_team_name, guest: d.guest_team_name,
    homeShort: d.home_team_short_name || d.home_team_name, guestShort: d.guest_team_short_name || d.guest_team_name,
    date: d.date || '', league: d.league_short_name || d.league_name || ''
  };
}

async function loadGame(id) {
  const cached = readJson(GAME_KEY(id));
  try {
    const res = await fetch(`api/game.php?id=${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(res.status === 404 ? 'Dieses Spiel gibt es im Saisonmanager nicht.' : `Fehler ${res.status} beim Laden.`);
    const info = gameInfo(await res.json());
    localStorage.setItem(GAME_KEY(id), JSON.stringify(info));
    return info;
  } catch (e) {
    if (cached) return cached; // ohne Netz: Stand vom letzten Laden
    if (e instanceof TypeError) throw new Error('Ohne Netz lässt sich das Spiel nicht laden. Öffne es einmal vor dem Spiel mit Netz, danach geht es auch offline.');
    throw e;
  }
}

// ----- Texte -----

const short = team => (team === 'home' ? game.homeShort : game.guestShort);
const nextPeriod = () => (live.periods.length ? live.periods[live.periods.length - 1].period + 1 : 1);

function tagText(t) {
  return padText(t, short) + ((t.key === 'empty_net' || t.key === 'powerplay') && t.end ? ` (bis ${clockTime(t.end)})` : '');
}
const dateDe = iso => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('.') : iso || '');
const clockTime = ms => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
function since(ms) {
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ----- Ändern mit Rückgängig -----

function change(next, text) {
  undo.push({ live, text, when: clockTime(Date.now()) });
  if (undo.length > UNDO_MAX) undo.shift();
  live = next;
  save();
  render();
  if (navigator.vibrate) navigator.vibrate(25);
  toast(text);
}

function undoLastChange() {
  const u = undo.pop();
  if (!u) return;
  live = u.live;
  save();
  render();
  toast(`Zurückgenommen: ${u.text}`);
}

function toast(text) {
  const el = $('#liveToast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
}

// ----- Anzeige -----

function render() {
  const run = runningPeriod(live);
  const last = live.periods[live.periods.length - 1];
  $('#liveState').textContent = run ? `${periodName(run)} läuft`
    : last ? `Pause nach ${periodName(last.period)}` : 'Vor dem Anpfiff';
  const next = nextPeriod();
  const btn = $('#periodBtn');
  btn.textContent = run ? (run === 5 ? 'Penaltyschießen beendet' : `Ende ${periodName(run)}`) : next <= 5 ? `Anpfiff ${periodName(next)}` : 'Spiel beendet';
  btn.disabled = !run && next > 5;
  btn.classList.toggle('running', !!run);
  const hint = $('#liveHint');
  // Der Hinweis steht immer da, damit nichts verrutscht, wenn man Anpfiff tippt
  hint.textContent = run ? 'Jeder Tipp wird mit der Uhrzeit gespeichert. Daneben getippt? „Rückgängig“.'
    : !last ? 'Tipp „Anpfiff“ genau beim Anpfiff. Daran richtet der Abgleich später die Tags am Video aus.'
      : 'Pause. Tags, die du jetzt tippst, werden beim Abgleich nicht übernommen.';
  tick();

  const sum = liveSummary(live, run);
  for (const team of ['home', 'guest']) {
    const box = document.querySelector(`.live-team[data-team="${team}"]`);
    const s = sum[team];
    box.querySelector('[data-count]').textContent = countText(s, run ? periodName(run) : 'Gesamt');
    const en = box.querySelector('[data-key="empty_net"]'), open = openLivePhase(live, 'empty_net', team);
    en.textContent = open ? 'Torhüter wieder drin' : 'Torhüter raus';
    en.classList.toggle('active', !!open);
    en.setAttribute('aria-pressed', open ? 'true' : 'false');
    showPpButton(box.querySelector('[data-key="powerplay"]'), !!openLivePhase(live, 'powerplay', team),
      !!openLivePhase(live, 'powerplay', team === 'home' ? 'guest' : 'home'));
  }
  $('#undoBtn').disabled = !undo.length;
  $('#undoBtn').innerHTML = undoHtml(undo[undo.length - 1]);
  if (!$('#liveList').hidden) renderList();
  renderSync();
}

function tick() {
  const run = runningPeriod(live);
  const p = run && live.periods.find(x => x.period === run);
  const last = live.periods[live.periods.length - 1];
  $('#liveClock').textContent = p ? `seit Anpfiff ${since(p.start)}` : last && last.end ? `seit Ende ${since(last.end)}` : '';
}

function renderList() {
  const rows = live.tags.map(t => {
    const p = livePeriodAt(live, t.at);
    return { at: t.at, html: `<li><span class="live-at">${clockTime(t.at)}</span><span class="live-what live-${t.team}">${esc(tagText(t))}</span>`
      + `<span class="live-per">${p ? periodName(p) : 'Pause'}</span>`
      + `<button type="button" class="btn ghost small" data-remove="${esc(t.id)}" aria-label="${esc(tagText(t))} entfernen">✕</button></li>` };
  });
  for (const p of live.periods) {
    rows.push({ at: p.start, html: `<li class="live-mark"><span class="live-at">${clockTime(p.start)}</span><span>Anpfiff ${periodName(p.period)}</span></li>` });
    if (p.end) rows.push({ at: p.end, html: `<li class="live-mark"><span class="live-at">${clockTime(p.end)}</span><span>Ende ${periodName(p.period)}</span></li>` });
  }
  // neueste zuerst
  rows.sort((a, b) => b.at - a.at);
  $('#liveItems').innerHTML = rows.length ? rows.map(x => x.html).join('') : '<li class="note">Noch nichts getippt.</li>';
}

// ----- Bedienung -----

function onPad(e) {
  const tap = padTap(e.target.closest('button[data-key]'));
  if (!tap) return;
  const { key, team } = tap, now = Date.now();
  if (key === 'empty_net') {
    const open = openLivePhase(live, 'empty_net', team);
    if (open) { change(endLivePhase(live, open.id, now), `Torhüter ${short(team)} wieder drin`); return; }
  }
  if (key === 'powerplay') {
    const open = openLivePhase(live, 'powerplay', team), other = team === 'home' ? 'guest' : 'home';
    if (open) { change(endLivePhase(live, open.id, now), `Überzahl ${short(team)} beendet`); return; }
    if (openLivePhase(live, 'powerplay', other)) { toast(`${short(team)} in Unterzahl. Beenden mit „Überzahl läuft“ bei ${short(other)}.`); return; }
  }
  const r = addLiveTag(live, tap, now);
  change(r.live, tagText(r.tag) + (runningPeriod(live) ? '' : ' (in der Pause)'));
}

function onPeriod() {
  const run = runningPeriod(live), now = Date.now();
  if (run) change(endPeriod(live, now), `Ende ${periodName(run)}`);
  else if (nextPeriod() <= 5) change(startPeriod(live, now), `Anpfiff ${periodName(nextPeriod())}`);
}

function onList(e) {
  const b = e.target.closest('[data-remove]');
  if (!b) return;
  const t = live.tags.find(x => x.id === b.dataset.remove);
  if (t) change(removeLiveTag(live, t.id), `Entfernt: ${tagText(t)}`);
}

function saveFile() {
  const blob = new Blob([JSON.stringify(live, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `floortag-live-${game.id}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Bildschirm bleibt an, solange die Seite sichtbar ist
let wakeLock = null;
async function keepAwake() {
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch (e) { /* abgelehnt, z. B. im Energiesparmodus */ }
}

// ----- Start -----

function showPick(msg = '') {
  $('#livePick').hidden = false;
  $('#livePad').hidden = true;
  $('#pickMsg').textContent = msg;
  const recent = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k.startsWith('floortag-livegame:')) continue;
    const g = readJson(k), l = cleanLive(readJson(LIVE_KEY(g && g.id)));
    if (g) recent.push({ g, n: l ? l.tags.length : 0, at: l && l.periods.length ? l.periods[0].start : 0 });
  }
  recent.sort((a, b) => b.at - a.at);
  $('#pickRecent').innerHTML = recent.length ? `<h2>In diesem Browser</h2><ul class="live-recent">${recent.map(({ g, n }) =>
    `<li><a href="?spiel=${g.id}">${esc(g.homeShort)} – ${esc(g.guestShort)}</a> <span class="note">${esc(dateDe(g.date))} · ${n} Tags</span></li>`).join('')}</ul>` : '';
}

async function open(id) {
  try { game = await loadGame(id); } catch (e) { showPick(e.message || 'Das Spiel ließ sich nicht laden.'); return; }
  live = cleanLive(readJson(LIVE_KEY(id))) || newLive(id, deviceId());
  undo = [];
  document.title = `FloorTag · Live ${game.homeShort} – ${game.guestShort}`;
  $('#liveMatch').textContent = `${game.homeShort} – ${game.guestShort}`;
  $('#liveTeams').innerHTML = padTeamHtml('home', game.home) + padTeamHtml('guest', game.guest);
  $('#liveMark').innerHTML = padMarkHtml();
  showSwap(localStorage.getItem(SWAP_KEY(id)) === '1');
  $('#livePick').hidden = true;
  $('#livePad').hidden = false;
  pushInfo = { at: null, problem: null };
  render();
  keepAwake();
  schedulePush(0);
}

$('#pickForm').addEventListener('submit', e => {
  e.preventDefault();
  const id = $('#pickId').value.trim();
  if (!/^\d+$/.test(id)) return;
  history.replaceState(null, '', `?spiel=${id}`);
  open(Number(id));
});
$('#livePad').addEventListener('click', e => { if (e.target.closest('.live-team, .live-markbtn')) onPad(e); });
$('#periodBtn').addEventListener('click', onPeriod);

// Seiten tauschen: nur die Anzeige, je Spiel gemerkt (gemeinsam mit „Wie live erfassen“)
function showSwap(on) {
  $('#liveTeams').classList.toggle('swapped', on);
  $('#swapBtn').setAttribute('aria-pressed', String(on));
  return on;
}
$('#swapBtn').addEventListener('click', () => {
  if (!game) return;
  const on = showSwap(!$('#liveTeams').classList.contains('swapped'));
  try { if (on) localStorage.setItem(SWAP_KEY(game.id), '1'); else localStorage.removeItem(SWAP_KEY(game.id)); } catch (e) { /* nur Anzeige */ }
  toast(swapText(on, game.homeShort, game.guestShort));
});
$('#undoBtn').addEventListener('click', undoLastChange);
$('#listBtn').addEventListener('click', () => {
  const list = $('#liveList');
  list.hidden = !list.hidden;
  $('#listBtn').setAttribute('aria-expanded', String(!list.hidden));
  if (!list.hidden) { renderList(); list.scrollIntoView({ behavior: 'smooth' }); }
});
$('#liveItems').addEventListener('click', onList);
$('#saveFileBtn').addEventListener('click', saveFile);
$('#otherGameBtn').addEventListener('click', () => { history.replaceState(null, '', 'live.html'); showPick(); });
document.addEventListener('visibilitychange', () => {
  keepAwake();
  if (document.visibilityState === 'hidden') pushNow({ keepalive: true }); // App gewechselt oder Bildschirm aus
});
window.addEventListener('online', () => pushNow());
// Live-Datei in einem anderen Tab geändert: übernehmen, damit nichts überschrieben wird
window.addEventListener('storage', e => {
  if (game && e.key === LIVE_KEY(game.id)) { live = cleanLive(readJson(e.key)) || live; undo = []; render(); }
});
setInterval(() => { if (live) tick(); }, 1000);

// Ohne Netz starten: Service Worker nur für diese Seite (live-sw.js). Fehlt die Unterstützung, geht alles wie bisher.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('live-sw.js', { scope: './live.html' }).catch(() => { /* z. B. ohne HTTPS */ });
}

// Beta: nur für freigeschaltete Accounts. Ohne Netz gilt die zuletzt gemeldete Freischaltung (features.js).
async function start() {
  if (!(await hasFeature('live'))) {
    $('#liveGate').hidden = false;
    $('#gateLogin').addEventListener('click', () => rememberReturn(location.href));
    return;
  }
  const id = new URLSearchParams(location.search).get('spiel');
  if (id && /^\d+$/.test(id)) open(Number(id)); else showPick();
}
start();
