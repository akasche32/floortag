// ===== Funktionen für freigeschaltete Accounts (Beta) =====
// api/auth.php meldet die freigeschalteten Funktionen des Accounts (z. B. „live“ für die Live-Erfassung,
// Verwaltung per SSH mit lib/user-admin.php). Ein Funktionsschalter, kein Schutz: Was am Server liegt, prüft der Server.
// Die Liste wird im Browser gemerkt (floortag-features), damit die Live-Seite in der Halle auch ohne Netz startet.
import { fetchUser } from './account.js';

const KEY = 'floortag-features';

// Antwort von fetchUser ({ available, user }) und gemerkter Stand → Liste der Funktionen und was zu merken ist.
// Server erreichbar: gilt seine Antwort (abgemeldet = keine). Nicht erreichbar: der gemerkte Stand.
export function decideFeatures(r, cached) {
  if (r && r.available) {
    const f = r.user && Array.isArray(r.user.features) ? r.user.features.filter(x => typeof x === 'string') : [];
    return { features: f, store: f.length ? { u: r.user.id, f } : null };
  }
  const f = cached && Array.isArray(cached.f) ? cached.f : [];
  return { features: f, store: cached || null };
}

let promise = null;
export function userFeatures() {
  promise ||= fetchUser().then(r => {
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* ignorieren */ }
    const d = decideFeatures(r, cached);
    try { if (d.store) localStorage.setItem(KEY, JSON.stringify(d.store)); else localStorage.removeItem(KEY); } catch (e) { /* ignorieren */ }
    return d.features;
  });
  return promise;
}
export const hasFeature = async name => (await userFeatures()).includes(name);
