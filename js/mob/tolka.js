/* KC på telefonen: en rad text blir en ifylld uppgift. Inget nätverk och ingen AI, samma svar varje gång.
   "Ring Erik om båtarna på fredag 15 min" ger kontext Ringa, person Erik, fredag, 15 minuter och personens produktion.
   Datum, upprepning och tecknen ! # @ : tolkas av capture.js, här läggs verb, namn, projekt och tid till.
   v (världen) = { kontexter: ['Ringa', …], personer: [{ name, email, nara }], projekt: [{ tag, name, aktiv }], projektFor: person => ['#TAGG'] } */
import { taskFrom } from '../capture.js';

const VERB = [
  ['Ringa', /^(ring|ringa|telefonera)$/], ['Läsa', /^(läs|läsa|granska|korrläs)$/], ['Svara', /^(svara|mejla|maila|återkoppla|messa)$/],
  ['Beslut', /^(godkänn|godkänna|välj|välja|besluta|bestäm|bestämma)$/], ['Admin', /^(betala|fakturera|attestera|bokför|signera|arkivera)$/],
  ['Ärenden', /^(köp|köpa|hämta|lämna|posta)$/], ['Tänka', /^(fundera|tänk|skissa|brainstorma)$/],
];
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const L = '[\\p{L}\\p{N}]', word = s => new RegExp(`(?<!${L})${esc(s)}(?!${L})`, 'iu');
const first = n => String(n || '').split(/\s+/)[0];

/** "15 min", "1,5 tim", "halvdag" i timmar. "om 15 min" och "i 2 timmar" räknas inte. */
export function tidI(s) {
  let m = /(?<!(?:^|\s)(?:om|i|efter)\s)(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)?)\s*(min|minuter|minut|tim|timmar|timme|h)(?![\p{L}\p{N}])/iu.exec(s);
  if (m) { const v = parseFloat(m[1].replace(',', '.')); return { h: /^m/i.test(m[2]) ? v / 60 : v, a: m.index, b: m.index + m[0].length }; }
  m = /(?<![\p{L}\p{N}])(halvdag|heldag|en halvtimme|halvtimme|en timme)(?![\p{L}\p{N}])/iu.exec(s);
  if (m) return { h: { halvdag: 4, heldag: 8, 'en halvtimme': .5, halvtimme: .5, 'en timme': 1 }[m[1].toLowerCase()], a: m.index, b: m.index + m[0].length };
  return null;
}
export const tidText = h => !h ? '' : h < 1 ? Math.round(h * 60) + ' min' : String(Math.round(h * 100) / 100).replace('.', ',') + ' tim';

export function tolka(raw, v = {}) {
  const text = String(raw || ''), ord = [];   // ord = markerade bitar: { s, k }
  const tid = tidI(text); let src = text;
  if (tid) { ord.push({ s: text.slice(tid.a, tid.b).trim(), k: 'tid' }); src = text.slice(0, tid.a) + ' ' + text.slice(tid.b); }
  const f = taskFrom(src), title = f.base;
  const out = { title, due: f.due || '', deadline: f.pc.deadline || '', clock: f.clock || '', recur: f.recur || '', status: f.status?.id || '', fokus: /^Fokus:/m.test(f.notes), tid: tid?.h || 0, tags: f.tags.filter(t => !/^#\d+$/.test(t)), person: f.pc.person || null, ctx: [...f.pc.contexts], prio: f.pc.prio, flag: f.pc.flag, ord };
  const svar = /^Kontext: Svara$/m.test(f.notes) && !out.ctx.length; if (svar) out.ctx.push('Svara');
  // Det som försvann ur rubriken var datum, upprepning eller tecken: det markeras.
  const kvar = title.toLowerCase().split(/\s+/); let pi = 0, run = [];
  const flush = () => { if (run.length) ord.push({ s: run.join(' '), k: 'dag' }); run = []; };
  src.split(/\s+/).filter(Boolean).forEach(w => {
    const typ = { '#': 'proj', '@': 'pers', ':': 'ctx', '!': 'stat' }[w[0]];
    if (typ && w.length > 1) { flush(); ord.push({ s: w, k: typ }); if (kvar[pi] === w.slice(1).toLowerCase()) pi++; return; }
    if (kvar[pi] === w.toLowerCase()) { flush(); pi++; } else run.push(w);
  }); flush();
  // Första ordet säger ofta var eller hur det görs.
  const v1 = first(title).toLowerCase(), hit = VERB.find(([, rx]) => rx.test(v1));
  const k = hit && (v.kontexter || []).find(c => c.toLowerCase() === hit[0].toLowerCase());
  if (k && !out.ctx.length) { out.ctx.push(k); ord.push({ s: first(title), k: 'ctx' }); }
  if (!out.person) { const p = personI(title, v.personer || []); if (p) { out.person = p.p; ord.push({ s: p.s, k: 'pers' }); } }
  if (!out.tags.length) {
    const ps = (v.projekt || []).filter(p => p.aktiv !== false && ((p.name?.length > 3 && word(p.name).test(title)) || word(p.tag.slice(1)).test(title)));
    if (ps.length === 1) { out.tags = [ps[0].tag]; out.projGissad = false; const nm = word(ps[0].name || ' ').exec(title) || word(ps[0].tag.slice(1)).exec(title); if (nm) ord.push({ s: nm[0], k: 'proj' }); }
    else if (out.person && v.projektFor) { const g = v.projektFor(out.person); if (g.length === 1) { out.tags = g; out.projGissad = true; } }
  }
  // Bara en rubrik hamnar i Inkorgen. Säger raden något mer är det en Nästa.
  if (!out.status && (out.due || out.deadline || out.tid || out.ctx.length || out.person || (out.tags.length && !out.projGissad) || out.fokus)) out.status = 'nasta';
  return out;
}
/** Ett namn i texten. Hela namnet går före. Ett förnamn räcker om bara en person heter så, eller bara en som redan finns på en uppgift. */
function personI(title, ps) {
  const full = ps.find(p => /\s/.test(p.name || '') && word(p.name).test(title));
  if (full) return { p: pick(full), s: word(full.name).exec(title)[0] };
  for (const w of title.split(/[^\p{L}-]+/u)) {
    if (w.length < 2 || !/^\p{Lu}/u.test(w)) continue;
    const l = ps.filter(p => first(p.name).toLowerCase() === w.toLowerCase()), n = l.filter(p => p.nara);
    const p = l.length === 1 ? l[0] : n.length === 1 ? n[0] : null;
    if (p) return { p: pick(p), s: w };
  }
  return null;
}
const pick = p => ({ name: p.name, email: p.email || '' });
/** Texten som HTML med de tolkade orden markerade (ligger bakom skrivfältet). */
export function markera(raw, ord, e) {
  const text = String(raw || ''), hits = [];
  ord.slice().sort((a, b) => b.s.length - a.s.length).forEach(o => { let i = -1; while ((i = text.toLowerCase().indexOf(o.s.toLowerCase(), i + 1)) >= 0) if (!hits.some(h => i < h.b && i + o.s.length > h.a)) { hits.push({ a: i, b: i + o.s.length, k: o.k }); break; } });
  hits.sort((a, b) => a.a - b.a); let p = 0, out = '';
  hits.forEach(h => { out += e(text.slice(p, h.a)) + `<mark class="k-${h.k}">${e(text.slice(h.a, h.b))}</mark>`; p = h.b; });
  return out + e(text.slice(p)) + '\u200b';
}
