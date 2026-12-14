// ===== Bereich „Live-Erfassung übernehmen“ in der Spielansicht (Modus Analyse) =====
// Holt die Live-Datei des Spiels (live.html, gespeichert unter floortag-live:<Spiel>, oder als Datei geladen),
// rechnet sie je Drittel über den Drittelbeginn im Sync in Videozeit um (livesync.js) und übernimmt sie in die Tags.
// Fehlt ein Drittelbeginn, setzt „Jetzt setzen“ ihn im Sync an der aktuellen Videostelle (wie die Drittelleiste).
// Nur für freigeschaltete Accounts (Beta, features.js); ohne Live-Datei mit Verweis auf live.html und „Live-Datei laden“.
import { cleanLive, liveToTags, applyLiveTags, suggestStarts, livePeriodAt, appliedFine } from './livesync.js';
import { esc, fmt } from './format.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const periodName = p => (p <= 3 ? `${p}. Drittel` : p === 4 ? 'Verlängerung' : 'Penaltyschießen');
const SKIP = {
  pause: ['in einer Pause bzw. vor dem ersten Anpfiff getippt', 'in Pausen bzw. vor dem ersten Anpfiff getippt'],
  no_start: ['in einem Abschnitt ohne Beginn im Video', 'in Abschnitten ohne Beginn im Video'],
  before_video: ['vor dem Videobeginn', 'vor dem Videobeginn'],
  after_video: ['hinter dem Videoende', 'hinter dem Videoende'],
  outside_period: ['außerhalb der Drittelgrenzen im Sync', 'außerhalb der Drittelgrenzen im Sync']
};
const SHOT = { on: 'aufs Tor', off: 'daneben', blocked: 'geblockt', goal: 'Tor' };
const LABEL = { shot: 'Schuss', faceoff: 'Bully gewonnen', turnover: 'Ballgewinn', empty_net: 'Torhüter raus' };

// current(): { gameId, videoId, periods, anchors, tags, teamShort(team) } oder null (geteilte Ansicht, kein Spiel)
// player: { ready(), now(), seek(t), duration() }; setStart(p, v) setzt den Drittelbeginn im Sync,
// applyTags(tags) übernimmt die neuen Tags (speichern, zeichnen); toast(text, action)
export function mountLivePanel(section, { current, player, setStart, applyTags, toast }) {
  const panel = section.querySelector('[data-panel]');
  let key = null;    // Spiel und Video, für die live und fine gelten
  let live = null, fromFile = false, fine = 0;

  // Feinversatz aus schon übernommenen Tags, sonst 0 (geht so beim Neuladen nicht verloren)
  const inferFine = cur => (live ? appliedFine(live, cur.tags, { periods: cur.periods }) : 0);

  function load(cur) {
    const k = `${cur.gameId}:${cur.videoId}`;
    if (key === k) return;
    if (!key || key.split(':')[0] !== String(cur.gameId)) {
      fromFile = false;
      try { live = cleanLive(JSON.parse(localStorage.getItem(`floortag-live:${cur.gameId}`))); } catch (e) { live = null; }
    }
    key = k;
    fine = inferFine(cur);
  }

  function update() {
    const cur = current();
    if (!cur) { section.hidden = true; return; }
    load(cur);
    section.hidden = false;
    panel.innerHTML = live && live.tags.length ? render(cur) : renderEmpty(cur);
  }

  // Noch keine Live-Datei zu diesem Spiel in diesem Browser
  function renderEmpty(cur) {
    return `<p class="note">Während des Spiels tippst du auf dem Handy, was passiert: Schüsse, Bullys, Ballgewinne, Torhüter raus.`
      + ` Danach richtest du die Tags hier am Video aus.</p>`
      + `<div class="export-actions"><a class="btn" href="live.html?spiel=${encodeURIComponent(cur.gameId)}">Live erfassen</a>`
      + `<label class="btn ghost file-btn">Live-Datei laden<input type="file" data-live-file accept=".json,application/json"></label></div>`
      + `<p class="note">Live erfasst auf einem anderen Gerät oder in der Home-Bildschirm-App? Sichere dort unter „Liste“ die Live-Datei und lade sie hier.</p>`;
  }

  function compute(cur) {
    return liveToTags(live, { periods: cur.periods, fine, duration: player.ready() ? player.duration() : 0, anchors: cur.anchors });
  }

  function render(cur) {
    const r = compute(cur), sug = suggestStarts(live, { periods: cur.periods });
    const day = new Date(live.periods.length ? live.periods[0].start : live.tags[0].at).toLocaleDateString('de-DE');
    const rows = live.periods.map(p => {
      const n = live.tags.filter(t => livePeriodAt(live, t.at) === p.period).length;
      const start = cur.periods[p.period] && cur.periods[p.period].start;
      const warn = r.warnings.filter(w => w.period === p.period).map(w => (w.kind === 'length'
        ? `Im Video ${Math.abs(w.diff)} s ${w.diff < 0 ? 'kürzer' : 'länger'} als live. Fehlt dem Video ein Stück, passen die Tags dahinter nicht.`
        : 'In diesem Drittel gibt es freie Anker (Streamlücke?). Tags hinter einer Lücke liegen daneben.'));
      const s = sug[p.period];
      const body = Number.isFinite(start)
        ? `Anpfiff im Video bei ${fmt(start)}`
        : `Anpfiff im Video fehlt. Spul zum Anpfiff und tipp „Jetzt setzen“.`
          + (s ? ` Vorschlag: ${fmt(s.v)}, gerechnet ab Anpfiff ${periodName(s.from)}, falls das Video dazwischen durchläuft.` : '');
      const acts = Number.isFinite(start) ? '' : `<button type="button" class="btn small" data-live-set="${p.period}">Jetzt setzen</button>`
        + (s ? ` <button type="button" class="btn ghost small" data-live-seek="${Math.max(0, s.v - 5)}">Vorschlag ansehen</button>` : '');
      return `<li><strong>${periodName(p.period)}</strong> · ${plural(n, 'Tag', 'Tags')}<br>${esc(body)} ${acts}`
        + warn.map(w => `<br><span class="live-warn">${esc(w)}</span>`).join('') + '</li>';
    }).join('');
    const counts = {};
    // Fehlender Beginn steht schon in der Zeile des Drittels
    for (const x of r.skipped) if (x.reason !== 'no_start') counts[x.reason] = (counts[x.reason] || 0) + 1;
    const skipped = Object.entries(counts).map(([k, n]) => `${n} ${SKIP[k][n === 1 ? 0 : 1]}`);
    const preview = r.tags.slice(0, 3).map(t => `<li><button type="button" class="btn ghost small" data-live-seek="${Math.max(0, t.v - 3)}">${fmt(t.v)}</button> `
      + `${esc(LABEL[t.code] || t.code)}${t.code === 'shot' ? ` ${SHOT[t.outcome]}` : ''} ${esc(cur.teamShort(t.team))}</li>`).join('');
    const have = new Set(cur.tags.map(t => t.id)), done = r.tags.filter(t => have.has(t.id)).length;
    return `<p class="note">Live-Datei vom ${esc(day)}${fromFile ? ' (aus einer Datei)' : ''} mit ${plural(live.tags.length, 'Tag', 'Tags')}.`
      + ` Die Tags werden je Drittel am Anpfiff ausgerichtet.</p>`
      + `<ul class="live-periods">${rows}</ul>`
      + (r.tags.length ? `<p class="note">Prüf die ersten Tags im Video. Liegen alle gleich daneben, verschieb sie gemeinsam:</p>`
        + `<ol class="live-preview">${preview}</ol>`
        + `<div class="live-fine">Feinversatz <button type="button" class="btn ghost small" data-live-fine="-1" aria-label="1 Sekunde früher">−1 s</button>`
        + ` <strong>${fine > 0 ? '+' : ''}${fine} s</strong> <button type="button" class="btn ghost small" data-live-fine="1" aria-label="1 Sekunde später">+1 s</button></div>` : '')
      + (skipped.length ? `<p class="note">Nicht übernommen: ${esc(skipped.join(', '))}.</p>` : '')
      + `<div class="export-actions">`
      + (r.tags.length ? `<button type="button" class="btn" data-live-apply>${done ? `${plural(r.tags.length, 'Tag', 'Tags')} erneut übernehmen` : `${plural(r.tags.length, 'Tag', 'Tags')} übernehmen`}</button>` : '')
      + `<label class="btn ghost file-btn">Andere Live-Datei laden<input type="file" data-live-file accept=".json,application/json"></label></div>`
      + (done ? `<p class="note">${plural(done, 'Tag ist', 'Tags sind')} schon übernommen. Erneut übernehmen zieht Zeit und Ende nach, Nachgetragenes bleibt.</p>` : '');
  }

  function applyNow() {
    const cur = current();
    if (!cur) return;
    const before = cur.tags.map(t => JSON.parse(JSON.stringify(t)));
    const r = compute(cur), { tags, stats } = applyLiveTags(cur.tags, r.tags);
    applyTags(tags);
    const parts = [stats.added && `${plural(stats.added, 'Tag', 'Tags')} übernommen`, stats.moved && `${stats.moved} verschoben`,
      stats.duplicates && `${stats.duplicates} schon vorhanden`, stats.unchanged && `${stats.unchanged} unverändert`].filter(Boolean);
    toast(`Live-Erfassung: ${parts.join(', ') || 'nichts zu übernehmen'}.`, ['Rückgängig', () => { applyTags(before); const c = current(); if (c) fine = inferFine(c); update(); }]);
  }

  section.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.liveSet) {
      if (!player.ready()) { toast('Starte erst das Video.'); return; }
      setStart(Number(b.dataset.liveSet), Math.round(player.now() * 10) / 10);
    } else if (b.dataset.liveSeek != null) player.seek(Number(b.dataset.liveSeek));
    else if (b.dataset.liveFine) { fine += Number(b.dataset.liveFine); update(); } else if ('liveApply' in b.dataset) applyNow();
  });
  section.addEventListener('change', async e => {
    const input = e.target.closest('[data-live-file]');
    if (!input || !input.files[0]) return;
    const f = input.files[0];
    input.value = '';
    let l = null;
    try { l = cleanLive(JSON.parse(await f.text())); } catch (err) { /* unten gemeldet */ }
    const cur = current();
    if (!l) { toast('Das ist keine Live-Datei von FloorTag.'); return; }
    if (cur && l.game !== cur.gameId) { toast(`Die Live-Datei gehört zu Spiel ${l.game}, nicht zu diesem.`); return; }
    live = l; fromFile = true; fine = cur ? inferFine(cur) : 0;
    update();
  });

  return { update };
}
