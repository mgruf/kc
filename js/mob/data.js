/* KC på telefonen: allt som räknas ut ur uppgifterna och sättet de sparas.
   Listorna: Andra väntar på mig, Jag väntar på andra, Kommande, Sortera. Dagen: fokus (högst tre), ledig tid och skälen. */
import { isDeferred, S, api, emit, refresh, toast, tasks, cleanName, cleanTitle, people, contactOf, statusOf, statuses, setStatusLine, setMetaLine, metaLine, ctxOf, deadlineOf, inFocus, FOCUS_MAX, blocks, importance, urgency, isWorkday, addWorkdays, workdaysSince, todayStr, ymd, parseYmd, events, isShootDup, firstName, flagOf, inboxFor, statusOfList, arAterk, projects, isArchived, cfgProjects, visible, TAG_RE, personByEmail } from '../core.js';
import { delegationOf, taskHoursOf, capSettings } from '../plan.js';
import { recurOf } from '../recur.js';
import { FACK, strayLink } from '../navet.js';
import { dagord, proj, projNamn } from './bas.js';

export const find = id => (S.data?.tasks || []).find(t => t.id === id);
const isMedia = l => { const n = cleanName(l || ''); return FACK.some(f => f.rx.test(n)); };
const st = t => statusOf(t)?.id || '';
/** Öppna uppgifter, utan deluppgifter och utan det som ligger i läslistan. */
/** allt = även det som är dolt med Jobb/Privat (Claude ser båda). */
export function oppna(allt = false) {
  const all = (allt ? (S.data?.tasks || []).filter(t => !isDeferred(t)) : tasks()).filter(t => !S.done[t.id]), ids = new Set(all.map(t => t.id));
  return all.filter(t => !(t.parent && ids.has(t.parent)) && !isMedia(t.list) && !strayLink(t));
}
export const delar = t => (S.data?.tasks || []).filter(x => x.parent === t.id).sort((a, b) => String(a.position).localeCompare(String(b.position)));
const ANDRAS = new Set(['delegerad', 'vantar']);
/** Det Mathias själv ska göra. */
export const mina = (l = oppna()) => l.filter(t => !ANDRAS.has(st(t)) && st(t) !== 'framtid');

// ---------- personen på uppgiften ----------
/** Delegerad till, kontakten, eller raden "Person:" för någon utan mejladress. */
export function personOf(t) {
  const p = delegationOf(t)?.person || contactOf(t); if (p) { const k = p.email && personByEmail(p.email); return k ? { ...p, name: k.name || p.name } : p; }
  const n = metaLine(t, 'Person'); return n ? { name: n, email: '' } : null;
}
export const pkey = p => p ? (p.email && (personByEmail(p.email)?.key || p.email.toLowerCase())) || 'namn:' + p.name.toLowerCase() : '';
/** Nästa gång i kalendern som personen nämns, inom två veckor. */
export function nastaMote(p) {
  if (!p?.name) return null;
  const now = Date.now(), lim = now + 14 * 864e5, full = p.name.toLowerCase(), f = firstName(p.name);
  const same = new Set(nara().filter(x => firstName(x.name) === f).map(pkey)).size > 1;   // två med samma förnamn: då krävs hela namnet
  const rx = new RegExp('(^|[^\\p{L}])' + f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^\\p{L}])', 'u');
  return events().filter(e => !e.allDay && +new Date(e.end) > now && +new Date(e.start) < lim && !isShootDup(e))
    .filter(e => String(e.title).toLowerCase().includes(full) || (!same && f.length > 2 && rx.test(e.title))).sort((a, b) => String(a.start).localeCompare(String(b.start)))[0] || null;
}
let _n = null, _nk = null;
/** Personer som redan finns på uppgifter. De går före resten av adressboken när ett förnamn ska tolkas. */
export function nara() {
  if (_nk === S.data?.tasks && _n) return _n;
  const m = new Map(); (S.data?.tasks || []).forEach(t => { const p = personOf(t); if (p && !m.has(pkey(p))) m.set(pkey(p), p); });
  _nk = S.data?.tasks; return (_n = [...m.values()]);
}

// ---------- listorna ----------
const ctx = (t, c) => ctxOf(t).some(x => x.toLowerCase() === c);
export const mig = () => mina().filter(t => personOf(t) || blocks(t) || ctx(t, 'svara') || ctx(t, 'beslut'));
export const uppfoljning = t => delegationOf(t)?.check || null;
/** { nu, sen, utan }: att följa upp i dag, senare, och utan dag för uppföljning. */
export function andra(l = oppna()) {
  const a = l.filter(t => ANDRAS.has(st(t))), t0 = todayStr(), c = t => uppfoljning(t) || t.due;
  const by = (x, y) => c(x).localeCompare(c(y));
  return { alla: a, nu: a.filter(t => c(t) && c(t) <= t0).sort(by), sen: a.filter(t => c(t) > t0).sort(by), utan: a.filter(t => !c(t)).sort((x, y) => String(x.updated).localeCompare(String(y.updated))) };
}
export const dagFor = t => [t.due, deadlineOf(t)].filter(Boolean).sort()[0] || null;
export const kommande = () => mina().filter(t => dagFor(t) > todayStr()).sort((a, b) => dagFor(a).localeCompare(dagFor(b)) || poang(b) - poang(a));
/** Det man tar ställning till ett i taget: inkorgen, det som inte har någon dag först och äldst överst. */
export const sortera = () => { const i = inkorg(); return [...i.nya.reverse(), ...i.dag]; };
/** Inkorgen: allt som saknar status, vilken Google-lista det än ligger i. Bara en status flyttar något härifrån (Mathias jan 2027).
    dag = har redan en dag eller upprepas och syns i I dag, men saknar status. */
export const arInkorg = l => /INBOX|inkorg/i.test(l || '');
export function inkorg() {
  const l = oppna().filter(t => !st(t)).sort((a, b) => String(b.updated).localeCompare(String(a.updated))), har = t => dagFor(t) || recurOf(t);
  return { alla: l, nya: l.filter(t => !har(t)), dag: l.filter(har).sort((a, b) => String(dagFor(a) || '9').localeCompare(dagFor(b) || '9')) };
}
/** Återkommande: allt som upprepas, närmast först. utan = ligger i listan Återkommande men saknar hur ofta. */
export function aterkommande() {
  const l = oppna(), d = t => String(dagFor(t) || '9'), med = l.filter(t => recurOf(t)).sort((a, b) => d(a).localeCompare(d(b)) || a.title.localeCompare(b.title, 'sv')), utan = l.filter(t => !recurOf(t) && arAterk(t.list));
  return { alla: [...utan, ...med], utan, med };
}
export const pagaende = () => oppna().filter(t => st(t) === 'pagar');

// ---------- ordningen och skälet ----------
export function poang(t) {
  const d = deadlineOf(t), t0 = todayStr(); let n = 0;
  if (d && d <= t0) n += 100; else if (d && d <= ymd(addWorkdays(new Date(), 3))) n += 35;
  if (blocks(t)) n += 80;
  if (importance(t).on) n += 30;
  if (st(t) === 'pagar') n += 25;
  if (urgency(t).on) n += 20;
  if (flagOf(t)) n += 10;
  if (t.due && t.due <= t0) n += 15 + Math.min(10, Math.round((parseYmd(t0) - parseYmd(t.due)) / 864e5));
  return n;
}
/** Varför uppgiften ligger där den ligger, i en mening. hot = rött (försenad eller blockerar). */
export function skal(t) {
  const d = deadlineOf(t), t0 = todayStr(), p = personOf(t), b = metaLine(t, 'Blockerar');
  const bt = blocks(t) ? (/^ja$/i.test(b) ? (p ? `${firstName(p.name)} kommer inte vidare utan det` : 'Någon kommer inte vidare utan det') : 'Blockerar ' + b.replace(/^ja,?\s*/i, '')) : '';
  if (d && d < t0) return { txt: `Skulle ha varit klart ${dagord(d)}`, hot: true };
  if (d === t0) return { txt: `Ska vara klart i dag${bt ? '. ' + bt : ''}`, hot: true };
  if (bt) return { txt: bt, hot: true };
  if (st(t) === 'pagar') { const n = workdaysSince(t.updated); return { txt: n >= 3 ? `Pågående, orörd i ${n} arbetsdagar` : 'Du har börjat på den', hot: false }; }
  if (d) return { txt: `Klart senast ${dagord(d)}`, hot: false };
  if (t.due && t.due < t0) return { txt: `Planerad ${dagord(t.due)}`, hot: false };
  if (importance(t).on) return { txt: 'Viktig, ' + importance(t).why, hot: false };
  if (recurOf(t)) return { txt: 'Återkommer i dag', hot: false };
  if (p) return { txt: `Gäller ${p.name}`, hot: false };
  return { txt: '', hot: false };
}

// ---------- dagen ----------
/** Ledig tid i dag från nu till arbetsdagens slut, i timmar. null på en ledig dag. */
export function ledigt(day = todayStr()) {
  const s = capSettings(), d = parseYmd(day), now = new Date();
  if (!s.workdays.includes(d.getDay()) || !isWorkday(d)) return null;
  const lo = new Date(d); lo.setHours(9, 0, 0, 0); const hi = new Date(+lo + (s.hoursPerDay || 8) * 36e5);
  let cur = day === todayStr() ? Math.max(+lo, +now) : +lo, free = 0;
  events().filter(e => !e.allDay && !isShootDup(e) && +new Date(e.end) > cur && +new Date(e.start) < +hi).sort((a, b) => String(a.start).localeCompare(String(b.start)))
    .forEach(e => { const a = +new Date(e.start); if (a > cur) free += a - cur; cur = Math.max(cur, +new Date(e.end)); });
  if (+hi > cur) free += +hi - cur;
  return Math.floor(free / 36e5 * 2) / 2;
}
/** Nästa arbetsdag, och när den har minst h timmar ledigt om det går inom en vecka. */
export function foreslaDag(h = .5) {
  let d = addWorkdays(new Date(), 1); const first = ymd(d);
  for (let i = 0; i < 5; i++) { const s = ymd(d), used = mina().filter(t => t.due === s).reduce((a, t) => a + taskHoursOf(t), 0), l = ledigt(s); if (l !== null && l - used >= h) return { dag: s, ledigt: l - used }; d = addWorkdays(d, 1); }
  return { dag: first, ledigt: null };
}
/** Dagens läge: fokus, förslag om inget är valt, resten av dagen, tid. */
export function dagen() {
  const t0 = todayStr(), my = mina().sort((a, b) => poang(b) - poang(a));
  const fokus = my.filter(t => inFocus(t));
  const idag = my.filter(t => (t.due && t.due <= t0) || (deadlineOf(t) && deadlineOf(t) <= t0));
  let forslag = [];
  if (!fokus.length) {
    const kand = my.filter(t => idag.includes(t) || poang(t) >= 50 || st(t) === 'pagar');
    forslag = kand.slice(0, FOCUS_MAX);
    // En av tre ska vara viktig utan att vara brådskande, annars äter det brådskande upp veckan.
    if (forslag.length === FOCUS_MAX && !forslag.some(lugn)) { const l = my.find(t => lugn(t) && !forslag.includes(t)); if (l) forslag[FOCUS_MAX - 1] = l; }
  }
  const tre = fokus.length ? fokus : forslag;
  const utanfor = idag.filter(t => !tre.includes(t));
  const valt = [...tre, ...utanfor], h = valt.reduce((a, t) => a + taskHoursOf(t), 0);
  return { fokus, forslag, tre, utanfor, valt, timmar: h, ledigt: ledigt() };
}
const lugn = t => importance(t).on && !urgency(t).on;

// ---------- produktioner ----------
/** Allt i Projektregistret som är igång: produktioner, små projekt och områden (p.typ). */
export const registret = () => cfgProjects().filter(p => visible(p) && !isArchived(p.tag));
export const produktioner = () => registret().filter(p => p.typ === 'produktion');
/** Alla projekt att välja mellan: produktionerna först, sedan taggar som används. */
export const valbaraProjekt = () => projects().filter(p => !isArchived(p.tag) && (p.cfg || p.tasks.length)).sort((a, b) => !!b.cfg - !!a.cfg || a.name.localeCompare(b.name, 'sv'));
/** Projekt som personen hör till, via kontaktens etiketter ("#JF5 · Foto") och uppgifter. */
export function projektFor(p) {
  const k = p?.email && personByEmail(p.email), out = new Set(), on = new Set(registret().map(x => x.tag));
  (k?.labels || []).forEach(l => (String(l).match(TAG_RE) || []).forEach(g => on.has(g.toUpperCase()) && out.add(g.toUpperCase())));
  if (!out.size) (S.data?.tasks || []).forEach(t => { const q = personOf(t); if (q && pkey(q) === pkey(p)) (t.tags || []).forEach(g => on.has(g) && out.add(g)); });
  return [...out];
}

// ---------- spara ----------
const lists = src => (S.data?.taskLists || []).filter(l => l._src === src);
const waitList = src => lists(src).find(l => l.waiting) || lists(src).find(l => /VÄNTAR|DELEGATED/i.test(l.title));
const homeList = src => { const ls = lists(src).filter(l => !l.waiting && !isMedia(l.title)); return ls.find(l => arInkorg(l.title)) || ls[0]; };
/** Listan en uppgift ska ligga i för sin status. '' = stå kvar. */
export function listaFor(src, listId, status) {
  const cur = lists(src).find(l => l.id === listId), w = waitList(src);
  if (ANDRAS.has(status)) return w && !cur?.waiting && w.id !== listId ? w.id : '';
  // Utan status: listor som själva betyder en status (FOKUS, PLANERA) skulle ge tillbaka den.
  return cur?.waiting || !status && statusOfList(cur?.title) ? homeList(src)?.id || '' : '';
}
/** Anteckningsraderna för en ny status. extra: { person, check }. */
export function radMedStatus(t, id, { person = personOf(t), check } = {}) {
  let n = setStatusLine(t.notes, id ? statuses().find(s => s.id === id)?.name : '');
  if (check === undefined) check = uppfoljning(t) || (ANDRAS.has(id) ? ymd(addWorkdays(new Date(), 3)) : '');
  n = setMetaLine(n, 'Delegerad', id === 'delegerad' && person ? adr(person) : '');
  n = setMetaLine(n, 'Avstämning', ANDRAS.has(id) ? check : '');
  if (ANDRAS.has(id) || id === 'framtid') n = setMetaLine(n, 'Fokus', '');
  return medPerson(n, person, id);
}
/** En ny dag. Den som planeras in utan status blir Nästa, annars blir den kvar i inkorgen. */
export const medDag = (t, due) => ({ due, ...(due && !st(t) ? { notes: radMedStatus(t, 'nasta') } : {}) });
const adr = p => p.email ? (p.name && p.name.toLowerCase() !== p.email.toLowerCase() ? `${p.name} <${p.email}>` : `<${p.email}>`) : p.name;
/** Personen på rätt rad: Kontakt med mejladress, annars Person. */
export function medPerson(n, p, status = '') {
  const old = contactOf({ notes: n });
  n = setMetaLine(n, 'Person', p && !p.email && status !== 'delegerad' ? p.name : '');
  if (p?.email) return old?.email.toLowerCase() === p.email.toLowerCase() ? n : setMetaLine(n, 'Kontakt', adr(p));
  return setMetaLine(n, 'Kontakt', '');
}
let SMUTS = false;   // något är sparat men inte hämtat igen
const Q = new Map();   // en skrivning i taget per uppgift; det som ändras under tiden slås ihop till nästa
/** Sparar direkt på skärmen och sedan i Google. p = { title, notes, due, listId }. Ger true om det gick. */
export function spara(t, p, { tyst = false } = {}) {
  t = find(t.id) || t;
  const q = Q.get(t) || { p: null, run: null, srv: t.listId, before: null }; Q.set(t, q);
  q.before ||= { title: t.title, notes: t.notes, due: t.due, listId: t.listId, list: t.list, waiting: t.waiting, tags: t.tags };
  q.p = { ...(q.p || {}), ...p }; q.tyst = tyst;
  const l = p.listId && lists(t._src).find(x => x.id === p.listId);
  const { listId, ...rest } = p; Object.assign(t, rest, { pending: true });
  if ('due' in p) t.due = p.due || null;
  if ('title' in p) t.tags = [...new Set((p.title.match(TAG_RE) || []).map(x => x.toUpperCase()))];
  if (l) Object.assign(t, { listId: l.id, list: l.title, waiting: !!l.waiting });
  emit('render');
  if (!q.run) q.run = kor(t, q);
  return q.run;
}
async function kor(t, q) {
  let ok = true;
  while (q.p) {
    // En nyss tillagd uppgift har inget id hos Google än. Vänta på det, annars går ändringen förlorad.
    for (let i = 0; i < 150 && /^tmp/.test(t.id); i++) await new Promise(r => setTimeout(r, 200));
    const { listId, ...p } = q.p, before = q.before; q.p = null; q.before = null;
    try {
      const r = await api('updateTask', { listId: q.srv, taskId: t.id, ...p, ...(listId && listId !== q.srv ? { newListId: listId } : {}) }, true, t._src);
      if (r?.id && r.id !== t.id) { const f = t.id; t.id = r.id; emit('nyttid', f, r.id); } q.srv = r?.listId || listId || q.srv;
    } catch (e) { ok = false; q.p = null; Object.assign(t, before); if (!q.tyst) toast('Kunde inte spara. ' + e.message); break; }
  }
  Q.delete(t); t.pending = false; emit('render'); if (ok) SMUTS = true; if (SMUTS && !Q.size) { SMUTS = false; refresh(); }
  return ok;
}
/** Rubriken med ett nytt projekt. Andra taggar står kvar. */
export const medTag = (t, tag) => { const gl = proj(t), ut = (String(t.title).match(TAG_RE) || []).filter(x => x.toUpperCase() !== gl && x.toUpperCase() !== tag); return [cleanTitle(t.title), tag, ...ut].filter(Boolean).join(' '); };
/** Byter status och flyttar till eller från listan för väntande i samma skrivning. */
export function satt(t, id, extra = {}, more = {}) {
  const listId = listaFor(t._src, t.listId, id);
  return spara(t, { notes: radMedStatus(t, id, extra), ...more, ...(listId ? { listId } : {}) });
}
/** Google har svarat med uppgiftens riktiga id. */
export const fickId = (tmp, id) => { const f = tmp.id; if (id) tmp.id = id; tmp.pending = false; if (id) emit('nyttid', f, id); };
/** Ny uppgift. Syns direkt och byts mot den riktiga när Google svarat. */
export async function skapa({ title, notes, due, listId, src }) {
  const l = lists(src || 'jobb').find(x => x.id === listId) || inboxFor();
  const tmp = { id: 'tmp' + Date.now(), title, notes, due: due || null, listId: l?.id || '', list: l?.title || '', waiting: !!l?.waiting, _src: l?._src || 'jobb', mode: l?.mode || S.mode, tags: [...new Set((title.match(TAG_RE) || []).map(x => x.toUpperCase()))], updated: new Date().toISOString(), pending: true };
  S.data.tasks.push(tmp); emit('render');
  try { const r = await api('addTask', { title, notes, due: due || '', listId: l?.id || '' }, true, tmp._src); fickId(tmp, r.id); refresh(); return tmp; }
  catch (e) { S.data.tasks = S.data.tasks.filter(x => x !== tmp); emit('render'); toast('Kunde inte spara. ' + e.message); return null; }
}
export async function taBort(t) {
  const i = S.data.tasks.indexOf(t); if (i >= 0) S.data.tasks.splice(i, 1); emit('render');
  try { await api('deleteTask', { listId: t.listId, taskId: t.id }, true, t._src); return true; }
  catch (e) { if (i >= 0) S.data.tasks.splice(i, 0, t); emit('render'); toast('Kunde inte ta bort. ' + e.message); return false; }
}
export { cleanTitle, proj, projNamn, st as statusId, people };
