// Tests für die Live-Erfassung: Datenmodell und Abgleich mit dem Video
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newLive, newDeviceId, startPeriod, endPeriod, addLiveTag, undoLast, removeLiveTag, runningPeriod,
  openLivePhase, endLivePhase, cleanLive, livePeriodAt, liveOffsets, liveToTags, applyLiveTags, liveSummary, suggestStarts, appliedFine, LIVE_VERSION
} from '../web/js/livesync.js';

// Anpfiff 1. Drittel um 18:00:00 Uhr (beliebiger fester Zeitpunkt), Zeiten in ms
const T0 = Date.UTC(2026, 11, 14, 17, 0, 0);
const s = sec => T0 + sec * 1000;

// Spiel mit zwei Dritteln live: 1. Drittel 0–1800 s Uhrzeit, Pause, 2. Drittel ab 2400 s
function sample() {
  let live = newLive(58668, 'abc123');
  live = startPeriod(live, s(0));
  live = addLiveTag(live, { key: 'shot', team: 'home', outcome: 'on' }, s(65)).live;
  live = addLiveTag(live, { key: 'faceoff', outcome: 'guest' }, s(70)).live;
  live = addLiveTag(live, { key: 'turnover', team: 'guest' }, s(1900)).live; // in der Pause
  live = endPeriod(live, s(1800));
  live = startPeriod(live, s(2400));
  live = addLiveTag(live, { key: 'shot', team: 'guest', outcome: 'goal' }, s(2500)).live;
  return live;
}

test('Erfassen: Abschnitte, Tags mit fortlaufender ID, Bully-Team aus dem Gewinner', () => {
  const live = sample();
  assert.equal(live.v, LIVE_VERSION);
  assert.deepEqual(live.periods, [{ period: 1, start: s(0), end: s(1800) }, { period: 2, start: s(2400), end: null }]);
  assert.deepEqual(live.tags.map(t => t.id), ['l1', 'l2', 'l3', 'l4']);
  assert.equal(live.tags[1].team, 'guest');
  assert.equal(runningPeriod(live), 2);
});

test('Erfassen ändert die alte Live-Datei nicht', () => {
  const a = newLive(1, 'x');
  const b = startPeriod(a, s(0));
  assert.equal(a.periods.length, 0);
  assert.equal(b.periods.length, 1);
});

test('Anpfiff beendet einen laufenden Abschnitt, ein zweiter Anpfiff desselben Abschnitts korrigiert ihn', () => {
  let live = startPeriod(newLive(1, 'x'), s(0));
  live = startPeriod(live, s(2400)); // ohne „Drittelende“
  assert.equal(live.periods[0].end, s(2400));
  live = startPeriod(live, s(2410), 2);
  assert.equal(live.periods[1].start, s(2410));
  assert.equal(live.periods.length, 2);
});

test('Ungültige Tags werden abgelehnt', () => {
  const live = newLive(1, 'x');
  assert.throws(() => addLiveTag(live, { key: 'goalie', team: 'home' }, s(1)));
  assert.throws(() => addLiveTag(live, { key: 'shot', team: 'home', outcome: 'post' }, s(1)));
  assert.throws(() => addLiveTag(live, { key: 'turnover' }, s(1)));
  assert.throws(() => addLiveTag(live, { key: 'faceoff', outcome: 'draw' }, s(1)));
});

test('Rückgängig und Entfernen', () => {
  const live = sample();
  assert.deepEqual(undoLast(live).tags.map(t => t.id), ['l1', 'l2', 'l3']);
  assert.deepEqual(removeLiveTag(live, 'l2').tags.map(t => t.id), ['l1', 'l3', 'l4']);
  // Nach Rückgängig bekommt der nächste Tag trotzdem eine neue ID
  const next = addLiveTag(undoLast(live), { key: 'turnover', team: 'home' }, s(2600)).tag;
  assert.equal(next.id, 'l5');
});

test('Torhüter raus als Phase: offen, beenden', () => {
  let live = startPeriod(newLive(1, 'x'), s(0));
  const r = addLiveTag(live, { key: 'empty_net', team: 'home' }, s(1100));
  live = r.live;
  assert.equal(openLivePhase(live, 'empty_net', 'home').id, r.tag.id);
  assert.equal(openLivePhase(live, 'empty_net', 'guest'), null);
  live = endLivePhase(live, r.tag.id, s(1160));
  assert.equal(openLivePhase(live, 'empty_net', 'home'), null);
  assert.equal(live.tags[0].end, s(1160));
});

test('Überzahl als Phase: offen, endet am Drittelende, wird beim Umrechnen kein Katalog-Tag mit Ergebnis', () => {
  let live = startPeriod(newLive(1, 'x'), s(0));
  const r = addLiveTag(live, { key: 'powerplay', team: 'guest' }, s(300));
  live = r.live;
  assert.equal(openLivePhase(live, 'powerplay', 'guest').id, r.tag.id);
  assert.equal(openLivePhase(live, 'powerplay', 'home'), null);
  live = endPeriod(live, s(1200));
  assert.equal(live.tags[0].end, s(1200));
  const t = liveToTags(live, { periods: { 1: { start: 100 } } }).tags[0];
  assert.equal(t.code, 'powerplay');
  assert.equal(t.team, 'guest');
  assert.equal(t.v, 400);
  assert.equal(t.end, 1300);
});

test('Gerätekennung: sechs Zeichen aus a–z und 0–9', () => {
  assert.match(newDeviceId(), /^[a-z0-9]{6}$/);
  let i = 0;
  assert.equal(newDeviceId(() => [0, 0.5, 0.99][i++ % 3]), '0iz0iz');
});

test('cleanLive: nur bekannte Felder, Unbrauchbares fällt weg', () => {
  const raw = {
    ...sample(), extra: 'weg', device: 'ABC!', seq: 1,
    periods: [...sample().periods, { period: 9, start: s(1) }, { period: 1, start: s(5) }],
    tags: [...sample().tags, { id: 'l9', key: 'goalie', team: 'home', at: s(1) }, { id: 'x', key: 'turnover', team: 'home', at: s(1) },
      { id: 'l10', key: 'faceoff', team: 'home', outcome: 'guest', at: s(1) }, { id: 'l1', key: 'turnover', team: 'home', at: s(2) },
      { id: 'l11', key: 'turnover', team: 'home', at: s(3), name: 'Spieler Heim 7' }]
  };
  const c = cleanLive(raw);
  assert.equal(c.extra, undefined);
  assert.equal(c.device, 'x');
  assert.deepEqual(c.periods.map(p => p.period), [1, 2]);
  assert.equal(c.periods[0].start, s(0)); // erster Eintrag je Abschnitt gilt
  assert.deepEqual(c.tags.map(t => t.id), ['l1', 'l2', 'l3', 'l4', 'l11']);
  assert.equal(c.tags[4].name, undefined);
  assert.equal(c.seq, 11); // nie kleiner als die höchste vorhandene ID
  assert.equal(cleanLive({ v: 2, game: 1 }), null);
  assert.equal(cleanLive(null), null);
});

test('Abschnitt zu einer Uhrzeit: Pausen und vor dem Anpfiff zählen nicht', () => {
  const live = sample();
  assert.equal(livePeriodAt(live, s(-1)), null);
  assert.equal(livePeriodAt(live, s(65)), 1);
  assert.equal(livePeriodAt(live, s(1900)), null);
  assert.equal(livePeriodAt(live, s(9999)), 2); // laufender Abschnitt ohne Ende
});

test('Versatz aus dem Drittelbeginn im Sync, von Hand gesetzter Beginn geht vor', () => {
  const live = sample();
  const o = liveOffsets(live, { periods: { 1: { start: 600, end: 2500 } }, starts: { 2: 3300 } });
  assert.equal(o[1].from, 'sync');
  assert.equal(s(65) / 1000 + o[1].offset, 665);
  assert.equal(o[2].from, 'manual');
  assert.equal(s(2500) / 1000 + o[2].offset, 3400);
});

test('Umrechnen: Videozeit, Feinversatz, übersprungene Tags und fehlende Drittelbeginne', () => {
  const live = sample();
  const r = liveToTags(live, { periods: { 1: { start: 600, end: 2400 } }, fine: -1.5 });
  assert.deepEqual(r.tags.map(t => [t.id, t.code, t.v, t.team, t.outcome]), [
    ['Labc123-l1', 'shot', 663.5, 'home', 'on'],
    ['Labc123-l2', 'faceoff', 668.5, 'guest', 'guest']
  ]);
  assert.deepEqual(r.tags[0].players, { home: null, guest: null });
  assert.deepEqual(r.skipped, [{ id: 'l3', reason: 'pause' }, { id: 'l4', reason: 'no_start' }]);
  assert.deepEqual(r.missingStarts, [2]);
});

test('Umrechnen: Tags außerhalb des Videos bzw. der Drittelgrenzen werden gemeldet statt verschoben', () => {
  let live = startPeriod(newLive(1, 'x'), s(0));
  live = addLiveTag(live, { key: 'turnover', team: 'home' }, s(10)).live;
  live = addLiveTag(live, { key: 'turnover', team: 'home' }, s(500)).live;
  live = addLiveTag(live, { key: 'turnover', team: 'home' }, s(1000)).live;
  // Video beginnt erst 30 s nach dem Anpfiff: Drittelbeginn liegt rechnerisch bei −30 s
  const early = liveToTags(live, { starts: { 1: -30 }, duration: 800 });
  assert.deepEqual(early.skipped, [{ id: 'l1', reason: 'before_video' }, { id: 'l3', reason: 'after_video' }]);
  // Drittelende im Sync früher als live: dem Video fehlt etwas, der letzte Tag liegt hinter der Grenze
  const cut = liveToTags(live, { periods: { 1: { start: 100, end: 900 } } });
  assert.deepEqual(cut.skipped, [{ id: 'l3', reason: 'outside_period' }]);
});

test('Warnungen: Drittellänge live und im Video verschieden, freie Anker im Abschnitt', () => {
  const live = sample(); // 1. Drittel live 1800 s
  const r = liveToTags(live, { periods: { 1: { start: 600, end: 2390 } }, anchors: { 1: [{ g: 600, v: 1200 }] } });
  assert.deepEqual(r.warnings, [{ period: 1, kind: 'length', diff: -10 }, { period: 1, kind: 'anchors' }]);
  const ok = liveToTags(live, { periods: { 1: { start: 600, end: 2403 } } });
  assert.deepEqual(ok.warnings, []);
});

test('Torhüter raus: Ende im selben Abschnitt umgerechnet, sonst bis zur Drittelgrenze', () => {
  let live = startPeriod(newLive(1, 'x'), s(0));
  const a = addLiveTag(live, { key: 'empty_net', team: 'home' }, s(1100));
  live = endLivePhase(a.live, a.tag.id, s(1160));
  const b = addLiveTag(live, { key: 'empty_net', team: 'guest' }, s(1700));
  live = endPeriod(b.live, s(1750));
  live = endLivePhase(live, b.tag.id, s(1900)); // erst in der Pause beendet
  const r = liveToTags(live, { periods: { 1: { start: 600, end: 2350 } } });
  assert.deepEqual(r.tags.map(t => [t.v, t.end]), [[1700, 1760], [2300, 2350]]);
});

test('Übernehmen ist wiederholbar: gleiche ID wird nachgezogen, Nachgetragenes bleibt', () => {
  const live = sample();
  const first = liveToTags(live, { periods: { 1: { start: 600, end: 2400 } } }).tags;
  const own = [{ id: 'tmine', code: 'shot', v: 100, team: 'home', outcome: 'off', place: null, players: { home: null, guest: null }, comment: '' }];
  const a = applyLiveTags(own, first);
  assert.deepEqual(a.stats, { added: 2, moved: 0, unchanged: 0, duplicates: 0 });
  assert.equal(a.tags.length, 3);
  // Spieler nachgetragen, dann mit Feinversatz +2 s erneut übernommen
  a.tags.find(t => t.id === 'Labc123-l1').players.home = 7;
  const again = liveToTags(live, { periods: { 1: { start: 600, end: 2400 } }, fine: 2 }).tags;
  const b = applyLiveTags(a.tags, again);
  assert.deepEqual(b.stats, { added: 0, moved: 2, unchanged: 0, duplicates: 0 });
  const t1 = b.tags.find(t => t.id === 'Labc123-l1');
  assert.equal(t1.v, 667);
  assert.equal(t1.players.home, 7);
  // Dritter Durchgang ohne Änderung
  assert.deepEqual(applyLiveTags(b.tags, again).stats, { added: 0, moved: 0, unchanged: 2, duplicates: 0 });
  // Eingabe bleibt unverändert
  assert.equal(a.tags.find(t => t.id === 'Labc123-l1').v, 665);
});

test('Übernehmen: eigener Tag an fast gleicher Stelle gilt als derselbe', () => {
  const live = sample();
  const tags = liveToTags(live, { periods: { 1: { start: 600, end: 2400 } } }).tags;
  const own = [{ id: 'tmine', code: 'shot', v: 665.6, team: 'home', outcome: null, place: null, players: { home: 4, guest: null }, comment: '' }];
  const r = applyLiveTags(own, tags);
  assert.deepEqual(r.stats, { added: 1, moved: 0, unchanged: 0, duplicates: 1 });
  const mine = r.tags.find(t => t.id === 'tmine');
  assert.equal(mine.outcome, 'on'); // leeres Ergebnis ergänzt
  assert.equal(mine.v, 665.6);      // eigene Zeit bleibt
});

test('Kurzstatistik je Team, gesamt und je Abschnitt', () => {
  const live = sample();
  const all = liveSummary(live);
  assert.deepEqual(all.home, { shots: 1, on: 1, off: 0, blocked: 0, goal: 0, faceoffs: 0, turnovers: 0 });
  assert.deepEqual(all.guest, { shots: 1, on: 0, off: 0, blocked: 0, goal: 1, faceoffs: 1, turnovers: 1 });
  assert.equal(liveSummary(live, 1).guest.turnovers, 0); // in der Pause getippt
  assert.equal(liveSummary(live, 2).guest.goal, 1);
});

test('Drittelende beendet eine offene Phase Torhüter raus', () => {
  let live = startPeriod(newLive(1, 'x'), s(0));
  live = addLiveTag(live, { key: 'empty_net', team: 'guest' }, s(1700)).live;
  live = endPeriod(live, s(1750));
  assert.equal(live.tags[0].end, s(1750));
  assert.equal(openLivePhase(live, 'empty_net', 'guest'), null);
});

test('Vorschlag für fehlende Drittelbeginne aus dem nächstgelegenen bekannten Abschnitt', () => {
  let live = sample(); // Anpfiff 1. Drittel bei 0 s, 2. Drittel bei 2400 s Uhrzeit
  live = endPeriod(live, s(4200));
  live = startPeriod(live, s(4800));
  assert.deepEqual(suggestStarts(live, { periods: { 1: { start: 600 } } }), { 2: { v: 3000, from: 1 }, 3: { v: 5400, from: 1 } });
  assert.deepEqual(suggestStarts(live, { periods: { 1: { start: 600 }, 2: { start: 3100 } } }), { 3: { v: 5500, from: 2 } });
  assert.deepEqual(suggestStarts(live), {});
});

test('Feinversatz aus den schon übernommenen Tags ablesen', () => {
  const live = sample(), opts = { periods: { 1: { start: 600, end: 2400 } } };
  assert.equal(appliedFine(live, [], opts), 0);
  const tags = applyLiveTags([], liveToTags(live, { ...opts, fine: 3 }).tags).tags;
  tags[0].v += 20; // einen Tag von Hand verschoben: der Median bleibt
  tags.push({ id: 'tmine', code: 'shot', v: 5, team: 'home' });
  assert.equal(appliedFine(live, tags, opts), 13); // zwei Tags: Mittel aus 23 und 3
  const three = applyLiveTags([], liveToTags(addLiveTag(live, { key: 'turnover', team: 'home' }, s(80)).live, { ...opts, fine: -2 }).tags).tags;
  assert.equal(appliedFine(live, three, opts), -2);
});

test('cleanLive: gleiche Ausgabe wie ft_live_clean im Server (fixtures/live-clean.json)', async () => {
  const { readFile } = await import('node:fs/promises');
  const f = JSON.parse(await readFile(new URL('../fixtures/live-clean.json', import.meta.url), 'utf8'));
  assert.equal(JSON.stringify(cleanLive(f.input)), JSON.stringify(f.expected));
});

test('Freischlag, Konter und markierte Szene: markiert ohne Team, auch beim Übernehmen', () => {
  let live = startPeriod(newLive(58668, 'abc123'), s(0));
  live = addLiveTag(live, { key: 'free_hit', team: 'home' }, s(10)).live;
  live = addLiveTag(live, { key: 'counter', team: 'guest' }, s(20)).live;
  const r = addLiveTag(live, { key: 'mark', team: 'home' }, s(30));
  assert.equal(r.tag.team, null);
  assert.throws(() => addLiveTag(live, { key: 'counter' }, s(40)));
  assert.deepEqual(cleanLive(r.live).tags.map(t => [t.key, t.team]), [['free_hit', 'home'], ['counter', 'guest'], ['mark', null]]);
  const { tags } = liveToTags(r.live, { periods: { 1: { start: 100 } } });
  assert.deepEqual(tags.map(t => [t.code, t.team, t.v]), [['free_hit', 'home', 110], ['counter', 'guest', 120], ['mark', null, 130]]);
});
