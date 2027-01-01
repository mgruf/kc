/* KC: ändra flera uppgifter på en gång. Gemensamt för Mac, iPad och telefon.
   MS är de markerade. Markeringen ligger kvar efter en ändring, så att man kan avmarkera några och fortsätta med resten.
   Varje ändring skriver bara sitt eget fält på varje uppgift, och går att ångra för alla på en gång. */
import { S, on, samla, statuses, ctxOf, setCtxLine, setMetaLine, deadlineOf, setDeadlineLine, metaLine, quadOf, QUAD, firstName, cleanName } from './core.js';
import { toggleDone, reopenTask } from './ui.js';
import { taskHoursOf } from './plan.js';
import { withRule, normRule, labelRule } from './recur.js';
import { ic, fic, ring, tim, antal, dagen_, proj, projNamn, valj, fraga, angra, kvitto, todayStr } from './mob/bas.js';
import { find, personOf, pkey, pagaende, listaFor, radMedStatus, spara, taBort, statusId, medTag } from './mob/data.js';
import { tidText } from './mob/tolka.js';
import * as ny from './mob/ny.js';
import { recDlg } from './views/uppgifter.js';

export const MS = new Set(); window.KC_MSEL = MS;   // main.js drar alla markerade på en gång
/** En uppgift som byter lista får nytt id av Google. Markeringen följer med. */
on('nyttid', (fran, till) => { if (MS.delete(fran)) MS.add(till); });
export const valda = () => [...MS].map(find).filter(t => t && !S.done[t.id]);

const ANDRAS = ['delegerad', 'vantar'], OLIKA = '\u0000';
/** Det gemensamma värdet, eller OLIKA när uppgifterna skiljer sig åt. */
const lika = (ts, f) => { const a = ts.map(f); return a.every(x => x === a[0]) ? a[0] : OLIKA; };
/** "3 uppgifter: Vittring" */
const kv = (n, s) => n === 1 ? s : `${n} uppgifter: ${s}`;

/** Sparar en ändring på alla. fn(t) ger det som ska skrivas, eller null för att hoppa över. */
async function skriv(ts, fn, msg) {
  const gjort = [];
  const svar = samla(() => ts.map(t => {
    const p = fn(t); if (!p) return true;
    const fore = {}; for (const k in p) fore[k] = k === 'due' || k === 'notes' ? t[k] || '' : t[k];
    if (!Object.keys(p).some(k => (p[k] || '') !== (fore[k] || ''))) return true;
    gjort.push([t, fore]); return spara(t, p, { tyst: true });
  }));
  angra(msg, gjort.length ? () => samla(() => gjort.forEach(([t, fore]) => spara(t, fore))) : null);
  const fel = (await Promise.all(svar)).filter(x => !x).length;
  if (fel) kvitto(fel === ts.length ? 'Kunde inte spara. Inget är ändrat.' : `${fel} av ${ts.length} gick inte att spara. De är kvar som förut.`);
}

export const GOR = {
  async status(ts) {
    const s = await valj('Status', statuses().map(x => [x.id, ring(x.id, 22), x.name]), lika(ts, statusId), { tom: 'Ingen, lägg i Inkorg' }); if (s === undefined) return;
    let person = null;
    if (s === 'pagar') { const redan = pagaende().filter(t => !ts.some(x => x.id === t.id)).length; if (redan + ts.length > 3) return kvitto(`Högst tre kan vara pågående${redan ? `, och ${redan} är det redan` : ''}. Markera färre.`); }
    if (ANDRAS.includes(s)) {
      const utan = ts.filter(t => !personOf(t)).length;
      if (utan) { person = await ny.valjPerson(null, (s === 'delegerad' ? 'Vem gör ' : 'Vem väntar du på för ') + (utan === 1 && ts.length === 1 ? 'den?' : utan === ts.length ? 'dem?' : `de ${utan} som saknar person?`)); if (!person) return; }
    }
    const namn = statuses().find(x => x.id === s)?.name;
    return skriv(ts, t => { const listId = listaFor(t._src, t.listId, s); return { notes: radMedStatus(t, s, { person: personOf(t) || person }), ...(listId ? { listId } : {}) }; }, kv(ts.length, namn || 'Ingen status'));
  },
  async projekt(ts) {
    const g = await ny.valjProjekt(lika(ts, proj)); if (g === undefined) return;
    return skriv(ts, t => ({ title: medTag(t, g) }), kv(ts.length, g ? projNamn(g) : 'Inget projekt'));
  },
  /** Det alla har gemensamt går att ta bort, det man lägger till hamnar på alla. Egna kontexter på enskilda uppgifter rörs inte. */
  async kontext(ts) {
    const l = c => c.toLowerCase(), alla = ts.map(ctxOf), gem = alla[0].filter(c => alla.every(a => a.some(x => l(x) === l(c)))), egna = alla.some(a => a.length > gem.length);
    const v = await ny.valjKontext(gem, { text: egna ? 'Det du väljer läggs till på alla. Kontexter som bara några har är kvar.' : '', rensa: egna }); if (v === undefined) return;
    if (v === null) return skriv(ts, t => ({ notes: setCtxLine(t.notes, []) }), kv(ts.length, 'Inga kontexter'));
    const nya = v.filter(c => !gem.some(x => l(x) === l(c))), bort = gem.filter(c => !v.some(x => l(x) === l(c))); if (!nya.length && !bort.length) return;
    return skriv(ts, t => { const h = ctxOf(t).filter(c => !bort.some(x => l(x) === l(c))); return { notes: setCtxLine(t.notes, [...h, ...nya.filter(c => !h.some(x => l(x) === l(c)))]) }; }, kv(ts.length, nya.length ? nya.join(', ') : 'Utan ' + bort.join(', ')));
  },
  async person(ts) {
    const k = lika(ts, t => pkey(personOf(t))), p = await ny.valjPerson(k === OLIKA ? { name: '', email: '' } : personOf(ts[0])); if (p === undefined) return;
    const kvar = p ? 0 : ts.filter(t => ANDRAS.includes(statusId(t))).length;   // delegerat och väntar på måste ha någon
    return skriv(ts, t => { const s = statusId(t); if (!p && ANDRAS.includes(s)) return null; return { notes: radMedStatus(p ? t : { ...t, notes: setMetaLine(t.notes, 'Från', '') }, s, { person: p }) }; },
      kv(ts.length - kvar, p ? p.name : 'Ingen person') + (kvar ? `. ${kvar} väntar på någon och är orörda` : ''));
  },
  async dag(ts) {
    const d = lika(ts, t => t.due || ''), v = await ny.valjDag('Planerat', d === OLIKA ? '' : d, { bort: d !== '' }); if (v === undefined) return;
    return skriv(ts, t => ({ due: v, ...(v ? {} : { notes: setMetaLine(t.notes, 'Klockan', '') }) }), kv(ts.length, v ? 'Planerat ' + dagen_(v) : 'Ingen dag'));
  },
  async deadline(ts) {
    const d = lika(ts, t => deadlineOf(t) || ''), v = await ny.valjDag('Deadline', d === OLIKA ? '' : d, { lugn: true, bort: d !== '' }); if (v === undefined) return;
    return skriv(ts, t => ({ notes: setDeadlineLine(t.notes, v) }), kv(ts.length, v ? 'Deadline ' + dagen_(v) : 'Ingen deadline'));
  },
  async tid(ts) {
    const h = lika(ts, t => metaLine(t, 'Tid') ? taskHoursOf(t) : 0), v = await ny.valjTid(h === OLIKA ? -1 : h); if (v === undefined) return;
    return skriv(ts, t => ({ notes: setMetaLine(t.notes, 'Tid', tidText(v)) }), kv(ts.length, v ? tim(v) : 'Ingen tid'));
  },
  async prio(ts) {
    const q = lika(ts, quadOf), v = await ny.valjRuta(ts[0], q === OLIKA ? -1 : q); if (v === undefined) return;
    return skriv(ts, t => ({ notes: setMetaLine(setMetaLine(t.notes, 'Viktig', v < 2 ? 'ja' : 'nej'), 'Brådskande', v % 2 === 0 ? 'ja' : 'nej') }), kv(ts.length, QUAD[v]));
  },
  upprepa(ts) { recDlg(null, r => { const n = r ? normRule(r) : null; skriv(ts, t => ({ notes: withRule(t.notes, n), ...(n && !t.due ? { due: todayStr() } : {}) }), kv(ts.length, n ? labelRule(n) : 'Upprepas inte')); }); },
  async lista(ts) {
    const src = ts[0]._src, l = (S.data?.taskLists || []).filter(x => x._src === src && !x.waiting), v = await valj('Lista i Google', l.map(x => [x.id, '', cleanName(x.title)]), lika(ts, t => t.listId)); if (!v) return;
    return skriv(ts, t => t.listId === v ? null : { listId: v }, kv(ts.length, cleanName(l.find(x => x.id === v).title)));
  },
  async mer(ts) {
    const l = [['tid', 'tid', 'Tid'], ['prio', 'viktig', 'Viktig och brådskande'], ['upprepa', 'upprepa', 'Upprepa'], ...(ts.every(t => t._src === ts[0]._src) ? [['lista', 'lista', 'Lista i Google']] : []), ['bort', 'papper', 'Ta bort']];
    const v = await valj(antal(ts.length, 'uppgift', 'uppgifter'), l.map(([k, i, n]) => [k, i === 'lista' || i === 'papper' ? `<i class="m-fi">${ic(i, 20)}</i>` : fic(i), n]), ''); if (v) return GOR[v](ts);
  },
  klar(ts) {
    ts.forEach(t => MS.delete(t.id)); samla(() => ts.forEach(t => toggleDone(t.id)));
    angra(ts.length === 1 ? 'Klar' : `${ts.length} uppgifter klara`, () => samla(() => ts.forEach(t => { MS.add(t.id); reopenTask(t); })));
  },
  async bort(ts) {
    if (await fraga(ts.length === 1 ? 'Ta bort uppgiften?' : `Ta bort ${ts.length} uppgifter?`, 'De försvinner ur Google Tasks och går inte att få tillbaka.', [['ja', 'Ta bort', 'rod'], ['', 'Avbryt', 'tyst']]) !== 'ja') return;
    ts.forEach(t => MS.delete(t.id)); const r = await Promise.all(samla(() => ts.map(taBort))), n = r.filter(Boolean).length; if (n) kvitto(n === 1 ? 'Borttagen' : `${n} borttagna`);
  },
};
/** Kör en ändring på det som är markerat just nu. */
export const gor = k => { const ts = valda(); if (ts.length) return GOR[k]?.(ts); };
/** Knapparna, i samma ordning överallt: [nyckel, ikon, namn]. */
export const KNAPPAR = [['status', 'status', 'Status'], ['projekt', 'projekt', 'Projekt'], ['kontext', 'kontext', 'Kontext'], ['person', 'person', 'Person'], ['dag', 'planerat', 'Dag'], ['deadline', 'deadline', 'Deadline']];
