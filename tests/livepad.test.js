// Knöpfe zum Mittippen (web/js/livepad.js), gemeinsam für live.html und „Wie live erfassen“
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { padTeamHtml, padText, padCounts, countText, periodName, SWAP_KEY, swapText, undoHtml, ppButton } from '../web/js/livepad.js';

const short = t => (t === 'home' ? 'BAL' : 'TVEH');

test('Texte für Meldung und Liste', () => {
  assert.equal(padText({ key: 'shot', team: 'home', outcome: 'off' }, short), 'Schuss BAL daneben');
  assert.equal(padText({ key: 'shot', team: 'guest', outcome: 'goal' }, short), 'Tor TVEH');
  assert.equal(padText({ key: 'faceoff', team: 'guest', outcome: 'guest' }, short), 'Bully gewonnen TVEH');
  assert.equal(padText({ key: 'turnover', team: 'home' }, short), 'Ballgewinn BAL');
  assert.equal(padText({ key: 'empty_net', team: 'home' }, short), 'Torhüter raus BAL');
});

test('Zählung je Team', () => {
  const s = padCounts([
    { key: 'shot', team: 'home', outcome: 'on' }, { key: 'shot', team: 'home', outcome: 'goal' },
    { key: 'shot', team: 'home', outcome: 'blocked' }, { key: 'faceoff', team: 'guest', outcome: 'guest' },
    { key: 'turnover', team: 'guest' }, { key: 'empty_net', team: 'home' }, { key: 'shot', team: null, outcome: 'on' }
  ]);
  assert.deepEqual(s.home, { shots: 3, on: 1, off: 0, blocked: 1, goal: 1, faceoffs: 0, turnovers: 0 });
  assert.deepEqual(s.guest, { shots: 0, on: 0, off: 0, blocked: 0, goal: 0, faceoffs: 1, turnovers: 1 });
  assert.equal(countText(s.home, periodName(2)), '2. Drittel: 3 Schüsse (2 aufs Tor), 0 Bullys, 0 Ballgewinne');
  assert.equal(countText(s.guest, 'Gesamt'), 'Gesamt: 0 Schüsse (0 aufs Tor), 1 Bully, 1 Ballgewinn');
});

test('Teamhälfte: alle Knöpfe, Name maskiert, eigene IDs', () => {
  const html = padTeamHtml('guest', 'A & <B>', { heading: 'h3', idPrefix: 'relive' });
  assert.match(html, /data-team="guest"/);
  assert.match(html, /<h3 id="relive-guest-name"[^>]*>A &amp; &lt;B&gt;<\/h3>/);
  for (const o of ['on', 'off', 'blocked', 'goal']) assert.match(html, new RegExp(`data-key="shot" data-outcome="${o}"`));
  for (const k of ['faceoff', 'turnover', 'empty_net']) assert.match(html, new RegExp(`data-key="${k}"`));
  assert.match(html, /data-count/);
});

test('Neue Knöpfe: Freischlag, Konter, Szene markieren', () => {
  const html = padTeamHtml('home', 'Heim');
  for (const k of ['free_hit', 'counter', 'penalty_shot', 'empty_net']) assert.match(html, new RegExp(`data-key="${k}"`));
  assert.equal(padText({ key: 'penalty_shot', team: 'home', outcome: null }, short), 'Penalty BAL');
  assert.equal(padText({ key: 'penalty_shot', team: 'guest', outcome: 'miss' }, short), 'Penalty TVEH nicht verwandelt');
  assert.equal(padText({ key: 'free_hit', team: 'home' }, short), 'Freischlag BAL');
  assert.equal(padText({ key: 'counter', team: 'guest' }, short), 'Konter TVEH');
  assert.equal(padText({ key: 'mark', team: null }, () => { throw new Error('kein Team'); }), 'Szene markiert');
});

test('Seiten tauschen: Schlüssel je Spiel und Meldung', () => {
  assert.equal(SWAP_KEY(58668), 'floortag-liveswap:58668');
  assert.equal(SWAP_KEY('58668'), SWAP_KEY(58668));
  assert.equal(swapText(false, 'BAL', 'TVEH'), 'Links BAL, rechts TVEH');
  assert.equal(swapText(true, 'BAL', 'TVEH'), 'Links TVEH, rechts BAL');
});

test('Rückgängig nennt den letzten Tipp', () => {
  assert.equal(undoHtml(undefined), 'Rückgängig');
  assert.match(undoHtml({ text: 'Tor BAL', when: '12:34' }), /Rückgängig<span class="live-undo-what">Tor BAL · 12:34<\/span>/);
  assert.match(undoHtml({ text: '<b>' }), /&lt;b&gt;/);
});

test('Überzahl-Knopf: Text und Zustand, beim Gegner Unterzahl', () => {
  assert.equal(padText({ key: 'powerplay', team: 'home' }, short), 'Überzahl BAL');
  assert.match(padTeamHtml('home', 'Heim'), /data-key="powerplay"[^>]*>Überzahl</);
  assert.deepEqual(ppButton(false, false), { text: 'Überzahl', state: '' });
  assert.deepEqual(ppButton(true, false), { text: 'Überzahl läuft', state: 'active' });
  assert.deepEqual(ppButton(false, true), { text: 'Unterzahl', state: 'minus' });
});
