/* KC-anteckningar: annotera skriven text med Apple Pencil (eller mus) – dec 2026.
   Pennan ritar en tillfällig linje ovanpå texten. När den lyfts tolkas rörelsen och fästs vid själva texten,
   så att den följer med när texten flyttar sig:
   - överstrykningspenna över en rad  → överstrykning i vald färg  (<mark k=y>)
   - penna under en rad               → understrykning              (<u k=red>)
   - penna genom mitten av en rad      → genomstrykning              (~~ ~~)
   - en ögla runt ett eller flera ord  → inringat                    (<ring k=red>)
   Tryck med pennan på en markering för att ta bort den. */

export const MARKS = [['y', '#FFD60A'], ['g', '#7EE081'], ['p', '#FF8FC7'], ['b', '#7CC4FF']];
export const INKS = [['red', '#E5484D'], ['blue', '#2F6BFF'], ['ink', '#1C1C1E']];

const caretAt = (x, y) => {
  if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y);
  const p = document.caretPositionFromPoint?.(x, y); if (!p) return null;
  const r = document.createRange(); r.setStart(p.offsetNode, p.offset); r.collapse(true); return r;
};
/** Utöka till hela ord. */
function wordSnap(r) {
  const s = r.startContainer, e = r.endContainer;
  if (s.nodeType === 3) { let i = r.startOffset; while (i > 0 && /\S/.test(s.nodeValue[i - 1])) i--; r.setStart(s, i); }
  if (e.nodeType === 3) { let i = r.endOffset; while (i < e.nodeValue.length && /[\p{L}\p{N}]/u.test(e.nodeValue[i])) i++; r.setEnd(e, i); }
  return r;
}
function between(ed, x1, x2, y, words) {
  const a = caretAt(Math.min(x1, x2), y), b = caretAt(Math.max(x1, x2), y);
  if (!a || !b || !ed.contains(a.startContainer) || !ed.contains(b.startContainer)) return null;
  const r = document.createRange(); r.setStart(a.startContainer, a.startOffset); r.setEnd(b.startContainer, b.startOffset);
  if (r.collapsed) return null;
  return words ? wordSnap(r) : r;
}
function wrap(r, el) {
  try { r.surroundContents(el); }
  catch { el.appendChild(r.extractContents()); r.insertNode(el); }
  el.querySelectorAll(el.tagName).forEach(x => x.replaceWith(...x.childNodes));   // inga dubbla lager av samma sort
  return el;
}

/** Overlay där pennan ritar medan den är nere. Returnerar en funktion som avslutar och tolkar. */
export function startStroke(ed, e, cfg, done) {
  const c = document.createElement('canvas'), dpr = devicePixelRatio || 1;
  c.className = 'kn-annot-live'; c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  Object.assign(c.style, { position: 'fixed', inset: '0', width: innerWidth + 'px', height: innerHeight + 'px', zIndex: 90, pointerEvents: 'none' });
  document.body.appendChild(c);
  const ctx = c.getContext('2d'); ctx.scale(dpr, dpr);
  const marker = cfg.tool === 'marker';
  const col = marker ? (MARKS.find(m => m[0] === cfg.k) || MARKS[0])[1] : (INKS.find(m => m[0] === cfg.k) || INKS[0])[1];
  ctx.strokeStyle = col; ctx.globalAlpha = marker ? 0.45 : 0.9; ctx.lineWidth = marker ? 16 : 2.4; ctx.lineCap = ctx.lineJoin = 'round';
  const pts = [[e.clientX, e.clientY]];
  const move = ev => {
    const list = ev.getCoalescedEvents?.() || [ev];
    list.forEach(p => { const l = pts[pts.length - 1]; ctx.beginPath(); ctx.moveTo(l[0], l[1]); ctx.lineTo(p.clientX, p.clientY); ctx.stroke(); pts.push([p.clientX, p.clientY]); });
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    c.parentNode?.removeChild(c);
    const changed = interpret(ed, pts, cfg);
    done?.(changed);
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}

function interpret(ed, pts, cfg) {
  if (pts.length < 2) return false;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const L = Math.min(...xs), R = Math.max(...xs), T = Math.min(...ys), B = Math.max(...ys), w = R - L, h = B - T;
  const [sx, sy] = pts[0], [ex, ey] = pts[pts.length - 1];
  if (w < 6 && h < 6) return removeAt(ed, sx, sy);            // ett tryck: ta bort markeringen där
  const closed = Math.hypot(ex - sx, ey - sy) < Math.max(18, 0.35 * Math.max(w, h)) && w > 18 && h > 10;
  const cy = (T + B) / 2;
  if (closed && cfg.tool !== 'marker') {
    const r = between(ed, L + 4, R - 4, cy, true); if (!r) return false;
    const el = document.createElement('span'); el.className = 'kc-ring'; el.dataset.k = cfg.k || 'red';
    wrap(r, el); return true;
  }
  // Linje: hitta raden den går genom eller under.
  const avgY = ys.reduce((a, b) => a + b, 0) / ys.length;
  const probe = caretAt((L + R) / 2, avgY) || caretAt((L + R) / 2, avgY - 10);
  let line = probe && probe.getClientRects?.()[0];
  if (!line && probe) { const rr = probe.cloneRange(); try { rr.setEnd(rr.endContainer, Math.min(rr.endOffset + 1, rr.endContainer.length || 0)); } catch {} line = rr.getBoundingClientRect(); }
  let y = avgY, kind;
  if (cfg.tool === 'marker') kind = 'mark';
  else if (line && line.height) {
    const rel = (avgY - line.top) / line.height;
    if (rel > 0.72) { kind = 'u'; y = line.top + line.height * 0.5; }
    else kind = 's';
  } else {
    // Under sista raden i ett stycke: leta en rad strax ovanför.
    const up = caretAt((L + R) / 2, avgY - 12); if (!up) return false; y = avgY - 12; kind = 'u';
  }
  const r = between(ed, L, R, y, true); if (!r) return false;
  const el = kind === 'mark' ? document.createElement('mark') : kind === 'u' ? document.createElement('u') : document.createElement('s');
  if (kind === 'mark') el.dataset.k = cfg.k || 'y';
  if (kind === 'u' && cfg.k && cfg.k !== 'ink') el.dataset.k = cfg.k;
  wrap(r, el); return true;
}

function removeAt(ed, x, y) {
  const n = document.elementFromPoint(x, y)?.closest?.('mark, .kc-ring, u, s');
  if (!n || !ed.contains(n)) return false;
  n.replaceWith(...n.childNodes); return true;
}
