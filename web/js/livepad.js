// ===== Knöpfe zum Mittippen: gemeinsam für „Live erfassen“ (live.html) und „Wie live erfassen“ (Relive) =====
// Ohne DOM: liefert Markup, Texte und Zählung. Live tippt mit der Uhrzeit (livesync.js), Relive mit der Videozeit
// direkt in die Tag-Ebene (main.js). Schlüssel und Ergebnisse wie im Katalog (tags.js).
import { esc } from './format.js';

// Seiten tauschen: Team-Hälften wie in der Halle anordnen, nur die Anzeige ändert sich (CSS order).
// Je Spiel im Browser gemerkt, gemeinsam für live.html und Relive.
export const SWAP_KEY = game => `floortag-liveswap:${game}`;
export const SWAP_LABEL = '⇄ Seiten tauschen';
export function swapText(on, home, guest) {
  return on ? `Links ${guest}, rechts ${home}` : `Links ${home}, rechts ${guest}`;
}

// Rückgängig mit Vorschau: Der Knopf nennt, was er zurücknimmt (letzter Eintrag des Stapels mit text und when).
export function undoHtml(u) {
  return u ? `Rückgängig<span class="live-undo-what">${esc(u.text)}${u.when ? ` · ${esc(u.when)}` : ''}</span>` : 'Rückgängig';
}

export const SHOT_TEXT = { on: 'aufs Tor', off: 'daneben', blocked: 'geblockt', goal: 'Tor' };

// Eine Teamhälfte mit großen Knöpfen. heading: Element der Überschrift (h2 auf live.html, h3 in der Spielansicht)
export function padTeamHtml(team, name, { heading = 'h2', idPrefix = 'live' } = {}) {
  const id = `${idPrefix}-${team}-name`;
  return `<section class="live-team" data-team="${team}" aria-labelledby="${id}">
  <div class="live-teamhead">
    <${heading} id="${id}" class="live-teamname">${esc(name)}</${heading}>
    <!-- Selten gebraucht, deshalb klein neben dem Namen; zweiter Tipp beendet die Phase -->
    <button type="button" data-key="empty_net" class="live-phase live-gk" aria-pressed="false">Torhüter raus</button>
  </div>
  <div class="live-group" role="group" aria-label="Schuss">
    <span class="live-grouplabel">Schuss</span>
    ${Object.entries(SHOT_TEXT).map(([k, t]) => `<button type="button" data-key="shot" data-outcome="${k}"${k === 'goal' ? ' class="live-goal"' : ''}>${t}</button>`).join('\n    ')}
  </div>
  <div class="live-group live-play" role="group" aria-label="Spiel">
    <span class="live-grouplabel">Spiel</span>
    <!-- &shy;: Trennstellen für schmale Handys, sonst wird die Seite breiter als der Bildschirm -->
    <button type="button" data-key="faceoff">Bully gewonnen</button>
    <button type="button" data-key="turnover">Ball&shy;gewinn</button>
    <button type="button" data-key="free_hit">Frei&shy;schlag</button>
    <button type="button" data-key="counter">Konter</button>
    <button type="button" data-key="penalty_shot">Penalty</button>
    <!-- Überzahl: erster Tipp beim Spielbeginn nach der Strafe, zweiter beim Ende; beim Gegner steht dann „Unterzahl“ -->
    <button type="button" data-key="powerplay" class="live-phase live-pp" aria-pressed="false">Überzahl</button>
  </div>
  <p class="live-count" data-count></p>
</section>`;
}

// Knopf „Szene markieren“ ohne Team, unter beiden Teamhälften
export function padMarkHtml() {
  return '<button type="button" data-key="mark" class="live-markbtn">Szene markieren</button>';
}

// Was ein Knopf bedeutet: { key, team, outcome } oder null. Bully: Ergebnis ist das Team, das gewinnt.
export function padTap(button) {
  if (!button || !button.dataset || !button.dataset.key) return null;
  if (button.dataset.key === 'mark') return { key: 'mark', team: null, outcome: null };
  const box = button.closest('.live-team');
  if (!box) return null;
  const team = box.dataset.team, key = button.dataset.key;
  return { key, team, outcome: key === 'faceoff' ? team : button.dataset.outcome || null };
}

// Text für Meldung und Liste, z. B. „Schuss BAL daneben“
export function padText({ key, team, outcome }, short) {
  if (key === 'mark') return 'Szene markiert';
  const s = team ? short(team) : '';
  if (key === 'shot') return outcome === 'goal' ? `Tor ${s}` : `Schuss ${s} ${SHOT_TEXT[outcome] || ''}`.trim();
  if (key === 'faceoff') return `Bully gewonnen ${s}`;
  if (key === 'turnover') return `Ballgewinn ${s}`;
  if (key === 'free_hit') return `Freischlag ${s}`;
  if (key === 'counter') return `Konter ${s}`;
  if (key === 'penalty_shot') return `Penalty ${s}${outcome === 'goal' ? ' verwandelt' : outcome === 'miss' ? ' nicht verwandelt' : ''}`;
  if (key === 'empty_net') return `Torhüter raus ${s}`;
  if (key === 'powerplay') return `Überzahl ${s}`;
  return key;
}

// Anzeige des Überzahl-Knopfs: own = Überzahl dieses Teams läuft, opp = Überzahl des Gegners läuft
export function ppButton(own, opp) {
  if (own) return { text: 'Überzahl läuft', state: 'active' };
  if (opp) return { text: 'Unterzahl', state: 'minus' };
  return { text: 'Überzahl', state: '' };
}
// Auf einen Knopf anwenden (live.html und Relive)
export function showPpButton(button, own, opp) {
  if (!button) return;
  const b = ppButton(own, opp);
  button.textContent = b.text;
  button.classList.toggle('active', b.state === 'active');
  button.classList.toggle('minus', b.state === 'minus');
  button.setAttribute('aria-pressed', b.state === 'active' ? 'true' : 'false');
}

// Zählung je Team aus { key, team, outcome }
export function padCounts(items) {
  const zero = () => ({ shots: 0, on: 0, off: 0, blocked: 0, goal: 0, faceoffs: 0, turnovers: 0 });
  const out = { home: zero(), guest: zero() };
  for (const t of items) {
    const s = out[t.team];
    if (!s) continue;
    if (t.key === 'shot') { s.shots++; if (s[t.outcome] != null) s[t.outcome]++; }
    else if (t.key === 'faceoff') s.faceoffs++;
    else if (t.key === 'turnover') s.turnovers++;
  }
  return out;
}

const n = (x, one, many) => `${x} ${x === 1 ? one : many}`;
// „1. Drittel: 4 Schüsse (2 aufs Tor), 3 Bullys, 1 Ballgewinn“
export function countText(s, scope) {
  return `${scope}: ${n(s.shots, 'Schuss', 'Schüsse')} (${s.on + s.goal} aufs Tor), ${n(s.faceoffs, 'Bully', 'Bullys')}, ${n(s.turnovers, 'Ballgewinn', 'Ballgewinne')}`;
}

export const periodName = p => (p <= 3 ? `${p}. Drittel` : p === 4 ? 'Verlängerung' : 'Penaltyschießen');
