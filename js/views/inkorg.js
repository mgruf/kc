/* INKORG – navet. Allt som landat och behöver en plats: olästa meddelanden från Beeper (WhatsApp, Messenger,
   Instagram, iMessage/SMS, Google Chat …), uppgifter och påminnelser i inkorgslistorna,
   anteckningar i inkorgsmappen, mejl i inkorgen (öppnas i MailPro) och det du sparat för att läsa, titta,
   lyssna på eller köpa. Rutorna överst är filter; listan under visar det valda. Målet är inkorg noll. */
import { statusOf, S, api, emit, refresh, esc, toast, ymd, addDays, todayStr, tasks, notes, cleanName, cleanTitle, relTime, modeCls, dayLabel, initials, contactByEmail, store } from '../core.js';
import { taskRow, head } from '../ui.js';
import { icon } from '../icons.js';
import { setNotifySource, notifType } from '../notify.js';
import { beeperChats, beeperState, beeperPossible, beeperRead, beeperOpen, beeperTask, reloadBeeper, setBeeperToken, addInboxTask } from '../beeper.js';
import { openMail, openDeck, mailAct, isHandled, cleanMailText, MP_ACTS, OPS, moreSheet, mpAv, mailTime, mailDay } from '../triage.js';
import { mailInbox, readingMail, loading, errorOf, FACK, fackOf, fackItems, urlOf, siteOf, strayLink, fileStray } from '../navet.js';

const isInboxList = l => /INBOX|inkorg/i.test(l || '');
const inboxAll = () => tasks().filter(t => isInboxList(t.list) && !S.done[t.id] && !t.due && !t.waiting && !statusOf(t));
/** Uppgifter i inkorgen, utom delade länkar – de visas under Sparat och flyttas till rätt fack. */
export const inboxTasks = () => inboxAll().filter(t => !strayLink(t));
export const strayLinks = () => inboxAll().filter(t => strayLink(t));
export const inboxNotes = () => notes().filter(n => /^\W*(inbox|inkorg)\b/i.test(cleanName(n.folder || '')));
export const inboxCount = () => S.data ? invites().length + inboxTasks().length + inboxNotes().length + strayLinks().length + (beeperPossible() ? beeperChats().length : 0) : 0;

/* ---------- Inbjudningar: kalendermöten jag inte svarat på (EXTRA.invites i Kod.gs) ---------- */
const INV = { list: null, at: 0, busy: false, err: '' };
export function loadInvites(force) {
  if (INV.busy || (!force && Date.now() - INV.at < 10 * 60e3)) return;
  INV.busy = true;
  api('invites', {}).then(r => { INV.list = r.invites || []; INV.err = ''; }).catch(e => { INV.err = e.message; INV.list = INV.list || []; })
    .finally(() => { INV.busy = false; INV.at = Date.now(); emit('render'); });
}
export const invites = () => INV.list || [];
// Notiser om nytt (notify.js): inbjudningar, det som landar i inkorgen och olästa chattar.
setNotifySource('inbjudningar', () => { if (notifType('inbjudningar')) loadInvites(); const l = invites(); return l.length ? l.map(x => ({ id: x.eventId, title: 'Inbjudan: ' + x.title, body: [invWhen(x), x.organizer ? 'från ' + x.organizer : ''].filter(Boolean).join(' · '), link: 'kc://inkorg' })) : null; });
setNotifySource('inkorg', () => [...inboxTasks(), ...strayLinks()].map(t => ({ id: t.id, title: 'Nytt i inkorgen', body: cleanTitle(t.title), link: 'kc://inkorg' }))
  .concat(inboxNotes().map(n => ({ id: 'n' + (n.id || n.title), title: 'Ny anteckning i inkorgen', body: cleanTitle(n.title || ''), link: 'kc://inkorg' }))));
setNotifySource('meddelanden', () => { if (!beeperPossible()) return null; const l = beeperChats(); return l.length ? l.map(c => ({ id: c.id + ':' + (c.msgId || c.date), title: c.title, body: (c.from ? c.from + ': ' : '') + (c.text || 'Nytt meddelande'), link: 'kc://inkorg' })) : null; });
const invWhen = x => x.allDay ? dayLabel(String(x.start).slice(0, 10)) : `${dayLabel(ymd(new Date(x.start)))} ${new Date(x.start).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })}–${new Date(x.end).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })}`;
const invRow = x => `<div class="ik-inv" data-inv="${esc(x.eventId)}"><span class="ik-inv-d"><b>${new Date(x.allDay ? x.start + 'T12:00' : x.start).getDate()}</b><i>${esc(new Date(x.allDay ? x.start + 'T12:00' : x.start).toLocaleDateString('sv-SE', { month: 'short' }))}</i></span>
  <div class="main"><div class="title">${esc(x.title)}${x.recurringEventId ? ' <em>återkommande</em>' : ''}</div><div class="sub">${esc(invWhen(x))}${x.organizer ? ' · från ' + esc(x.organizer) : ''}${x.location ? ' · ' + esc(String(x.location).split(',')[0]) : ''}</div></div>
  <span class="ik-inv-a"><button class="chip" data-rsvp2="accepted">Ja</button><button class="chip" data-rsvp2="tentative">Kanske</button><button class="chip" data-rsvp2="declined">Nej</button></span></div>`;
export async function answerInvite(id, status) {
  const x = invites().find(i => i.eventId === id); if (!x) return;
  INV.list = invites().filter(i => i !== x); emit('render');
  try { await api('rsvp', { calendarId: x.calendarId, eventId: x.eventId, recurringEventId: x.recurringEventId, status, all: !!x.recurringEventId }, true); toast(`Svarat ${({ accepted: 'ja', tentative: 'kanske', declined: 'nej' })[status]}: ${x.title}`); refresh(); }
  catch (e) { toast('Gick inte – ' + e.message); INV.list = [x, ...invites()]; emit('render'); }
}

function monday() { const d = new Date(); return ymd(addDays(d, ((8 - d.getDay()) % 7) || 7)); }
export async function setDue(id, due) {
  const t = (S.data?.tasks || []).find(x => x.id === id); if (!t) return;
  t.due = due; t.pending = true; emit('render');
  try { await api('updateTask', { listId: t.listId, taskId: t.id, due }, true, t._src); t.pending = false; toast(due ? 'Planerad' : 'Sparad'); refresh(); }
  catch (e) { toast('Gick inte – ' + e.message); refresh(); }
}

const FILTERS = [
  { key: 'alla', label: 'Allt', icon: 'inbox', col: '#6E6E78' },
  { key: 'meddelanden', label: 'Meddelanden', icon: 'chat', col: '#30A46C' },
  { key: 'inbjudningar', label: 'Inbjudningar', icon: 'calendar', col: '#FF5B45' },
  { key: 'uppgifter', label: 'Uppgifter', icon: 'check', col: '#2F6BFF' },
  { key: 'mejl', label: 'Mejl', icon: 'mail', col: '#00A3C4' },
  { key: 'anteckningar', label: 'Anteckningar', icon: 'note', col: '#FFB800' },
  { key: 'sparat', label: 'Sparat', icon: 'book', col: '#FF2D78' },
];
const isMob = () => matchMedia('(max-width: 899px)').matches;
let OPEN = '';   // uppgiften vars sorteringsknappar visas

const mailIsMine = t => modeCls(t.mode) !== null;
const READ = new Set();   // mejl markerade som lästa här, tills inkorgen hämtats på nytt
const actBtns = (kind, id, src = '', read = false) => `<span class="ik3-acts">
    <button data-${kind}read="${esc(id)}" data-src="${esc(src)}" ${read ? 'hidden' : ''} title="Markera som läst" aria-label="Markera som läst">${icon('done', 15)}<span>Läst</span></button>
    <button data-${kind}task="${esc(id)}" data-src="${esc(src)}" title="Gör en uppgift av det" aria-label="Gör uppgift">${icon('check', 15)}<span>Uppgift</span></button>
    <button data-${kind}open="${esc(id)}" data-src="${esc(src)}" title="Öppna" aria-label="Öppna">${icon('out', 14)}<span>Öppna</span></button></span>`;
/** Mejlrad som i MailPro v3: avatar, avsändare + tid, ämne, förhandstext. Olästa med blå kant och lysande prick.
    Inga knappar på telefonen: svep vänster = arkivera, höger = att göra, håll inne = meny. På Mac små ikoner vid hovring. */
/* En mejlrad som MailPro (MessageRow + ListCardBackground): avatar med kontoruta och lysande prick,
   avsändare · antal · tid (blå när oläst), ämne, tre rader förhandstext. Oläst = blå kant och svagt blå ton. */
function mailRow(t) {
  if (READ.has(t.id)) t = { ...t, unread: false };
  const c = contactByEmail(t.fromEmail), id = esc(t.id), src = esc(t._src);
  return `<div class="ik2-row ik3-row ik2-mail mp-row ${t.unread ? 'unread' : ''} ${modeCls(t.mode) || ''}" data-mrow="${id}" data-src="${src}">
    <span class="mp-swipe mp-sw-l">${icon('check', 20)}<b>Att göra</b></span><span class="mp-swipe mp-sw-r">${icon('archive', 20)}<b>Arkivera</b></span>
    <a class="ik3-hit mp-hit" href="${esc(t.web || t.url)}" data-mview="${id}" data-src="${src}" title="Läs">
      <span class="mp-avc">${mpAv(t)}${t.unread ? '<i class="mp-dot" aria-label="Oläst"></i>' : ''}</span>
      <span class="mp-top"><b class="mp-from">${esc(c?.name || t.from)}</b>${t.count > 1 ? `<i class="mp-cnt">${t.count}</i>` : ''}${t.starred ? `<span class="mp-mark">${icon('star', 10)}</span>` : ''}<span class="mp-when">${esc(mailTime(t.date))}</span></span>
      <span class="mp-subj">${esc(t.subject || '(Inget ämne)')}</span>
      <span class="mp-prev">${esc(cleanMailText(t.snippet))}</span></a>
    <span class="mp-hover">${[['archive', 'Arkivera'], ['task', 'Att göra'], ['star', 'Stjärna'], ['trash', 'Släng']].map(([op, l]) => `<button class="mp-${op}" data-mact="${op}" data-id="${id}" data-src="${src}" title="${l}" aria-label="${l}">${icon(OPS[op].icon, 14)}</button>`).join('')}</span></div>`;
}
/** Mejlen med datumrubriker (Idag, Igår, Denna vecka, Tidigare) som i MailPro. */
function mailRows(list) {
  let last = '';
  return list.map(t => { const g = mailDay(t.date), h = g !== last ? `<div class="mp-day">${g}</div>` : ''; last = g; return h + mailRow(t); }).join('');
}
function chatRow(c) {
  return `<div class="ik2-row ik3-row unread" data-chat="${esc(c.id)}">
    <button class="ik3-hit" data-bopen="${esc(c.id)}" title="Öppna i Beeper">
    <span class="ik2-av" style="--av:${esc(c.color)}">${esc(initials(c.title))}<i class="ik3-net" style="--net:${esc(c.color)}" title="${esc(c.net)}">${icon('chat', 9)}</i></span>
    <span class="ik2-main"><span class="ik2-top"><b>${esc(c.title)}</b><span class="ik3-badge" style="--net:${esc(c.color)}">${esc(c.net)}</span><span class="ik3-when">${esc(relTime(c.date))}</span></span>
      <span class="ik2-s">${c.from ? `<b>${esc(c.from)}:</b> ` : ''}${esc(c.text || '…')}</span></span>
    ${c.unread > 1 ? `<i class="ik3-n">${c.unread}</i>` : ''}</button>
    ${actBtns('b', c.id)}</div>`;
}
function beeperBody(f) {
  const st = beeperState(), cs = beeperChats();
  if (!st.connected || st.error === 'token') return `<form class="ik3-setup" data-bsetup>
      <p><b>Koppla Beeper</b> så hamnar olästa meddelanden från WhatsApp, Messenger, Instagram, SMS och Google Chat här.
      Skapa en token i Beeper under <i>Settings → Integrations → Approved connections</i> och klistra in den.${st.error === 'token' ? ' <b>Den sparade token fungerade inte.</b>' : ''}</p>
      <div class="ik3-in"><input type="password" autocomplete="off" placeholder="Beeper-token" aria-label="Beeper-token"><button class="btn solid sm">Koppla</button></div>
      <p class="hint">Token sparas bara i den här webbläsaren. Beeper Desktop måste vara igång på den här datorn.</p></form>`;
  if (!cs.length && st.error === 'offline') return `<div class="mp-empty">${icon('chat', 20)}<span>Beeper Desktop svarar inte. Starta Beeper, eller tillåt att KC når enheter i lokala nätverket om webbläsaren frågar.</span></div>`;
  if (!cs.length && st.loading) return `<div class="mp-empty">${icon('chat', 20)}<span>Hämtar meddelanden …</span></div>`;
  if (!cs.length) return `<div class="mp-empty">${icon('done', 20)}<span>Inga olästa meddelanden</span></div>`;
  const max = f === 'meddelanden' ? 50 : 6;
  return cs.slice(0, max).map(chatRow).join('') + (cs.length > max ? `<a class="oc-more" href="#/inkorg/meddelanden">${cs.length - max} till</a>` : '');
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
  const ts = inboxTasks(), ns = inboxNotes(), ms = mailInbox().filter(mailIsMine).filter(t => !isHandled(t)), ls = readingMail().filter(mailIsMine);
  const saved = FACK.map(k => ({ f: k, items: fackItems(k.key) }));
  const strays = strayLinks();
  const nSaved = saved.reduce((a, x) => a + x.items.length, 0) + ls.length + strays.length;
  const bOn = beeperPossible(), cs = bOn ? beeperChats() : [];
  loadInvites(); const iv = invites();
  const count = { alla: ts.length + ns.length + ms.length + nSaved + cs.length + iv.length, meddelanden: cs.length, inbjudningar: iv.length, uppgifter: ts.length, mejl: ms.length, anteckningar: ns.length, sparat: nSaved };
  const lists = (S.data.taskLists || []).filter(l => !isInboxList(l.title) && modeCls(l.mode) !== null);
  const bst = bOn ? beeperState() : {};
  const trouble = k => !!(k === 'mejl' ? errorOf('mailInbox') : k === 'inbjudningar' ? INV.err : k === 'meddelanden' ? !bst.connected || bst.error : '');
  const pending = k => !!(k === 'mejl' ? loading('mailInbox') : k === 'inbjudningar' ? INV.list === null : k === 'meddelanden' ? bst.loading : false);
  const sec = (key, title, ic, n, body, extra = '') => `<section class="bt ik2-sec${n || isMob() && trouble(key) ? '' : ' is-empty'}" data-sec="${key}"><header class="mp-h"><span class="mp-ic">${icon(ic, 15)}</span><h3>${title}</h3>${n ? `<span class="mp-n">${n}</span>` : ''}<span class="sp"></span>${extra}</header><div class="bt-b">${body}</div></section>`;
  const none = (txt, ic) => `<div class="mp-empty">${icon(ic, 20)}<span>${txt}</span></div>`;
  const mailErr = errorOf('mailInbox');
  const mailBody = ms.length ? mailRows(ms.slice(0, f === 'mejl' ? 40 : 6)) + (f !== 'mejl' && ms.length > 6 ? `<a class="oc-more" href="#/inkorg/mejl">${ms.length - 6} till</a>` : '')
    : loading('mailInbox') ? none('Hämtar mejlen …', 'mail')
    : /okänd action/.test(mailErr) ? none('Lägg in den nya backend-koden för att se mejlen här.', 'mail')
    : mailErr ? none('Kunde inte hämta mejlen.', 'mail') : none('Inget i mejlinkorgen', 'done');
  const taskBody = ts.slice(0, f === 'uppgifter' ? 60 : 8).map(t => taskBlock(t, lists)).join('') + (f !== 'uppgifter' && ts.length > 8 ? `<a class="oc-more" href="#/inkorg/uppgifter">${ts.length - 8} till</a>` : '') || none('Inga osorterade uppgifter', 'done');
  const noteBody = ns.map(noteRow).join('') || none('Inga anteckningar i inkorgen', 'note');
  const strayBody = strays.length ? `<div class="ik2-strayhead"><span>${strays.length === 1 ? 'En delad länk' : strays.length + ' delade länkar'} att lägga i rätt fack</span><button class="btn sm" data-strayall>Lägg alla där KC föreslår</button></div>${strays.map(strayRow).join('')}` : '';
  const savedBody = strayBody + [...ls.slice(0, 6).map(letterRow), ...saved.flatMap(x => x.items.slice(0, f === 'sparat' ? 20 : 3).map(t => savedRow(t, x.f)))].join('')
    || none('Inget sparat. Dela en länk till KC från iPhone, eller klistra in den i Fånga.', 'book');
  const parts = {
    meddelanden: () => sec('meddelanden', 'Meddelanden', 'chat', cs.length, beeperBody(f), beeperState().connected ? `<span class="mp-hint">Via Beeper</span><button class="qb icon sm" data-breload title="Hämta igen">${icon('refresh', 13)}</button>` : ''),
    inbjudningar: () => sec('inbjudningar', 'Inbjudningar att svara på', 'calendar', iv.length, iv.map(invRow).join('') || (/okänd action/.test(INV.err) ? none('Lägg in nya Kod.gs så syns kalenderinbjudningarna här.', 'calendar') : INV.err ? none('Kunde inte hämta inbjudningarna.', 'calendar') : INV.list === null ? none('Hämtar inbjudningar …', 'calendar') : none('Inga obesvarade inbjudningar', 'done'))),
    uppgifter: () => sec('uppgifter', 'Uppgifter och påminnelser', 'check', ts.length, taskBody, `<button class="qb icon sm" data-inew title="Fånga">${icon('plus', 14)}</button>`),
    mejl: () => sec('mejl', 'Mejl', 'mail', ms.length, mailBody),
    anteckningar: () => sec('anteckningar', 'Anteckningar', 'note', ns.length, noteBody),
    sparat: () => sec('sparat', 'Sparat att läsa, titta, lyssna, köpa', 'book', nSaved, savedBody, `<a class="qb icon sm" href="#/las" title="Öppna läslistan">${icon('out', 13)}</a>`),
  };
  const order = (f === 'alla' ? ['inbjudningar', 'meddelanden', 'mejl', 'uppgifter', 'sparat', 'anteckningar'] : [f]).filter(k => k !== 'meddelanden' || bOn)
    .sort((a, b) => (f === 'alla' ? (!count[a]) - (!count[b]) : 0));
  // iPhone: sorter som är tomma göms, både som ruta och sektion, och nämns i en mening sist. Det som felar eller behöver kopplas syns fortfarande.
  const mob = isMob();
  const empties = mob && f === 'alla' ? order.filter(k => !count[k] && !trouble(k)) : [];
  const calm = empties.filter(k => !pending(k)), wait = empties.filter(pending);
  const parade = order.filter(k => !empties.includes(k));
  const full = FILTERS.filter(x => x.key !== 'alla' && count[x.key]);
  const tiles = FILTERS.filter(x => (x.key !== 'meddelanden' || bOn) && (!mob || x.key === 'alla' || x.key === f || count[x.key]));
  const showTiles = !mob || f !== 'alla' || full.length > 1;
  const say = (ks, last) => { const n = ks.map(k => FILTERS.find(x => x.key === k).label.toLowerCase()); return n.length > 1 ? n.slice(0, -1).join(', ') + ` ${last} ` + n.at(-1) : n[0]; };
  const calmTxt = [calm.length && `Inget nytt i ${say(calm, 'eller')}.`, wait.length && `Hämtar ${say(wait, 'och')} …`].filter(Boolean).join(' ');
  const total = count.alla;
  el.innerHTML = `<div class="os mp bento ik2">` + head('Inkorg', total ? `${total} ${total === 1 ? 'sak' : 'saker'} att ge en plats` : 'Inkorg noll', `<button class="btn solid" data-inew>${icon('plus', 14)} Fånga</button>`) +
    `${showTiles ? `<nav class="ik2-tiles" aria-label="Filter">${tiles.map(x => `<a class="ik2-tile ${x.key === f ? 'on' : ''}" href="#/inkorg/${x.key}" data-filter="${x.key}" style="--rc:${x.col}"><span class="tpdt-ic">${icon(x.icon, 15)}</span><b class="num">${count[x.key]}</b><span class="ik2-tk">${x.label}</span></a>`).join('')}</nav>` : ''}
    ${ms.length && (f === 'alla' || f === 'mejl') ? `<button class="ik2-deckhero" data-deck><span class="bt-k">${ms.length} mejl i inkorgen</span><b>Gå igenom med svepkort</b><span class="bt-s">← arkivera · ↑ att göra · → svara · ↓ följ upp</span></button>` : ''}
    <div class="ik2-cols ${parade.length === 1 ? 'one' : ''}">${parade.map(k => parts[k]()).join('')}</div>${calmTxt ? `<p class="ik2-calm">${calmTxt}</p>` : ''}</div>`;
  bindInbox(el, ms);
  el.querySelectorAll('[data-rsvp2]').forEach(b => b.onclick = e => { e.preventDefault(); answerInvite(b.closest('[data-inv]').dataset.inv, b.dataset.rsvp2); });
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

/* ---------- Inbox: läst, uppgift och öppna för meddelanden och mejl ---------- */
function gone(b) { const r = b.closest('.ik3-row'); if (r) r.classList.add('gone'); }
function bindInbox(el, ms) {
  const on = (sel, fn) => el.querySelectorAll(sel).forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); fn(b); });
  on('[data-bopen]', b => beeperOpen(b.dataset.bopen));
  on('[data-bread]', b => { gone(b); beeperRead(b.dataset.bread); });
  on('[data-btask]', b => { b.disabled = true; beeperTask(b.dataset.btask); });
  on('[data-breload]', () => reloadBeeper());
  el.querySelector('[data-bsetup]')?.addEventListener('submit', e => { e.preventDefault(); const v = e.target.querySelector('input').value.trim(); if (v) { setBeeperToken(v); reloadBeeper(); } });
  const mail = b => ms.find(t => t.id === b.dataset[Object.keys(b.dataset).find(k => /^m(read|task|open)$/.test(k))] && t._src === b.dataset.src);
  const byId = b => ms.find(t => t.id === b.dataset.id && t._src === b.dataset.src);
  on('[data-mview]', b => { const t = ms.find(x => x.id === b.dataset.mview && x._src === b.dataset.src); if (t) openMail(t); });
  on('[data-mact]', b => { const t = byId(b); if (t) mailAct(t, b.dataset.mact); });
  el.querySelectorAll('[data-mrow]').forEach(r => swipeRow(r, ms));
  on('[data-deck]', () => openDeck(ms));
  on('[data-mopen]', b => { const t = mail(b); if (t) location.href = t.url; });
  on('[data-mtask]', b => { const t = mail(b); if (!t) return; b.disabled = true;
    addInboxTask(`Mejl: ${t.subject}`, [`Från ${t.from}${t.fromEmail ? ' <' + t.fromEmail + '>' : ''}`, t.snippet ? `"${t.snippet}"` : '', `Tråd: ${t.id}`, `Öppna i MailPro: mailpro://thread/${t.id}`, t.web || ''].filter(Boolean).join('\n'), t._src); });
  on('[data-mread]', async b => { const t = mail(b); if (!t) return; const r = b.closest('.ik3-row'); r?.classList.remove('unread'); b.hidden = true;
    try { await api('mailMarkRead', { id: t.id }, true, t._src); READ.add(t.id); toast('Mejlet är markerat som läst'); }
    catch (e) { r?.classList.add('unread'); b.hidden = false; toast(/okänd action/.test(e.message) ? 'Lägg in mailMarkRead i Apps Script först (se Inbox.gs).' : 'Gick inte – ' + e.message); } });
}

/* ---------- Svep och håll inne på mejlraderna (telefon) ---------- */
/* Håll in en rad = MailPros meny (PhoneMailMenu): raden lyfts upp, under den Svara (ifylld), Arkivera,
   Att göra, Stjärna, Släng, Mer i tre kolumner och en rad med mindre knappar. */
function rowMenu(r, t) {
  document.querySelector('.mp-ctx')?.remove();
  const rc = r.getBoundingClientRect(), w = document.createElement('div'); w.className = 'mp-ctx';
  const tile = (op, ic, l) => `<button class="mp-tile mp-${op}" data-op="${op}"><i>${icon(ic, 20)}</i><span>${l}</span></button>`;
  w.innerHTML = `<div class="mp-ctx-row ${t.unread ? 'unread' : ''}">${r.querySelector('.mp-hit').outerHTML}</div>
    <div class="mp-ctx-menu"><div class="mp-tiles">${tile('reply', 'reply', 'Svara')}${tile('archive', 'archive', 'Arkivera')}${tile('task', 'check', 'Att göra')}${tile('star', 'star', 'Stjärna')}${tile('trash', 'trash', 'Släng')}${tile('more', 'dots', 'Mer')}</div>
    <div class="mp-small"><button data-op="followup">${icon('followup', 13)}<span>Följ upp</span></button>${t.unread ? `<button data-op="read">${icon('mail', 13)}<span>Läst</span></button>` : ''}${t.web ? `<button data-op="gmail">${icon('out', 13)}<span>Gmail</span></button>` : ''}</div></div>`;
  document.body.appendChild(w);
  const row = w.querySelector('.mp-ctx-row'), menu = w.querySelector('.mp-ctx-menu');
  row.style.top = rc.top + 'px'; row.style.left = rc.left + 'px'; row.style.width = rc.width + 'px';
  const below = rc.bottom + 8 + menu.offsetHeight < innerHeight - 20;
  menu.style.left = Math.max(12, rc.left + 14) + 'px'; menu.style.width = Math.min(innerWidth - 24, rc.width - 28) + 'px';
  if (below) menu.style.top = rc.bottom + 8 + 'px';
  else { const top = Math.max(60, innerHeight - 20 - menu.offsetHeight); menu.style.top = top + 'px'; row.style.top = Math.min(rc.top, top - 8 - row.offsetHeight) + 'px'; }
  r.classList.add('ctx-on'); requestAnimationFrame(() => w.classList.add('on'));
  const done = () => { w.remove(); r.classList.remove('ctx-on'); };
  w.onclick = e => {
    if (e.target.closest('a')) e.preventDefault();
    const b = e.target.closest('[data-op]'); if (!b) { if (!e.target.closest('.mp-ctx-menu, .mp-more-sheet')) done(); return; }
    const op = b.dataset.op;
    if (op === 'more') return moreSheet(t, b, w, k => { done(); mailAct(t, k); });
    done();
    if (op === 'gmail') return window.open(t.web, '_blank', 'noopener');
    if (op === 'read') { READ.add(t.id); api('mailAct', { id: t.id, op: 'read' }, true, t._src).catch(() => {}); return refresh(); }
    mailAct(t, op);
  };
}
function swipeRow(r, ms) {
  const t = ms.find(x => x.id === r.dataset.mrow && x._src === r.dataset.src); if (!t) return;
  const hit = r.querySelector('.mp-hit');
  let sx = 0, sy = 0, dx = 0, mode = '', timer = 0, long = false;
  r.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || e.target.closest('button')) return;
    sx = e.clientX; sy = e.clientY; dx = 0; mode = ''; long = false;
    timer = setTimeout(() => { long = true; navigator.vibrate?.(10); rowMenu(r, t); }, 520);
  });
  r.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' || long) return;
    const x = e.clientX - sx, y = e.clientY - sy;
    if (!mode && Math.hypot(x, y) > 8) { clearTimeout(timer); mode = Math.abs(x) > Math.abs(y) * 1.3 ? 'x' : 'y'; if (mode === 'x') { r.setPointerCapture(e.pointerId); r.classList.add('swiping'); } }
    if (mode !== 'x') return;
    dx = x; hit.style.transform = `translateX(${dx}px)`;
    r.classList.toggle('sw-l', dx > 0); r.classList.toggle('sw-r', dx < 0); r.classList.toggle('sw-go', Math.abs(dx) > 90);
  });
  const end = () => {
    clearTimeout(timer);
    if (mode === 'x') {
      r.classList.remove('swiping');
      if (Math.abs(dx) > 90) { hit.style.transition = 'transform .18s ease-in'; hit.style.transform = `translateX(${dx > 0 ? 110 : -110}%)`; setTimeout(() => mailAct(t, dx > 0 ? 'task' : 'archive'), 160); }
      else { hit.style.transition = 'transform .18s'; hit.style.transform = ''; setTimeout(() => { hit.style.transition = ''; r.classList.remove('sw-l', 'sw-r', 'sw-go'); }, 200); }
    }
    mode = '';
  };
  r.addEventListener('pointerup', end); r.addEventListener('pointercancel', end);
  // Ett svep eller en lång tryckning ska inte också öppna mejlet.
  hit.addEventListener('click', e => { if (long || Math.abs(dx) > 8) { e.preventDefault(); e.stopImmediatePropagation(); long = false; dx = 0; } }, true);
  r.addEventListener('contextmenu', e => { if (matchMedia('(hover: none)').matches) e.preventDefault(); });
}
