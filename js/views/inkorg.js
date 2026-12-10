/* INKORG – navet. Allt som landat och behöver en plats: uppgifter och påminnelser i inkorgslistorna,
   anteckningar i inkorgsmappen, mejl i inkorgen (öppnas i MailPro) och det du sparat för att läsa, titta,
   lyssna på eller köpa. Rutorna överst är filter; listan under visar det valda. Målet är inkorg noll. */
import { S, api, emit, refresh, esc, toast, ymd, addDays, todayStr, tasks, notes, cleanName, cleanTitle, relTime, modeCls, dayLabel, initials, contactByEmail, store } from '../core.js';
import { taskRow, head } from '../ui.js';
import { icon } from '../icons.js';
import { mailInbox, readingMail, loading, errorOf, FACK, fackOf, fackItems, urlOf, siteOf, strayLink, fileStray } from '../navet.js';

const isInboxList = l => /INBOX|inkorg/i.test(l || '');
const inboxAll = () => tasks().filter(t => isInboxList(t.list) && !S.done[t.id] && !t.due && !t.waiting);
/** Uppgifter i inkorgen, utom delade länkar – de visas under Sparat och flyttas till rätt fack. */
export const inboxTasks = () => inboxAll().filter(t => !strayLink(t));
export const strayLinks = () => inboxAll().filter(t => strayLink(t));
export const inboxNotes = () => notes().filter(n => /^\W*(inbox|inkorg)\b/i.test(cleanName(n.folder || '')));
export const inboxCount = () => S.data ? inboxTasks().length + inboxNotes().length + strayLinks().length : 0;

function monday() { const d = new Date(); return ymd(addDays(d, ((8 - d.getDay()) % 7) || 7)); }
export async function setDue(id, due) {
  const t = (S.data?.tasks || []).find(x => x.id === id); if (!t) return;
  t.due = due; t.pending = true; emit('render');
  try { await api('updateTask', { listId: t.listId, taskId: t.id, due }, true, t._src); t.pending = false; toast(due ? 'Planerad' : 'Sparad'); refresh(); }
  catch (e) { toast('Gick inte – ' + e.message); refresh(); }
}

const FILTERS = [
  { key: 'alla', label: 'Allt', icon: 'inbox' },
  { key: 'uppgifter', label: 'Uppgifter', icon: 'check' },
  { key: 'mejl', label: 'Mejl', icon: 'mail' },
  { key: 'anteckningar', label: 'Anteckningar', icon: 'note' },
  { key: 'sparat', label: 'Sparat', icon: 'book' },
];
let OPEN = '';   // uppgiften vars sorteringsknappar visas

const mailIsMine = t => modeCls(t.mode) !== null;
function mailRow(t) {
  const c = contactByEmail(t.fromEmail);
  return `<a class="ik2-row ik2-mail ${t.unread ? 'unread' : ''} ${modeCls(t.mode) || ''}" href="${esc(t.url)}" title="Öppna i MailPro">
    <span class="ik2-av" style="${c?.color ? `--av:${c.color}` : ''}">${esc(initials(c?.name || t.from))}</span>
    <span class="ik2-main"><span class="ik2-top"><b>${esc(c?.name || t.from)}</b><span>${esc(relTime(t.date))}</span></span>
      <span class="ik2-t">${esc(t.subject)}${t.count > 1 ? ` <i class="ml-n">${t.count}</i>` : ''}</span>
      <span class="ik2-s">${esc(t.snippet)}</span></span>
    <span class="ik2-go" aria-hidden="true">${icon('out', 14)}</span></a>`;
}
function noteRow(n) {
  return `<a class="ik2-row" href="#/anteckning/${encodeURIComponent(n.id)}"><span class="ik2-ic">${icon('note', 16)}</span>
    <span class="ik2-main"><span class="ik2-t">${esc(n.title)}</span><span class="ik2-s">${esc(String(n.excerpt || '').replace(/^.*\n/, '').slice(0, 140))}</span></span>
    <span class="ik2-when">${n.modified ? esc(relTime(n.modified)) : ''}</span></a>`;
}
function savedRow(t, f) {
  const u = urlOf(t);
  return `<a class="ik2-row" href="#/las/${f.key}/${encodeURIComponent(t.id)}"><span class="ik2-ic">${icon(f.icon, 16)}</span>
    <span class="ik2-main"><span class="ik2-t">${esc(cleanTitle(t.title))}</span><span class="ik2-s">${esc(f.label)}${u ? ' · ' + esc(siteOf(u)) : ''}</span></span><button class="ik2-arch" data-arch="${esc(t.id)}" title="Klar – arkivera" aria-label="Arkivera länken">${icon('done', 15)}</button></a>`;
}
function strayRow(t) {
  const st = strayLink(t), f = fackOf(st.fack);
  return `<div class="ik2-row ik2-stray"><span class="ik2-ic">${icon(f.icon, 16)}</span>
    <span class="ik2-main"><a class="ik2-t" href="${esc(st.url)}" target="_blank" rel="noopener">${esc(st.title || siteOf(st.url))}</a><span class="ik2-s">${esc(st.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 70))}</span></span>
    <span class="ik2-fk" role="group" aria-label="Spara i">${FACK.map(x => `<button data-stray="${esc(t.id)}" data-f="${x.key}" class="${x.key === st.fack ? 'on' : ''}" title="${esc(x.label)}">${icon(x.icon, 14)}<span>${esc(x.short)}</span></button>`).join('')}</span><button class="ik2-arch" data-arch="${esc(t.id)}" title="Klar – arkivera" aria-label="Arkivera länken">${icon('done', 15)}</button></div>`;
}
function letterRow(t) {
  return `<a class="ik2-row ${modeCls(t.mode) || ''}" href="#/las/brev/${encodeURIComponent(t._src)}/${encodeURIComponent(t.id)}"><span class="ik2-ic">${icon('mail', 16)}</span>
    <span class="ik2-main"><span class="ik2-t">${esc(t.subject)}</span><span class="ik2-s">Nyhetsbrev · ${esc(t.from)}</span></span>
    <span class="ik2-when">${esc(relTime(t.date))}</span></a>`;
}
function taskBlock(t, lists) {
  const open = OPEN === t.id;
  return `<div class="ik2-task ${open ? 'open' : ''}">${taskRow(t)}
    <button class="ik2-sort" data-sort="${esc(t.id)}" aria-expanded="${open}" title="Ge en plats">${icon(open ? 'x' : 'right', 14)}<span>${open ? 'Stäng' : 'Ge en plats'}</span></button>
    ${open ? `<div class="ik2-act">
      <button data-due="${todayStr()}" data-id="${esc(t.id)}">Idag</button><button data-due="${ymd(addDays(new Date(), 1))}" data-id="${esc(t.id)}">Imorgon</button><button data-due="${monday()}" data-id="${esc(t.id)}">Nästa vecka</button>
      <select data-move="${esc(t.id)}" aria-label="Flytta till lista"><option value="">Till lista …</option>${lists.filter(l => l._src === t._src).map(l => `<option value="${esc(l.id)}">${esc(cleanName(l.title))}</option>`).join('')}</select></div>` : ''}</div>`;
}

export function render(el, args = []) {
  if (!S.data) { el.innerHTML = head('Inkorg') + '<p class="empty">Ingen data än.</p>'; return; }
  const f = FILTERS.some(x => x.key === args[0]) ? args[0] : store.get('ik_filter', 'alla');
  const ts = inboxTasks(), ns = inboxNotes(), ms = mailInbox().filter(mailIsMine), ls = readingMail().filter(mailIsMine);
  const saved = FACK.map(k => ({ f: k, items: fackItems(k.key) }));
  const strays = strayLinks();
  const nSaved = saved.reduce((a, x) => a + x.items.length, 0) + ls.length + strays.length;
  const count = { alla: ts.length + ns.length + ms.length + nSaved, uppgifter: ts.length, mejl: ms.length, anteckningar: ns.length, sparat: nSaved };
  const lists = (S.data.taskLists || []).filter(l => !isInboxList(l.title) && modeCls(l.mode) !== null);
  const sec = (key, title, ic, n, body, extra = '') => `<section class="bt ik2-sec" data-sec="${key}"><header class="mp-h"><span class="mp-ic">${icon(ic, 15)}</span><h3>${title}</h3>${n ? `<span class="mp-n">${n}</span>` : ''}<span class="sp"></span>${extra}</header><div class="bt-b">${body}</div></section>`;
  const none = (txt, ic) => `<div class="mp-empty">${icon(ic, 20)}<span>${txt}</span></div>`;
  const mailErr = errorOf('mailInbox');
  const mailBody = ms.length ? ms.slice(0, f === 'mejl' ? 40 : 6).map(mailRow).join('') + (f !== 'mejl' && ms.length > 6 ? `<a class="oc-more" href="#/inkorg/mejl">${ms.length - 6} till</a>` : '')
    : loading('mailInbox') ? none('Hämtar mejlen …', 'mail')
    : /okänd action/.test(mailErr) ? none('Lägg in den nya backend-koden för att se mejlen här.', 'mail')
    : mailErr ? none('Kunde inte hämta mejlen.', 'mail') : none('Inget i mejlinkorgen', 'done');
  const taskBody = ts.slice(0, f === 'uppgifter' ? 60 : 8).map(t => taskBlock(t, lists)).join('') + (f !== 'uppgifter' && ts.length > 8 ? `<a class="oc-more" href="#/inkorg/uppgifter">${ts.length - 8} till</a>` : '') || none('Inga osorterade uppgifter', 'done');
  const noteBody = ns.map(noteRow).join('') || none('Inga anteckningar i inkorgen', 'note');
  const strayBody = strays.length ? `<div class="ik2-strayhead"><span>${strays.length === 1 ? 'En delad länk' : strays.length + ' delade länkar'} att lägga i rätt fack</span><button class="btn sm" data-strayall>Lägg alla där KC föreslår</button></div>${strays.map(strayRow).join('')}` : '';
  const savedBody = strayBody + [...ls.slice(0, 6).map(letterRow), ...saved.flatMap(x => x.items.slice(0, f === 'sparat' ? 20 : 3).map(t => savedRow(t, x.f)))].join('')
    || none('Inget sparat. Dela en länk till KC från iPhone, eller klistra in den i Fånga.', 'book');
  const parts = {
    uppgifter: () => sec('uppgifter', 'Uppgifter och påminnelser', 'check', ts.length, taskBody, `<button class="qb icon sm" data-inew title="Fånga">${icon('plus', 14)}</button>`),
    mejl: () => sec('mejl', 'Mejl', 'mail', ms.length, mailBody, `<span class="mp-hint">Öppnas i MailPro</span>`),
    anteckningar: () => sec('anteckningar', 'Anteckningar', 'note', ns.length, noteBody),
    sparat: () => sec('sparat', 'Sparat att läsa, titta, lyssna, köpa', 'book', nSaved, savedBody, `<a class="qb icon sm" href="#/las" title="Öppna läslistan">${icon('out', 13)}</a>`),
  };
  const order = f === 'alla' ? ['uppgifter', 'mejl', 'sparat', 'anteckningar'] : [f];
  const total = count.alla;
  el.innerHTML = `<div class="os mp bento ik2">` + head('Inkorg', total ? `${total} saker att ge en plats` : 'Inkorg noll', `<button class="btn solid" data-inew>${icon('plus', 14)} Fånga</button>`) +
    `<nav class="ik2-tiles" aria-label="Filter">${FILTERS.map(x => `<a class="ik2-tile ${x.key === f ? 'on' : ''}" href="#/inkorg/${x.key}" data-filter="${x.key}"><span class="ik2-tk">${icon(x.icon, 14)}${x.label}</span><b class="num">${count[x.key]}</b></a>`).join('')}</nav>
    <div class="ik2-cols ${order.length === 1 ? 'one' : ''}">${order.map(k => parts[k]()).join('')}</div></div>`;
  el.querySelectorAll('[data-filter]').forEach(a => a.addEventListener('click', () => store.set('ik_filter', a.dataset.filter)));
  el.querySelectorAll('[data-sort]').forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); OPEN = OPEN === b.dataset.sort ? '' : b.dataset.sort; emit('render'); });
  el.querySelectorAll('[data-due]').forEach(b => b.onclick = e => { e.stopPropagation(); OPEN = ''; setDue(b.dataset.id, b.dataset.due); });
  el.querySelectorAll('[data-move]').forEach(s => { s.onclick = e => e.stopPropagation(); s.onchange = async () => {
    const t = (S.data.tasks || []).find(x => x.id === s.dataset.move); if (!t || !s.value) return;
    const l = (S.data.taskLists || []).find(x => x.id === s.value); OPEN = '';
    try { await api('updateTask', { listId: t.listId, taskId: t.id, newListId: s.value }, true, t._src); toast('Flyttad till ' + cleanName(l?.title || 'listan')); refresh(); } catch (e) { toast('Gick inte – ' + e.message); }
  }; });
  el.querySelectorAll('[data-inew]').forEach(b => b.onclick = () => import('../ui.js').then(m => m.openAdd('task')));
  import('./las.js').then(m => m.bindArchive(el));
  const fileOne = async (t, f) => { try { await fileStray(t, f); } catch (e) { toast(/okänd action/.test(e.message) ? 'Lägg in den nya backend-koden först, så kan KC skapa facken.' : 'Gick inte – ' + e.message); } };
  el.querySelectorAll('[data-stray]').forEach(b => b.onclick = e => { e.preventDefault(); const t = (S.data.tasks || []).find(x => x.id === b.dataset.stray); if (t) { b.closest('.ik2-stray').style.opacity = .4; fileOne(t, b.dataset.f); } });
  el.querySelector('[data-strayall]')?.addEventListener('click', async e => { e.target.disabled = true; for (const t of strayLinks()) await fileOne(t, strayLink(t).fack); });
}
export function context() {
  const ts = inboxTasks(), ms = mailInbox().filter(mailIsMine);
  return `Min inkorg: ${ts.length} osorterade uppgifter: ${ts.slice(0, 30).map(t => t.title).join('; ')}. Mejl i inkorgen: ${ms.slice(0, 20).map(t => `${t.from}: ${t.subject}`).join('; ')}. Anteckningar i inkorgen: ${inboxNotes().map(n => n.title).join('; ')}.`;
}
