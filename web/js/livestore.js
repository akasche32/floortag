// ===== Live-Erfassungen am Account (api/live.php, nur für freigeschaltete Accounts) =====
// live.html lädt die Erfassung dieses Geräts nach jeder Änderung hoch (mit kurzer Pause, ohne Netz später).
// Die Spielansicht holt alle Erfassungen eines Spiels, auch die anderer Geräte (z. B. der Home-Bildschirm-App).
// Jedes Gerät schreibt nur seine eigene Erfassung (Kennung device), deshalb ohne Zusammenführen.
import { cleanLive } from './livesync.js';

const API = 'api/live.php';

// Kurze Prüfsumme des JSON (djb2), um zu merken, welcher Stand schon am Account liegt
export function liveHash(live) {
  const s = JSON.stringify(live);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${s.length}:${(h >>> 0).toString(36)}`;
}

// Erfassungen eines Spiels aus diesem Browser (local, Live-Datei oder null) und vom Account (remote,
// [{ device, updated, data }]) zu einer Liste: [{ device, live, tags, updated, here }].
// Für das Gerät dieses Browsers gilt die Fassung im Browser (sie ist die Quelle, der Account höchstens gleich alt).
// Reihenfolge: dieser Browser zuerst, dann nach Zahl der Tags.
export function combineCaptures(local, remote = []) {
  const out = [];
  if (local) out.push({ device: local.device, live: local, tags: local.tags.length, updated: null, here: true });
  for (const r of remote) {
    const live = cleanLive(r && r.data);
    if (!live || out.some(x => x.device === live.device)) continue;
    out.push({ device: live.device, live, tags: live.tags.length, updated: r.updated || null, here: false });
  }
  return out.sort((a, b) => (b.here - a.here) || (b.tags - a.tags));
}

async function call(url, options = {}) {
  const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...options });
  let body = null;
  try { body = await r.json(); } catch (e) { /* leer */ }
  if (!r.ok) {
    const err = new Error((body && body.error) || `Fehler ${r.status}`);
    err.status = r.status;
    throw err;
  }
  return body;
}

export async function pushLive(live, { keepalive = false } = {}) {
  const body = await call(API, {
    method: 'POST', keepalive, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'put', data: live })
  });
  return body.capture;
}

export async function fetchLive(gameId) {
  return (await call(`${API}?spiel=${encodeURIComponent(gameId)}`)).captures || [];
}
