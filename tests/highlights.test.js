// Tests für Torszenen aus dem Saisonmanager als Sync-Vorschlag
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tapTimes, goalSuggestions, guessFromScenes, offsetText, periodsText, TAP_LEAD, TAP_LAG, STREAM_LAG, SPREAD_MAX } from '../web/js/highlights.js';

const VIDEO = 'jstvUBMlqoY';
const hl = (calibrated, scenes) => ({ video_id: VIDEO, calibrated, scenes });
const scenes = [
  { event_id: 1, period: 1, start: 843, end: 863 },
  { event_id: 2, period: 1, start: 1132, end: 1152 },
  { event_id: 3, period: 2, start: 3000, end: 3020 }
];
const goals = [{ event_id: 1, period: 1 }, { event_id: 2, period: 1 }, { event_id: 3, period: 2 }];

test('Antippen liegt nach dem Vorlauf der Szene', () => {
  assert.equal(tapTimes(hl(true, scenes), VIDEO)[1].v, 843 + TAP_LEAD.calibrated);
  assert.equal(tapTimes(hl(false, scenes), VIDEO)[1].v, 843 + TAP_LEAD.uncalibrated);
});

test('Szenen eines anderen Videos oder ohne Szenen ergeben nichts', () => {
  assert.equal(tapTimes(hl(true, scenes), 'andereVideo'), null);
  assert.equal(tapTimes({ video_id: null, calibrated: null, scenes: [] }, VIDEO), null);
  assert.equal(tapTimes(null, VIDEO), null);
  assert.equal(goalSuggestions({ hl: hl(true, scenes), videoId: 'andereVideo', goals }), null);
});

test('Kalibriert: Tor kurz vor dem Antippen, ohne Versatz', () => {
  const sg = goalSuggestions({ hl: hl(true, scenes), videoId: VIDEO, goals });
  assert.equal(sg.from, 'calibrated');
  assert.deepEqual(sg.items[0], { id: 1, v: 843 + 12 - TAP_LAG.calibrated, offset: 0, from: 'calibrated' });
  assert.equal(sg.items.length, 3);
});

test('Kalibriert: Tor rund 1 s vor dem Antippen (gemessen in 58763)', () => {
  // 0:1 mit Szenenbeginn 1719 lag bei 1729, 2:8 mit 6334 bei 6344; vorher schlug FloorTag 1727 bzw. 6342 vor
  const sc = [{ event_id: 1, period: 1, start: 1719 }, { event_id: 11, period: 3, start: 6334 }];
  const sg = goalSuggestions({ hl: hl(true, sc), videoId: VIDEO, goals: [{ event_id: 1, period: 1 }, { event_id: 11, period: 3 }] });
  assert.deepEqual(sg.items.map(i => i.v), [1730, 6345]);
  // ohne Kalibrierung bleibt es bei 4 s
  assert.equal(TAP_LAG.uncalibrated, 4);
});

test('Unkalibriert: Standardversatz, weil das Bild der Halle hinterherläuft', () => {
  const sg = goalSuggestions({ hl: hl(false, scenes), videoId: VIDEO, goals });
  assert.equal(sg.from, 'default');
  assert.equal(sg.items[0].v, 843 + 15 - TAP_LAG.uncalibrated + STREAM_LAG);
});

test('Gesetzte Tore bestimmen den Versatz für die übrigen (Median)', () => {
  // Tor 1 liegt 18 s nach der Schätzung ohne Versatz; Tor 2 im selben Drittel übernimmt das, Tor 3 im nächsten auch (kein eigenes)
  const placed = { 1: 843 + 15 - TAP_LAG.uncalibrated + 18 };
  const sg = goalSuggestions({ hl: hl(false, scenes), videoId: VIDEO, goals, placed });
  assert.equal(sg.from, 'placed');
  assert.equal(sg.samples, 1);
  assert.deepEqual(sg.items.map(i => [i.id, i.offset, i.from]), [[2, 18, 'period'], [3, 18, 'other']]);
  assert.equal(sg.items[0].v, 1132 + 15 - TAP_LAG.uncalibrated + 18);
  assert.equal(sg.uncovered, 1);
  // Zwei gesetzte Tore im selben Drittel: Median aus beiden, gilt mangels eigener auch im 2. Drittel
  const two = goalSuggestions({ hl: hl(false, scenes), videoId: VIDEO, goals, placed: { ...placed, 2: 1132 + 15 - TAP_LAG.uncalibrated + 10 } });
  assert.equal(two.items[0].offset, 14);
  assert.equal(two.total, 3);
});

test('Versatz je Drittel, weil er sich in der Pause ändert (gemessen in 58868)', () => {
  const sc = [
    { event_id: 1, period: 1, start: 1571 }, { event_id: 2, period: 1, start: 1669 },
    { event_id: 8, period: 2, start: 3329 }, { event_id: 11, period: 2, start: 3948 },
    { event_id: 19, period: 3, start: 6133 }, { event_id: 20, period: 3, start: 6620 }
  ];
  const gs = sc.map(s => ({ event_id: s.event_id, period: s.period }));
  // je Drittel ein Tor von Hand gesetzt (Messwerte aus dem Video)
  const placed = { 1: 1584, 8: 3338.5, 19: 6131.4 };
  const sg = goalSuggestions({ hl: hl(false, sc), videoId: VIDEO, goals: gs, placed });
  assert.equal(sg.uncovered, 0);
  const v = Object.fromEntries(sg.items.map(i => [i.id, i.v]));
  // gemessen: Tor 2 bei 1683,4, Tor 11 bei 3958,5, Tor 20 bei 6618,4 – jeweils höchstens 2 s daneben
  assert.ok(Math.abs(v[2] - 1683.4) <= 2, `Tor 2: ${v[2]}`);
  assert.ok(Math.abs(v[11] - 3958.5) <= 2, `Tor 11: ${v[11]}`);
  assert.ok(Math.abs(v[20] - 6618.4) <= 2, `Tor 20: ${v[20]}`);
  assert.match(offsetText(sg), /Versatz je Drittel aus deinen 3 gesetzten Toren$/);
});

test('Ohne Vorschlag: gesetzte und „nicht im Video“ markierte Tore, falscher Abschnitt, unbekannte Tore', () => {
  const sg = goalSuggestions({
    hl: hl(true, scenes), videoId: VIDEO,
    goals: [...goals.slice(0, 2), { event_id: 3, period: 3 }, { event_id: 9, period: 1 }],
    missing: { 2: true }
  });
  assert.deepEqual(sg.items.map(i => i.id), [1]);
  assert.equal(sg.total, 2);
  // „nicht im Video“ zählt nicht für den Versatz
  const m = goalSuggestions({ hl: hl(false, scenes), videoId: VIDEO, goals, placed: { 1: 9999 }, missing: { 1: true } });
  assert.equal(m.from, 'default');
});

test('Nie vor dem Videobeginn', () => {
  const sg = goalSuggestions({ hl: hl(true, [{ event_id: 1, period: 1, start: 0, end: 20 }]), videoId: VIDEO, goals: [goals[0]], placed: {} });
  assert.equal(sg.items[0].v, 12 - TAP_LAG.calibrated);
  const early = goalSuggestions({ hl: hl(true, [{ event_id: 1, period: 1, start: 0, end: 20 }, { event_id: 2, period: 1, start: 500, end: 520 }]),
    videoId: VIDEO, goals: goals.slice(0, 2), placed: { 2: 100 } });
  assert.equal(early.items[0].v, 0);
});

test('Text zur Herkunft des Versatzes', () => {
  assert.match(offsetText({ from: 'placed', samples: 1, uncovered: 0, items: [{ offset: 18 }] }), /^Versatz \+18 s aus deinem gesetzten Tor$/);
  assert.match(offsetText({ from: 'placed', samples: 4, uncovered: 0, items: [{ offset: -3 }, { offset: -3.2 }] }), /−3 s aus deinen 4 gesetzten Toren/);
  assert.match(offsetText({ from: 'placed', samples: 1, uncovered: 1, items: [{ offset: 5 }, { offset: 5 }] }), /in einem Drittel fehlt noch ein gesetztes Tor.*setz dort eins$/);
  assert.match(offsetText({ from: 'calibrated' }), /kalibriert/);
  assert.match(offsetText({ from: 'default' }), /nicht kalibriert.*ein Tor pro Drittel/);
});

test('Szenen über das Videoende hinaus passen nicht zum Video (58962: Video 2:05 h, Szenen bis 2:54 h)', () => {
  const sc = [{ event_id: 1, period: 1, start: 4167 }, { event_id: 13, period: 3, start: 10446 }];
  const gs = [{ event_id: 1, period: 1 }, { event_id: 13, period: 3 }];
  const sg = goalSuggestions({ hl: hl(false, sc), videoId: VIDEO, goals: gs, duration: 7518 });
  assert.deepEqual(sg.mismatch, { kind: 'duration', last: 10446, duration: 7518 });
  // Videolänge unbekannt (Player noch nicht bereit) oder lang genug: kein Widerspruch
  assert.equal(goalSuggestions({ hl: hl(false, sc), videoId: VIDEO, goals: gs }).mismatch, null);
  assert.equal(goalSuggestions({ hl: hl(false, sc), videoId: VIDEO, goals: gs, duration: 10420 }).mismatch, null);
});

test('Gesetzte Tore eines Drittels, die sich widersprechen, deuten auf Lücken im Video', () => {
  const sc = [
    { event_id: 1, period: 1, start: 1000 }, { event_id: 2, period: 1, start: 2000 },
    { event_id: 3, period: 1, start: 2500 }, { event_id: 4, period: 2, start: 4000 }
  ];
  const gs = sc.map(x => ({ event_id: x.event_id, period: x.period }));
  const base = x => x.start + 15 - TAP_LAG.uncalibrated;
  // Abweichung innerhalb der Grenze: kein Widerspruch
  const ok = goalSuggestions({ hl: hl(false, sc), videoId: VIDEO, goals: gs, placed: { 1: base(sc[0]) + 5, 2: base(sc[1]) + 5 + SPREAD_MAX } });
  assert.equal(ok.mismatch, null);
  // Tor 2 liegt 400 s früher als erwartet: Stück fehlt im Video
  const bad = goalSuggestions({ hl: hl(false, sc), videoId: VIDEO, goals: gs, placed: { 1: base(sc[0]) + 5, 2: base(sc[1]) - 395 } });
  assert.deepEqual(bad.mismatch, { kind: 'spread', period: 1, spread: 400 });
  assert.equal(bad.items.length, 2);
  // Abweichung zwischen verschiedenen Dritteln ist erlaubt (Versatz springt in der Pause)
  const periods = goalSuggestions({ hl: hl(false, sc), videoId: VIDEO, goals: gs, placed: { 1: base(sc[0]) + 20, 4: base(sc[3]) - 20 } });
  assert.equal(periods.mismatch, null);
});

test('Hinweis nennt die Drittel, in denen noch ein gesetztes Tor fehlt', () => {
  assert.equal(periodsText([2]), 'im 2. Drittel');
  assert.equal(periodsText([2, 3]), 'im 2. und 3. Drittel');
  assert.equal(periodsText([1, 2, 3]), 'im 1., 2. und 3. Drittel');
  assert.equal(periodsText([3, 4]), 'im 3. Drittel und in der Verlängerung');
  const sc = [{ event_id: 1, period: 1, start: 1000 }, { event_id: 2, period: 2, start: 3000 }, { event_id: 3, period: 3, start: 5000 }];
  const gs = sc.map(x => ({ event_id: x.event_id, period: x.period }));
  const sg = goalSuggestions({ hl: hl(false, sc), videoId: VIDEO, goals: gs, placed: { 1: 1015 } });
  assert.deepEqual(sg.uncoveredPeriods, [2, 3]);
  assert.match(offsetText(sg), /im 2\. und 3\. Drittel fehlt noch ein gesetztes Tor.*je eins$/);
});

test('Aus Szenen gesetzte Tore zählen nicht für den Versatz und werden nach eigenen Toren neu vorgeschlagen', () => {
  const sc = [{ event_id: 1, period: 1, start: 1000 }, { event_id: 2, period: 1, start: 2000 }, { event_id: 3, period: 1, start: 2500 }];
  const gs = sc.map(x => ({ event_id: x.event_id, period: x.period }));
  const base = x => x.start + 15 - TAP_LAG.uncalibrated;
  // alle drei mit altem Standard (+20 s) aus Szenen gesetzt, danach Tor 1 von Hand auf +6 s verschoben
  const fromScenes = { 1: base(sc[0]) + 20, 2: base(sc[1]) + 20, 3: base(sc[2]) + 20 };
  const placed = { ...fromScenes, 1: base(sc[0]) + 6 };
  const sg = goalSuggestions({ hl: hl(false, sc), videoId: VIDEO, goals: gs, placed, fromScenes });
  assert.deepEqual(sg.sceneIds, [2, 3]);
  assert.equal(sg.samples, 1);
  assert.deepEqual(sg.stale.map(i => [i.id, i.v]), [[2, base(sc[1]) + 6], [3, base(sc[2]) + 6]]);
  assert.equal(sg.items.length, 0);
  assert.equal(sg.mismatch, null); // alte Szenen-Tore lösen keinen Widerspruch aus
  // ohne Herkunft wären es drei eigene Tore mit 14 s Unterschied und Median +20
  const plain = goalSuggestions({ hl: hl(false, sc), videoId: VIDEO, goals: gs, placed });
  assert.equal(plain.samples, 3);
  // schon an der aktuellen Stelle: nichts veraltet
  const fresh = goalSuggestions({ hl: hl(false, sc), videoId: VIDEO, goals: gs, placed: { 1: base(sc[0]) + 6, 2: base(sc[1]) + 6 }, fromScenes: { 2: base(sc[1]) + 6 } });
  assert.deepEqual(fresh.sceneIds, [2]);
  assert.equal(fresh.stale.length, 0);
});

test('Alte Stände: gleicher Versatz in einem Drittel heißt aus Szenen gesetzt', () => {
  const sc = [
    { event_id: 1, period: 1, start: 1000 }, { event_id: 2, period: 1, start: 2000 }, { event_id: 3, period: 1, start: 2500 },
    { event_id: 4, period: 2, start: 4000 }, { event_id: 5, period: 2, start: 4500 }
  ];
  const gs = sc.map(x => ({ event_id: x.event_id, period: x.period }));
  const base = x => x.start + 15 - TAP_LAG.uncalibrated;
  // Tore 2, 3 mit +20 (Szenen), Tor 1 von Hand +6,3; im 2. Drittel 4 und 5 mit +20 (Szenen)
  const placed = { 1: base(sc[0]) + 6.3, 2: base(sc[1]) + 20, 3: base(sc[2]) + 20, 4: base(sc[3]) + 20, 5: base(sc[4]) + 20 };
  const guess = guessFromScenes({ hl: hl(false, sc), videoId: VIDEO, goals: gs, placed });
  assert.deepEqual(Object.keys(guess).map(Number).sort(), [2, 3, 4, 5]);
  // ein einzelnes Tor mit eigenem Versatz bleibt eigenes
  assert.deepEqual(guessFromScenes({ hl: hl(false, sc), videoId: VIDEO, goals: gs, placed: { 1: base(sc[0]) + 6.3, 4: base(sc[3]) + 20 } }), {});
});
