// Service Worker der Live-Seite: Die Dateiliste muss alles enthalten, was live.html lädt, sonst startet sie ohne Netz nicht
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, normalize } from 'node:path';

const WEB = new URL('../web/', import.meta.url).pathname;
const read = f => readFileSync(join(WEB, f), 'utf8');
const sw = read('live-sw.js');
const FILES = JSON.parse(sw.match(/const FILES = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"'));

// Alle Module, die js/live.js direkt oder über Importe lädt
function moduleGraph(start) {
  const seen = new Set(), todo = [start];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    for (const m of read(f).matchAll(/(?:import|export)[^'"]*?from\s+['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
      todo.push(normalize(join(dirname(f), m[1] || m[2])));
    }
  }
  return [...seen];
}

test('Alle Module von js/live.js stehen in der Liste', () => {
  for (const f of moduleGraph('js/live.js')) assert.ok(FILES.includes(f), `fehlt: ${f}`);
});

test('CSS, Schriften, Manifest und Symbol aus live.html stehen in der Liste', () => {
  const html = read('live.html');
  const local = [...html.matchAll(/(?:href|src)="([^"#:]+)"/g)].map(m => m[1]).filter(h => !h.endsWith('.html') && h !== './');
  for (const f of local) assert.ok(FILES.includes(f), `fehlt: ${f}`);
  for (const css of local.filter(f => f.endsWith('.css'))) {
    for (const m of read(css).matchAll(/url\(([^)]+)\)/g)) {
      const f = normalize(join(dirname(css), m[1].replace(/['"]/g, '')));
      assert.ok(FILES.includes(f), `fehlt: ${f} (aus ${css})`);
    }
  }
});

test('Jede Datei der Liste gibt es, keine doppelt, keine Schnittstelle', () => {
  for (const f of FILES) assert.ok(existsSync(join(WEB, f)), `gibt es nicht: ${f}`);
  assert.equal(new Set(FILES).size, FILES.length);
  assert.ok(!FILES.some(f => f.startsWith('api/')));
});

test('Service Worker nur für live.html angemeldet', () => {
  assert.match(read('js/live.js'), /register\('live-sw\.js', \{ scope: '\.\/live\.html' \}\)/);
});
