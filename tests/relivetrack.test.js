// Zeitleiste für „Wie live erfassen“ (web/js/relivetrack.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackModel, trackRange, jumpTargets, trackHtml, LEAD } from '../web/js/relivetrack.js';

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
});

test('Modell: Marken im Bereich, Spuren in Knopf-Reihenfolge, erfasst bis', () => {
  const m = trackModel(tags, { a: 1000, b: 2600 }, { labelOf: c => c.toUpperCase() });
  assert.deepEqual(m.markers.map(x => x.id), ['t2', 't1', 't3', 't4']);
  assert.deepEqual(m.rows.map(r => r.code), ['shot', 'faceoff', 'empty_net', 'mark']);
  assert.equal(m.rows[0].label, 'SHOT');
  assert.equal(m.last, 2400);
  assert.equal(m.done, 0.875);
  assert.equal(m.markers.find(x => x.id === 't4').w, 0.0625); // Phase als Band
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
  assert.match(open, /aria-expanded="true">Spuren zuklappen/);
});
