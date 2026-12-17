// Zeitleiste für „Wie live erfassen“ (web/js/relivetrack.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackModel, trackRange, jumpTargets, trackHtml, videoEnd, stepTo, LEAD } from '../web/js/relivetrack.js';

const tags = [
  { id: 't1', code: 'shot', team: 'home', outcome: 'on', v: 1100 },
  { id: 't2', code: 'faceoff', team: 'guest', outcome: 'guest', v: 1050 },
  { id: 't3', code: 'mark', team: null, v: 1500 },
  { id: 't4', code: 'empty_net', team: 'home', v: 2400, end: 2500 },
  { id: 't5', code: 'shot', team: 'guest', outcome: 'off', v: 3300 } // anderes Drittel
];
const periods = { 1: { start: 1000, end: 2600 }, 2: { start: 3200 } };

test('Bereich: Abschnitt an der Stelle, geschätztes Ende, sonst ganzes Video', () => {
  assert.deepEqual(trackRange(periods, 1200, 9000), { p: 1, a: 1000, b: 2600 });
  assert.deepEqual(trackRange(periods, 998, 9000), { p: 1, a: 1000, b: 2600 }); // kurz vor dem Anpfiff
  assert.deepEqual(trackRange(periods, 3300, 9000, p => (p === 2 ? 4900 : null)), { p: 2, a: 3200, b: 4900 });
  assert.deepEqual(trackRange(periods, 2900, 9000), { p: null, a: 0, b: 9000 }); // Drittelpause
  assert.deepEqual(trackRange(periods, 1200, 9000, undefined, 'all'), { p: null, a: 0, b: 9000 }); // ganzes Video
});

test('Ohne Videolänge (iPad nach dem Neuladen) reicht die Leiste bis hinter Tags und Drittel', () => {
  assert.equal(videoEnd(7200, periods, tags), 7200);
  assert.equal(videoEnd(0, periods, tags), 5000);                // 2. Drittel ohne Ende: Anpfiff + 30 min
  assert.equal(videoEnd(0, {}, [{ v: 100 }, { v: 400, end: 500 }]), 530);
  assert.equal(videoEnd(0, {}, []), 1);
  // vorher: Bereich 0–1 s, kein Tag zu sehen
  assert.equal(trackModel(tags, trackRange({}, 0, videoEnd(0, {}, tags))).markers.length, 5);
});

test('◀ ▶: voriger und nächster Tag, der gerade angesprungene zählt nicht', () => {
  const vs = [100, 200, 300];
  assert.equal(stepTo(vs, 150, 1), 200);
  assert.equal(stepTo(vs, 200 - LEAD, 1), 300);   // steht vor 200 (nach Sprung): weiter zu 300
  assert.equal(stepTo(vs, 200 - LEAD, -1), 100);
  assert.equal(stepTo(vs, 50, -1), null);
  assert.equal(stepTo(vs, 300, 1), null);
});

test('Modell: Marken im Bereich, Spuren in Knopf-Reihenfolge, erfasst bis', () => {
  const m = trackModel(tags, { a: 1000, b: 2600 }, { labelOf: c => c.toUpperCase() });
  assert.deepEqual(m.markers.map(x => x.id), ['t2', 't1', 't3', 't4']);
  assert.deepEqual(m.rows.map(r => r.code), ['shot', 'faceoff', 'empty_net', 'mark']);
  assert.equal(m.rows[0].label, 'SHOT');
  assert.equal(m.last, 2400);
  assert.equal(m.done, 0.875);
  assert.equal(m.markers.find(x => x.id === 't4').w, 0.0625); // Phase als Band
  assert.deepEqual(m.rows.find(r => r.code === 'mark').counts, { home: 0, guest: 0, neutral: 1 });
});

test('Modell: Überzahl und Saisonmanager als eigene Spuren, nur im Bereich', () => {
  const m = trackModel([], { a: 1000, b: 2600 }, { pp: [{ team: 'home', a: 1200, b: 1320 }, { team: 'guest', a: 4000, b: 4100 }],
    events: [{ id: 1, kind: 'goal', team: 'home', v: 1300, text: 'Tor' }, { id: 2, kind: 'penalty', team: 'guest', v: 5000, text: 'Strafe' }] });
  assert.deepEqual(m.rows.map(r => [r.code, r.count]), [['pp', 1], ['sm', 1]]);
  assert.equal(m.last, null);
  assert.equal(m.done, 0);
});

test('Sprünge: Anpfiff mit Vorlauf je Abschnitt, letzter Tag', () => {
  const j = jumpTargets(periods, tags, p => `${p}. Drittel`);
  assert.deepEqual(j.periods, [{ p: 1, label: '1. Drittel', v: 1000 - LEAD }, { p: 2, label: '2. Drittel', v: 3200 - LEAD }]);
  assert.equal(j.last, 3300);
  assert.deepEqual(jumpTargets({}, [], String), { periods: [], last: null });
});

test('Markup: Sprünge, Kopf, aufgeklappt eine Spur je Code', () => {
  const m = trackModel(tags, { a: 1000, b: 2600 });
  const jumps = jumpTargets(periods, tags, p => `${p}. Drittel`);
  const closed = trackHtml(m, { title: '1. Drittel', jumps, current: 1, now: 1200 });
  assert.match(closed, /data-track-jump="997"[^>]*aria-current="true">1\. Drittel/);
  assert.match(closed, /Weiter bei 55:00/);
  assert.match(closed, /4 Tags · erfasst bis 40:00/);
  assert.doesNotMatch(closed, /rt-rows/);
  const open = trackHtml(m, { title: '1. Drittel', jumps, current: 1, now: 1200, open: true });
  assert.equal((open.match(/class="rt-row"/g) || []).length, 4);
  assert.match(open, /data-track-step="-1" data-code="shot"/);
  assert.match(closed, /class="rt-pin home"/);
  assert.match(closed, /class="rt-pin guest"/);
  assert.match(closed, /class="rt-pin neutral"/);
  assert.match(closed, /data-track-scope aria-pressed="false">Ganzes Video/);
  assert.match(open, /aria-expanded="true">Spuren zuklappen/);
});
