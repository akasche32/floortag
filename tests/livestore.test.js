// Live-Erfassungen am Account: Stände zusammenlegen und Prüfsumme
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { combineCaptures, liveHash } from '../web/js/livestore.js';
import { newLive, startPeriod, addLiveTag } from '../web/js/livesync.js';

const T0 = Date.UTC(2026, 11, 14, 17, 0, 0);
function capture(device, n) {
  let l = startPeriod(newLive(58668, device), T0);
  for (let i = 0; i < n; i++) l = addLiveTag(l, { key: 'turnover', team: 'home' }, T0 + (i + 1) * 1000).live;
  return l;
}

test('Dieser Browser zuerst, seine Fassung gilt; andere Geräte nach Zahl der Tags', () => {
  const here = capture('mac001', 2);
  const remote = [
    { device: 'mac001', updated: '2026-12-14T17:00:00Z', data: capture('mac001', 1) },
    { device: 'ipho01', updated: '2026-12-14T17:05:00Z', data: capture('ipho01', 5) },
    { device: 'ipad01', updated: '2026-12-14T17:06:00Z', data: capture('ipad01', 9) },
    { device: 'kaputt', data: { v: 9 } }
  ];
  const c = combineCaptures(here, remote);
  assert.deepEqual(c.map(x => [x.device, x.tags, x.here]), [['mac001', 2, true], ['ipad01', 9, false], ['ipho01', 5, false]]);
  assert.equal(c[1].updated, '2026-12-14T17:06:00Z');
});

test('Ohne Erfassung im Browser nur die vom Account, ohne beides leer', () => {
  assert.deepEqual(combineCaptures(null, [{ device: 'ipho01', data: capture('ipho01', 1) }]).map(x => x.device), ['ipho01']);
  assert.deepEqual(combineCaptures(null), []);
});

test('Prüfsumme ändert sich mit jedem Tipp', () => {
  const a = capture('x', 1), b = capture('x', 2);
  assert.equal(liveHash(a), liveHash(JSON.parse(JSON.stringify(a))));
  assert.notEqual(liveHash(a), liveHash(b));
});
