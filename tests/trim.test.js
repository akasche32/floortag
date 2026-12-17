// Szene eines Tags: Vor- und Nachlauf je Code, eigene Grenzen (Trimmen), Editor-Markup
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { state } from '../web/js/state.js';
import { addTag, codeLead, tagRange, trimTag, resetTrim, updateTag, TRIM_MAX } from '../web/js/tags.js';
import { trimWindow, trimSummary, trimHtml, TRIM_PAD } from '../web/js/trim.js';
import { packTag, unpackTag } from '../web/js/share.js';

function reset() { state.tags = []; state.leadIn = 8; state.leadOut = 5; state.counterLen = 10; }

test('Vor- und Nachlauf je Code relativ zur Einstellung', () => {
  reset();
  assert.deepEqual(codeLead('shot'), { pre: 8, post: 5 });
  assert.deepEqual(codeLead('faceoff'), { pre: 3, post: 8 });
  assert.deepEqual(codeLead('turnover'), { pre: 5, post: 10 });
  assert.deepEqual(codeLead('mark'), { pre: 15, post: 8 });
  state.leadIn = 2;
  assert.deepEqual(codeLead('faceoff'), { pre: 0, post: 8 }); // nie negativ
});

test('tagRange: Standard, Dauer, Phase, eigene Grenzen wandern mit dem Tag', () => {
  reset();
  const shot = addTag({ code: 'shot', v: 100, team: 'home' });
  assert.deepEqual(tagRange(shot), { start: 92, end: 105 });
  const counter = addTag({ code: 'counter', v: 200, team: 'home' });
  assert.deepEqual(tagRange(counter), { start: 200, end: 210 });
  const gk = addTag({ code: 'empty_net', v: 300, team: 'home' });
  assert.equal(tagRange(gk), null); // Phase noch offen
  updateTag(gk.id, { end: 360 });
  assert.deepEqual(tagRange(gk), { start: 300, end: 360 });
  const early = addTag({ code: 'shot', v: 3, team: 'home' });
  assert.equal(tagRange(early).start, 0);
  assert.equal(tagRange(addTag({ code: 'goalie', v: 50, team: 'home' })), null); // kein Clip

  trimTag(shot.id, { start: 90, end: 110 });
  assert.equal(shot.pre, 10); assert.equal(shot.post, 10);
  updateTag(shot.id, { v: 120 });
  assert.deepEqual(tagRange(shot), { start: 110, end: 130 });
});

test('trimTag: Standard entfernt das Feld, Grenzen bleiben sinnvoll', () => {
  reset();
  const t = addTag({ code: 'shot', v: 100, team: 'home' });
  trimTag(t.id, { start: 92 });
  assert.equal('pre' in t, false); // gleich dem Standard
  trimTag(t.id, { start: 120 });   // Beginn hinter dem Ende: mindestens 1 s Szene
  assert.deepEqual(tagRange(t), { start: 104, end: 105 });
  trimTag(t.id, { start: 0 });
  assert.equal(t.pre, TRIM_MAX > 100 ? 100 : TRIM_MAX);
  resetTrim(t.id);
  assert.deepEqual(tagRange(t), { start: 92, end: 105 });

  const gk = addTag({ code: 'empty_net', v: 300, team: 'home' });
  updateTag(gk.id, { end: 360 });
  trimTag(gk.id, { start: 295, end: 370 });
  assert.deepEqual([gk.v, gk.end], [295, 370]);
  trimTag(gk.id, { start: 400 }); // nicht hinter das Ende
  assert.deepEqual([gk.v, gk.end], [369, 370]);
  assert.equal('pre' in gk, false);
});

test('Teilen-Link trägt eigene Grenzen', () => {
  reset();
  const t = addTag({ code: 'shot', v: 100, team: 'home' });
  trimTag(t.id, { start: 88, end: 103 });
  const back = unpackTag(packTag(t), 0);
  assert.equal(back.pre, 12); assert.equal(back.post, 3);
  assert.equal('pre' in unpackTag(packTag(addTag({ code: 'shot', v: 5, team: 'home' })), 1), false);
});

test('Editor: Ausschnitt, Beschreibung und Markup', () => {
  assert.deepEqual(trimWindow({ start: 92, end: 105 }, 100), { a: 92 - TRIM_PAD, b: 105 + TRIM_PAD });
  assert.deepEqual(trimWindow({ start: 2, end: 9 }, 4, { l: 5, r: 10 }), { a: 0, b: 24 });
  assert.equal(trimSummary({ start: 92, end: 105 }, 100, false), '1:32–1:45 · 13 s · 8 s vorher, 5 s danach');
  assert.equal(trimSummary({ start: 300, end: 360 }, 300, true), '5:00–6:00 · 60 s');
  const h = trimHtml({ id: 't1', v: 100, range: { start: 92, end: 105 }, win: { a: 87, b: 110 }, custom: true, std: { pre: 8, post: 5 }, now: 98 });
  assert.match(h, /data-trim-id="t1" data-a="87" data-b="110"/);
  assert.match(h, /data-trim-handle="start" style="left:21.74%"/);
  assert.match(h, /data-trim="reset">Standard \(8 s \/ 5 s\)/);
  assert.match(h, /class="tm-tag"/);
  const ph = trimHtml({ id: 't2', v: 300, range: { start: 300, end: 360 }, win: { a: 295, b: 365 }, phase: true });
  assert.doesNotMatch(ph, /data-trim="reset"|tm-tag|data-trim-head/);
});
