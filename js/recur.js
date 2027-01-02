/* Återkommande uppgifter, som i Apple Påminnelser. Google Tasks kan inte upprepa, så KC sköter det själv:
   regeln ligger som raden "Upprepa: …" i uppgiftens anteckning (följer med till telefonen) och när uppgiften
   bockas av skapar KC nästa instans.
   Regeln skrivs på läsbar svenska och tolkas tillbaka:
     varje dag · var 3:e dag
     varje vecka · varannan vecka mån, ons · var 3:e vecka fre
     varje månad · varje månad den 15 · varje månad första måndagen · var 3:e månad sista fredagen
     varje år · vartannat år
   och kan sluta: "… · tills 2027-06-01" eller "… · 5 gånger till".
   Gamla regler (dagligen, veckodagar, veckovis, varannan vecka, månadsvis, årligen) tolkas också. */
import { api, ymd, parseYmd, addDays, todayStr, toast, refresh, store, deadlineOf, deferOf, setDeadlineLine, setMetaLine } from './core.js';

export const WD = ['mån', 'tis', 'ons', 'tors', 'fre', 'lör', 'sön'];            // 1–7 (måndag = 1)
const WD_LONG = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'];
const NTH = [[1, 'första'], [2, 'andra'], [3, 'tredje'], [4, 'fjärde'], [-1, 'sista']];
const UNIT = { d: ['dag', 'dag'], w: ['vecka', 'vecka'], m: ['månad', 'månad'], y: ['år', 'år'] };
const ord = n => n === 2 ? (n + ':a') : n + ':e';

/** Förval i menyerna: [regel, etikett]. */
export const RULES = [
  ['varje dag', 'Varje dag'],
  ['varje vecka mån, tis, ons, tors, fre', 'Varje vardag'],
  ['varje vecka', 'Varje vecka'],
  ['varannan vecka', 'Varannan vecka'],
  ['varje månad', 'Varje månad'],
  ['var 3:e månad', 'Var tredje månad'],
  ['var 6:e månad', 'Var sjätte månad'],
  ['varje år', 'Varje år'],
];

const LEGACY = { dagligen: 'varje dag', daglig: 'varje dag', veckodagar: 'varje vecka mån, tis, ons, tors, fre', vardagar: 'varje vecka mån, tis, ons, tors, fre', 'varje vardag': 'varje vecka mån, tis, ons, tors, fre', veckovis: 'varje vecka', 'varannan vecka': 'varannan vecka', månadsvis: 'varje månad', månatligen: 'varje månad', årligen: 'varje år', årsvis: 'varje år', 'varje helg': 'varje vecka lör, sön' };

/** "var 2:a vecka mån, ons · tills 2027-06-01" → { f:'w', n:2, days:[1,3], until:'2027-06-01' } */
export function parseRule(str) {
  let s = String(str || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return null;
  const r = { f: null, n: 1, days: [], mday: null, nth: null, wday: null, until: null, count: null };
  // Slut
  s = s.replace(/[·,]?\s*tills?\s+(\d{4}-\d{2}-\d{2})/, (m, d) => { r.until = d; return ''; })
       .replace(/[·,]?\s*(\d+)\s+gång(?:er)?\s*(till|kvar)?/, (m, n) => { r.count = +n; return ''; }).trim();
  s = LEGACY[s] || s;
  let m = /^(varje|var|varannan|vartannat|varannat)\s*(?:(\d+)\s*:?\s*(?:a|e)?\s*)?(dag|dagar|vecka|veckor|månad|månader|år)\b\s*(.*)$/.exec(s);
  if (!m) return null;
  r.n = m[1] === 'varannan' || m[1] === 'vartannat' || m[1] === 'varannat' ? 2 : m[2] ? Math.max(1, +m[2]) : 1;
  r.f = /^dag/.test(m[3]) ? 'd' : /^veck/.test(m[3]) ? 'w' : /^mån/.test(m[3]) ? 'm' : 'y';
  const rest = m[4].trim();
  if (r.f === 'w' && rest) r.days = [...new Set(rest.split(/\s*,\s*|\s+och\s+|\s+/).map(x => WD.findIndex(w => x.startsWith(w)) + 1).filter(x => x > 0))].sort((a, b) => a - b);
  if (r.f === 'm' && rest) {
    const d = /den\s+(\d{1,2})/.exec(rest); if (d) r.mday = Math.min(31, +d[1]);
    const n = new RegExp(`(${NTH.map(x => x[1]).join('|')})\\s+(${WD_LONG.join('|')})`).exec(rest);
    if (n) { r.nth = NTH.find(x => x[1] === n[1])[0]; r.wday = WD_LONG.indexOf(n[2]) + 1; }
  }
  return r;
}
/** Tillbaka till text (kanonisk form). */
export function fmtRule(r) {
  if (!r?.f) return '';
  const u = UNIT[r.f][0];
  let s = r.n === 1 ? `varje ${u}` : r.n === 2 ? (r.f === 'y' ? 'vartannat år' : `var${r.f === 'w' ? 'annan' : 'annan'} ${u}`) : `var ${ord(r.n)} ${u}`;
  if (r.f === 'w' && r.days?.length) s += ' ' + r.days.map(d => WD[d - 1]).join(', ');
  if (r.f === 'm' && r.nth && r.wday) s += ` ${NTH.find(x => x[0] === r.nth)[1]} ${WD_LONG[r.wday - 1]}en`;
  else if (r.f === 'm' && r.mday) s += ` den ${r.mday}`;
  if (r.until) s += ` · tills ${r.until}`;
  else if (r.count) s += ` · ${r.count} ${r.count === 1 ? 'gång' : 'gånger'} till`;
  return s;
}
/** Etikett för människor: "Varje vardag", "Varannan vecka på mån och ons" … */
export function labelRule(str) {
  const r = typeof str === 'string' ? parseRule(str) : str; if (!r) return '';
  const base = fmtRule({ ...r, until: null, count: null });
  const pre = RULES.find(([k]) => k === base);
  let s = pre ? pre[1] : base.charAt(0).toUpperCase() + base.slice(1);
  if (!pre && r.f === 'w' && r.days.length) s = s.replace(/ (mån|tis|ons|tors|fre|lör|sön)(, .*)?$/, m => ' på ' + m.trim().replace(/, ([^,]+)$/, ' och $1'));
  if (r.until) s += `, tills ${r.until}`; else if (r.count) s += `, ${r.count} ${r.count === 1 ? 'gång' : 'gånger'} till`;
  return s;
}
export const normRule = str => { const r = parseRule(str); return r ? fmtRule(r) : null; };

/** Regeln ur anteckningen (kanonisk text), eller null. */
export function recurOf(t) {
  const l = String(t?.notes || '').split('\n').map(x => x.trim()).find(x => /^Upprepa:/i.test(x));
  return l ? normRule(l.replace(/^Upprepa:\s*/i, '')) : null;
}
/** Anteckningen med regeln satt (eller borttagen om rule är tom). Raden läggs efter ev. Kontakt-rad. */
export function withRule(notes, rule) {
  const lines = String(notes || '').split('\n').filter(l => !/^\s*Upprepa:/i.test(l));
  const r = rule ? normRule(rule) : null;
  if (!r) return lines.join('\n').replace(/^\n+|\s+$/g, '');
  const i = /^\s*Kontakt:/.test(lines[0] || '') ? 1 : 0;
  lines.splice(i, 0, 'Upprepa: ' + r);
  return lines.join('\n').replace(/\s+$/, '');
}

const dow = d => (d.getDay() + 6) % 7 + 1;   // måndag = 1
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
function nthWeekday(y, m, nth, wd) {
  if (nth > 0) { const first = new Date(y, m, 1); const off = (wd - dow(first) + 7) % 7; const d = 1 + off + (nth - 1) * 7; return d <= daysIn(y, m) ? new Date(y, m, d) : null; }
  const last = new Date(y, m, daysIn(y, m)); const off = (dow(last) - wd + 7) % 7; return new Date(y, m, daysIn(y, m) - off);
}
/** Nästa datum efter `from` (ÅÅÅÅ-MM-DD) enligt regeln. */
export function nextDate(from, rule) {
  const r = typeof rule === 'string' ? parseRule(rule) : rule; if (!r) return null;
  const d = parseYmd(from || todayStr());
  if (r.f === 'd') return ymd(addDays(d, r.n));
  if (r.f === 'w') {
    if (!r.days.length) return ymd(addDays(d, 7 * r.n));
    const cur = dow(d), later = r.days.find(x => x > cur);
    if (later) return ymd(addDays(d, later - cur));
    const mon = addDays(d, 1 - cur);
    return ymd(addDays(mon, 7 * r.n + r.days[0] - 1));
  }
  if (r.f === 'm') {
    for (let k = 0; k <= 24; k++) {
      const base = new Date(d.getFullYear(), d.getMonth() + (k === 0 ? 0 : r.n * k), 1);
      const y = base.getFullYear(), m = base.getMonth();
      let c;
      if (r.nth && r.wday) c = nthWeekday(y, m, r.nth, r.wday);
      else c = new Date(y, m, Math.min(r.mday || d.getDate(), daysIn(y, m)));
      if (c && c > d) return ymd(c);
    }
    return null;
  }
  if (r.f === 'y') { const x = new Date(d.getFullYear() + r.n, d.getMonth(), 1); x.setDate(Math.min(d.getDate(), daysIn(x.getFullYear(), x.getMonth()))); return ymd(x); }
  return null;
}

/** Passar dagen in i regeln? "Var 4:e vecka tis" passar en tisdag men inte måndagen före. */
function fits(day, r) {
  const d = parseYmd(day);
  if (r.f === 'w') return !r.days?.length || r.days.includes(dow(d));
  if (r.f !== 'm') return true;
  if (r.nth && r.wday) { const c = nthWeekday(d.getFullYear(), d.getMonth(), r.nth, r.wday); return !!c && ymd(c) === day; }
  return !r.mday || d.getDate() === Math.min(r.mday, daysIn(d.getFullYear(), d.getMonth()));
}
/** Dagen regeln räknas från: den planerade, men deadline om bara den passar regeln (eller är den enda som finns).
    Annars skulle "ställ ut kärlet" planerad på måndagen före tömningstisdagen flytta deadline till en onsdag. */
export function anchorOf(t, r) { const dl = deadlineOf(t); return !dl ? t.due || todayStr() : !t.due || (fits(dl, r) && !fits(t.due, r)) ? dl : t.due; }
function nextFrom(from, r) {
  let next = nextDate(from, r), guard = 0;
  while (next && next < todayStr() && guard++ < 400) next = nextDate(next, r);
  return next;
}
/** Ångrar man avbockningen tas nästa instans bort igen, annars finns uppgiften två gånger. */
export async function undoNext(t) {
  const all = store.get('recur_next', {}), n = all[t.id]; if (!n) return;
  delete all[t.id]; store.set('recur_next', all);
  try { await api('deleteTask', { listId: n.listId, taskId: n.id }, true, n.src); } catch {}   // redan borttagen
}
/** Nästa gång för en återkommande uppgift: { due, notes } eller { slut } när upprepningen är över. null om den inte upprepas.
    due är tomt när uppgiften bara har deadline; next är dagen regeln ger. Nästa datum räknas från anchorOf; ligger det i det förflutna räknas det fram tills det är idag eller senare.
    Används också av klockans serverdel (klocka/server.js). */
export function nextInstance(t) {
  const rule = recurOf(t);
  if (!rule) return null;
  const r = parseRule(rule);
  if (r.count !== null && r.count <= 0) return { slut: 'Sista gången – upprepningen är slut' };
  const from = anchorOf(t, r);
  let next = nextFrom(from, r);
  if (!next || (r.until && next > r.until)) return { slut: 'Upprepningen är slut' };
  let notes = t.notes || '';
  // "Varje månad" från den 31:a ska tillbaka till den 31:a efter februari, så dagen skrivs in i regeln.
  if (r.f === 'm' && !r.mday && !r.nth && (t.due || deadlineOf(t)) && parseYmd(from).getDate() > 28) { r.mday = parseYmd(from).getDate(); notes = withRule(notes, fmtRule(r)); next = nextFrom(from, r); }
  if (r.count !== null) { const left = r.count - 1; notes = left > 0 ? withRule(notes, fmtRule({ ...r, count: left })) : withRule(notes, ''); }
  // Dagen, deadline och Visa från följer med lika många dagar framåt, annars är nästa uppgift försenad från start.
  // Påminnelserna (raden Påminn) räknas från deadline och behöver inte ändras.
  const step = Math.round((parseYmd(next) - parseYmd(from)) / 864e5), mv = d => ymd(addDays(parseYmd(d), step));
  if (deadlineOf(t)) notes = setDeadlineLine(notes, mv(deadlineOf(t)));
  if (deferOf(t)) notes = setMetaLine(notes, 'Visa från', mv(deferOf(t)));
  return { due: t.due ? mv(t.due) : deadlineOf(t) ? '' : next, next, notes };
}
/* Det som bockats av men ännu inte fått sin nästa gång. Stängs KC mitt i, eller svarar inte Google, skapas den nästa gång KC hämtar. */
const KO = 'recur_ko', igang = new Set();
const ko = () => store.get(KO, {});
const glom = id => { const k = ko(); if (k[id]) { delete k[id]; store.set(KO, k); } };
export function minnsNasta(t) { if (recurOf(t)) { igang.add(t.id); store.set(KO, { ...ko(), [t.id]: { id: t.id, title: t.title, notes: t.notes, due: t.due, listId: t.listId, _src: t._src || 'jobb', vid: Date.now() } }); } }
/** Avbockningen gick inte, eller ångrades. */
export const glomNasta = id => { igang.delete(id); glom(id); };
/** Skapar det som blev kvar. Bara för uppgifter Google säger är klara, och aldrig om nästa gång redan finns. */
export async function taIgenNasta(tasks = [], klara = []) {
  for (const t of Object.values(ko())) {
    if (igang.has(t.id)) continue;
    const n = nextInstance(t), klar = klara.some(x => x.id === t.id);
    if (!n || n.slut || tasks.some(x => x.id === t.id) || klar && tasks.some(x => x.title === t.title && recurOf(x)) || !klar && Date.now() - t.vid > 14 * 864e5) { glom(t.id); continue; }
    if (klar) { igang.add(t.id); await afterComplete(t); }
  }
}
/** Anropas efter att en uppgift bockats av. Skapar nästa instans om uppgiften är återkommande. Returnerar nästa datum eller null. */
export async function afterComplete(t) {
  const n0 = nextInstance(t);
  if (!n0) return null;
  if (n0.slut) { glomNasta(t.id); toast(n0.slut); return null; }
  const { due, next, notes } = n0;
  try {
    const n = await api('addTask', { title: t.title, notes, due, listId: t.listId }, true, t._src || 'jobb');
    if (n.id) store.set('recur_next', { ...Object.fromEntries(Object.entries(store.get('recur_next', {})).slice(-40)), [t.id]: { id: n.id, listId: t.listId, src: t._src || 'jobb' } });
    glom(t.id); toast('Nästa: ' + next);
    refresh();
  } catch (e) { toast('Nästa gång är inte sparad än, KC försöker igen. ' + e.message); }
  igang.delete(t.id);
  return next;
}
