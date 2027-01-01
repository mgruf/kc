/* Texten på en PDF-sida som en enda teckenrad med lägen: underlag för att markera, söka, hitta scener och flytta
   noter till en ny version. Ren logik utan DOM (test/pdftext.test.mjs).
   Viktigt: Final Draft skriver varje bokstav för sig i PDF:en ("I", "N", "T", "."). Ord och rader måste därför
   byggas ur bokstävernas lägen, aldrig genom att sätta ihop PDF:ens textbitar med mellanslag. */

const r4 = n => Math.round(n * 10000) / 10000;
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];

/** items = pdf.js textbitar, T = sidans viewport.transform i skala 1, W och H = sidans mått.
    Ger { text, low, chars: [{ c, x0, x1, l }], lines: [{ a, b, y, h }] }. Tecken a..b-1 hör till raden; lägen är 0–1. */
export function pageText(items, T, W, H) {
  const raw = [];
  for (const it of items) {
    if (!it.str) continue;
    const m = mul(T, it.transform), fh = Math.hypot(m[2], m[3]) || Math.abs(it.height) || 10;
    if (Math.abs(m[1]) > Math.abs(m[0]) * 0.15) continue;         // lutande text är vattenstämplar
    const n = it.str.length, w = it.width / n;
    for (let i = 0; i < n; i++) raw.push({ c: /\s/.test(it.str[i]) ? ' ' : it.str[i], x0: m[4] + w * i, x1: m[4] + w * (i + 1), y: m[5], h: fh });
  }
  // Rader: samma baslinje (några punkter fel tillåts, scennummer står ofta lite snett).
  const rows = [];
  for (const ch of raw) {
    let r = null;
    for (let k = rows.length - 1; k >= 0 && k > rows.length - 40; k--) if (Math.abs(rows[k].y - ch.y) < Math.min(rows[k].h, ch.h) * 0.35) { r = rows[k]; break; }
    if (!r) rows.push(r = { y: ch.y, h: ch.h, cs: [] });
    r.cs.push(ch);
    if (ch.c !== ' ' && ch.h > r.h) r.h = ch.h;
  }
  rows.sort((a, b) => a.y - b.y);
  const chars = [], lines = [];
  for (const r of rows) {
    const cs = r.cs.sort((a, b) => a.x0 - b.x0), a = chars.length, l = lines.length;
    let prev = null;
    for (const ch of cs) {
      if (prev && ch.c === prev.c && ch.c !== ' ' && Math.abs(ch.x0 - prev.x0) < r.h * 0.12) continue;   // fetstil ritad två gånger
      const gap = prev ? ch.x0 - prev.x1 : 0;
      if (prev && prev.c !== ' ' && ch.c !== ' ' && gap > r.h * 0.18) chars.push({ c: ' ', x0: prev.x1, x1: ch.x0, l });
      if (ch.c === ' ' && (!prev || prev.c === ' ')) { if (prev) { prev.x1 = Math.max(prev.x1, ch.x1); chars[chars.length - 1].x1 = prev.x1; } continue; }
      chars.push({ c: ch.c, x0: ch.x0, x1: ch.x1, l }); prev = { ...ch };
    }
    while (chars.length > a && chars[chars.length - 1].c === ' ') chars.pop();
    if (chars.length === a) continue;
    lines.push({ a, b: chars.length, y: r4((r.y - r.h * 0.86) / H), h: r4(r.h * 1.08 / H) });
    chars.push({ c: ' ', x0: chars[chars.length - 1].x1, x1: chars[chars.length - 1].x1, l });            // radbrytning
  }
  chars.forEach(c => { c.x0 = r4(c.x0 / W); c.x1 = r4(c.x1 / W); });
  const text = chars.map(c => c.c).join('');
  return { text, low: [...chars].map(c => { const s = c.c.toLowerCase(); return s.length === 1 ? s : c.c; }).join(''), chars, lines };
}

/** Rutor [x, y, w, h], en per rad, för tecknen i..j-1. */
export function rects(t, i, j) {
  const out = [];
  for (const l of t.lines) {
    let a = Math.max(i, l.a), b = Math.min(j, l.b);
    while (a < b && t.chars[a].c === ' ') a++; while (b > a && t.chars[b - 1].c === ' ') b--;
    if (a < b) out.push([t.chars[a].x0, l.y, r4(t.chars[b - 1].x1 - t.chars[a].x0), l.h]);
  }
  return out;
}

/** Närmaste plats mellan två tecken för en punkt (0–1). dist = avståndet i höjdled till raden, 0 om punkten ligger på den. */
export function hit(t, x, y) {
  let best = null, bd = Infinity;
  for (const l of t.lines) { const d = y < l.y ? l.y - y : y > l.y + l.h ? y - l.y - l.h : 0; if (d < bd) { bd = d; best = l; } }
  if (!best) return null;
  let i = best.a; while (i < best.b && x > (t.chars[i].x0 + t.chars[i].x1) / 2) i++;
  const cs = t.chars, dx = x < cs[best.a].x0 ? cs[best.a].x0 - x : x > cs[best.b - 1].x1 ? x - cs[best.b - 1].x1 : 0;
  return { i, dist: bd, dx };
}
const W = /[\p{L}\p{N}'’-]/u;
/** Ordet kring en plats, som [från, till]. Tom plats ger närmaste ord på raden. */
export function wordAt(t, i) {
  const n = t.chars.length; i = Math.max(0, Math.min(n - 1, i));
  if (!W.test(t.text[i]) && i > 0 && W.test(t.text[i - 1])) i--;
  if (!W.test(t.text[i])) return [i, Math.min(n, i + 1)];
  let a = i, b = i + 1;
  while (a > 0 && W.test(t.text[a - 1])) a--; while (b < n && W.test(t.text[b])) b++;
  return [a, b];
}
/** Alla träffar på ett sökord, som [från, till]. */
export function findAll(t, q) {
  q = norm(q); const out = []; if (!q) return out;
  for (let i = t.low.indexOf(q); i >= 0; i = t.low.indexOf(q, i + q.length)) out.push([i, i + q.length]);
  return out;
}
export const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

const NO = '[A-ZÅÄÖ]?\\d{1,4}[A-ZÅÄÖ]{0,2}(?:[.:]\\d{1,3}[A-Z]?)?', IE = '(?:INT\\.?\\s?/\\s?EXT|EXT\\.?\\s?/\\s?INT|I\\s?/\\s?E|INT|EXT)\\b';
const S1 = new RegExp(`^(${NO})[.):\\s]+${IE}`, 'i'), S2 = new RegExp(`^${IE}.*?\\s(${NO})\\.?$`, 'i'), S0 = new RegExp(`^${IE}[.\\s]`);
/** Scenrubriker på sidan: [{ y, sc, h }]. sc är tomt när numret saknas. Ett tal sist (tail) kan vara scennummer eller
    speldag ("- DAG 2"); det avgörs av hela manuset i numberScenes. */
export function scenesOf(t) {
  const out = [];
  t.lines.forEach(l => {
    const s = t.text.slice(l.a, l.b); let m, sc = null, h = s;
    if ((m = S1.exec(s))) { sc = m[1].toUpperCase(); h = s.slice(m[0].search(/[.):\s]/) + 1).replace(/^[.):\s]+/, ''); if (h.toUpperCase().endsWith(' ' + sc)) h = h.slice(0, -sc.length - 1); }
    else if (S0.test(s)) { sc = ''; m = S2.exec(s); }
    if (sc !== null) out.push({ y: r4(l.y - 0.004), sc, h: h.trim().slice(0, 80), ...(!sc && m ? { tail: m[1].toUpperCase() } : {}) });
  });
  return out;
}
/** Scennummer i hela manuset. Står numren bara sist på raden används de om de är unika; saknas de numreras scenerna i ordning. */
export function numberScenes(pages) {
  const all = pages.flatMap(p => p.scenes || []);
  if (all.some(s => s.sc)) return;
  const tails = all.map(s => s.tail).filter(Boolean);
  const own = tails.length > 1 && tails.length >= all.length * 0.8 && new Set(tails).size === tails.length;
  all.forEach((s, i) => { if (!own) s.auto = 1; s.sc = own ? s.tail || '' : String(i + 1); if (own && s.tail) s.h = s.h.slice(0, -s.tail.length).trim(); });
}

/** Läget för ett citat i en ny version: träffen i samma scen, närmast den väntade platsen (sida + höjd, t.ex. 12.4). */
export function locate(pages, a, sceneAt, want = a.p + (a.y ?? 0)) {
  const q = norm(a.q); if (!q) return null;
  let best = null;
  const look = (needle, part) => pages.forEach(p => {
    if (!p.t) return;
    for (let i = p.t.low.indexOf(needle); i >= 0; i = p.t.low.indexOf(needle, i + 1)) {
      const r = rects(p.t, i, i + needle.length); if (!r.length) continue;
      const cost = Math.abs(p.i + r[0][1] - want) + (a.sc && sceneAt(p, r[0][1]) !== a.sc ? 50 : 0);
      if (!best || cost < best.cost) best = { p, i, j: i + needle.length, r, cost, part };
    }
  });
  look(q, false);
  if (!best && q.length > 24) look(q.slice(0, 24), true);
  if (!best && q.length > 48) look(q.slice(-24), true);
  return best;
}
