// ===== Trimm-Editor bedienen (Markup aus trim.js) =====
// Ein Zuhörer pro Container (Nachtrag, Schuss-Leiste, Relive). Griffe ziehen mit Maus, Finger oder Stift:
// Während des Ziehens bewegt sich nur die Anzeige, beim Loslassen wird gespeichert und das Video springt an die Grenze.
import { fmt } from './format.js';

// opts: { tagOf(id), trim(id, { start | end }), reset(id), widen(side), player: { now, seek, play } }
export function mountTrim(container, { tagOf, rangeOf, trim, reset, widen, player }) {
  const boxOf = el => el.closest('.trim');
  const winOf = box => ({ a: Number(box.dataset.a), b: Number(box.dataset.b) });
  const atX = (box, clientX) => {
    const bar = box.querySelector('[data-trim-bar]'), r = bar.getBoundingClientRect(), w = winOf(box);
    return Math.round((w.a + Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * (w.b - w.a)) * 10) / 10;
  };

  container.addEventListener('click', e => {
    const b = e.target.closest('[data-trim]');
    if (!b) return;
    const box = boxOf(b), id = box.dataset.trimId, tag = tagOf(id);
    if (!tag) return;
    const range = rangeOf(tag), edge = b.dataset.edge, act = b.dataset.trim;
    e.stopPropagation();
    if (act === 'go') { player.seek(edge === 'start' ? range.start : Math.max(0, range.end - 2)); return; }
    if (act === 'play') { player.seek(range.start); player.play(); return; }
    if (act === 'here') { trim(id, { [edge]: player.now() }); return; }
    if (act === 'nudge') { const t = range[edge] + Number(b.dataset.d); trim(id, { [edge]: t }); player.seek(edge === 'end' ? Math.max(0, t - 2) : t); return; }
    if (act === 'reset') { reset(id); return; }
    if (act === 'widen') widen(b.dataset.side);
  });

  // Griffe ziehen; Tippen auf die Leiste springt an die Stelle
  let drag = null;
  container.addEventListener('pointerdown', e => {
    const bar = e.target.closest('[data-trim-bar]');
    if (!bar) return;
    const box = boxOf(bar), handle = e.target.closest('[data-trim-handle]');
    if (!handle) { player.seek(atX(box, e.clientX)); return; }
    e.preventDefault();
    drag = { box, handle, edge: handle.dataset.trimHandle, id: box.dataset.trimId, t: null };
    handle.setPointerCapture(e.pointerId);
    handle.classList.add('dragging');
  });
  container.addEventListener('pointermove', e => {
    if (!drag) return;
    const tag = tagOf(drag.id), range = tag && rangeOf(tag);
    if (!range) return;
    // Mindestens 1 s Szene
    let t = atX(drag.box, e.clientX);
    t = drag.edge === 'start' ? Math.min(t, range.end - 1) : Math.max(t, range.start + 1);
    drag.t = t;
    const w = winOf(drag.box), x = s => `${((s - w.a) / Math.max(1, w.b - w.a)) * 100}%`;
    const start = drag.edge === 'start' ? t : range.start, end = drag.edge === 'end' ? t : range.end;
    drag.handle.style.left = x(t);
    const sel = drag.box.querySelector('[data-trim-sel]');
    sel.style.left = x(start); sel.style.width = `calc(${x(end)} - ${x(start)})`;
    const time = drag.box.querySelector(`[data-trim-time="${drag.edge}"]`);
    if (time) time.textContent = fmt(t);
    const len = drag.box.querySelector('[data-trim-len]');
    if (len) len.textContent = `${`${Math.round((end - start) * 10) / 10}`.replace('.', ',')} s`;
  });
  const end = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    d.handle.classList.remove('dragging');
    if (d.t == null) return;
    trim(d.id, { [d.edge]: d.t });
    player.seek(d.edge === 'end' ? Math.max(0, d.t - 2) : d.t);
  };
  container.addEventListener('pointerup', end);
  container.addEventListener('pointercancel', end);

  // Griff mit Pfeiltasten: ±1 s (mit Umschalt ±5 s)
  container.addEventListener('keydown', e => {
    const handle = e.target.closest('[data-trim-handle]');
    if (!handle || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault(); e.stopPropagation();
    const box = boxOf(handle), id = box.dataset.trimId, tag = tagOf(id);
    if (!tag) return;
    const edge = handle.dataset.trimHandle, d = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 5 : 1);
    trim(id, { [edge]: rangeOf(tag)[edge] + d });
    requestAnimationFrame(() => container.querySelector(`.trim [data-trim-handle="${edge}"]`)?.focus());
  });
}

// Abspielkopf im Takt verschieben, ohne neu zu zeichnen
export function moveTrimHead(container, now) {
  container.querySelectorAll('.trim').forEach(box => {
    const head = box.querySelector('[data-trim-head]');
    if (!head) return;
    const a = Number(box.dataset.a), b = Number(box.dataset.b);
    head.style.left = `${Math.min(100, Math.max(0, ((now - a) / Math.max(1, b - a)) * 100))}%`;
  });
}
