/* UPPGIFTER – TasksPro i KC. Google Tasks med inre sidomeny (inbyggda vyer, listor, etiketter, smarta listor),
   sektioner per lista, återkommande, kanban, snabbtillägg och avklarade. */
import {
  S, api, emit, refresh, cleanName, $, $$, esc, toast, ymd, addDays, todayStr, monday, dayLabel, shortDate, parseYmd, relTime,
  cleanTitle, tagHtml, contactOf, mailHref, initials, firstName, tagColor, isFire, isWaitingLong, projects, go, visible, TAG_RE, isDateTag, ctxOf, setCtxLine, allContexts, ctxCfg, saveCtxCfg, deadlineOf,
  metaLine, setMetaLine, statuses, statusOf, statusByPrefix, STATUS_DEF, isArchived, setArchived, deferOf, isDeferred, seqHidden, noteBody, withBody, flagOf, prioOf, timeOf, urlOf, avatarHtml, people, contactLine, setDeadlineLine, contactByEmail,
  completeTask,
  personByEmail, personByKey,
  afterPress, setStatusLine, inFocus, FOCUS_MAX, importance, urgency, blocks, isImportant, isUrgent, QUAD,
} from '../core.js';
import { empty, head, seg, pref, setPref, openTask, toggleDone, reopenDlg } from '../ui.js';
import { icon } from '../icons.js';
import { taskHoursOf } from '../plan.js';
import { openTaskDeck } from '../tasktriage.js';
import { preCapture, statusIn } from '../capture.js';
import { isMob } from '../mob/bas.js';
import { spara, satt, personOf, pkey, statusId } from '../mob/data.js';
import * as MAC from '../mac/uppg.js';
import { RULES, recurOf, withRule, undoNext, normRule, parseRule, fmtRule, labelRule, nextDate, WD } from '../recur.js';

// ---------- data ----------
// Antal öppna deluppgifter per förälder – räknas en gång per omritning (förut: alla uppgifter genomsöktes för varje rad).
let _kids = null, _kidsSrc = null, _kidsDone = -1;
function kidCount() {
  const src = S.data?.tasks || [], dn = Object.keys(S.done).length;
  if (_kids && _kidsSrc === src && _kidsDone === dn) return _kids;
  _kids = new Map(); _kidsSrc = src; _kidsDone = dn;
  for (const x of src) if (x.parent && !S.done[x.id]) _kids.set(x.parent, (_kids.get(x.parent) || 0) + 1);
  return _kids;
}
const today = () => todayStr();
const weekEnd = () => ymd(addDays(new Date(), 6));
const allOpenAll = () => (S.data?.tasks || []).filter(visible);
const allOpen = () => { const h = seqHidden(); return allOpenAll().filter(t => !isDeferred(t) && !h.has(t.id)); };   // Visa från och Nästa steg
/** Avklarade senaste 14 dagarna. merge() i core tar inte med dem än – läs direkt ur källorna. */
function doneList() {
  const out = [];
  if (S.data?.doneTasks) S.data.doneTasks.forEach(t => out.push(t));
  else Object.entries(S.raw || {}).forEach(([src, d]) => (d.doneTasks || []).forEach(t => out.push({ ...t, _src: src })));
  const reopened = new Set(Object.keys(UNDONE));
  return out.filter(t => visible(t) && !reopened.has(t.id)).sort((a, b) => String(b.completed).localeCompare(String(a.completed)));
}
const UNDONE = {};                         // optimistiskt återöppnade
export const lists = () => (S.data?.taskLists || []).filter(l => visible({ mode: l.mode }));
export const listColor = l => tagColor('lista:' + (l?.title || l));
export const allTags = () => {
  const c = {};
  allOpen().forEach(t => (t.tags || []).filter(g => !isDateTag(g)).forEach(g => c[g] = (c[g] || 0) + 1));
  return Object.entries(c).sort((a, b) => b[1] - a[1]);
};
/** Samma person oavsett vilken av hennes adresser uppgiften bär (kontaktens id, annars namnet, annars adressen). */
const personKey = c => { if (!c) return ''; const k = personByEmail(c.email); return k ? 'id:' + k.key : (c.name && c.name.toLowerCase() !== c.email.toLowerCase() ? 'n:' + c.name.trim().toLowerCase() : 'e:' + c.email.toLowerCase()); };
const hasLink = t => (t.links || []).some(l => l.type !== 'email') || /https?:\/\/(docs|drive)\.google\.com/.test(t.notes || '');
const snippet = t => noteBody(t.notes).split('\n').map(x => x.trim()).filter(x => x && !/^https?:\/\//.test(x)).join(' · ').slice(0, 140);

// ---------- konfiguration som följer med mellan enheter ----------
export const cfg = () => (S.data?.layouts || {})._TASKS || { smart: [] };
export async function saveCfg(c) {
  (S.data.layouts ||= {})._TASKS = c; emit('render');
  try { await api('setLayout', { tag: '_TASKS', layout: c }, true); } catch { toast('Kunde inte spara'); }
}
const secKey = listId => '_SEC_' + String(listId).slice(-12).toUpperCase();
const secCfg = listId => (S.data?.layouts || {})[secKey(listId)] || { sections: [], assign: {} };
async function saveSec(listId, c) {
  (S.data.layouts ||= {})[secKey(listId)] = c; emit('render');
  try { await api('setLayout', { tag: secKey(listId), layout: c }, true); } catch { toast('Kunde inte spara'); }
}
const uid = () => Math.random().toString(36).slice(2, 9);

// ---------- vyer ----------
const BUILTIN = [
  ['idag', 'Idag', icon('sun', 15)], ['planerade', 'Planerade', icon('calendar', 15)], ['vecka', 'Vecka', icon('calendar', 15)], ['fokus', 'Fokus idag', icon('target', 15)], ['svara', 'Svara', icon('chat', 15)], ['flaggade', 'Flaggade', icon('flag', 15)], ['forsenade', 'Försenade', icon('flame', 15)], ['alla', 'Alla', icon('all', 15)],
  ['vantar', 'Väntar på', icon('clock', 15)], ['utandatum', 'Utan datum', icon('minus', 15)], ['projekt', 'Projekt', icon('folder', 15)], ['senare', 'Visas senare', icon('clock', 15)], ['granska', 'Granska', icon('done', 15)], ['klart', 'Avklarade', icon('done', 15)],
];
export function parseView(arg) {
  let a = decodeURIComponent(arg || pref('t2_last', 'idag')); if (a === 'status:fokus' || a === 'status:svara') a = a.slice(7);   // de gamla statusarna
  const i = a.indexOf(':');
  return i < 0 ? { kind: a, val: null, raw: a } : { kind: a.slice(0, i), val: a.slice(i + 1), raw: a };
}
function inBuiltin(kind, t) {
  const d = t.due, td = today();
  switch (kind) {
    case 'idag': return d && d <= td;
    case 'vecka': return d && d >= td && d <= weekEnd();
    case 'forsenade': return d && d < td;
    case 'planerade': return !!d;
    case 'flaggade': return flagOf(t);
    case 'fokus': return inFocus(t);
    case 'svara': return ctxOf(t).some(c => /^svara$/i.test(c));
    case 'vantar': return t.waiting;
    case 'utandatum': return !d;
    case 'projekt': return (t.tags || []).some(x => !isDateTag(x) && x !== '#PRIVAT');
    default: return true;
  }
}
export function ruleMatch(r, t) {
  const d = t.due, td = today(), v = String(r.value || '');
  switch (r.kind) {
    case 'label': return v.split(',').some(x => (t.tags || []).includes(x.trim().toUpperCase().replace(/^([^#])/, '#$1')));
    case 'list': return t.listId === v || t.list === v;
    case 'date':
      if (v === 'forsenad') return d && d < td;
      if (v === 'idag') return d === td;
      if (v === 'vecka') return d && d >= td && d <= weekEnd();
      if (v === 'utan') return !d;
      if (v.startsWith('fore:')) return d && d < v.slice(5);
      if (v.startsWith('efter:')) return d && d > v.slice(6);
      return true;
    case 'status':
      if (v.includes(',')) return v.split(',').includes(statusOf(t)?.id || 'ingen');
      return v === 'vantar' ? statusOf(t)?.id === 'vantar' : v === 'aterkommande' ? !!recurOf(t) : v === 'ingen' ? !statusOf(t) : v === 'oppen' ? !t.waiting : statusOf(t)?.id === v;
    case 'viktig': return isImportant(t) === (v !== 'nej');
    case 'bradskande': return isUrgent(t) === (v !== 'nej');
    case 'blockerar': return blocks(t) === (v !== 'nej');
    case 'kontext': { const c = ctxOf(t).map(x => x.toLowerCase()); return v.split(',').some(x => c.includes(x.trim().toLowerCase())); }
    case 'tid': return !!metaLine(t, 'Tid') && taskHoursOf(t) <= (parseFloat(v) || 8) + .01;
    case 'kontakt': return v === 'ja' ? !!contactOf(t) : !contactOf(t);
    case 'mail': return v === 'ja' ? !!mailHref(t) : !mailHref(t);
  }
  return true;
}
export function viewTasks(v) {
  const all = allOpen();
  if (v.kind === 'klart') return doneList();
  if (v.kind === 'personer' || v.kind === 'granska') return [];
  if (v.kind !== 'idag' && MAC.egen(v)) return MAC.egnaUppgifter(v);
  if (v.kind === 'senare') return allOpenAll().filter(isDeferred).sort((a, b) => deferOf(a).localeCompare(deferOf(b)));
  if (v.kind === 'alla') return allOpenAll();
  if (v.kind === 'lista') return all.filter(t => t.listId === v.val);
  if (v.kind === 'status') return v.val === 'ingen' ? all.filter(t => !statusOf(t)) : allOpenAll().filter(t => statusOf(t)?.id === v.val);
  if (v.kind === 'tagg') return allOpenAll().filter(t => (t.tags || []).includes('#' + v.val.toUpperCase()) || (t.tags || []).includes('#' + v.val));
  if (v.kind === 'projekt') return allOpenAll().filter(t => inBuiltin('projekt', t));
  if (v.kind === 'kontext') return all.filter(t => ctxOf(t).some(c => c.toLowerCase() === String(v.val).toLowerCase()));
  if (v.kind === 'person') { const want = personKey({ email: String(v.val), name: personByKey(v.val)?.name || '' }); const k = personByKey(v.val)?.key; return all.filter(t => { const c = contactOf(t), p = personOf(t); return c && (personKey(c) === want || c.email.toLowerCase() === String(v.val).toLowerCase()) || p && (k && pkey(p) === k || [p.email, p.name].some(x => String(x || '').toLowerCase() === String(v.val).toLowerCase())); }); }
  if (v.kind === 'smart') {
    const s = (cfg().smart || []).find(x => x.id === v.val); if (!s) return [];
    const rules = s.rules || []; if (!rules.length) return all;
    return all.filter(t => s.op === 'or' ? rules.some(r => ruleMatch(r, t)) : rules.every(r => ruleMatch(r, t)));
  }
  return all.filter(t => inBuiltin(v.kind, t));
}
const MAC_T = { mig: 'Andra väntar på mig', andra: 'Jag väntar på andra', kommande: 'Kommande', eisenhower: 'Eisenhower', sortera: 'Sortera', ruta: 'Eisenhower' };
export function viewTitle(v) {
  if (v.kind === 'lista') return (S.data?.taskLists || []).find(l => l.id === v.val)?.title || 'Lista';
  if (v.kind === 'personer') return 'Personer';
  if (v.kind === 'status') return v.val === 'ingen' ? 'Utan status' : statuses().find(s => s.id === v.val)?.name || 'Status';
  if (v.kind === 'tagg') return projects().find(x => x.tag === '#' + String(v.val).toUpperCase())?.cfg?.name || '#' + v.val;
  if (v.kind === 'tagg') return '#' + v.val;
  if (v.kind === 'kontext') return allContexts().find(c => c.toLowerCase() === String(v.val).toLowerCase()) || v.val;
  if (v.kind === 'person') return personByKey(v.val)?.name || viewTasks(v).map(personOf).find(Boolean)?.name || v.val;
  if (MAC_T[v.kind]) return v.kind === 'ruta' ? QUAD[+v.val] : MAC_T[v.kind];
  if (v.kind === 'smart') return (cfg().smart || []).find(x => x.id === v.val)?.name || 'Smart lista';
  return (BUILTIN.find(b => b[0] === v.kind) || [, 'Uppgifter'])[1];
}

// ---------- tillstånd i vyn ----------
let SEL = null, CUR = null, ORDER = [];
// Markera flera (⌘-klick, ⇧-klick eller Välj): åtgärdsrad längst ned, och dra alla på en gång.
const MS = new Set(); let SELMODE = false; window.KC_MSEL = MS;
const showDone = () => pref('t2_done', false);

// ---------- rendering ----------
let POPOPEN = false;
export function render(el, args) {
  if (isDeskU()) return renderMac(el, args);
  const home = false;   // ingen separat startsida: på Mac ligger smarta listor som rutor överst, på iPhone som segmentknapp (dec 2026)
  const v = parseView(args[0]);
  CUR = v; if (!home) setPref('t2_last', v.raw);
  const layout = v.kind === 'klart' || v.kind === 'personer' || v.kind === 'granska' ? 'lista' : viewLayout(v);
  const q = pref('t2_q', '');
  let items = viewTasks(v);
  const cf = v.kind === 'kontext' || v.kind === 'klart' ? '' : pref('t2_ctx', '');
  if (cf) items = items.filter(t => ctxOf(t).some(c => c.toLowerCase() === cf.toLowerCase()));
  const ctxs = allContexts();
  const ctxBar = ctxs.length && v.kind !== 'kontext' && v.kind !== 'klart' ? `<div class="ctxbar"><button class="cx ${!cf ? 'on' : ''}" data-cf="">Alla</button>${ctxs.map(c => `<button class="cx ${cf.toLowerCase() === c.toLowerCase() ? 'on' : ''}" data-cf="${esc(c)}" style="--tc:${tagColor(':' + c.toLowerCase())}"><i></i>${esc(c)}</button>`).join('')}</div>` : '';
  if (q) { const s = q.toLowerCase(); items = items.filter(t => (t.title + ' ' + (t.notes || '') + ' ' + t.list).toLowerCase().includes(s)); }
  const color = v.kind === 'lista' ? listColor((S.data?.taskLists || []).find(l => l.id === v.val)) : (TILES.find(x => x[0] === v.kind) || [])[3] || 'var(--ink)';
  const n = v.kind === 'granska' ? reviewDue().length : items.length;
  const canAdd = v.kind !== 'klart' && v.kind !== 'personer' && v.kind !== 'granska' && layout === 'lista';
  const menu = `<details class="tpopts" ${POPOPEN ? 'open' : ''}><summary class="btn icon" title="Visa och sortera">⋯</summary><div class="tpop">
      <label class="tpop-r">Sök<input class="tsearch" data-t2q value="${esc(q)}" placeholder="Sök i listan"></label>
      ${v.kind !== 'klart' ? `<div class="tpop-r">Visa ${seg('t2_view', [['lista', 'Lista'], ['tavla', 'Kanban']], layout)}</div>` : ''}
      ${layout === 'tavla' && v.kind !== 'lista' && v.kind !== 'projekt' && v.kind !== 'status' ? `<label class="tpop-r">Kolumner <select data-t2cols><option value="status" ${boardCols(v) === 'status' ? 'selected' : ''}>Status</option><option value="lista" ${boardCols(v) === 'lista' ? 'selected' : ''}>Lista</option></select></label>` : ''}
      ${layout === 'lista' && v.kind !== 'lista' && v.kind !== 'klart' ? `<label class="tpop-r">Gruppera <select data-t2group>${[['datum', 'Datum'], ['status', 'Status'], ['lista', 'Lista'], ['projekt', 'Projekt'], ['person', 'Person'], ['ingen', 'Ingen']].map(([k, l]) => `<option value="${k}" ${k === pref('t2_group', defGroup(v)) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
      ${layout === 'lista' && v.kind !== 'klart' ? `<label class="tpop-r">Sortera <select data-t2sort>${[['datum', 'Datum'], ['prio', 'Prioritet'], ['titel', 'Titel'], ['andrad', 'Ändrad'], ['lista', 'Lista']].map(([k, l]) => `<option value="${k}" ${k === pref('t2_sort', 'datum') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
      <button class="tpop-b" data-tdone>${showDone() ? 'Dölj klara' : 'Visa klara'}</button>
      <button class="tpop-b" data-tcompact>${pref('t2_compact', false) ? 'Luftiga rader' : 'Kompakta rader'}</button>
      ${v.kind === 'lista' ? `<button class="tpop-b" data-addsec>Ny sektion</button>` : ''}
      ${v.kind === 'smart' ? `<button class="tpop-b" data-editsmart="${esc(v.val)}">Redigera smart lista</button>` : ''}
      <button class="tpop-b" data-tquick>Klistra in flera …</button>
      ${isDeskU() ? '' : '<button class="tpop-b" data-tpedit>Redigera rutorna</button>'}
    </div></details>`;
  const body = !S.data ? empty('Ingen data än.') : v.kind === 'personer' ? peopleBody() : v.kind === 'granska' ? reviewBody() : layout === 'tavla' ? board(v, items) : listBody(v, items);
  const addRow = canAdd ? `<form class="tpadd" data-tpadd><span class="tpadd-c" style="--tc:${color}"></span><input placeholder="${v.kind === 'lista' ? 'Ny påminnelse' : 'Ny påminnelse' + (v.kind === 'idag' ? ' för idag' : '')}" autocomplete="off" aria-label="Ny påminnelse"></form><div class="tpadd-prev" data-tpaddprev></div>` : '';
  el.innerHTML = `<div class="tp ${home ? 'home' : ''} ${pref('t2_compact', false) ? 'compact' : ''} ${pref('t2_fold', false) && !home ? 'folded' : ''}">
    <aside class="tpside">${home ? '<h1 class="tp-hh">Uppgifter</h1>' : ''}${sideHtml(v)}</aside>
    <div class="tpmain" style="--lc:${color}">
      <a class="tpback" href="#/uppgifter">‹ Listor</a>
      <header class="tphead"><button class="tpfold" data-tpfold title="${pref('t2_fold', false) ? 'Visa listorna' : 'Fäll in listorna'}" aria-label="Fäll in eller visa listorna">${icon('rail', 17)}</button><h1>${esc(isSeg(v) && !isDeskU() ? 'Uppgifter' : v.kind === 'lista' ? cleanName(viewTitle(v)) : viewTitle(v))}</h1>${isSeg(v) && !isDeskU() || v.kind === 'personer' ? '' : `<span class="tpn">${n}</span>`}<span class="sp"></span><button class="tpselb ${SELMODE ? 'on' : ''}" data-tpselmode title="Markera flera (eller ⌘-klicka, ⇧-klicka)">${SELMODE ? 'Klar' : 'Välj'}</button><button class="tpm-lists" data-tpsheet>${icon('panel', 14)}Listor</button>${menu}</header>
      ${tileNav(v, true) + mobRows(v)}
      ${ctxBar}<div class="tpbody ${SELMODE ? 'selmode' : ''}">${body}${addRow}</div>
    </div></div>${msBar(v)}
    <dialog class="tpsheet" id="tpSheet"><div class="tpsheet-in"><header><b>Listor och filter</b><button class="qb icon" data-tpsheetclose aria-label="Stäng">${icon('x', 15)}</button></header>${sideHtml(v, true)}</div></dialog>`;
  bind(el, v);
  const sh = el.querySelector('#tpSheet');
  el.querySelectorAll('[data-tpsheet]').forEach(b => b.onclick = () => sh.showModal());
  sh.querySelector('[data-tpsheetclose]').onclick = () => sh.close();
  sh.addEventListener('click', e => { if (e.target === sh || e.target.closest('a[href]')) sh.close(); });
}

/** Allt det man gjorde i vyn nyss (rullning) står kvar när den ritas om. */
let RULL = { vy: '', y: {} };
function renderMac(el, args) {
  const v = parseView(args[0]); CUR = v; setPref('t2_last', v.raw);
  const egen = MAC.egen(v), layout = egen || ['klart', 'personer', 'granska'].includes(v.kind) ? 'lista' : viewLayout(v), q = pref('t2_q', ''), cf = v.kind === 'kontext' || v.kind === 'klart' || egen ? '' : pref('t2_ctx', '');
  const s = q.trim().toLowerCase(); let items = viewTasks(v);
  if (cf) items = items.filter(t => ctxOf(t).some(c => c.toLowerCase() === cf.toLowerCase()));
  if (s) items = items.filter(t => (t.title + ' ' + (t.notes || '') + ' ' + t.list).toLowerCase().includes(s));
  const vald = (o, c) => o.map(([k, l]) => `<option value="${esc(k)}" ${k === c ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const inb = inboxList(), kort = v.kind === 'sortera' || inb && v.raw === 'lista:' + inb.id, n = v.kind === 'granska' ? reviewDue().length : items.length;
  const menu = `<details class="tpopts" ${POPOPEN ? 'open' : ''}><summary title="Visa och sortera" aria-label="Visa och sortera">⋯</summary><div class="tpop">
      <label class="tpop-r">Sök<input class="tsearch" data-t2q value="${esc(q)}" placeholder="Sök i listan"></label>
      ${egen || ['klart', 'personer', 'granska'].includes(v.kind) ? '' : `<div class="tpop-r">Visa ${seg('t2_view', [['lista', 'Lista'], ['tavla', 'Kanban']], layout)}</div>`}
      ${layout === 'tavla' && v.kind !== 'lista' && v.kind !== 'projekt' && v.kind !== 'status' ? `<label class="tpop-r">Kolumner <select data-t2cols>${vald([['status', 'Status'], ['lista', 'Lista']], boardCols(v))}</select></label>` : ''}
      ${!egen && layout === 'lista' && !['lista', 'klart', 'personer', 'granska'].includes(v.kind) ? `<label class="tpop-r">Gruppera <select data-t2group>${vald([['datum', 'Datum'], ['status', 'Status'], ['lista', 'Lista'], ['projekt', 'Projekt'], ['person', 'Person'], ['ingen', 'Ingen']], pref('t2_group', defGroup(v)))}</select></label>` : ''}
      ${!egen && layout === 'lista' && !['klart', 'personer', 'granska'].includes(v.kind) ? `<label class="tpop-r">Sortera <select data-t2sort>${vald([['datum', 'Datum'], ['prio', 'Prioritet'], ['titel', 'Titel'], ['andrad', 'Ändrad'], ['lista', 'Lista']], pref('t2_sort', 'datum'))}</select></label>` : ''}
      ${!egen && !['kontext', 'klart', 'granska', 'personer'].includes(v.kind) && allContexts().length ? `<label class="tpop-r">Kontext <select data-t2ctx>${vald([['', 'Alla'], ...allContexts().map(c => [c, c])], cf)}</select></label>` : ''}
      ${egen || ['klart', 'granska', 'personer'].includes(v.kind) ? '' : `<button class="tpop-b" data-tdone>${showDone() ? 'Dölj klara' : 'Visa klara'}</button>`}
      <button class="tpop-b" data-tcompact>${pref('t2_compact', false) ? 'Luftiga rader' : 'Kompakta rader'}</button>
      ${v.kind === 'lista' ? '<button class="tpop-b" data-addsec>Ny sektion</button>' : ''}
      ${v.kind === 'smart' ? `<button class="tpop-b" data-editsmart="${esc(v.val)}">Ändra den smarta listan</button>` : ''}
      <button class="tpop-b" data-tquick>Klistra in flera …</button><button class="tpop-b" data-tptiles>Anpassa listorna …</button></div></details>`;
  const stil = (t, o = {}) => { ORDER.push(t.id); return row(t, o); };
  ORDER = [];
  const body = !S.data ? empty('Ingen data än.') : egen ? MAC.egenLista(v, s, stil) : v.kind === 'personer' ? peopleBody() : v.kind === 'granska' ? reviewBody() : layout === 'tavla' ? board(v, items) : listBody(v, items);
  const add = layout === 'lista' && !['klart', 'personer', 'granska', 'eisenhower', 'ruta'].includes(v.kind) ? `<form class="mk-ny" data-tpadd>${icon('plus', 16)}<input placeholder="Ny uppgift${v.kind === 'idag' ? ' för i dag' : ''}" autocomplete="off" aria-label="Ny uppgift"></form><div class="tpadd-prev" data-tpaddprev></div>` : '';
  const t = OPEN && findOpen(OPEN), bred = layout === 'tavla' || v.kind === 'eisenhower' || v.kind === 'granska'; if (OPEN && !t) OPEN = null;
  const namn = v.kind === 'idag' ? 'I dag' : v.kind === 'alla' ? 'Alla uppgifter' : v.kind === 'forsenade' ? 'Försenade' : v.kind === 'lista' ? cleanName(viewTitle(v)) : viewTitle(v);
  const sub = v.kind === 'idag' || v.kind === 'eisenhower' || v.kind === 'personer' || !n ? '' : v.kind === 'granska' ? `${n} att gå igenom` : v.kind === 'ruta' ? QUAD[+v.val] : `${n} ${n === 1 ? 'uppgift' : 'uppgifter'}`;
  const ryms = v.kind === 'sortera' ? n : n && kort;
  const gamla = Object.fromEntries([...el.querySelectorAll('[data-rulla]')].map(x => [x.dataset.rulla, x.scrollTop])), samma = RULL.vy === v.raw;
  el.innerHTML = `<div class="mk"><div class="mk-i ${t ? 'oppen' : ''} ${bred ? 'bred' : ''} ${pref('t2_compact', false) ? 'compact' : ''}">${S.data ? MAC.nav(v) : ''}
    <section class="mk-mid" data-rulla="mid"><header class="mk-h"><h1>${esc(namn)}</h1>${sub ? `<span>${sub}</span>` : ''}${cf ? `<button type="button" class="mk-b liten" data-cf="">${esc(cf)} ×</button>` : ''}${s ? `<button type="button" class="mk-b liten" data-t2rensa>”${esc(q)}” ×</button>` : ''}<i></i>${ryms ? '<button type="button" class="mk-b liten" data-mkkort data-tptriage>Ta en i taget</button>' : ''}${v.kind === 'granska' || v.kind === 'personer' || v.kind === 'klart' ? '' : `<button type="button" class="mk-b liten tpselb ${SELMODE ? 'on' : ''}" data-tpselmode title="Markera flera (eller ⌘-klicka, ⇧-klicka)">${SELMODE ? 'Klar' : 'Välj'}</button>`}${menu}</header>
      ${v.kind === 'idag' ? MAC.stapel() : ''}<div class="mk-body ${SELMODE ? 'selmode' : ''}">${body}${add}</div></section>
    ${t ? MAC.uppgiftpanel(t) : S.data && !bred ? MAC.dagpanel() : ''}</div></div>${msBar(v)}`;
  el.querySelectorAll('[data-rulla]').forEach(x => { if (x.dataset.rulla === 'nav' || samma && (x.dataset.rulla !== 'upp' || RULL.upp === OPEN)) x.scrollTop = gamla[x.dataset.rulla] || 0; });
  RULL = { vy: v.raw, upp: OPEN };
  bind(el, v);
  MAC.bind(el, v, { oppen: { klar: id => { OPEN = null; const x = findOpen(id); return x && recurOf(x) ? completeRecurring(id) : toggleDone(id); } } });
  el.querySelector('[data-t2ctx]')?.addEventListener('change', e => { setPref('t2_ctx', e.target.value); emit('render'); });
  el.querySelector('[data-t2rensa]')?.addEventListener('click', () => { setPref('t2_q', ''); emit('render'); });
}
/** Öppnar en uppgift i spalten till höger (från ⌘K, kalendern och andra vyer när Uppgifter är framme). */
export function visa(id) { if (!isDeskU() || S.route.view !== 'uppgifter' || !findOpen(id)) return false; OPEN = SEL = id; emit('render'); return true; }

/* ---------- vilka smarta listor finns, och vilka är stora rutor (redigeras via Anpassa) ---------- */
const TILE_DEF = {
  idag: ['Idag', 'sun', '#2F6BFF'], planerade: ['Planerade', 'calendar', '#FF2D78'], vecka: ['Vecka', 'week', '#5856D6'], alla: ['Alla', 'all', '#5E5E63'],
  fokus: ['Fokus idag', 'target', '#FF5B45'], svara: ['Svara', 'chat', '#2457D6'], flaggade: ['Flaggade', 'flag', '#FF9F0A'], vantar: ['Väntar på', 'clock', '#B14BF4'], forsenade: ['Försenade', 'flame', '#FF5B45'],
  utandatum: ['Utan datum', 'minus', '#8A8A92'], projekt: ['Projekt', 'folder', '#00A3C4'], klart: ['Avklarade', 'done', '#00B386'],
  senare: ['Visas senare', 'clock', '#8A8A92'], granska: ['Granska', 'done', '#5856D6'],
};
/* Två rader rutor på Mac (Mathias dec 2026): Inkorg först (med svepkort), smarta listor, dagens Fokus, Svara och statusarna Pågående, Delegerat, Väntar på och Någon gång. */
const DEF_TILES = ['idag', 'planerade', 'alla', 'projekt', 'forsenade', 'fokus', 'svara', 'status:pagar', 'status:delegerad', 'status:vantar', 'status:framtid', 'klart'];
const ST_IC = { planera: 'edit', nasta: 'right', pagar: 'refresh', delegerad: 'out', vantar: 'clock', framtid: 'horizon' };
const ST_TILES = ['fokus', 'svara', 'status:delegerad', 'status:vantar', 'status:framtid'];
const tileKeys = () => { const c = cfg(); let t = (c.tiles || DEF_TILES).map(k => k === 'status:fokus' ? 'fokus' : k === 'status:svara' ? 'svara' : k);
  if (c.tiles && !c.tv2) { t = t.map(k => k === 'vantar' ? 'status:vantar' : k); const kl = t.includes('klart'); t = [...t.filter(k => k !== 'klart'), ...ST_TILES.filter(k => !t.includes(k) && !(c.hide || []).includes(k)), ...(kl ? ['klart'] : [])]; }
  return [...new Set(t)].filter(validKey); };
/** Listor i Google som är fästa: de står direkt i spalten på Mac. */
export const fastaListor = () => lists().filter(l => tileKeys().includes('lista:' + l.id));
const validKey = k => TILE_DEF[k] || (cfg().smart || []).some(s => 'smart:' + s.id === k) || k.startsWith('status:') && statuses().some(s => 'status:' + s.id === k) || k.startsWith('lista:') && (S.data?.taskLists || []).some(l => 'lista:' + l.id === k) || k.startsWith('tagg:');
export const hiddenKeys = () => cfg().hide || ['vecka', 'utandatum', 'flaggade'];
const tileInfo = k => { if (TILE_DEF[k]) return TILE_DEF[k];
  if (k.startsWith('status:')) { const s = statuses().find(x => 'status:' + x.id === k); return [s?.name || 'Status', ST_IC[s?.id] || 'target', s?.col || '#8A8A92']; }
  if (k.startsWith('lista:')) { const l = (S.data?.taskLists || []).find(x => 'lista:' + x.id === k); return [l ? cleanName(l.title) : 'Lista', 'all', l ? listColor(l) : '#8A8A92']; }
  if (k.startsWith('tagg:')) { const g = '#' + k.slice(5).toUpperCase(); return [projects().find(x => x.tag === g)?.cfg?.name || g.slice(1), 'folder', tagColor(g)]; } const s = (cfg().smart || []).find(x => 'smart:' + x.id === k); return [s?.name || 'Smart lista', 'target', s?.color || '#5E5E63']; };
const viewLayout = v => pref('t2_view:' + v.raw, v.raw === 'alla' || v.raw === 'projekt' ? 'tavla' : 'lista');
/** Listor för att titta, lyssna, läsa och köpa nås via Konsumera; i Uppgifter tonas de ned. */
export const isConsume = l => /^(titta|lyssna|läsa|lasa|läs|köpa|kopa|se|filmer|böcker|poddar|serier)\b/i.test(cleanName(l.title || ''));
const inboxList = () => (S.data?.taskLists || []).find(l => /INBOX/i.test(l.title));

/** Inkorgen överst i Uppgifter, med svepkort för att ge varje sak en plats. */
function inboxBar(v) {
  const inb = inboxList(); if (!inb) return '';
  const inN = allOpen().filter(t => t.listId === inb.id).length;
  return `<div class="tpdin ${inN ? '' : 'empty'}"><a href="#/uppgifter/${encodeURIComponent('lista:' + inb.id)}" class="${v.raw === 'lista:' + inb.id ? 'on' : ''}">${icon('inbox', 16)}<b>Inkorg</b><span>${inN ? `${inN} att ge en plats` : 'Tom'}</span></a>${inN ? `<button class="tpdin-go" data-tptriage>${icon('right', 13)}Svepkort</button>` : ''}</div>`;
}
/** Rutorna överst i Uppgifter (Mac och iPhone): Inkorg med svepkort först, sedan smarta listor och statusar. */
function tileNav(v, mob = false) {
  const all = allOpen(), tk = tileKeys();
  const cnt = k => k === 'klart' ? doneList().length : k === 'granska' ? reviewDue().length : k === 'senare' || k === 'alla' ? viewTasks(parseView(k)).length : all.filter(t => inBuiltin(k, t)).length;
  const cntK = k => k.includes(':') ? viewTasks(parseView(k)).length : cnt(k);
  const inb = inboxList(), inN = inb ? all.filter(t => t.listId === inb.id).length : 0, n = tk.length + (inb ? 1 : 0);
  const inTile = inb ? `<div class="tpdt-t tpdt-in ${v.raw === 'lista:' + inb.id ? 'on' : ''} ${inN ? '' : 'empty'}" style="--rc:#00A3C4"><a class="tpdt-a" href="#/uppgifter/${encodeURIComponent('lista:' + inb.id)}" aria-label="Inkorg"></a><span class="tpdt-ic">${icon('inbox', 15)}</span><b>${inN}</b><span class="tpdt-l">Inkorg</span>${inN ? `<button class="tpdt-go" data-tptriage title="Ge varje sak en plats med svepkort">${icon('right', 11)}Svepkort</button>` : ''}</div>` : '';
  const ppl = mob && (v.raw === 'personer' || taggedPeople().length) ? `<a class="tpdt-t ${v.raw === 'personer' ? 'on' : ''}" href="#/uppgifter/personer" style="--rc:#B14BF4"><span class="tpdt-ic">${icon('people', 15)}</span><b>${taggedPeople().length}</b><span class="tpdt-l">Personer</span></a>` : '';
  if (TEDIT) {
    // Redigeringsläge direkt på rutorna: × tar bort, ← flyttar (eller dra på Mac), + lägger till. Klar sparar.
    const ed = TEDIT.tiles;
    return `<div class="tpdt-edh"><b>Redigera rutorna</b><span>Ta bort med ×, flytta med pilen eller dra, lägg till med +.</span><button class="btn" data-tpmore>Fler inställningar …</button><button class="btn" data-tpcancel>Avbryt</button><button class="btn solid" data-tpedit>Klar</button></div>
      <nav class="tpdt tpdt-ed ${mob ? 'tpdt-mob' : ''}" aria-label="Redigera rutorna" style="--n:${ed.length + 1};--cols:${Math.min(7, Math.ceil((ed.length + 1) / 2))}">${ed.map((k, i) => { const [l, ic, c] = tileInfo(k); return `<div class="tpdt-t" draggable="true" data-tk="${esc(k)}" style="--rc:${c}"><span class="tpdt-ic">${icon(ic, 15)}</span><span class="tpdt-l">${esc(l)}</span><button class="tpdt-x" data-tpdel="${esc(k)}" aria-label="Ta bort ${esc(l)} från rutorna">×</button>${i ? `<button class="tpdt-mv" data-tpleft="${esc(k)}" aria-label="Flytta ${esc(l)} tidigare">${icon('left', 11)}</button>` : ''}</div>`; }).join('')}<button class="tpdt-t tpdt-add" data-tpaddtile><span class="tpdt-ic">+</span><span class="tpdt-l">Lägg till</span></button></nav>`;
  }
  // iPhone: rutor som visar noll göms (Idag och den valda är alltid kvar). Alla syns när man redigerar rutorna (⋯-menyn).
  const shown = mob ? tk.filter(k => k === 'idag' || v.raw === k || cntK(k)) : tk;
  return `<nav class="tpdt ${mob ? 'tpdt-mob' : ''}" aria-label="Smarta listor" style="--n:${n + 1};--cols:${Math.min(7, Math.ceil((n + 1) / 2))}">${mob && !inN && v.raw !== 'lista:' + inb?.id ? '' : inTile}${shown.map(k => { const [l, ic, c] = tileInfo(k); return `<a class="tpdt-t ${v.raw === k ? 'on' : ''}" href="#/uppgifter/${encodeURIComponent(k)}" style="--rc:${c}"><span class="tpdt-ic">${icon(ic, 15)}</span><b>${cntK(k)}</b><span class="tpdt-l">${esc(l)}</span></a>`; }).join('')}${ppl}${mob ? '' : `<button class="tpdt-t tpdt-edb" data-tpedit title="Välj vilka rutor som ska synas här" aria-label="Redigera rutorna">${icon('gear', 15)}<span>Redigera</span></button>`}</nav>`;
}
/* Redigeringsläget för rutorna: en kopia av ordningen som sparas när man trycker Klar. */
let TEDIT = null;
/** Allt som kan bli en ruta, grupperat, utom det som redan är en ruta. */
function tileCandidates(have) {
  const c = cfg(), out = [];
  out.push(['Smarta listor', [...Object.keys(TILE_DEF), ...(c.smart || []).map(x => 'smart:' + x.id)]]);
  out.push(['Statusar', statuses().map(s => 'status:' + s.id)]);
  out.push(['Listor', lists().filter(l => !isConsume(l) && !l.waiting && !/INBOX/i.test(l.title)).map(l => 'lista:' + l.id)]);
  out.push(['Projekt', projList().slice(0, 16).map(p => 'tagg:' + p.tag.slice(1).toLowerCase())]);
  return out.map(([h, ks]) => [h, ks.filter(k => !have.includes(k))]).filter(([, ks]) => ks.length);
}
function bindTileEdit(el) {
  const redraw = () => emit('render');
  el.querySelectorAll('[data-tpedit]').forEach(b => b.onclick = e => {
    e.preventDefault();
    POPOPEN = false;
    if (!TEDIT) { TEDIT = { tiles: tileKeys().slice() }; return redraw(); }
    const c = structuredClone(cfg()); c.tiles = TEDIT.tiles; c.tv2 = true; c.hide = (c.hide || hiddenKeys()).filter(k => !TEDIT.tiles.includes(k));
    TEDIT = null; saveCfg(c); toast('Rutorna sparade');
  });
  el.querySelectorAll('[data-tpcancel]').forEach(b => b.onclick = e => { e.preventDefault(); TEDIT = null; redraw(); });
  el.querySelectorAll('[data-tpmore]').forEach(b => b.onclick = e => { e.preventDefault(); TEDIT = null; redraw(); editTiles(); });
  if (!TEDIT) return;
  el.querySelectorAll('[data-tpdel]').forEach(b => b.onclick = e => { e.preventDefault(); TEDIT.tiles = TEDIT.tiles.filter(k => k !== b.dataset.tpdel); redraw(); });
  el.querySelectorAll('[data-tpleft]').forEach(b => b.onclick = e => { e.preventDefault(); const t = TEDIT.tiles, i = t.indexOf(b.dataset.tpleft); if (i > 0) { [t[i - 1], t[i]] = [t[i], t[i - 1]]; redraw(); } });
  el.querySelectorAll('.tpdt-ed [data-tk]').forEach(t => {
    t.addEventListener('dragstart', e => { e.dataTransfer.setData('text/kc-tile', t.dataset.tk); e.dataTransfer.effectAllowed = 'move'; t.classList.add('dragging'); });
    t.addEventListener('dragend', () => t.classList.remove('dragging'));
    t.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/kc-tile')) { e.preventDefault(); t.classList.add('dropzone'); } });
    t.addEventListener('dragleave', () => t.classList.remove('dropzone'));
    t.addEventListener('drop', e => { e.preventDefault(); const k = e.dataTransfer.getData('text/kc-tile'); if (!k || k === t.dataset.tk) return; const a = TEDIT.tiles.filter(x => x !== k); a.splice(a.indexOf(t.dataset.tk), 0, k); TEDIT.tiles = a; redraw(); });
  });
  el.querySelectorAll('[data-tpaddtile]').forEach(b => b.onclick = e => {
    e.preventDefault();
    document.querySelector('.tpadd-pop')?.remove();
    const pop = document.createElement('div'); pop.className = 'tpadd-pop'; pop.setAttribute('role', 'menu');
    const groups = tileCandidates(TEDIT.tiles);
    pop.innerHTML = groups.map(([h, ks]) => `<div class="tpadd-h">${h}</div><div class="tpadd-g">${ks.map(k => { const [l, ic, c] = tileInfo(k); return `<button data-tpk="${esc(k)}" style="--rc:${c}"><span class="tpdt-ic">${icon(ic, 13)}</span>${esc(l)}</button>`; }).join('')}</div>`).join('') || '<p class="tpadd-h">Allt är redan rutor.</p>';
    document.body.appendChild(pop);
    const r = b.getBoundingClientRect(), w = Math.min(340, innerWidth - 16);
    pop.style.width = w + 'px'; pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
    const top = r.bottom + 6; pop.style.top = (top + 360 > innerHeight ? Math.max(8, r.top - 366) : top) + 'px';
    pop.onclick = ev => { const x = ev.target.closest('[data-tpk]'); if (!x) return; TEDIT.tiles.push(x.dataset.tpk); pop.remove(); redraw(); };
    setTimeout(() => document.addEventListener('pointerdown', function off(ev) { if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener('pointerdown', off); } }), 0);
  });
}
/* ---------- ! Status, # Projekt, @ Personer: tre rader under rutorna (dec 2026) ---------- */
const projOf = t => (t.tags || []).find(g => !isDateTag(g) && g !== '#PRIVAT') || '';
export function projList() {
  const n = {}; allOpenAll().forEach(t => (t.tags || []).forEach(g => { if (!isDateTag(g) && g !== '#PRIVAT') n[g] = (n[g] || 0) + 1; }));
  const ps = projects().map(p => ({ tag: p.tag, name: p.cfg?.name || p.tag.slice(1), n: n[p.tag] || 0, arch: isArchived(p.tag) }));
  Object.keys(n).forEach(g => { if (!ps.some(p => p.tag === g)) ps.push({ tag: g, name: g.slice(1), n: n[g], arch: false }); });
  const hid = cfg().hideProj || [], cur = '#' + String(CUR?.val || '').toUpperCase();
  return ps.filter(p => p.tag === cur || !p.arch && !hid.includes(p.tag) && p.n).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'sv'));
}
/* Väntar på är både en status och en lista i Google Tasks. Status styr: KC flyttar uppgiften till eller från listan i bakgrunden. */
const waitList = src => (S.data?.taskLists || []).find(l => l.waiting && l._src === src);
const homeList = src => { const ls = (S.data?.taskLists || []).filter(l => l._src === src && !l.waiting && !isConsume(l)); return ls.find(l => !/INBOX/i.test(l.title)) || ls[0]; };
/** Samma regler som på telefonen: Väntar på och Delegerat flyttar till rätt lista och får en dag för uppföljning. */
const applyStatus = (t, s) => satt(t, s?.id || '');
function setStatus(t, id) {
  const cur = statusOf(t), s = statuses().find(x => x.id === id);
  const off = cur?.id === id;
  if (!off && id === 'delegerad' && !personOf(t)) return import('../plan.js').then(m => m.delegateDialog(t));
  if (!off && id === 'pagar') return import('../mob/ny.js').then(async m => { if (await m.platsForFler(t)) { applyStatus(findOpen(t.id) || t, s); toast(`Status: ${s.name}`); } });
  applyStatus(t, off ? null : s);
  toast(off ? 'Status borttagen' : `Status: ${s?.name}`);
}
function setProject(t, g) {
  const old = projOf(t);
  let title = String(t.title || '');
  if (old) title = title.replace(new RegExp('\\s*' + old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![0-9A-Za-zÅÄÖåäö_-])', 'i'), '');
  title = (title.trim() + (g ? ' ' + g : '')).trim();
  const tags = [...(t.tags || []).filter(x => x !== old), ...(g ? [g] : [])];
  patch(t, { title }); t.tags = tags;
}
/** Projekt och taggar: massredigera. Markera flera och arkivera, återställ, dölj eller radera taggen från uppgifterna. */
export function projClean(pre = []) {
  document.querySelector('#tpProjDlg')?.remove();
  const d = document.createElement('dialog'); d.id = 'tpProjDlg'; d.className = 'sheet tptiles-dlg tpproj-dlg'; document.body.appendChild(d);
  let sel = new Set(pre), q = '', show = 'alla';
  const rowsOf = () => {
    const n = {}, tot = {}; allOpenAll().forEach(t => (t.tags || []).forEach(g => { n[g] = (n[g] || 0) + 1; })); (S.data?.tasks || []).forEach(t => (t.tags || []).forEach(g => { tot[g] = (tot[g] || 0) + 1; }));
    const hid = cfg().hideProj || [];
    return projects().filter(p => p.tag && !isDateTag(p.tag)).map(p => ({ tag: p.tag, name: p.cfg?.name || p.tag.slice(1), n: n[p.tag] || 0, tot: tot[p.tag] || 0, ev: p.events.length, arch: isArchived(p.tag), hid: hid.includes(p.tag), reg: !!p.cfg }))
      .filter(p => (!q || (p.name + ' ' + p.tag).toLowerCase().includes(q)) && (show === 'alla' || show === 'aktiva' && !p.arch && !p.hid || show === 'dolda' && (p.arch || p.hid) || show === 'tomma' && !p.n))
      .sort((x, y) => y.n - x.n || x.name.localeCompare(y.name, 'sv'));
  };
  const draw = () => {
    const rs = rowsOf(), all = rs.length && rs.every(r => sel.has(r.tag));
    d.innerHTML = `<form method="dialog"><h2>Projekt och taggar</h2>
      <div class="tpp-bar"><input type="search" data-pq placeholder="Sök projekt eller tagg" value="${esc(q)}"><span class="tpp-seg">${[['alla', 'Alla'], ['aktiva', 'Aktiva'], ['tomma', 'Utan öppna'], ['dolda', 'Dolda/arkiverade']].map(([k, l]) => `<button type="button" data-pshow="${k}" class="${show === k ? 'on' : ''}">${l}</button>`).join('')}</span></div>
      <div class="tpp-acts ${sel.size ? 'on' : ''}"><b>${sel.size ? sel.size + ' markerade' : 'Markera projekt för att ändra flera samtidigt'}</b><span class="sp"></span>
        <button type="button" data-pa="arch" ${sel.size ? '' : 'disabled'}>Arkivera</button><button type="button" data-pa="unarch" ${sel.size ? '' : 'disabled'}>Återställ</button><button type="button" data-pa="hide" ${sel.size ? '' : 'disabled'}>Dölj i valen</button><button type="button" data-pa="show" ${sel.size ? '' : 'disabled'}>Visa i valen</button><button type="button" class="danger" data-pa="del" ${sel.size ? '' : 'disabled'}>Radera tagg</button></div>
      <div class="tpt-list tpp-list"><label class="tpt-r tpp-h"><input type="checkbox" data-pall ${all ? 'checked' : ''}><span class="tpt-l">${rs.length} projekt</span><span class="tpt-kind">Öppna</span><span class="tpt-kind">Status</span></label>
        ${rs.map(p => `<label class="tpt-r ${p.arch || p.hid ? 'off' : ''}"><input type="checkbox" data-psel="${esc(p.tag)}" ${sel.has(p.tag) ? 'checked' : ''}><span class="tpt-l"><i class="tpdc-d sq" style="--tc:${tagColor(p.tag)};display:inline-block;width:9px;height:9px;margin-right:7px"></i>${esc(p.name)}${p.name.toUpperCase() !== p.tag.slice(1) ? ` <small>${esc(p.tag)}</small>` : ''}</span><span class="tpt-kind">${p.n || '–'}</span><span class="tpt-kind">${p.arch ? 'Arkiverat' : p.hid ? 'Dolt' : ''}</span></label>`).join('') || '<p class="tpt-hint">Inga projekt matchar.</p>'}</div>
      <p class="tpt-hint">Arkivera flyttar projektet till arkivet och tar bort det ur valen. Dölj tar bara bort det från valen i Uppgifter. Radera tagg tar bort #taggen från uppgifternas titlar, men uppgifterna finns kvar.</p>
      <div class="row"><span class="sp"></span><button class="btn solid">Klar</button></div></form>`;
    const qi = d.querySelector('[data-pq]'); if (qi && d._focusQ) { qi.focus(); qi.setSelectionRange(q.length, q.length); }
  };
  d.addEventListener('input', e => { if (e.target.matches('[data-pq]')) { q = e.target.value.toLowerCase(); d._focusQ = true; draw(); } });
  d.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.psel) { t.checked ? sel.add(t.dataset.psel) : sel.delete(t.dataset.psel); d._focusQ = false; draw(); }
    if (t.hasAttribute('data-pall')) { const rs = rowsOf(); rs.forEach(r => t.checked ? sel.add(r.tag) : sel.delete(r.tag)); d._focusQ = false; draw(); }
  });
  d.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.pshow) { e.preventDefault(); show = b.dataset.pshow; return draw(); }
    const act = b.dataset.pa; if (!act) return;
    e.preventDefault();
    const tags = [...sel];
    if (act === 'arch' || act === 'unarch') { for (const g of tags) await setArchived(g, act === 'arch'); toast(`${tags.length} ${act === 'arch' ? 'arkiverade' : 'återställda'}`); }
    else if (act === 'hide' || act === 'show') { const c = structuredClone(cfg()); const h = new Set(c.hideProj || []); tags.forEach(g => act === 'hide' ? h.add(g) : h.delete(g)); c.hideProj = [...h]; saveCfg(c); toast(`${tags.length} ${act === 'hide' ? 'dolda i valen' : 'visas i valen'}`); }
    else if (act === 'del') {
      const hit = (S.data?.tasks || []).filter(t => (t.tags || []).some(g => tags.includes(g)));
      if (!confirm(`Ta bort ${tags.join(', ')} från ${hit.length} uppgifter? Uppgifterna finns kvar, bara taggen försvinner.`)) return;
      let ok = 0; toast(`Tar bort taggen från ${hit.length} uppgifter …`);
      for (const t of hit) {
        const title = String(t.title).split(/\s+/).filter(w => !tags.includes(w.toUpperCase())).join(' ');
        try { await api('updateTask', { listId: t.listId, taskId: t.id, title }, true, t._src); t.title = title; t.tags = (t.tags || []).filter(g => !tags.includes(g)); ok++; } catch {}
      }
      const c = structuredClone(cfg()); c.hideProj = [...new Set([...(c.hideProj || []), ...tags])]; saveCfg(c);
      toast(`Taggen borttagen från ${ok} av ${hit.length} uppgifter`); refresh();
    }
    sel.clear(); d._focusQ = false; draw(); emit('render');
  });
  draw(); d.showModal();
}
export const rowOpen = k => pref('t2_row:' + k, false);
/** Rad = etikett till vänster, val till höger; långa rader fälls ihop till de viktigaste med "+N" för resten. */
function fRow(key, sym, label, items, cap, extra = '') {
  if (!items.length && !extra) return '';
  const open = rowOpen(key), more = items.length - cap;
  const head = items.slice(0, cap).join(''), tail = more > 0 ? `<span class="tpr-more ${open ? 'open' : ''}"><span>${items.slice(cap).join('')}</span></span><button class="tpr-tog" data-trow="${key}" aria-expanded="${open}">${open ? 'Färre' : '+' + more}</button>` : '';
  return `<div class="tpr" data-row="${key}"><span class="tpr-h"><i>${sym}</i>${label}</span><div class="tpr-c">${head}${tail}${extra}</div></div>`;
}
const pinBtn = k => `<span class="tpin ${tileKeys().includes(k) ? 'on' : ''}" data-tpin="${esc(k)}" title="${tileKeys().includes(k) ? 'Lossa från översta raden' : 'Fäst i översta raden'}" role="button" aria-label="Fäst">${icon('pin', 11)}</span>`;
function filterRows(v, o = {}) {
  const chip = (raw, label, lead, n, extra = '', cls = '') => `<a class="tpdc ${cls} ${v.raw === raw ? 'on' : ''}" href="#/uppgifter/${encodeURIComponent(raw)}" ${extra}>${lead}<span>${esc(label)}</span>${n ? `<b>${n}</b>` : ''}${pinBtn(raw)}</a>`;
  const open = allOpenAll(), cntS = {}; let none = 0;
  open.forEach(t => { const s = statusOf(t); if (s) cntS[s.id] = (cntS[s.id] || 0) + 1; else if (!S.done[t.id]) none++; });
  const st = statuses().map(s => chip('status:' + s.id, s.name, `<i class="tpdc-d" style="--tc:${s.col}"></i>`, cntS[s.id] || 0, `data-dropstatus="${esc(s.id)}" title="${esc(s.hint || '')}" style="--sc:${s.col}"`, 'st'));
  st.push(chip('status:ingen', 'Utan status', '<i class="tpdc-d" style="--tc:transparent;box-shadow:inset 0 0 0 1.5px var(--ink-4)"></i>', none, 'data-dropstatus=""', 'st ghost'));
  const pj = projList().map(p => chip('tagg:' + p.tag.slice(1), p.name, `<i class="tpdc-d sq" style="--tc:${tagColor(p.tag)}"></i>`, p.n, `data-dropproj="${esc(p.tag)}"`));
  const ps = taggedPeople().map(({ c, n }) => chip('person:' + c.email.toLowerCase(), firstName(c.name || c.email), avatarHtml(c, 20, false), n, `title="${esc(c.name || c.email)}"`));
  const isMob = !isDeskU();
  const fler = o.grp ? `<details class="tpr-fler" ${pref('t2_fler', false) ? 'open' : ''}><summary>${icon('right', 11)}Listor, kontexter och smarta listor</summary><div class="tpdchips">${o.grp('Smarta listor', o.sm)}${o.grp('Listor', o.ls)}${o.grp('Kontexter', o.cx)}<button class="tpdc more" data-tpsheet>Etiketter …</button><button class="tpdc more" data-tptiles>${icon('gear', 13)} Anpassa</button></div></details>` : '';
  return `<section class="tprows">
    ${fRow('status', '!', 'Status', st, 99)}
    ${fRow('proj', '#', 'Projekt', pj, isMob ? 6 : 9)}
    ${fRow('pers', '@', 'Personer', ps, isMob ? 6 : 10)}
    ${fler}</section>`;
}
/** iPhone: samma tre rader i en utfällbar panel under segmentknappen. */
function mobRows(v) {
  const on = ['status', 'tagg', 'person'].includes(v.kind), open = pref('t2_mrows', false) || on;
  const label = on ? viewTitle(v) : 'Status, projekt, personer';
  return `<details class="tpmrows" ${open ? 'open' : ''}><summary><span class="tpr-sy">! # @</span><span>${esc(label)}</span>${icon('down', 12)}</summary>${filterRows(v)}</details>`;
}
const SEG = [['idag', 'Idag'], ['planerade', 'Planerade'], ['alla', 'Alla'], ['personer', 'Personer']];
const isSeg = v => SEG.some(x => x[0] === v.raw);
/** Mac och liggande iPad: tre spalter (js/mac/uppg.js). */
export const isDeskU = () => matchMedia('(min-width: 900px)').matches && !isMob();
/** iPhone: segmentknapp som i Apples appar. Övriga listor, kontexter och etiketter finns under Listor. */
function mobBar(v) {
  const all = allOpen();
  const cnt = k => k === 'personer' ? taggedPeople().length : all.filter(t => inBuiltin(k, t)).length;
  const custom = !isSeg(v);
  return `<nav class="tpmseg ${custom ? 'off' : ''}" aria-label="Filter">${SEG.map(([k, l]) => { const n = cnt(k); return `<a class="${v.raw === k ? 'on' : ''}" href="#/uppgifter/${k}">${l}${n && k !== 'alla' && k !== 'personer' ? ` <b>${n}</b>` : ''}</a>`; }).join('')}</nav>`;
}
/** Alla som är taggade i någon öppen uppgift, flest först. */
function taggedPeople() {
  const cnt = {}; allOpen().forEach(t => { const c = contactOf(t); if (c) (cnt[personKey(c)] ||= { c, n: 0, late: 0 }).n++; });
  return Object.values(cnt).sort((x, y) => y.n - x.n || (x.c.name || '').localeCompare(y.c.name || '', 'sv'));
}
function peopleBody() {
  const ps = taggedPeople();
  if (!ps.length) return empty('Ingen uppgift har en person kopplad än. Skriv @namn i en uppgift.');
  return `<div class="tpgroup"><div class="tpsec"><span class="h">Taggade i uppgifter</span><span class="n">${ps.length}</span></div><div class="tpg">${ps.map(({ c, n }) => `<a class="tprow tppers" href="#/uppgifter/${encodeURIComponent('person:' + c.email.toLowerCase())}">${avatarHtml(c, 30, false)}<div class="main"><div class="title"><span class="tt">${esc(c.name || c.email)}</span></div><div class="tsn"><span class="sn">${n} ${n === 1 ? 'uppgift' : 'uppgifter'}</span></div></div><span class="tpchev">${icon('right', 14)}</span></a>`).join('')}</div></div>`;
}

const boardCols = v => v.kind === 'status' ? 'lista' : pref('t2_cols:' + v.raw, 'status');
const defGroup = v => ['alla', 'tagg', 'smart', 'planerade', 'person', 'flaggade'].includes(v.kind) ? 'datum' : 'ingen';

const TILES = [
  ['idag', 'Idag', 'sun', '#2F6BFF'], ['planerade', 'Planerade', 'calendar', '#FF2D78'], ['alla', 'Alla', 'all', '#5E5E63'], ['flaggade', 'Flaggade', 'flag', '#FF9F0A'],
  ['vantar', 'Väntar på', 'clock', '#B14BF4'], ['forsenade', 'Försenade', 'flame', '#FF5B45'], ['klart', 'Avklarade', 'done', '#00B386'],
];
function sideHtml(v, allPeople = false) {
  const all = allOpen();
  const cnt = k => k === 'klart' ? doneList().length : k === 'granska' ? reviewDue().length : k === 'senare' || k === 'alla' ? viewTasks(parseView(k)).length : all.filter(t => inBuiltin(k, t)).length;
  const a = (raw, label, icon, n, extra = '') => `<a href="#/uppgifter/${encodeURIComponent(raw)}" class="${v.raw === raw ? 'on' : ''}" ${extra}><span class="ic">${icon}</span><span class="lb">${esc(label)}</span>${n ? `<span class="cnt">${n}</span>` : ''}</a>`;
  const ls = lists();
  const tags = allTags();
  const smart = cfg().smart || [];
  return `<nav class="tpnav">
    <div class="rtiles">${TILES.map(([k, l, ic, c]) => `<a class="rtile ${v.raw === k ? 'on' : ''}" href="#/uppgifter/${k}" style="--tc:${c};--rc:${c}"><span class="rt-ic">${icon(ic, 16)}</span><b>${cnt(k)}</b><span class="rt-l">${l}</span></a>`).join('')}</div>
    <div class="grp"><span>Mina listor</span></div>
    ${ls.map(l => a('lista:' + l.id, cleanName(l.title), `<i class="rl-ic" style="--tc:${listColor(l)}">${icon('all', 12)}</i>`, all.filter(t => t.listId === l.id).length, `data-droplist="${esc(l.id)}" data-src="${esc(l._src)}"`)).join('')}
    <div class="grp"><span>Kontexter</span><button data-newctx title="Ny kontext">+</button></div>
    ${allContexts().map(c => a('kontext:' + c, c, `<i class="rl-ic ctx" style="--tc:${tagColor(':' + c.toLowerCase())}">${icon('target', 12)}</i>`, all.filter(t => ctxOf(t).some(x => x.toLowerCase() === c.toLowerCase())).length)).join('') || '<p class="tpempty">Skriv :telefon, :dator … i en uppgift, eller tryck +.</p>'}
    ${(() => { const cnt = {}; all.forEach(t => { const c = contactOf(t); if (c) (cnt[personKey(c)] ||= { c, n: 0 }).n++; });
      const ps = Object.values(cnt).sort((x, y) => y.n - x.n); const show = allPeople || pref('t2_allpeople', false) ? ps : ps.slice(0, 8);
      return ps.length ? `<div class="grp"><span>Personer</span></div>${show.map(({ c, n }) => a('person:' + c.email.toLowerCase(), c.name || c.email, avatarHtml(c, 20, false), n)).join('')}${ps.length > 8 ? `<button class="tpmore-b" data-allpeople>${pref('t2_allpeople', false) ? 'Visa färre' : `Visa alla ${ps.length}`}</button>` : ''}` : ''; })()}
    <details class="tpmore" ${v.kind === 'tagg' || v.kind === 'smart' ? 'open' : ''}><summary>Etiketter och smarta listor</summary>
      ${tags.slice(0, 30).map(([g, n]) => a('tagg:' + g.slice(1), g.slice(1), `<i class="hash" style="--tc:${tagColor(g)}">#</i>`, n)).join('')}
      <div class="grp"><span>Smarta listor</span><button data-newsmart title="Ny smart lista">+</button></div>
      ${smart.map(s => a('smart:' + s.id, s.name, '◇', viewTasks({ kind: 'smart', val: s.id }).length)).join('') || '<p class="tpempty">Bygg filter på etikett, lista, datum och status.</p>'}
    </details>
  </nav>`;
}
function mobSelect(v) {
  const opt = (raw, label) => `<option value="${esc(raw)}" ${v.raw === raw ? 'selected' : ''}>${esc(label)}</option>`;
  return `<select class="tpviewsel" data-t2view>
    <optgroup label="Vyer">${BUILTIN.map(([k, l]) => opt(k, l)).join('')}</optgroup>
    <optgroup label="Listor">${lists().map(l => opt('lista:' + l.id, l.title)).join('')}</optgroup>
    ${allTags().length ? `<optgroup label="Etiketter">${allTags().slice(0, 30).map(([g]) => opt('tagg:' + g.slice(1), g)).join('')}</optgroup>` : ''}
    ${(cfg().smart || []).length ? `<optgroup label="Smarta listor">${cfg().smart.map(s => opt('smart:' + s.id, s.name)).join('')}</optgroup>` : ''}
  </select>`;
}

// ---------- rader ----------
function sortFn(by) {
  return {
    datum: (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || String(a.position).localeCompare(String(b.position)),
    titel: (a, b) => cleanTitle(a.title).localeCompare(cleanTitle(b.title), 'sv'),
    andrad: (a, b) => String(b.updated).localeCompare(String(a.updated)),
    lista: (a, b) => String(a.list).localeCompare(String(b.list), 'sv') || (a.due || '9').localeCompare(b.due || '9'),
    prio: (a, b) => (flagOf(b) - flagOf(a)) || (prioOf(b) - prioOf(a)) || (a.due || '9999').localeCompare(b.due || '9999'),
  }[by] || ((a, b) => 0);
}

let OPEN = null;   // uppgiften som är utfälld på plats
function row(t, opt = {}) {
  if (isDeskU()) return MAC.rad(t, { ...opt, vy: opt.vy || CUR?.kind }, { sel: SEL === t.id, ms: MS.has(t.id), open: OPEN === t.id });
  const done = opt.done || S.done[t.id];
  const l = (S.data?.taskLists || []).find(x => x.id === t.listId);
  const p = contactOf(t), mh = mailHref(t), rec = recurOf(t), sn = snippet(t);
  const over = !done && t.due && t.due < today();
  const links = (t.links || []).filter(x => x.type !== 'email').slice(0, 2), url = urlOf(t);
  const tm = timeOf(t), pr = prioOf(t), fl = flagOf(t);
  const date = done ? (t.completed ? relTime(t.completed) : '') : t.due ? dayLabel(t.due) + (tm ? ' ' + tm : '') : isWaitingLong(t) ? `väntat ${Math.floor((Date.now() - new Date(t.updated)) / 864e5)} d` : '';
  const todayAgain = !done && !opt.board && CUR?.kind === 'idag' && t.due === today() && !isDeskU();   // iPhone: "idag" står redan i vyn
  const dl = done ? '' : deadlineOf(t), kids = opt.child ? 0 : kidCount().get(t.id) || 0, st = done ? null : statusOf(t);
  const showList = !opt.child && (opt.showList || CUR?.kind !== 'lista');
  const open = OPEN === t.id && !opt.done && !opt.board;
  const dleft = dl ? Math.round((parseYmd(dl) - parseYmd(today())) / 864e5) : null;
  // All metadata på en rad, alltid i samma ordning: lista, projekt, person, kontext, upprepning, deluppgifter, mejl, länkar – sedan anteckningens första rad.
  const chips = [
    st && CUR?.kind !== 'status' ? `<span class="stc" style="--sc:${st.col}" title="Status">${esc(st.name)}</span>` : '',
    showList && !t.waiting ? `<span class="mc ls" title="Lista"><i></i>${esc(cleanName(t.list))}</span>` : '',
    tagHtml(t.tags) ? `<span class="tags">${tagHtml(t.tags)}</span>` : '',
    p ? `<a class="mc pn" href="#/person/${encodeURIComponent(p.email.toLowerCase())}">${esc(p.name || p.email)}</a>` : '',
    ...ctxOf(t).map(c => `<span class="cxc" style="--tc:${tagColor(':' + c.toLowerCase())}">${esc(c)}</span>`),
    rec ? `<span class="mc" title="Upprepas">${icon('repeat', 12)}${esc(rec)}</span>` : '',
    kids ? `<span class="mc" title="Deluppgifter">${icon('sub', 12)}${kids}</span>` : '',
    mh ? `<a class="mc lk" href="${esc(mh)}" title="Öppna mejlet">${icon('mail', 12)}Mejl</a>` : '',
    url ? `<a class="mc lk" href="${esc(url)}" target="_blank" rel="noopener">${icon('link', 12)}${esc(url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0])}</a>` : '',
    ...links.map(x => `<a class="mc lk" href="${esc(x.link)}" target="_blank" rel="noopener" title="${esc(x.description || 'Länk')}">${icon(/docs|drive/.test(x.link) ? 'doc' : 'link', 12)}${/docs|drive/.test(x.link) ? 'Dokument' : 'Länk'}</a>`),
  ].filter(Boolean).join('');
  return `<div class="tprow item task ${done ? 'done' : ''} ${t.pending ? 'pending' : ''} ${opt.child ? 'child' : ''} ${SEL === t.id ? 'sel' : ''} ${MS.has(t.id) ? 'msel' : ''} ${open ? 'open' : ''} ${p ? 'hasav' : ''} ${isWaitingLong(t) && !done ? 'fire' : ''}" data-task="${esc(t.id)}" ${opt.done ? 'data-isdone="1"' : ''} ${rec ? 'data-recur="1"' : ''} draggable="${opt.done || open ? 'false' : 'true'}" style="--lc:${listColor(l || t.list)}">
    <i class="rib"></i>
    <button class="check ${pr ? 'p' + pr : ''}" aria-label="${done ? 'Återöppna' : 'Bocka av'}"></button>
    ${p ? avatarHtml(p, opt.board ? 22 : 28) : ''}
    <div class="main">
      <div class="title">${pr ? `<b class="prio p${pr}" title="Prioritet">${'!'.repeat(pr)}</b>` : ''}<span class="tt" ${opt.done ? '' : 'data-tt'}>${esc(cleanTitle(t.title))}</span></div>
      ${!open && (chips || sn) ? `<div class="tsn">${chips}${sn ? `<span class="sn">${esc(sn)}</span>` : ''}</div>` : ''}
      ${open ? expandHtml(t, l) : ''}
    </div>
    <div class="meta">
      ${fl ? `<span class="flg" title="Flaggad">${icon('flag', 14)}</span>` : ''}
      ${dl ? `<span class="tdl ${dleft <= 0 ? 'red' : dleft <= 3 ? 'soon' : ''}" title="Deadline ${esc(dayLabel(dl))}">${icon('target', 12)}${dleft < 0 ? `${-dleft} d sen` : dleft === 0 ? 'idag' : `${dleft} d kvar`}</span>` : ''}
      ${todayAgain && !tm ? '' : date ? `<span class="tdate ${over ? 'red' : ''}" ${done ? '' : 'data-due'}>${esc(todayAgain ? tm : date)}</span>` : done ? '' : '<span class="tdate ghost" data-due>+ datum</span>'}
      ${opt.done ? '' : `<button class="more" data-tmenu="${esc(t.id)}" aria-label="Mer">⋯</button>`}
    </div>
  </div>`;
}
/** Uppgiften utfälld på plats (som i Things): anteckning, deluppgifter och en rad med allt som går att sätta. */
function expandHtml(t, l) {
  const td = today(), tm = ymd(addDays(new Date(), 1)), p = contactOf(t), pr = prioOf(t), rec = recurOf(t) || '';
  const subs = (S.data?.tasks || []).filter(x => x.parent === t.id).sort((a, b) => String(a.position).localeCompare(String(b.position)));
  const ls = lists().filter(x => x._src === t._src && (!x.waiting || x.id === t.listId));
  const ctx = ctxOf(t), allc = allContexts();
  return `<div class="tpx" data-tpx="${esc(t.id)}">
    <textarea class="tpx-notes" data-xnotes rows="2" placeholder="Anteckning">${esc(noteBody(t.notes))}</textarea>
    <div class="tpx-subs">${subs.map(c => `<div class="tpx-sub ${S.done[c.id] ? 'done' : ''}" data-task="${esc(c.id)}"><button class="check" aria-label="Bocka av"></button><span>${esc(cleanTitle(c.title))}</span></div>`).join('')}
      <form class="tpx-newsub" data-xsub><span class="tpadd-c"></span><input placeholder="Ny deluppgift" autocomplete="off"></form></div>
    <div class="tpx-bar tpx-st"><span class="tpx-lbl">!</span>${statuses().map(s => `<button class="stp ${statusOf(t)?.id === s.id ? 'on' : ''}" data-xstatus="${esc(s.id)}" style="--sc:${s.col}" title="${esc(s.hint || '')}">${esc(s.name)}</button>`).join('')}
      ${[['Fokus', inFocus(t), 'Fokus idag'], ['Viktig', importance(t).on, 'Viktig'], ['Brådskande', urgency(t).on, 'Brådskande'], ['Blockerar', blocks(t), 'Blockerar']].map(([k, on, l]) => `<button class="xp tg ${on ? 'on' : ''}" data-xmark="${k}" title="${k === 'Fokus' ? 'Dagens val, högst tre' : k === 'Blockerar' ? 'Någon annan står still' : k === 'Viktig' ? importance(t).why : urgency(t).why}">${l}</button>`).join('')}
      <span class="tpx-lbl">#</span><label class="xp ${projOf(t) ? 'set' : ''}" title="Projekt"><i class="xdot" style="background:${projOf(t) ? tagColor(projOf(t)) : 'var(--ink-4)'}"></i><select data-xproj><option value="">Inget projekt</option>${projList().map(g => `<option value="${esc(g.tag)}" ${projOf(t) === g.tag ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}<option value="+">+ Nytt projekt …</option></select></label></div>
    <div class="tpx-bar">
      <label class="xp pk ${t.due ? 'set' : ''}" title="När">${icon('calendar', 13)}<span>${t.due ? esc(dayLabel(t.due)) : 'När'}</span><input type="date" data-xdue value="${esc(t.due || '')}"></label>
      <button class="xq" data-xq="${td}">Idag</button><button class="xq" data-xq="${tm}">Imorgon</button>${t.due ? '<button class="xq" data-xq="">Inget datum</button>' : ''}
      <label class="xp pk ${timeOf(t) ? 'set' : ''}" title="Klockslag">${icon('clock', 13)}<span>${esc(timeOf(t) || 'Klockslag')}</span><input type="time" data-xtime value="${esc(timeOf(t))}"></label>${timeOf(t) ? '<button class="xq x1" data-xnotime title="Ta bort klockslaget">×</button>' : ''}
      <label class="xp pk dl ${deadlineOf(t) ? 'set' : ''}" title="Deadline">${icon('flag', 13)}<span>${deadlineOf(t) ? 'Deadline ' + esc(dayLabel(deadlineOf(t))) : 'Deadline'}</span><input type="date" data-xdl value="${esc(deadlineOf(t) || '')}"></label>${deadlineOf(t) ? '<button class="xq x1" data-xnodl title="Ta bort deadline">×</button>' : ''}
      <button class="xp tg ${flagOf(t) ? 'on flag' : ''}" data-xflag title="Flagga">${icon('flag', 13)}Flagga</button>
      <span class="xp seg" title="Prioritet">${[[0, '–'], [1, '!'], [2, '!!'], [3, '!!!']].map(([v, lb]) => `<button data-xprio="${v}" class="${pr === v ? 'on' : ''}">${lb}</button>`).join('')}</span>
    </div>
    <div class="tpx-bar">
      <label class="xp wide ${p ? 'set' : ''}" title="Person">${p ? avatarHtml(p, 18, false) : icon('people', 13)}<input data-xperson list="tpxPeople" placeholder="Person" value="${esc(p ? p.name || p.email : '')}" autocomplete="off"></label>${p ? '<button class="xq x1" data-xnoperson title="Ingen person">×</button>' : ''}
      <label class="xp" title="Lista"><i class="xdot" style="background:${listColor(l || t.list)}"></i><select data-xlist>${ls.map(x => `<option value="${esc(x.id)}" ${x.id === t.listId ? 'selected' : ''}>${esc(cleanName(x.title))}</option>`).join('')}</select></label>
      <label class="xp ${ctx.length ? 'set' : ''}" title="Kontext">${icon('target', 13)}<select data-xctx><option value="">Kontext</option>${allc.map(c => `<option ${ctx.some(x => x.toLowerCase() === c.toLowerCase()) ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <button class="xp ${rec ? 'set' : ''}" data-xrecbtn title="Upprepa">${icon('repeat', 13)}<span>${rec ? esc(labelRule(rec)) : 'Upprepa'}</span></button>
      <label class="xp wide ${urlOf(t) ? 'set' : ''}" title="Länk">${icon('link', 13)}<input data-xurl type="url" placeholder="Länk" value="${esc(urlOf(t))}" autocomplete="off"></label>
      <span class="sp"></span><button class="xq" data-xfull>Alla detaljer</button><button class="xq" data-xclose>Klar</button>
    </div>
    <datalist id="tpxPeople">${people().slice(0, 400).map(x => `<option value="${esc(x.name || x.email)}">${esc(x.email)}</option>`).join('')}</datalist>
  </div>`;
}

/** Rader med deluppgifter indragna under sin förälder (om föräldern finns i urvalet). */
function rows(items, opt = {}) {
  const ids = new Set(items.map(t => t.id));
  const kids = {};
  items.filter(t => t.parent && ids.has(t.parent)).forEach(t => (kids[t.parent] ||= []).push(t));
  const out = [];
  items.filter(t => !(t.parent && ids.has(t.parent))).forEach(t => {
    out.push(row(t, opt)); ORDER.push(t.id);
    (kids[t.id] || []).sort((a, b) => String(a.position).localeCompare(String(b.position))).forEach(c => { out.push(row(c, { ...opt, child: true })); ORDER.push(c.id); });
  });
  return out.join('');
}

function groupKey(t, by) {
  const td = today();
  if (by === 'datum') {
    if (!t.due) return t.waiting ? ['9', 'Väntar på andra'] : ['8', 'Utan datum'];
    if (t.due < td) return ['0', 'Försenat'];
    if (t.due === td) return ['1', 'Idag'];
    if (t.due === ymd(addDays(new Date(), 1))) return ['2', 'Imorgon'];
    if (t.due <= ymd(addDays(monday(new Date()), 6))) return ['3', 'Resten av veckan'];
    if (t.due <= ymd(addDays(monday(new Date()), 13))) return ['4', 'Nästa vecka'];
    return ['5', 'Senare'];
  }
  if (by === 'lista') return [t.list, cleanName(t.list)];
  if (by === 'projekt') { const g = (t.tags || []).find(x => !isDateTag(x)); return g ? [g, projects().find(p => p.tag === g)?.name || g.slice(1)] : ['~', 'Utan projekt']; }
  if (by === 'status') { const s = statusOf(t), i = s ? statuses().indexOf(s) : 99; return [String(i).padStart(2, '0'), s ? s.name : 'Utan status']; }
  if (by === 'person') { const c = contactOf(t); return c ? [c.email.toLowerCase(), c.name] : ['~', 'Ingen kontakt']; }
  return ['', ''];
}
const secHead = (id, label, n, extra = '', cls = '') => `<div class="tpsec ${cls}" ${extra}><span class="h">${esc(label)}</span><span class="n">${n}</span></div>`;

function listBody(v, items) {
  ORDER = [];
  const sortBy = pref('t2_sort', 'datum');
  items = items.slice().sort(sortFn(v.kind === 'klart' ? 'none' : sortBy));
  let html = '';
  if (v.kind === 'klart') {
    html = items.length ? rows(items, { done: true, showList: true }) : empty('Inget avklarat de senaste två veckorna.');
    return html;
  }
  if (v.kind === 'lista') {
    const sc = secCfg(v.val);
    const secIds = new Set(sc.sections.map(s => s.id));
    const inbox = items.filter(t => !secIds.has(sc.assign[t.id]));
    html += `<div class="tpgroup" data-dropsec="">${sc.sections.length ? secHead('', 'Utan sektion', inbox.length) : ''}<div class="tpg">${rows(inbox) || (sc.sections.length ? '' : empty('Listan är tom.'))}</div></div>`;
    sc.sections.forEach((s, i) => {
      const its = items.filter(t => sc.assign[t.id] === s.id);
      html += `<div class="tpgroup" data-dropsec="${esc(s.id)}">${secHead(s.id, s.name, its.length, `data-sec-id="${esc(s.id)}"`, 'named')}
        <div class="secmenu"><button data-secact="rename" data-sid="${esc(s.id)}">Byt namn</button><button data-secact="up" data-sid="${esc(s.id)}" ${i ? '' : 'disabled'}>↑</button><button data-secact="down" data-sid="${esc(s.id)}" ${i < sc.sections.length - 1 ? '' : 'disabled'}>↓</button><button data-secact="del" data-sid="${esc(s.id)}">Ta bort</button></div>
        <div class="tpg">${rows(its) || '<p class="tpdrop">Dra uppgifter hit</p>'}</div></div>`;
    });
  } else {
    const by = pref('t2_group', defGroup(v));
    if (by === 'ingen') html = (items.length ? `<div class="tpg">${rows(items, { showList: true })}</div>` : '') || empty(emptyText(v));
    else {
      const g = {};
      items.forEach(t => { const [k, l] = groupKey(t, by); (g[k] ||= { k, l, items: [] }).items.push(t); });
      const order = Object.values(g).sort((a, b) => by === 'datum' ? a.k.localeCompare(b.k) : a.k === '~' ? 1 : b.k === '~' ? -1 : a.l.localeCompare(b.l, 'sv'));
      html = order.map(gr => `<div class="tpgroup">${secHead(gr.k, gr.l, gr.items.length, '', gr.k === '0' ? 'red' : '')}<div class="tpg">${rows(gr.items, { showList: by !== 'lista' })}</div></div>`).join('') || empty(emptyText(v));
    }
  }
  if (showDone()) {
    const d = doneList().filter(t => v.kind === 'lista' ? t.listId === v.val : v.kind === 'tagg' ? (t.tags || []).includes('#' + v.val) : true).slice(0, 40);
    if (d.length) html += `<div class="tpgroup donegrp">${secHead('done', 'Avklarade', d.length)}${rows(d, { done: true, showList: v.kind !== 'lista' })}</div>`;
  }
  return html;
}
const emptyText = v => ({ idag: 'Inget för idag. Snyggt.', forsenade: 'Inget försenat.', vecka: 'Inget inplanerat i veckan.', vantar: 'Du väntar inte på någon.', utandatum: 'Allt har datum.' })[v.kind] || 'Inga uppgifter här.';

// ---------- kanban ----------
function board(v, items) {
  ORDER = [];
  items = items.slice().sort(sortFn('datum'));
  const card = t => { ORDER.push(t.id); return row(t, { showList: v.kind !== 'lista', board: true }); };
  if (v.kind === 'lista') {
    const sc = secCfg(v.val), secIds = new Set(sc.sections.map(s => s.id));
    const cols = [{ id: '', name: 'Inkorg', items: items.filter(t => !secIds.has(sc.assign[t.id])) }, ...sc.sections.map(s => ({ id: s.id, name: s.name, items: items.filter(t => sc.assign[t.id] === s.id), sec: true }))];
    const done = doneList().filter(t => t.listId === v.val).slice(0, 30);
    return `<div class="board tpboard">${cols.map(c => `<div class="kcol" data-dropsec="${esc(c.id)}">
        <div class="kh" ${c.sec ? `draggable="true" data-colsec="${esc(c.id)}"` : ''}><span>${c.sec ? '<i class="grip">⋮⋮</i>' : ''}${esc(c.name)}</span><span class="n">${c.items.length}</span></div>
        <div class="kbody">${c.items.map(card).join('')}<button class="kadd" data-quickin="${esc(c.id)}">+ Ny</button></div></div>`).join('')}
      <div class="kcol donecol" data-dropdone="1"><div class="kh"><span>Klart</span><span class="n">${done.length}</span></div><div class="kbody">${done.map(t => row(t, { done: true })).join('') || '<p class="tpdrop">Dra hit för att bocka av</p>'}</div></div>
      <button class="kcol addcol" data-addsec>+ Sektion</button></div>`;
  }
  if (v.kind === 'projekt') return projBoard(items, card);
  if (boardCols(v) === 'status') {
    const cols = [...statuses().map(s => ({ id: s.id, name: s.name, col: s.col })), { id: '', name: 'Utan status', col: '#8A8A92' }];
    return `<div class="board tpboard stboard">${cols.map(c => { const its = items.filter(t => (statusOf(t)?.id || '') === c.id); return `<div class="kcol" data-dropstatus="${esc(c.id)}" style="--lc:${c.col};--sc:${c.col}"><div class="kh"><span><i class="sw" style="--tc:${c.col}"></i>${esc(c.name)}</span><span class="n">${its.length}</span></div><div class="kbody">${its.map(card).join('') || '<p class="tpdrop">Dra hit</p>'}</div></div>`; }).join('')}</div>`;
  }
  const ls = lists();
  return `<div class="board tpboard">${ls.map(l => {
    const its = items.filter(t => t.listId === l.id);
    return `<div class="kcol" data-droplist="${esc(l.id)}" data-src="${esc(l._src)}" style="--lc:${listColor(l)}"><div class="kh"><span><i class="sw" style="--tc:${listColor(l)}"></i>${esc(cleanName(l.title))}</span><span class="n">${its.length}</span></div>
      <div class="kbody">${its.map(card).join('')}<button class="kadd" data-quickinlist="${esc(l.id)}">+ Ny</button></div></div>`;
  }).join('')}</div>`;
}

/* ---------- Granska (som OmniFocus Review): varje projekt med eget intervall ---------- */
const REV_EVERY = [[7, 'Varje vecka'], [14, 'Varannan vecka'], [30, 'Varje månad']];
const revOf = g => (cfg().review || {})[g] || { every: 7, last: '' };
const revNext = g => { const r = revOf(g); return r.last ? ymd(addDays(parseYmd(r.last), r.every || 7)) : ''; };
function reviewProjects() { return projects().filter(p => p.tag && visible(p)); }
export function reviewDue() { const td = today(); return reviewProjects().filter(p => { const n = revNext(p.tag); return !n || n <= td; }); }
function reviewBody() {
  const due = reviewDue(), rest = reviewProjects().filter(p => !due.includes(p));
  const open = g => allOpenAll().filter(t => (t.tags || []).includes(g));
  const card = (p, isDue) => { const ts = open(p.tag), r = revOf(p.tag), seq = (cfg().seq || []).includes(p.tag);
    const next = ts.slice().sort((a, b) => String(a.position || '').localeCompare(String(b.position || '')))[0];
    return `<div class="rv-c ${isDue ? 'due' : ''}" style="--tc:${tagColor(p.tag)}">
      <div class="rv-h"><i></i><a href="#/projekt/${encodeURIComponent(p.tag)}"><b>${esc(p.name || p.tag.slice(1))}</b></a><span class="rv-n">${ts.length} öppna</span></div>
      <div class="rv-m">${next ? `Nästa steg: <span>${esc(cleanTitle(next.title))}</span>` : '<em>Inget nästa steg – lägg till en uppgift</em>'}</div>
      <div class="rv-a"><select data-rvevery="${esc(p.tag)}" aria-label="Hur ofta">${REV_EVERY.map(([d, l]) => `<option value="${d}" ${(r.every || 7) === d ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <button class="rv-seq ${seq ? 'on' : ''}" data-tpseq="${esc(p.tag)}">${seq ? 'I ordning' : 'Fritt'}</button>
        <span class="sp"></span><small>${r.last ? 'Granskad ' + esc(dayLabel(r.last)) : 'Aldrig granskad'}${!isDue && revNext(p.tag) ? ' · nästa ' + esc(dayLabel(revNext(p.tag))) : ''}</small>
        ${isDue ? `<button class="rv-ok" data-rvok="${esc(p.tag)}">${icon('done', 14)} Granskad</button>` : ''}</div></div>`; };
  return `<div class="rv"><p class="rv-intro">Gå igenom varje projekt: stämmer nästa steg, saknas något, ska något bort? Tryck Granskad när du är klar så kommer projektet tillbaka när det är dags igen.</p>
    ${due.length ? `<div class="tpsec"><span class="h">Att granska</span><span class="n">${due.length}</span></div><div class="rv-g">${due.map(p => card(p, true)).join('')}</div>` : empty('Allt är granskat. Snyggt.')}
    ${rest.length ? `<details class="rv-more"><summary>Granskade (${rest.length})</summary><div class="rv-g">${rest.map(p => card(p, false)).join('')}</div></details>` : ''}</div>`;
}

/** Projekt som Kanban: en rad per projekt, kolumner efter när (Mathias dec 2026). */
const BUCKETS = [['nu', 'Idag och försenat'], ['vecka', 'Den här veckan'], ['senare', 'Senare'], ['ingen', 'Utan datum']];
const bucketOf = t => { const d = t.due, td = today(); return !d ? 'ingen' : d <= td ? 'nu' : d <= weekEnd() ? 'vecka' : 'senare'; };
function projBoard(items, card) {
  const by = new Map();
  items.forEach(t => { const g = (t.tags || []).find(x => !isDateTag(x) && x !== '#PRIVAT'); if (!g) return; (by.get(g) || by.set(g, []).get(g)).push(t); });
  const ps = projects(), name = g => ps.find(p => p.tag === g)?.name || g.slice(1);
  const rows = [...by.entries()].sort((a, b) => name(a[0]).localeCompare(name(b[0]), 'sv'));
  if (!rows.length) return empty('Ingen öppen uppgift har ett projekt. Skriv #PROJEKT i en uppgift.');
  return `<div class="pboard"><div class="pb-h"><span></span>${BUCKETS.map(([, l]) => `<span>${l}</span>`).join('')}</div>${rows.map(([g, ts]) => `<div class="pb-row" style="--tc:${tagColor(g)}">
      <div class="pb-pw"><a class="pb-p" href="#/projekt/${encodeURIComponent(g)}"><i></i><b>${esc(name(g))}</b><span>${ts.length}</span></a>
        <button class="pb-seq ${(cfg().seq || []).includes(g) ? 'on' : ''}" data-tpseq="${esc(g)}" title="I ordning: bara första uppgiften syns i Idag och listorna (Nästa steg)">${(cfg().seq || []).includes(g) ? '1 → 2 → 3 I ordning' : 'Fritt'}</button></div>
      ${BUCKETS.map(([k]) => `<div class="pb-c">${ts.filter(t => bucketOf(t) === k).map(t => `<button class="pb-card" data-task="${esc(t.id)}"><span>${esc(cleanTitle(t.title))}</span>${t.due ? `<small class="${t.due < today() ? 'late' : ''}">${esc(dayLabel(t.due))}</small>` : ''}${deadlineOf(t) ? `<small class="tdeadl" title="Deadline">⚑ ${esc(dayLabel(deadlineOf(t)))}</small>` : ''}${contactOf(t) ? avatarHtml(contactOf(t), 18, false) : ''}</button>`).join('')}</div>`).join('')}</div>`).join('')}</div>`;
}

// ---------- händelser ----------
function bind(el, v) {
  el.querySelectorAll('[data-segname="t2_view"] [data-seg]').forEach(b => b.onclick = () => { setPref('t2_view:' + v.raw, b.dataset.seg); emit('render'); });
  el.querySelectorAll('[data-cf]').forEach(b => b.onclick = () => { setPref('t2_ctx', b.dataset.cf); emit('render'); });
  el.querySelectorAll('[data-tptiles]').forEach(b => b.onclick = editTiles);
  bindTileEdit(el);
  el.querySelectorAll('.pb-card').forEach(b => b.onclick = () => openTask(b.dataset.task));
  el.querySelectorAll('[data-rvok]').forEach(b => b.onclick = () => { const c = structuredClone(cfg()); c.review ||= {}; c.review[b.dataset.rvok] = { ...revOf(b.dataset.rvok), last: today() }; saveCfg(c); toast('Granskad'); });
  el.querySelectorAll('[data-rvevery]').forEach(s => s.onchange = () => { const c = structuredClone(cfg()); c.review ||= {}; c.review[s.dataset.rvevery] = { ...revOf(s.dataset.rvevery), every: +s.value }; saveCfg(c); });
  el.querySelectorAll('[data-tpseq]').forEach(b => b.onclick = () => { const g = b.dataset.tpseq, c = structuredClone(cfg()); c.seq = (c.seq || []).includes(g) ? c.seq.filter(x => x !== g) : [...(c.seq || []), g]; saveCfg(c); toast(c.seq.includes(g) ? 'I ordning – bara nästa steg syns i Idag och listorna' : 'Fritt – alla uppgifter syns'); });
  el.querySelectorAll('[data-trow]').forEach(b => b.onclick = e => { e.preventDefault(); const k = b.dataset.trow, o = !rowOpen(k); setPref('t2_row:' + k, o); b.setAttribute('aria-expanded', o); b.textContent = o ? 'Färre' : '+' + b.previousElementSibling.querySelectorAll('.tpdc').length; b.previousElementSibling.classList.toggle('open', o); });
  el.querySelectorAll('[data-tpin]').forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); const k = b.dataset.tpin, c = structuredClone(cfg()), tk = tileKeys(); c.tiles = tk.includes(k) ? tk.filter(x => x !== k) : [...tk, k]; c.tv2 = true; c.hide = (c.hide || hiddenKeys()).filter(x => x !== k); saveCfg(c); toast(tk.includes(k) ? 'Lossad från översta raden' : 'Fäst i översta raden'); });
  el.querySelector('.tpr-fler')?.addEventListener('toggle', e => setPref('t2_fler', e.target.open));
  el.querySelector('.tpmrows')?.addEventListener('toggle', e => setPref('t2_mrows', e.target.open));
  el.querySelectorAll('[data-tptriage]').forEach(b => b.onclick = () => { const inb = inboxList(); if (inb) openTaskDeck(allOpen().filter(t => t.listId === inb.id)); });
  el.querySelectorAll('[data-newctx]').forEach(b => b.onclick = () => { const n = prompt('Ny kontext (t.ex. Telefon, Dator, Ärenden):'); if (!n?.trim()) return; const x = n.trim().replace(/^:/, ''); const name = x[0].toUpperCase() + x.slice(1); if (!ctxCfg().some(c => c.toLowerCase() === name.toLowerCase())) saveCtxCfg([...ctxCfg(), name]); });
  const po = el.querySelector('.tpopts');
  if (po) {
    po.addEventListener('toggle', () => { POPOPEN = po.open; });
    if (!window._tpopClose) { window._tpopClose = true; document.addEventListener('click', e => { const d = document.querySelector('.tpopts[open]'); if (d && !d.contains(e.target)) { d.open = false; POPOPEN = false; } }); }
  }
  const af = el.querySelector('[data-tpadd]');
  if (af) {
    const inp = af.querySelector('input'), prev = el.querySelector('[data-tpaddprev]');
    parser();
    inp.oninput = async () => { await parser(); const r = quickParse(inp.value); prev.innerHTML = inp.value.trim() ? [r.status && `<span class="stc" style="--sc:${r.status.col}">${esc(r.status.name)}</span>`, r.date && `<span class="pv">${esc(dayLabel(r.date))}</span>`, r.pc.person && `<span class="pv">@ ${esc(r.pc.person.name)}</span>`, r.pc.clock && `<span class="pv">kl ${esc(r.pc.clock)}</span>`, r.pc.prio && `<span class="pv">Prioritet ${esc(r.pc.prio)}</span>`, r.pc.flag && `<span class="pv">Flaggad</span>`, r.pc.deadline && `<span class="pv">Deadline ${esc(dayLabel(r.pc.deadline))}</span>`, ...(r.tags || []).map(t => `<span class="tag" style="--tc:${tagColor(t)}">${esc(t.slice(1))}</span>`)].filter(Boolean).join('') : ''; };
    af.onsubmit = async e => {
      e.preventDefault();
      const raw = inp.value.trim(); if (!raw) return;
      await parser(); const r = quickParse(raw);
      const inbox = (S.data?.taskLists || []).find(l => /INBOX/i.test(l.title) && l.mode === S.mode) || (S.data?.taskLists || []).find(l => /INBOX/i.test(l.title));
      const list = v.kind === 'lista' ? (S.data.taskLists || []).find(l => l.id === v.val) : inbox;
      const due = r.date || (v.kind === 'idag' || r.pc.clock ? today() : '');
      const recur = r.recur ? normRule(r.recur) : null;
      const want = v.kind === 'kontext' ? v.val : pref('t2_ctx', '');
      let notes = [r.pc.notes, recur ? 'Upprepa: ' + recur : ''].filter(Boolean).join('\n');
      const stw = r.status || (v.kind === 'status' && v.val !== 'ingen' ? statuses().find(s => s.id === v.val) : null);
      if (stw) notes = setMetaLine(notes, 'Status', stw.name);
      if (v.kind === 'person' && !contactOf({ notes })) { const pp = people().find(x => x.key === String(v.val).toLowerCase() || x.email === String(v.val).toLowerCase()); if (pp) notes = [notes, contactLine({ name: pp.name || pp.email, email: pp.email })].filter(Boolean).join('\n'); }
      if (v.kind === 'tagg' && !(r.tags || []).includes('#' + String(v.val).toUpperCase())) r.tags = [...(r.tags || []), '#' + String(v.val).toUpperCase()];
      if (want) { const cs = ctxOf({ notes }); if (!cs.some(c => c.toLowerCase() === want.toLowerCase())) notes = setCtxLine(notes, [...cs, want]); }
      const title = [String(r.title || raw).replace(/#[0-9A-Za-zÅÄÖåäö_-]+/g, '').replace(/\s{2,}/g, ' ').trim(), ...(r.tags || [])].join(' ').trim();
      inp.value = ''; prev.innerHTML = '';
      const tmp = { id: 'tmp' + Date.now(), title, notes, due: due || recur && today() || null, listId: list?.id, list: list?.title || '', _src: list?._src || 'jobb', mode: list?.mode || S.mode, tags: r.tags || [], pending: true, updated: new Date().toISOString() };
      S.data.tasks.push(tmp); emit('render');
      setTimeout(() => document.querySelector('[data-tpadd] input')?.focus(), 30);
      try { await api('addTask', { title, notes, due: tmp.due || '', listId: list?.id || '' }, true, tmp._src); refresh(); }
      catch (err) { S.data.tasks = S.data.tasks.filter(x => x !== tmp); emit('render'); toast('Kunde inte spara – ' + err.message); const i = document.querySelector('[data-tpadd] input'); if (i && !i.value) { i.value = raw; i.focus(); } }   // texten kommer tillbaka
    };
    inp.addEventListener('keydown', e => { if (e.key === 'Escape') { inp.value = ''; inp.blur(); } e.stopPropagation(); });
  }
  el.querySelector('[data-tdone]')?.addEventListener('click', () => { setPref('t2_done', !showDone()); emit('render'); });
  if (0) el.querySelector('[data-tdone]').onclick = () => { setPref('t2_done', !showDone()); emit('render'); };
  el.querySelector('[data-tpfold]')?.addEventListener('click', () => { setPref('t2_fold', !pref('t2_fold', false)); emit('render'); });
  el.querySelector('.tp.folded .tpside')?.addEventListener('click', e => { if (!e.target.closest('a')) { setPref('t2_fold', false); emit('render'); } });
  el.querySelector('[data-tcompact]')?.addEventListener('click', () => { setPref('t2_compact', !pref('t2_compact', false)); emit('render'); });
  if (0) el.querySelector('[data-tcompact]').onclick = () => { setPref('t2_compact', !pref('t2_compact', false)); emit('render'); };
  el.querySelector('[data-tquick]')?.addEventListener('click', () => openQuick());
  el.querySelector('[data-t2cols]')?.addEventListener('change', e => { setPref('t2_cols:' + v.raw, e.target.value); emit('render'); });
  el.querySelector('[data-t2group]')?.addEventListener('change', e => { setPref('t2_group', e.target.value); emit('render'); });
  el.querySelector('[data-t2sort]')?.addEventListener('change', e => { setPref('t2_sort', e.target.value); emit('render'); });
  el.querySelector('[data-t2view]')?.addEventListener('change', e => go('uppgifter/' + encodeURIComponent(e.target.value)));
  const s = el.querySelector('[data-t2q]');
  if (s) s.oninput = () => { setPref('t2_q', s.value); clearTimeout(s._t); s._t = setTimeout(() => { const p = s.selectionStart; emit('render'); const n = el.querySelector('[data-t2q]'); n.focus(); n.setSelectionRange(p, p); }, 220); };
  el.querySelectorAll('[data-addsec]').forEach(b => b.onclick = () => { POPOPEN = false; addSection(v.val); });
  el.querySelectorAll('[data-newsmart]').forEach(b => b.onclick = () => editSmart(null));
  el.querySelector('[data-editsmart]')?.addEventListener('click', e => editSmart(e.target.dataset.editsmart));
  el.querySelectorAll('[data-secact]').forEach(b => b.onclick = () => sectionAction(v.val, b.dataset.secact, b.dataset.sid));
  el.querySelectorAll('[data-quickin]').forEach(b => b.onclick = () => openQuick({ listId: v.val, section: b.dataset.quickin }));
  el.querySelectorAll('[data-quickinlist]').forEach(b => b.onclick = () => openQuick({ listId: b.dataset.quickinlist }));
  el.querySelectorAll('[data-tmenu]').forEach(b => b.onclick = e => { e.stopPropagation(); rowMenu(b, b.dataset.tmenu, v); });

  el.querySelector('[data-tpselmode]')?.addEventListener('click', () => { SELMODE = !SELMODE; if (!SELMODE) MS.clear(); OPEN = null; emit('render'); });
  bindMs(el);
  el.querySelector('[data-allpeople]')?.addEventListener('click', () => { setPref('t2_allpeople', !pref('t2_allpeople', false)); emit('render'); });
  bindExpand(el);
  // Bock på återkommande eller avklarade rader sköts här (capture, före den globala hanteraren i main.js).
  if (!el._tpcap) {
    el._tpcap = true;
    el.addEventListener('click', e => {
      // Klick på en rad fäller ut den på plats (inte i kanban, inte på avklarade). Knappar, länkar och fält fungerar som vanligt.
      const rw = e.target.closest('.tprow, .mkr');
      if (rw && !rw.dataset.isdone && !e.target.closest('input, select, textarea, .tpx, .editing') && (e.metaKey || e.ctrlKey || e.shiftKey || SELMODE)) {
        e.stopPropagation(); e.preventDefault();
        const id = rw.dataset.task;
        if (e.shiftKey && (SEL || MS.size)) { const a = ORDER.indexOf(SEL || [...MS].pop()), b = ORDER.indexOf(id); if (a >= 0 && b >= 0) ORDER.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => MS.add(x)); }
        else { if (!MS.size && SEL && SEL !== id && !SELMODE) MS.add(SEL); MS.has(id) ? MS.delete(id) : MS.add(id); }
        SEL = id; OPEN = null; return emit('render');
      }
      if (rw && !rw.dataset.isdone && (isDeskU() || !rw.closest('.tpboard')) && !e.target.closest('button, a, input, select, textarea, label, .tpx, [data-due], .editing')) {
        e.stopPropagation(); e.preventDefault();
        OPEN = OPEN === rw.dataset.task ? null : rw.dataset.task; SEL = rw.dataset.task; return emit('render');
      }
      if (e.target.closest('.tpx-sub .check')) { e.stopPropagation(); e.preventDefault(); return toggleDone(e.target.closest('.tpx-sub').dataset.task); }
      const c = e.target.closest('.tprow .check, .mkr .check'); if (!c) return;
      const r = c.closest('.tprow, .mkr');
      if (r.dataset.isdone) { e.stopPropagation(); e.preventDefault(); return reopen(r.dataset.task); }
      if (r.dataset.recur) { e.stopPropagation(); e.preventDefault(); return completeRecurring(r.dataset.task); }
    }, true);
  }

  // Drag: till listor (sidomeny, kanbankolumner), sektioner, Klart-kolumnen, och sektionsordning.
  const drop = (zone, fn) => {
    zone.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/kc-task') || (zone.dataset.dropsec !== undefined && e.dataTransfer.types.includes('text/kc-sec'))) { e.preventDefault(); zone.classList.add('dropzone'); } });
    zone.addEventListener('dragleave', e => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('dropzone'); });
    zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('dropzone'); fn(e); });
  };
  const dragIds = e => (e.dataTransfer.getData('text/kc-tasks') || e.dataTransfer.getData('text/kc-task') || '').split(',').filter(Boolean);
  el.querySelectorAll('[data-droplist]').forEach(z => drop(z, e => { const ids = dragIds(e); bulk(ids, t => moveToList(t.id, z.dataset.droplist, z.dataset.src), ids.length > 1 ? `${ids.length} uppgifter flyttade` : ''); }));
  el.querySelectorAll('[data-dropstatus]').forEach(z => drop(z, e => { const s = statuses().find(x => x.id === z.dataset.dropstatus); bulk(dragIds(e), t => applyStatus(t, s), s ? `Status: ${s.name}` : 'Status borttagen'); }));
  el.querySelectorAll('[data-dropproj]').forEach(z => drop(z, e => { bulk(dragIds(e), t => setProject(t, z.dataset.dropproj), 'Flyttad till ' + z.dataset.dropproj.slice(1)); }));
  el.querySelectorAll('[data-dropruta]').forEach(z => drop(z, e => bulk(dragIds(e), t => MAC.sattRuta(t, +z.dataset.dropruta), QUAD[+z.dataset.dropruta])));
  el.querySelectorAll('[data-dropdag]').forEach(z => drop(z, e => bulk(dragIds(e), t => patch(t, { due: today() }), 'Flyttad till i dag')));
  el.querySelectorAll('[data-dropsec]').forEach(z => drop(z, e => {
    const sid = e.dataTransfer.getData('text/kc-sec');
    if (sid) return reorderSection(v.val, sid, z.dataset.dropsec);
    const id = e.dataTransfer.getData('text/kc-task'); if (id) assignSection(v.val, id, z.dataset.dropsec);
  }));
  el.querySelectorAll('[data-dropdone]').forEach(z => drop(z, e => { const id = e.dataTransfer.getData('text/kc-task'); if (id) completeAny(id); }));
  el.querySelectorAll('[data-colsec]').forEach(h => h.addEventListener('dragstart', e => { e.stopPropagation(); e.dataTransfer.setData('text/kc-sec', h.dataset.colsec); }));
}

const findOpen = id => (S.data?.tasks || []).find(t => t.id === id);

// ---------- utfälld uppgift: allt sparas direkt ----------
const patch = (t, p) => spara(findOpen(t.id) || t, p);   // en skrivning i taget per uppgift, med återställning om det inte går
function bindExpand(el) {
  const x = el.querySelector('.tpx'); if (!x) return;
  const t = findOpen(x.dataset.tpx); if (!t) return;
  const on = (sel, ev, fn) => x.querySelectorAll(sel).forEach(n => n.addEventListener(ev, fn));
  const meta = (key, val) => patch(t, { notes: setMetaLine(t.notes, key, val) });
  x.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { e.target.blur?.(); OPEN = null; emit('render'); } });
  const ta = x.querySelector('[data-xnotes]');
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(360, ta.scrollHeight + 2) + 'px'; }; grow();
  ta.addEventListener('input', grow);
  ta.addEventListener('blur', () => { const v = withBody(t.notes, ta.value); if (v !== String(t.notes || '')) patch(t, { notes: v }); });
  on('[data-xdue]', 'change', e => patch(t, { due: e.target.value || '' }));
  on('[data-xq]', 'click', e => patch(t, { due: e.currentTarget.dataset.xq }));
  on('[data-xtime]', 'change', e => { const v = e.target.value; const p = { notes: setMetaLine(t.notes, 'Klockan', v) }; if (v && !t.due) p.due = today(); patch(t, p); });
  on('[data-xdl]', 'change', e => patch(t, { notes: setDeadlineLine(t.notes, e.target.value || '') }));
  on('[data-xnotime]', 'click', () => meta('Klockan', ''));
  on('[data-xnodl]', 'click', () => patch(t, { notes: setDeadlineLine(t.notes, '') }));
  x.querySelectorAll('.xp.pk').forEach(l => l.addEventListener('click', e => { const i = l.querySelector('input'); try { i.showPicker?.(); } catch {} }));
  on('[data-xflag]', 'click', () => meta('Flagga', flagOf(t) ? '' : 'ja'));
  on('[data-xprio]', 'click', e => meta('Prioritet', ['', 'låg', 'medel', 'hög'][+e.currentTarget.dataset.xprio]));
  on('[data-xperson]', 'change', e => {
    const v = e.target.value.trim(); if (!v) return meta('Kontakt', '');
    const ps = people(), lv = v.toLowerCase();
    const hit = ps.find(q => (q.name || '').toLowerCase() === lv || (q.emails || []).some(e => e.toLowerCase() === lv)) || ps.find(q => (q.name || '').toLowerCase().startsWith(lv)) || (/^\S+@\S+\.\S+$/.test(v) ? { name: v, email: v } : null);
    if (!hit || !hit.email) { toast('Hittar ingen med det namnet – välj i listan eller skriv en e-postadress'); return emit('render'); }
    meta('Kontakt', contactLine({ name: hit.name || hit.email, email: hit.email }).replace(/^Kontakt:\s*/, ''));
  });
  on('[data-xlist]', 'change', e => moveToList(t.id, e.target.value, t._src));
  on('[data-xctx]', 'change', e => patch(t, { notes: setCtxLine(t.notes, e.target.value ? [e.target.value] : []) }));
  on('[data-xnoperson]', 'click', () => meta('Kontakt', ''));
  on('[data-xmark]', 'click', e => {
    const k = e.currentTarget.dataset.xmark;
    if (k === 'Fokus') { const on = inFocus(t); if (!on && allOpenAll().filter(x => !S.done[x.id] && inFocus(x)).length >= FOCUS_MAX) return toast(`Högst ${FOCUS_MAX} i fokus. Ta bort en först.`); return meta('Fokus', on ? '' : today()); }
    if (k === 'Blockerar') return meta(k, blocks(t) ? '' : 'ja');
    meta(k, (k === 'Viktig' ? importance(t) : urgency(t)).on ? 'nej' : 'ja');
  });
  on('[data-xstatus]', 'click', e => setStatus(t, e.currentTarget.dataset.xstatus));
  on('[data-xproj]', 'change', e => { let g = e.target.value; if (g === '+') { const n = prompt('Nytt projekt (kort namn, blir #TAGG):'); if (!n?.trim()) return emit('render'); g = '#' + n.trim().toUpperCase().replace(/[^0-9A-ZÅÄÖ_-]/g, ''); } setProject(t, g); });
  on('[data-xrecbtn]', 'click', () => recDlg(recurOf(t), r => setRecur(t, r || '')));
  on('[data-xurl]', 'change', e => { const v = e.target.value.trim(); meta('Länk', v && !/^https?:\/\//.test(v) ? 'https://' + v : v); });
  on('[data-xfull]', 'click', () => openTask(t.id, { allt: true }));
  on('[data-xclose]', 'click', () => { OPEN = null; emit('render'); });
  const sf = x.querySelector('[data-xsub]');
  if (sf) sf.onsubmit = async e => {
    e.preventDefault(); const inp = sf.querySelector('input'), title = inp.value.trim(); if (!title) return;
    if (t._src === 'apple') return toast('Deluppgifter går inte att skapa i Påminnelser härifrån');
    const tmp = { id: 'tmp' + Date.now(), title, notes: '', due: null, parent: t.id, listId: t.listId, list: t.list, _src: t._src, mode: t.mode, tags: [], pending: true, updated: new Date().toISOString(), position: '~' };
    S.data.tasks.push(tmp); emit('render'); setTimeout(() => document.querySelector('[data-xsub] input')?.focus(), 30);
    try { const r = await api('addTask', { title, listId: t.listId, parent: t.id }, true, t._src); if (r.parent === undefined) toast('Deluppgiften hamnade som egen uppgift – uppdatera Code.gs för äkta deluppgifter'); refresh(); }
    catch (err) { S.data.tasks = S.data.tasks.filter(q => q !== tmp); emit('render'); toast('Kunde inte spara – ' + err.message); }
  };
}

async function moveToList(id, listId, src) {
  const t = findOpen(id); if (!t || t.listId === listId) return;
  if (src && t._src !== src) return toast('Kan inte flytta mellan jobb och privat');
  const l = (S.data.taskLists || []).find(x => x.id === listId);
  const gammalt = t.id, ok = await spara(t, { listId });
  if (OPEN === gammalt) OPEN = t.id; if (SEL === gammalt) SEL = t.id;
  if (ok) toast('Flyttad till ' + cleanName(l?.title || 'listan'));
}

async function completeAny(id) {
  const t = findOpen(id); if (!t) return;
  if (!S.done[id]) await toggleDone(id);
}
async function completeRecurring(id) {
  return toggleDone(id);   // skapar nästa, och tar bort den igen om man ångrar sig
}
export async function reopen(id) {
  const t = doneList().find(x => x.id === id); if (!t) return;
  UNDONE[id] = true; emit('render');
  try { await completeTask(t, false); await undoNext(t); toast('Återöppnad'); await refresh(); delete UNDONE[id]; }
  catch (e) { delete UNDONE[id]; emit('render'); toast('Kunde inte återöppna – ' + e.message); }
}

// ---------- sektioner ----------
async function addSection(listId) {
  if (!listId) return;
  const name = prompt('Namn på sektionen:'); if (!name || !name.trim()) return;
  const c = structuredClone(secCfg(listId));
  c.sections.push({ id: uid(), name: name.trim() });
  saveSec(listId, c);
}
function sectionAction(listId, act, sid) {
  const c = structuredClone(secCfg(listId));
  const i = c.sections.findIndex(s => s.id === sid); if (i < 0) return;
  if (act === 'rename') { const n = prompt('Nytt namn:', c.sections[i].name); if (!n || !n.trim()) return; c.sections[i].name = n.trim(); }
  if (act === 'up' && i > 0) [c.sections[i - 1], c.sections[i]] = [c.sections[i], c.sections[i - 1]];
  if (act === 'down' && i < c.sections.length - 1) [c.sections[i + 1], c.sections[i]] = [c.sections[i], c.sections[i + 1]];
  if (act === 'del') { if (!confirm(`Ta bort sektionen "${c.sections[i].name}"? Uppgifterna ligger kvar i listan.`)) return; c.sections.splice(i, 1); Object.keys(c.assign).forEach(k => { if (c.assign[k] === sid) delete c.assign[k]; }); }
  saveSec(listId, c);
}
function reorderSection(listId, sid, targetSid) {
  if (!targetSid || sid === targetSid) return;
  const c = structuredClone(secCfg(listId));
  const from = c.sections.findIndex(s => s.id === sid), to = c.sections.findIndex(s => s.id === targetSid);
  if (from < 0 || to < 0) return;
  const [m] = c.sections.splice(from, 1); c.sections.splice(to, 0, m);
  saveSec(listId, c);
}
function assignSection(listId, taskId, sid) {
  const t = findOpen(taskId); if (!t || !listId) return;
  if (t.listId !== listId) return toast('Uppgiften ligger i en annan lista');
  const c = structuredClone(secCfg(listId));
  // städa bort tilldelningar för uppgifter som inte finns kvar
  const open = new Set((S.data.tasks || []).filter(x => x.listId === listId).map(x => x.id));
  Object.keys(c.assign).forEach(k => { if (!open.has(k)) delete c.assign[k]; });
  if (sid) c.assign[taskId] = sid; else delete c.assign[taskId];
  saveSec(listId, c);
}

// ---------- radmeny (upprepa, sektion, lista, ta bort) ----------
function rowMenu(btn, id, v) {
  closeMenu();
  const t = findOpen(id); if (!t) return;
  const rec = recurOf(t);
  const sc = secCfg(t.listId);
  const m = document.createElement('div');
  m.className = 'tpmenu';
  m.innerHTML = `<button data-m="open">Öppna</button>
    <div class="mh">Upprepa</div>${[['', 'Aldrig'], ...RULES].map(([k, l]) => `<button data-m="recur" data-v="${esc(k)}" class="${(rec || '') === k ? 'on' : ''}">${esc(l)}</button>`).join('')}<button data-m="recurc" class="${rec && !RULES.some(([k]) => k === rec) ? 'on' : ''}">${rec && !RULES.some(([k]) => k === rec) ? esc(labelRule(rec)) : 'Anpassad …'}</button>
    ${sc.sections.length ? `<div class="mh">Sektion</div><button data-m="sec" data-v="" class="${!sc.assign[id] ? 'on' : ''}">Utan sektion</button>${sc.sections.map(s => `<button data-m="sec" data-v="${esc(s.id)}" class="${sc.assign[id] === s.id ? 'on' : ''}">${esc(s.name)}</button>`).join('')}` : ''}
    <div class="mh">Flytta till lista</div>${lists().filter(l => l._src === t._src && l.id !== t.listId).map(l => `<button data-m="list" data-v="${esc(l.id)}"><i class="sw" style="--tc:${listColor(l)}"></i>${esc(cleanName(l.title))}</button>`).join('')}
    <div class="mh"></div><button data-m="del" class="danger">Ta bort</button>`;
  document.body.appendChild(m);
  const r = btn.getBoundingClientRect();
  m.style.top = Math.min(window.innerHeight - m.offsetHeight - 10, r.bottom + 4) + 'px';
  m.style.left = Math.max(10, Math.min(window.innerWidth - m.offsetWidth - 10, r.right - m.offsetWidth)) + 'px';
  m.addEventListener('click', async e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    closeMenu();
    const a = b.dataset.m, val = b.dataset.v;
    if (a === 'open') return openTask(id);
    if (a === 'sec') return assignSection(t.listId, id, val);
    if (a === 'list') return moveToList(id, val, t._src);
    if (a === 'recur') return setRecur(t, val);
    if (a === 'recurc') return recDlg(rec, r => setRecur(t, r || ''));
    if (a === 'del') {
      if (!confirm(`Ta bort "${cleanTitle(t.title)}"?`)) return;
      const i = S.data.tasks.indexOf(t); S.data.tasks.splice(i, 1); emit('render');
      try { await api('deleteTask', { listId: t.listId, taskId: t.id }, true, t._src); toast('Borttagen'); }
      catch (err) { S.data.tasks.splice(i, 0, t); emit('render'); toast('Kunde inte ta bort – ' + err.message); }
    }
  });
  setTimeout(() => document.addEventListener('click', closeMenu, { once: true }), 0);
}
function closeMenu() { $$('.tpmenu').forEach(x => x.remove()); }

async function setRecur(t, rule) {
  const before = t.notes;
  const notes = withRule(t.notes, normRule(rule));
  if (notes === (t.notes || '')) return;
  t.notes = notes; t.pending = true; emit('render');
  try {
    await api('updateTask', { listId: t.listId, taskId: t.id, notes, due: rule && !t.due ? today() : undefined }, true, t._src);
    if (rule && !t.due) t.due = today();
    t.pending = false; toast(rule ? labelRule(rule) : 'Upprepas inte'); emit('render');
  } catch (e) { t.notes = before; t.pending = false; emit('render'); toast('Kunde inte spara – ' + e.message); }
}

// ---------- smarta listor ----------
const RULE_KINDS = [['label', 'Etikett'], ['list', 'Lista'], ['date', 'Datum'], ['status', 'Status'], ['viktig', 'Viktig'], ['bradskande', 'Brådskande'], ['blockerar', 'Blockerar någon'], ['kontext', 'Kontext'], ['tid', 'Tid, högst'], ['kontakt', 'Har kontakt'], ['mail', 'Har mail']];
function ruleValueInput(r, i) {
  const o = (v, l) => `<option value="${esc(v)}" ${String(r.value) === v ? 'selected' : ''}>${esc(l)}</option>`;
  const flera = l => String(r.value).includes(',') ? o(String(r.value), l(String(r.value).split(',')).join(', ')) : '';   // flera värden sätts på telefonen, här visas de och kan bytas mot ett
  if (r.kind === 'kontext') return `<select data-rv="${i}">${flera(a => a)}${allContexts().map(c => o(c, c)).join('')}</select>`;
  if (r.kind === 'tid') return `<select data-rv="${i}">${[['0.25', '15 min'], ['0.5', '30 min'], ['1', '1 timme'], ['2', '2 timmar'], ['4', 'Halvdag']].map(([v, l]) => o(v, l)).join('')}</select>`;
  if (r.kind === 'label') return `<select data-rv="${i}">${flera(a => a.map(x => '#' + x))}${allTags().map(([g]) => o(g.slice(1), g)).join('')}</select>`;
  if (r.kind === 'list') return `<select data-rv="${i}">${lists().map(l => o(l.id, l.title)).join('')}</select>`;
  if (r.kind === 'date') {
    const pre = String(r.value).split(':')[0];
    return `<select data-rv="${i}" data-rdate>${[['forsenad', 'Försenad'], ['idag', 'Idag'], ['vecka', 'Kommande 7 dagar'], ['utan', 'Utan datum'], ['fore', 'Före…'], ['efter', 'Efter…']].map(([v, l]) => `<option value="${v}" ${pre === v ? 'selected' : ''}>${l}</option>`).join('')}</select>${pre === 'fore' || pre === 'efter' ? `<input type="date" data-rd="${i}" value="${esc(String(r.value).split(':')[1] || today())}">` : ''}`;
  }
  if (r.kind === 'status') return `<select data-rv="${i}">${flera(a => a.map(x => statuses().find(s => s.id === x)?.name || x))}${o('oppen', 'Väntar inte på andra')}${statuses().map(s => o(s.id, s.name)).join('')}${o('ingen', 'Utan status')}${o('aterkommande', 'Återkommande')}</select>`;
  return `<select data-rv="${i}">${o('ja', 'Ja')}${o('nej', 'Nej')}</select>`;
}
const defaultValue = k => k === 'label' ? (allTags()[0]?.[0] || '#').slice(1) : k === 'list' ? lists()[0]?.id || '' : k === 'date' ? 'forsenad' : k === 'status' ? 'oppen' : k === 'kontext' ? allContexts()[0] || '' : k === 'tid' ? '0.5' : 'ja';
let SM = null;
function editSmart(id) {
  const ex = (cfg().smart || []).find(x => x.id === id);
  SM = ex ? structuredClone(ex) : { id: uid(), name: '', op: 'and', rules: [{ kind: 'label', value: defaultValue('label') }] };
  let d = $('#tpSmartDlg');
  if (!d) {
    document.body.insertAdjacentHTML('beforeend', `<dialog id="tpSmartDlg" class="sheet"><form id="tpSmartForm">
      <h2>Smart lista</h2>
      <input id="smName" class="big-input" placeholder="Namn, t.ex. Mejl att svara på" required autocomplete="off">
      <div class="row smop"><span>Visa uppgifter som matchar</span><select id="smOp"><option value="and">alla regler (OCH)</option><option value="or">någon regel (ELLER)</option></select></div>
      <div id="smRules" class="smrules"></div>
      <button type="button" class="btn" id="smAdd">+ Regel</button>
      <p class="hint" id="smCount"></p>
      <div class="actions"><button type="button" class="ghost danger" id="smDel">Ta bort</button><span class="spacer"></span><button type="button" class="ghost" id="smCancel">Avbryt</button><button type="submit">Spara</button></div>
    </form></dialog>`);
    d = $('#tpSmartDlg');
    $('#smCancel').onclick = () => d.close();
    $('#smAdd').onclick = () => { SM.rules.push({ kind: 'date', value: 'forsenad' }); drawRules(); };
    $('#smOp').onchange = e => { SM.op = e.target.value; drawRules(); };
    $('#smDel').onclick = () => { if (!confirm('Ta bort den smarta listan?')) return; d.close(); const c = structuredClone(cfg()); c.smart = (c.smart || []).filter(x => x.id !== SM.id); saveCfg(c); go('uppgifter/alla'); };
    $('#tpSmartForm').onsubmit = e => {
      e.preventDefault();
      SM.name = $('#smName').value.trim() || 'Smart lista';
      const c = structuredClone(cfg()); c.smart ||= [];
      const i = c.smart.findIndex(x => x.id === SM.id);
      if (i >= 0) c.smart[i] = SM; else c.smart.push(SM);
      d.close(); saveCfg(c); go('uppgifter/' + encodeURIComponent('smart:' + SM.id));
    };
    $('#smRules').addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.rk) { const i = +t.dataset.rk; SM.rules[i] = { kind: t.value, value: defaultValue(t.value) }; }
      else if (t.dataset.rv) { const i = +t.dataset.rv; SM.rules[i].value = t.hasAttribute('data-rdate') && (t.value === 'fore' || t.value === 'efter') ? t.value + ':' + today() : t.value; }
      else if (t.dataset.rd) { const i = +t.dataset.rd; SM.rules[i].value = String(SM.rules[i].value).split(':')[0] + ':' + t.value; }
      drawRules();
    });
    $('#smRules').addEventListener('click', e => { const b = e.target.closest('[data-rdel]'); if (b) { SM.rules.splice(+b.dataset.rdel, 1); drawRules(); } });
  }
  $('#smName').value = SM.name; $('#smOp').value = SM.op; $('#smDel').hidden = !ex;
  drawRules();
  d.showModal();
}
function drawRules() {
  $('#smRules').innerHTML = SM.rules.map((r, i) => `<div class="smrule"><select data-rk="${i}">${RULE_KINDS.map(([k, l]) => `<option value="${k}" ${r.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select>${ruleValueInput(r, i)}<button type="button" data-rdel="${i}" aria-label="Ta bort regel">×</button></div>`).join('') || '<p class="hint">Inga regler – listan visar allt.</p>';
  const n = allOpen().filter(t => !SM.rules.length || (SM.op === 'or' ? SM.rules.some(r => ruleMatch(r, t)) : SM.rules.every(r => ruleMatch(r, t)))).length;
  $('#smCount').textContent = `${n} uppgifter matchar just nu.`;
}

// ---------- snabbtillägg ----------
let QP = null;
async function parser() {
  if (QP) return QP;
  try { const m = await import('../quickparse.js'); QP = m.parseQuick; } catch { QP = localParse; }
  return QP;
}
/** Reserv om quickparse.js saknas: datum, #etiketter och upprepning på svenska. */
function localParse(text, { now = new Date() } = {}) {
  let s = ' ' + text + ' ';
  const out = { title: '', date: null, time: null, tags: [], recur: null, people: [] };
  const take = re => { const m = re.exec(s); if (m) s = s.replace(m[0], ' '); return m; };
  out.tags = (text.match(TAG_RE) || []).filter(t => !isDateTag(t)).map(t => t.toUpperCase());
  const rec = take(/\s(varje dag|dagligen|vardagar|varje vardag|veckodagar|varje vecka|veckovis|varannan vecka|varje månad|månadsvis|varje år|årligen)\s/i);
  if (rec) out.recur = normRule(rec[1]);
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let m;
  if ((m = take(/\s(idag|i dag)\s/i))) out.date = ymd(d0);
  else if ((m = take(/\s(i övermorgon|övermorgon)\s/i))) out.date = ymd(addDays(d0, 2));
  else if ((m = take(/\s(imorgon|i morgon)\s/i))) out.date = ymd(addDays(d0, 1));
  else if ((m = take(/\snästa vecka\s/i))) out.date = ymd(addDays(monday(d0), 7));
  else if ((m = take(/\som (\d+) dagar?\s/i))) out.date = ymd(addDays(d0, +m[1]));
  else if ((m = take(/\s(\d{4}-\d{2}-\d{2})\s/))) out.date = m[1];
  else if ((m = take(/\s(\d{1,2})\/(\d{1,2})\s/))) { let d = new Date(d0.getFullYear(), +m[2] - 1, +m[1]); if (d < d0) d = new Date(d0.getFullYear() + 1, +m[2] - 1, +m[1]); out.date = ymd(d); }
  else if ((m = take(/\s(?:på\s)?(mån|tis|ons|tors|tor|fre|lör|sön)(dag|dagen)?\s/i))) {
    const idx = { mån: 1, tis: 2, ons: 3, tor: 4, tors: 4, fre: 5, lör: 6, sön: 0 }[m[1].toLowerCase()];
    let n = (idx - d0.getDay() + 7) % 7 || 7; out.date = ymd(addDays(d0, n));
  }
  if ((m = take(/\s(?:kl\.?\s?)(\d{1,2})(?:[:.](\d{2}))?\s/i))) out.time = `${m[1].padStart(2, '0')}:${m[2] || '00'}`;
  out.title = s.replace(TAG_RE, ' ').replace(/\s+/g, ' ').trim();
  return out;
}
let QPRESET = {};
async function openQuick(preset = {}) {
  QPRESET = preset;
  await parser();
  let d = $('#tpQuickDlg');
  if (!d) {
    document.body.insertAdjacentHTML('beforeend', `<dialog id="tpQuickDlg" class="sheet tpquick"><form id="tpQuickForm">
      <input id="tqText" class="big-input" placeholder="Ring Kim imorgon #PROJ varje vecka" autocomplete="off">
      <div class="tqprev" id="tqPrev"></div>
      <div class="row"><select id="tqList" aria-label="Lista"></select></div>
      <p class="hint">Datum (idag, imorgon, fre, 12/12, nästa vecka), #etiketter och upprepning (varje vecka) känns igen. ⏎ sparar.</p>
      <div class="actions"><span class="spacer"></span><button type="button" class="ghost" id="tqCancel">Avbryt</button><button type="submit">Lägg till</button></div>
    </form></dialog>`);
    d = $('#tpQuickDlg');
    $('#tqCancel').onclick = () => d.close();
    $('#tqText').oninput = drawPrev;
    $('#tqPrev').addEventListener('click', ev => { if (ev.target.closest('[data-tqmulti-clear]')) { MULTI = null; drawPrev(); $('#tqText').focus(); } });
    // Klistra in flera rader = flera uppgifter (som i TasksPro)
    $('#tqText').addEventListener('paste', ev => {
      const txt = (ev.clipboardData || window.clipboardData)?.getData('text') || '';
      const lines = txt.split(/\r?\n/).map(x => x.replace(/^\s*([-*•]|\[\s?\]|\d+[.)])\s*/, '').trim()).filter(Boolean);
      if (lines.length < 2) return;
      ev.preventDefault(); MULTI = lines; drawPrev();
    });
    $('#tpQuickForm').onsubmit = submitQuick;
  }
  $('#tqList').innerHTML = (S.data?.taskLists || []).map(l => `<option value="${esc(l.id)}" data-src="${esc(l._src)}">${esc(l.title)}</option>`).join('');
  const inbox = (S.data?.taskLists || []).find(l => /INBOX/i.test(l.title));
  $('#tqList').value = preset.listId || (CUR?.kind === 'lista' ? CUR.val : inbox?.id) || $('#tqList').value;
  MULTI = null;
  $('#tqText').value = CUR?.kind === 'tagg' ? ' #' + CUR.val : '';
  drawPrev();
  d.showModal(); setTimeout(() => { const i = $('#tqText'); i.focus(); i.setSelectionRange(0, 0); }, 30);
}
let MULTI = null;
function quickParse(text) {
  const { src, status, focus, svar } = statusIn(text != null ? text : $('#tqText').value);
  const pc = preCapture(src), raw = pc.text;
  const r = QP(raw, { kind: 'task', now: new Date() }) || {};
  if (!r.date && CUR?.kind === 'idag') r.date = today();
  r.title = String(r.title || '').replace(TAG_RE, ' ').replace(/\s+/g, ' ').trim();
  r.tags = [...new Set([...(r.tags || []), ...(raw.match(TAG_RE) || []).filter(t => !isDateTag(t))].map(t => t.toUpperCase()))];
  if (r.time && !pc.clock) { pc.clock = r.time; pc.notes = [pc.notes, 'Klockan: ' + r.time].filter(Boolean).join('\n'); }
  if (svar && !pc.contexts.length) { pc.contexts = ['Svara']; pc.notes = [pc.notes, 'Kontext: Svara'].filter(Boolean).join('\n'); }
  if (focus) pc.notes = [pc.notes, 'Fokus: ' + today()].filter(Boolean).join('\n');
  r.pc = pc; r.status = status;
  return r;
}
function drawPrev() {
  if (MULTI) { $('#tqPrev').innerHTML = `<span class="pv t">${MULTI.length} uppgifter från urklipp</span>${MULTI.slice(0, 6).map(l => `<span class="pv">${esc(l.slice(0, 50))}</span>`).join('')}${MULTI.length > 6 ? `<span class="pv">+${MULTI.length - 6}</span>` : ''}<button type="button" class="linkbtn" data-tqmulti-clear>Ångra</button>`; return; }
  const r = quickParse();
  $('#tqPrev').innerHTML = [
    r.title && `<span class="pv t">${esc(r.title)}</span>`,
    r.date && `<span class="pv">${esc(dayLabel(r.date))}${r.time ? ' ' + esc(r.time) : ''}</span>`,
    r.recur && `<span class="pv">↻ ${esc(r.recur)}</span>`,
    r.pc.person && `<span class="pv">@ ${esc(r.pc.person.name)}</span>`,
    r.status && `<span class="stc" style="--sc:${r.status.col}">${esc(r.status.name)}</span>`,
    r.pc.deadline && `<span class="pv">Deadline ${esc(dayLabel(r.pc.deadline))}</span>`,
    ...(r.tags || []).map(t => `<span class="tag" style="--tc:${tagColor(t)}">${esc(t.slice(1))}</span>`),
  ].filter(Boolean).join('');
}
async function submitQuick(e) {
  e.preventDefault();
  if (MULTI) {
    const lines = MULTI, extra = $('#tqText').value.trim(); MULTI = null;
    const opt = $('#tqList').selectedOptions[0], listId = $('#tqList').value, src = opt?.dataset.src || 'jobb';
    $('#tpQuickDlg').close();
    let n = 0;
    for (const l of lines) {
      const r = quickParse(l + (extra ? ' ' + extra : ''));
      const title = [r.title || l, ...(r.tags || [])].join(' ').trim();
      try { await api('addTask', { title, notes: r.pc.notes, due: r.date || '', listId }, true, src); n++; } catch (err) { toast('Stannade efter ' + n + ' – ' + err.message); break; }
    }
    toast(`${n} uppgifter tillagda`); refresh(); return;
  }
  const r = quickParse();
  const tags = (r.tags || []).map(t => t.startsWith('#') ? t.toUpperCase() : '#' + t.toUpperCase());
  const title = [String(r.title || $('#tqText').value.trim()).replace(/#[0-9A-Za-zÅÄÖåäö_-]+/g, '').replace(/\s{2,}/g, ' ').trim(), ...tags].join(' ').trim();
  if (!title) return;
  const recur = r.recur ? normRule(r.recur) : null;
  let notes = [r.pc.notes, recur ? 'Upprepa: ' + recur : ''].filter(Boolean).join('\n');
  const stw = r.status || (CUR?.kind === 'status' && CUR.val !== 'ingen' ? statuses().find(s => s.id === CUR.val) : null);
  if (stw) notes = setMetaLine(notes, 'Status', stw.name);
  const opt = $('#tqList').selectedOptions[0];
  const listId = $('#tqList').value, src = opt?.dataset.src || 'jobb';
  const due = r.date || (recur ? today() : '');
  $('#tpQuickDlg').close();
  try {
    const res = await api('addTask', { title, notes, due, listId }, true, src);
    toast('Tillagd');
    if (QPRESET.section && res.id) { const c = structuredClone(secCfg(listId)); c.assign[res.id] = QPRESET.section; saveSec(listId, c); }
    refresh();
  } catch (err) { toast('Kunde inte spara – ' + err.message); reopenDlg($('#tpQuickDlg')); }
}

// ---------- markera flera ----------
async function bulk(ids, fn, msg) {
  const ts = ids.map(findOpen).filter(Boolean); if (!ts.length) return;
  for (const t of ts) { try { await fn(t); } catch {} }
  if (msg) toast(msg);
}
function msBar(v) {
  if (!MS.size) return '';
  const ts = [...MS].map(findOpen).filter(Boolean); if (!ts.length) { MS.clear(); return ''; }
  const src = ts[0]._src, same = ts.every(t => t._src === src);
  const ls = lists().filter(l => l._src === src && !l.waiting);
  return `<div class="tpms" role="toolbar" aria-label="${ts.length} markerade">
    <b>${ts.length} ${ts.length === 1 ? 'vald' : 'valda'}</b>
    ${same ? `<label class="msb">${icon('all', 14)}<span>Lista</span><select data-ms="list"><option value="">Flytta till …</option>${ls.map(l => `<option value="${esc(l.id)}">${esc(cleanName(l.title))}</option>`).join('')}</select></label>` : ''}
    <label class="msb">${icon('target', 14)}<span>Status</span><select data-ms="status"><option value="">Status …</option>${statuses().map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}<option value="-">Ingen status</option></select></label>
    <label class="msb">${icon('folder', 14)}<span>Projekt</span><select data-ms="proj"><option value="">Projekt …</option>${projList().map(g => `<option value="${esc(g.tag)}">${esc(g.name)}</option>`).join('')}<option value="-">Inget projekt</option></select></label>
    <label class="msb">${icon('target', 14)}<span>Kontext</span><select data-ms="ctx"><option value="">Kontext …</option>${allContexts().map(c => `<option>${esc(c)}</option>`).join('')}<option value="-">Ingen kontext</option></select></label>
    <label class="msb pk">${icon('calendar', 14)}<span>Datum</span><input type="date" data-ms="due"></label>
    <button class="msb" data-msa="today">Idag</button>
    <button class="msb" data-msa="recur">${icon('repeat', 14)}<span>Upprepa</span></button>
    <button class="msb" data-msa="done">${icon('done', 14)}<span>Klar</span></button>
    <button class="msb danger" data-msa="del">${icon('trash', 14)}</button>
    <button class="msb x" data-msa="clear" aria-label="Avmarkera">${icon('x', 14)}</button>
  </div>`;
}
function bindMs(el) {
  const bar = el.querySelector('.tpms'); if (!bar) return;
  bar.querySelectorAll('select[data-ms]').forEach(s => s.onchange = () => { const v = s.value; if (v) msAction(s.dataset.ms, v); });
  bar.querySelector('input[data-ms=due]').onchange = e => e.target.value && msAction('due', e.target.value);
  bar.querySelector('.msb.pk').onclick = e => { try { e.currentTarget.querySelector('input').showPicker?.(); } catch {} };
  bar.querySelectorAll('[data-msa]').forEach(b => b.onclick = () => msAction(b.dataset.msa));
}
async function msAction(a, val) {
  const ids = [...MS], n = ids.length, ts = ids.map(findOpen).filter(Boolean);
  const done = msg => { if (msg) toast(msg); };
  if (a === 'clear') { MS.clear(); SELMODE = false; return emit('render'); }
  if (a === 'list') { await bulk(ids, t => moveToList(t.id, val, t._src)); return done(`${n} flyttade`); }
  if (a === 'status') { const s = val === '-' ? null : statuses().find(x => x.id === val); await bulk(ids, t => applyStatus(t, s)); return done(s ? `Status: ${s.name}` : 'Status borttagen'); }
  if (a === 'proj') { await bulk(ids, t => setProject(t, val === '-' ? '' : val)); return done(val === '-' ? 'Projekt borttaget' : 'Projekt: ' + val.slice(1)); }
  if (a === 'ctx') { await bulk(ids, t => patch(t, { notes: setCtxLine(t.notes, val === '-' ? [] : [val]) })); return done(val === '-' ? 'Kontext borttagen' : 'Kontext: ' + val); }
  if (a === 'due') { await bulk(ids, t => patch(t, { due: val })); return done('Datum: ' + dayLabel(val)); }
  if (a === 'today') { await bulk(ids, t => patch(t, { due: today() })); return done('Flyttade till idag'); }
  if (a === 'recur') return recDlg(ts.length === 1 ? recurOf(ts[0]) : null, r => bulk(ids, t => setRecur(t, r || '')));
  if (a === 'done') { MS.clear(); SELMODE = false; await bulk(ids, t => completeAny(t.id)); return done(`${n} avbockade`); }
  if (a === 'del') {
    if (!confirm(`Ta bort ${n} ${n === 1 ? 'uppgift' : 'uppgifter'}?`)) return;
    MS.clear(); SELMODE = false;
    for (const t of ts) { const i = S.data.tasks.indexOf(t); if (i >= 0) S.data.tasks.splice(i, 1); }
    emit('render');
    let bad = 0; for (const t of ts) { try { await api('deleteTask', { listId: t.listId, taskId: t.id }, true, t._src); } catch { bad++; S.data.tasks.push(t); } }
    emit('render'); return done(bad ? `${bad} gick inte att ta bort` : `${n} borttagna`);
  }
}

/* ---------- upprepa: anpassad regel som i Apple Påminnelser ---------- */
export function recDlg(cur, onPick) {
  document.querySelector('#recDlg')?.remove();
  const r = parseRule(cur) || { f: 'w', n: 1, days: [], mday: null, nth: null, wday: null, until: null, count: null };
  r.days ||= [];
  const d = document.createElement('dialog'); d.id = 'recDlg'; d.className = 'sheet recdlg'; document.body.appendChild(d);
  let end = r.until ? 'date' : r.count ? 'count' : 'never', mmode = r.nth ? 'nth' : 'day';
  const unit = { d: ['dag', 'dagar'], w: ['vecka', 'veckor'], m: ['månad', 'månader'], y: ['år', 'år'] };
  const mk = () => fmtRule({ ...r, until: end === 'date' ? (r.until || ymd(addDays(new Date(), 90))) : null, count: end === 'count' ? (r.count || 5) : null, nth: r.f === 'm' && mmode === 'nth' ? (r.nth || 1) : null, wday: r.f === 'm' && mmode === 'nth' ? (r.wday || 1) : null, mday: r.f === 'm' && mmode === 'day' ? r.mday : null, days: r.f === 'w' ? r.days : [] });
  const draw = () => {
    const rule = mk();
    const nx = nextDate(today(), rule);
    d.innerHTML = `<form method="dialog" class="rec-in">
      <header><b>Upprepa</b><span class="sp"></span><button value="x" class="qb icon" aria-label="Stäng">${icon('x', 15)}</button></header>
      <div class="rec-pre">${RULES.map(([k, l]) => `<button type="button" data-pre="${esc(k)}" class="${k === fmtRule({ ...parseRule(rule), until: null, count: null }) ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>
      <div class="rec-h">Anpassad</div>
      <div class="rec-card">
        <div class="rec-row"><span>Frekvens</span><div class="rec-seg">${[['d', 'Dag'], ['w', 'Vecka'], ['m', 'Månad'], ['y', 'År']].map(([k, l]) => `<button type="button" data-f="${k}" class="${r.f === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="rec-row"><span>Var</span><div class="rec-step"><button type="button" data-n="-1" aria-label="Färre">−</button><b>${r.n}</b><button type="button" data-n="1" aria-label="Fler">+</button><em>${unit[r.f][r.n === 1 ? 0 : 1]}</em></div></div>
        ${r.f === 'w' ? `<div class="rec-days">${WD.map((w, i) => `<button type="button" data-wd="${i + 1}" class="${r.days.includes(i + 1) ? 'on' : ''}">${w.slice(0, 2)}</button>`).join('')}</div>` : ''}
        ${r.f === 'm' ? `<div class="rec-row"><span></span><div class="rec-seg"><button type="button" data-mm="day" class="${mmode === 'day' ? 'on' : ''}">Datum</button><button type="button" data-mm="nth" class="${mmode === 'nth' ? 'on' : ''}">Veckodag</button></div></div>
          ${mmode === 'day' ? `<div class="rec-mdays">${Array.from({ length: 31 }, (_, i) => `<button type="button" data-md="${i + 1}" class="${(r.mday || parseYmd(today()).getDate()) === i + 1 ? 'on' : ''}">${i + 1}</button>`).join('')}</div>`
            : `<div class="rec-row"><span>Den</span><div class="rec-sel"><select data-nth>${[[1, 'första'], [2, 'andra'], [3, 'tredje'], [4, 'fjärde'], [-1, 'sista']].map(([v, l]) => `<option value="${v}" ${(r.nth || 1) === v ? 'selected' : ''}>${l}</option>`).join('')}</select><select data-wday>${['måndagen', 'tisdagen', 'onsdagen', 'torsdagen', 'fredagen', 'lördagen', 'söndagen'].map((l, i) => `<option value="${i + 1}" ${(r.wday || 1) === i + 1 ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>`}` : ''}
      </div>
      <div class="rec-h">Sluta upprepa</div>
      <div class="rec-card">
        <div class="rec-row"><div class="rec-seg wide">${[['never', 'Aldrig'], ['date', 'Datum'], ['count', 'Antal gånger']].map(([k, l]) => `<button type="button" data-end="${k}" class="${end === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        ${end === 'date' ? `<div class="rec-row"><span>Sista dag</span><input type="date" data-until value="${esc(r.until || ymd(addDays(new Date(), 90)))}"></div>` : ''}
        ${end === 'count' ? `<div class="rec-row"><span>Gånger till</span><div class="rec-step"><button type="button" data-c="-1">−</button><b>${r.count || 5}</b><button type="button" data-c="1">+</button></div></div>` : ''}
      </div>
      <p class="rec-sum">${icon('repeat', 13)} ${esc(labelRule(rule))}${nx ? ` · nästa ${esc(dayLabel(nx))}` : ''}</p>
      <footer>${cur ? '<button type="button" class="btn" data-off>Upprepa inte</button>' : ''}<span class="sp"></span><button value="x" class="btn">Avbryt</button><button type="button" class="btn solid" data-save>Spara</button></footer>
    </form>`;
    const q = (s, fn) => d.querySelectorAll(s).forEach(b => b.onclick = () => { fn(b); draw(); });
    q('[data-pre]', b => { Object.assign(r, parseRule(b.dataset.pre)); r.days ||= []; mmode = 'day'; });
    q('[data-f]', b => { r.f = b.dataset.f; if (r.f !== 'w') r.days = []; });
    q('[data-n]', b => { r.n = Math.max(1, Math.min(99, r.n + +b.dataset.n)); });
    q('[data-wd]', b => { const w = +b.dataset.wd; r.days = r.days.includes(w) ? r.days.filter(x => x !== w) : [...r.days, w].sort((a, b2) => a - b2); });
    q('[data-mm]', b => { mmode = b.dataset.mm; });
    q('[data-md]', b => { r.mday = +b.dataset.md; });
    q('[data-end]', b => { end = b.dataset.end; });
    q('[data-c]', b => { r.count = Math.max(1, (r.count || 5) + +b.dataset.c); });
    d.querySelector('[data-nth]')?.addEventListener('change', e => { r.nth = +e.target.value; draw(); });
    d.querySelector('[data-wday]')?.addEventListener('change', e => { r.wday = +e.target.value; draw(); });
    d.querySelector('[data-until]')?.addEventListener('change', e => { r.until = e.target.value; afterPress('upprepa', draw); });
    d.querySelector('[data-off]')?.addEventListener('click', () => { d.close(); onPick(''); });
    d.querySelector('[data-save]').onclick = () => { d.close(); onPick(mk()); };
  };
  draw();
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  d.showModal();
}

// ---------- tangentbord ----------
export function key(e) {
  const k = e.key;
  if (k === 'ArrowDown' || k === 'ArrowUp') {
    e.preventDefault();
    if (!ORDER.length) return;
    const i = ORDER.indexOf(SEL);
    SEL = ORDER[k === 'ArrowDown' ? Math.min(ORDER.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1)]; if (OPEN && isDeskU()) OPEN = SEL;
    emit('render');
    document.querySelector(`:is(.tprow, .mkr)[data-task="${CSS.escape(SEL)}"]`)?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (k === 'Escape') { if (MS.size || SELMODE) { MS.clear(); SELMODE = false; } else if (OPEN) OPEN = null; else SEL = null; emit('render'); return; }
  if ((e.metaKey || e.ctrlKey) && k.toLowerCase() === 'a') { e.preventDefault(); ORDER.forEach(x => MS.add(x)); return emit('render'); }
  if (MS.size && (k === 'Backspace' || k === 'Delete')) { e.preventDefault(); return msAction('del'); }
  if (k === 'Enter' && SEL && !e.target.closest('button')) { e.preventDefault(); OPEN = OPEN === SEL ? null : SEL; return emit('render'); }
  if (k === 'f' && SEL) { const t = findOpen(SEL); if (t) { e.preventDefault(); return patch(t, { notes: setMetaLine(t.notes, 'Flagga', flagOf(t) ? '' : 'ja') }); } }
  if (k === 'a' || k === 'i') { e.preventDefault(); return openQuick(); }
  if (k === 'h') { setPref('t2_done', !showDone()); return emit('render'); }
  if (k === 'l') { setPref('t2_view:' + (CUR?.raw || ''), 'lista'); return emit('render'); }
  if (k === 'b') { setPref('t2_view:' + (CUR?.raw || ''), 'tavla'); return emit('render'); }
  if (k === 's') { e.preventDefault(); const d = document.querySelector('.tpopts'); if (d) { d.open = true; POPOPEN = true; } return document.querySelector('[data-t2q]')?.focus(); }
  if (!SEL) return;
  const t = findOpen(SEL);
  if (k === ' ') { e.preventDefault(); if (!t) return reopen(SEL); return recurOf(t) ? completeRecurring(SEL) : import('../ui.js').then(m => m.toggleDone(SEL)); }
  if (k === 'e' && t) { e.preventDefault(); return openTask(SEL); }
  if ((k === 'x' || k === 'Backspace' || k === 'Delete') && t) {
    e.preventDefault();
    if (!confirm(`Ta bort "${cleanTitle(t.title)}"?`)) return;
    const i = S.data.tasks.indexOf(t); S.data.tasks.splice(i, 1); SEL = ORDER[ORDER.indexOf(t.id) + 1] || null; emit('render');
    api('deleteTask', { listId: t.listId, taskId: t.id }, true, t._src).then(() => toast('Borttagen')).catch(err => { S.data.tasks.splice(i, 0, t); emit('render'); toast('Kunde inte ta bort – ' + err.message); });
  }
}

export function context(args) {
  const v = parseView(args?.[0]);
  const list = viewTasks(v).slice(0, 40);
  return `Uppgifter – ${viewTitle(v)}:\n` + list.map(t => `- ${t.title}${t.due ? ' (' + t.due + ')' : ''} [${t.list}]${recurOf(t) ? ' ↻' + recurOf(t) : ''}`).join('\n');
}

/* ---------- Anpassa smarta listor: vilka finns, vilka är stora rutor, i vilken ordning ---------- */
function editTiles() {
  const c0 = structuredClone(cfg());
  let tiles = tileKeys().slice(), hide = hiddenKeys().slice(), sts = structuredClone(statuses());
  const allK = () => [...Object.keys(TILE_DEF), ...(c0.smart || []).map(x => 'smart:' + x.id), ...sts.map(s => 'status:' + s.id), ...lists().filter(l => !isConsume(l) && !/INBOX/i.test(l.title)).map(l => 'lista:' + l.id)];
  const filt = k => !k.includes(':') || k.startsWith('smart:');
  document.querySelector('#tpTilesDlg')?.remove();
  const d = document.createElement('dialog'); d.id = 'tpTilesDlg'; d.className = 'sheet tptiles-dlg'; document.body.appendChild(d);
  const draw = () => {
    const order = [...tiles, ...allK().filter(k => !tiles.includes(k))];
    d.innerHTML = `<form method="dialog"><h2>Anpassa Uppgifter</h2><p class="tpt-hint">${isDeskU() ? 'Bocka i det som ska synas i spalten till vänster. Nålen och pilarna styr de stora rutorna på iPad och i smala fönster.' : 'Översta raden är dina stora rutor: fäst smarta listor, statusar eller listor där. Pilarna ändrar ordningen. Du kan också fästa direkt med nålen som syns när du håller muspekaren över ett val.'}</p>
      <div class="tpt-list">${order.map(k => { const [l, ic, col] = tileInfo(k), big = tiles.includes(k), shown = !hide.includes(k); return `<div class="tpt-r ${shown ? '' : 'off'}">
        <span class="tpdt-ic" style="--rc:${col}">${icon(ic, 13)}</span><span class="tpt-l">${esc(l)}</span>
        ${filt(k) ? `<label><input type="checkbox" data-tshow="${esc(k)}" ${shown ? 'checked' : ''}> Visa</label>` : `<span class="tpt-kind">${k.startsWith('status:') ? 'Status' : 'Lista'}</span>`}
        <label><input type="checkbox" data-tbig="${esc(k)}" ${big ? 'checked' : ''} ${shown ? '' : 'disabled'}> Fäst överst</label>
        <span class="tpt-mv">${big ? `<button type="button" data-tup="${esc(k)}" aria-label="Flytta upp">${icon('up', 12)}</button>` : ''}</span>
        ${k.startsWith('smart:') ? `<button type="button" class="tpt-ed" data-tedit="${esc(k.slice(6))}">Ändra</button>` : '<span></span>'}</div>`; }).join('')}</div>
      <h3 class="tpt-h3">! Statusar</h3><p class="tpt-hint">Byt namn, färg och ordning. Skriv !namn när du lägger till en uppgift för att sätta status direkt.</p>
      <div class="tpt-st">${sts.map((s, i) => `<div class="tpt-sr"><input type="color" data-scol="${i}" value="${esc(s.col)}" aria-label="Färg"><input data-sname="${i}" value="${esc(s.name)}" aria-label="Namn"><input data-shint="${i}" value="${esc(s.hint || '')}" placeholder="Beskrivning" aria-label="Beskrivning"><button type="button" data-sup="${i}" aria-label="Flytta upp" ${i ? '' : 'disabled'}>${icon('up', 12)}</button><button type="button" data-sdel="${i}" aria-label="Ta bort">×</button></div>`).join('')}
        <div class="row"><button type="button" class="btn" data-snew>+ Ny status</button><button type="button" class="btn" data-sreset>Förslag (GTD)</button></div></div>
      <div class="row"><button type="button" class="btn" data-tnew>+ Ny smart lista</button><span class="sp"></span><button type="button" class="btn" data-treset>Standard</button><button class="btn solid" data-tsave>Spara</button></div></form>`;
  };
  d.addEventListener('input', e => { const t = e.target; if (t.dataset.sname) sts[+t.dataset.sname].name = t.value; if (t.dataset.shint) sts[+t.dataset.shint].hint = t.value; if (t.dataset.scol) sts[+t.dataset.scol].col = t.value; });
  d.addEventListener('change', e => {
    const t = e.target, k = t.dataset.tshow || t.dataset.tbig; if (!k) return;
    if (t.dataset.tshow) { hide = t.checked ? hide.filter(x => x !== k) : [...hide, k]; if (!t.checked) tiles = tiles.filter(x => x !== k); }
    if (t.dataset.tbig) tiles = t.checked ? [...tiles, k] : tiles.filter(x => x !== k);
    draw();
  });
  d.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.sup) { const i = +b.dataset.sup; [sts[i - 1], sts[i]] = [sts[i], sts[i - 1]]; return draw(); }
    if (b.dataset.sdel) { sts.splice(+b.dataset.sdel, 1); return draw(); }
    if (b.hasAttribute('data-snew')) { sts.push({ id: 's' + uid(), name: 'Ny status', col: '#00B386', hint: '' }); draw(); return d.querySelector(`[data-sname="${sts.length - 1}"]`)?.select(); }
    if (b.hasAttribute('data-sreset')) { sts = structuredClone(STATUS_DEF); return draw(); }
    if (b.dataset.tup) { const i = tiles.indexOf(b.dataset.tup); if (i > 0) { [tiles[i - 1], tiles[i]] = [tiles[i], tiles[i - 1]]; draw(); } }
    else if (b.dataset.tedit) { d.close(); editSmart(b.dataset.tedit); }
    else if (b.hasAttribute('data-tnew')) { d.close(); editSmart(null); }
    else if (b.hasAttribute('data-treset')) { tiles = DEF_TILES.slice(); hide = ['vecka', 'utandatum', 'flaggade']; draw(); }
    else if (b.hasAttribute('data-tsave')) { const c = structuredClone(cfg()); c.tiles = tiles; c.hide = hide; c.tv2 = true; c.statuses = sts.filter(s => s.name.trim()).map(s => ({ ...s, name: s.name.trim() })); saveCfg(c); }
  });
  draw(); d.showModal();
}
