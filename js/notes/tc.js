/* KC-anteckningar: tidskoder för klipp-, ljud- och färgnotes.
   Man skriver som man brukar ("00.40", "01.01.30", "06.00 ca", "01.11.11-45") och KC gör om det till en
   enhetlig tidskod: 00:00:40, ~00:06:00, 01:11:11–01:11:45. Tidskoderna visas som brickor i en egen kolumn,
   går att sortera och kan exporteras som markörer till Avid. Två siffergrupper = minuter.sekunder,
   tre = timmar.minuter.sekunder, fyra = med rutor (25 fps). */

const p2 = n => String(n).padStart(2, '0');
export const FPS = 25;

/** "01.01.30" → {h,m,s,f} eller null. Två grupper tolkas som mm.ss. */
export function parse(raw) {
  const g = String(raw).split(/[.:]/).map(Number);
  if (g.some(x => !Number.isFinite(x))) return null;
  let h = 0, m, s, f = null;
  if (g.length === 2) [m, s] = g;
  else if (g.length === 3) [h, m, s] = g;
  else if (g.length === 4) [h, m, s, f] = g;
  else return null;
  if (m > 59 || s > 59 || h > 23 || (f !== null && f >= 60)) return null;
  return { h, m, s, f };
}
export const fmt = t => `${p2(t.h)}:${p2(t.m)}:${p2(t.s)}${t.f !== null && t.f !== undefined ? ':' + p2(t.f) : ''}`;
export const secs = t => t.h * 3600 + t.m * 60 + t.s + (t.f ? t.f / FPS : 0);

/** Slutet på ett intervall kan skrivas kort: "01.11.11-45" betyder 01:11:11–01:11:45. */
function endOf(start, raw) {
  const g = String(raw).split(/[.:]/).map(Number);
  const full = [start.h, start.m, start.s];
  const e = full.slice(0, 3 - Math.min(3, g.length)).concat(g.slice(0, 3));
  const t = { h: e[0], m: e[1], s: e[2], f: g.length > 3 ? g[3] : null };
  return t.m > 59 || t.s > 59 ? null : t;
}

const TC = String.raw`\d{1,2}(?:[.:]\d{2}){1,3}`;
// Början av en rad: valfritt "ca", tidskod, valfritt intervall, valfritt "ca", valfritt bindestreck/kolon.
const HEAD = new RegExp(String.raw`^(\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?)?(?:==|\*\*|<mark k=\w+>)?)(?:(ca\.?|~)\s*)?(${TC})(?:\s*[-–]\s*(\d{1,2}(?:[.:]\d{2}){0,3})(?![\d.:]))?(?:\s+(ca\.?)(?=\s|$))?\s*(?:[-–:]\s+)?`, 'i');
export const CANON = /~?\d{2}:\d{2}:\d{2}(?::\d{2})?(?:–\d{2}:\d{2}:\d{2}(?::\d{2})?)?/;

/** Gör om tidskoden i början av en rad. Ger null om raden inte börjar med en tidskod. */
export function head(line) {
  const m = HEAD.exec(line);
  if (!m) return null;
  const st = parse(m[3]); if (!st) return null;
  let tc = fmt(st);
  if (m[4]) { const en = endOf(st, m[4]); if (en && secs(en) > secs(st)) tc += '–' + fmt(en); }
  const approx = !!(m[2] || m[5]);
  const rest = line.slice(m[0].length);
  return { pre: m[1], tc: (approx ? '~' : '') + tc, rest, text: m[1] + (approx ? '~' : '') + tc + (rest ? ' ' + rest : ' ') };
}

/** Tidskoder mitt i en mening ("bilden på 21.52 är fin"). */
const MID = new RegExp(String.raw`(^|[\s(])(?:(ca\.?)\s+)?(${TC})(?=[\s,.;!?)]|$)`, 'gi');
function mid(s) {
  return s.replace(MID, (all, a, ca, raw) => {
    if (/^\d{2}:\d{2}:\d{2}/.test(raw)) return all;
    const t = parse(raw); if (!t) return all;
    return a + (ca ? '~' : '') + fmt(t);
  });
}

/** Hela anteckningen: varje rad som börjar med en tidskod skrivs om, och tidskoder i löptext likaså.
    Kodblock, ritningar och rubriker lämnas orörda. */
export function normalizeMd(md) {
  let fence = false;
  return String(md || '').split('\n').map((l, i) => {
    if (/^```/.test(l)) { fence = !fence; return l; }
    if (fence || i === 0 || /^#{1,3}\s/.test(l) || /^\|/.test(l)) return l;
    const h = head(l);
    const line = h ? h.pre + h.tc + (h.rest ? ' ' + mid(h.rest) : '') : mid(l);
    return line;
  }).join('\n');
}

/** Ska den här anteckningen behandlas som en tidskodsanteckning? Titeln avgör, eller ett eget val. */
const TITLE = /klipp|ljud|mix|grad|vfx|tidskod|screening|visning|\bcut\b|\bedit\b|\bonline\b/i;
export function isTcNote(title, on) { return on === true || (on !== false && TITLE.test(title || '')); }

/** Sortera stycken efter tidskod. Stycken utan tidskod följer med stycket ovanför. */
export function sortMd(md) {
  const lines = String(md || '').split('\n');
  // Första stycket (titel + ev. rubriker innan första tidskoden) stannar överst.
  const blocks = []; let cur = null; const top = [];
  const key = l => { const m = /^\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?)?(?:==|\*\*|<mark k=\w+>)?~?(\d{2}):(\d{2}):(\d{2})/.exec(l); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : null; };
  lines.forEach(l => {
    const k = key(l);
    if (k !== null) { cur = { k, lines: [l] }; blocks.push(cur); }
    else if (cur && !/^#{1,3}\s/.test(l)) cur.lines.push(l);
    else if (!cur) top.push(l);
    else { cur = { k: cur.k + 0.0001, lines: [l] }; blocks.push(cur); }
  });
  blocks.forEach((b, i) => b.i = i);
  blocks.sort((a, b) => a.k - b.k || a.i - b.i);
  const body = blocks.map(b => b.lines.join('\n').replace(/\n+$/, '')).join('\n\n');
  return (top.join('\n').replace(/\n+$/, '') + '\n\n' + body).trim() + '\n';
}

/** Alla tidskoder med text, i ordning – till översikt och export. */
export function list(md) {
  const out = []; let last = null;
  String(md || '').split('\n').forEach(l => {
    const m = /^\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?)?(?:==|\*\*|<mark k=\w+>)?(~?)(\d{2}:\d{2}:\d{2}(?::\d{2})?)(?:–(\d{2}:\d{2}:\d{2}(?::\d{2})?))?\s*(.*)$/.exec(l);
    if (m) { last = { approx: !!m[1], tc: m[2], end: m[3] || null, text: m[4].trim() }; out.push(last); }
    else if (last && l.trim() && !/^#{1,3}\s/.test(l)) last.text += (last.text ? ' ' : '') + l.trim();
    else if (!l.trim()) {} else last = null;
  });
  return out;
}

const plain = s => s.replace(/<[^>]+>/g, '').replace(/\*\*|==|~~|\[\[|\]\]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\t/g, ' ');

/** Markörfil för Avid Media Composer (Markers → Import). start = tidslinjens starttid, t.ex. 01:00:00:00. */
export function avidMarkers(md, { user = 'KC', start = '00:00:00:00', color = 'red', track = 'V1' } = {}) {
  const st = parse(start) || { h: 0, m: 0, s: 0, f: 0 };
  const off = secs(st) * FPS + (st.f || 0);
  const tcOf = t => { const p = parse(t); let fr = Math.round((p.h * 3600 + p.m * 60 + p.s) * FPS + (p.f || 0) + off); const f = fr % FPS; fr = (fr - f) / FPS; return `${p2(Math.floor(fr / 3600))}:${p2(Math.floor(fr / 60) % 60)}:${p2(fr % 60)}:${p2(f)}`; };
  return list(md).sort((a, b) => secs(parse(a.tc)) - secs(parse(b.tc))).map(x => {
    const dur = x.end ? Math.max(1, Math.round((secs(parse(x.end)) - secs(parse(x.tc))) * FPS)) : 1;
    return [user, tcOf(x.tc), track, color, (x.approx ? '(ca) ' : '') + plain(x.text), dur].join('\t');
  }).join('\n') + '\n';
}
/** CSV för Premiere/Resolve/kalkylark. */
export function csv(md) {
  const q = s => `"${String(s).replace(/"/g, '""')}"`;
  return ['Tidskod;Slut;Ungefär;Not', ...list(md).map(x => [x.tc, x.end || '', x.approx ? 'ja' : '', q(plain(x.text))].join(';'))].join('\n') + '\n';
}
