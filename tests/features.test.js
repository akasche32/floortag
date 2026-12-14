// Freigeschaltete Funktionen: Antwort des Servers gilt, ohne Server der gemerkte Stand
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideFeatures } from '../web/js/features.js';

test('Server erreichbar: seine Liste gilt und wird gemerkt', () => {
  assert.deepEqual(decideFeatures({ available: true, user: { id: 3, features: ['live'] } }, null), { features: ['live'], store: { u: 3, f: ['live'] } });
});
test('Abgemeldet oder nichts freigeschaltet: keine Funktionen, Gemerktes fällt weg', () => {
  const cached = { u: 3, f: ['live'] };
  assert.deepEqual(decideFeatures({ available: true, user: null }, cached), { features: [], store: null });
  assert.deepEqual(decideFeatures({ available: true, user: { id: 3, features: [] } }, cached), { features: [], store: null });
  assert.deepEqual(decideFeatures({ available: true, user: { id: 3 } }, cached), { features: [], store: null });
});
test('Ohne Netz bzw. Server: der gemerkte Stand', () => {
  const cached = { u: 3, f: ['live'] };
  assert.deepEqual(decideFeatures({ available: false, user: null }, cached), { features: ['live'], store: cached });
  assert.deepEqual(decideFeatures({ available: false, user: null }, null), { features: [], store: null });
});
