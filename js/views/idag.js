/* IDAG – dashboarden. Widgets i ett rutnät som man väljer, flyttar och storleksändrar själv (Anpassa).
   Layouten sparas i Apps Script under '_IDAG' och följer med mellan dator och telefon. */
import { vanor, vanorHtml, bindVanor, doneOn, addHabit } from '../vanor.js';
import { recentFiles, recentCached, fileGlyph, kindOf } from '../drive.js';
import {
  S, store, api, emit, refresh, $, esc, toast, ymd, parseYmd, addDays, todayStr, week, hhmm, DAYS, MONTHS, shortDate, dayLabel, monday, relTime, sources,
  tasks, eventsOnce as events, notes, evOnDay, tagDate, fireList, cfgProjects, visible, projects, activeProjects, WX, modeCls, tagHtml, tagColor, isFire, isWaitingLong, waitedDays,
  cleanTitle, contactOf, initials, firstName, claudeUrl, SHOOT_EV, isShootDup, isLate, deadlineOf, cleanName, evColor, joinChip, videoOf, inboxFor,
} from '../core.js';
import { waitingThreads } from '../mejl.js';
import { preCapture, taskFrom } from '../capture.js';
import { planDay, endDay, addArea } from '../ritual.js';
import { taskRow, eventRow, noteRow, empty, pref, setPref, openTask } from '../ui.js';
import { icon } from '../icons.js';
import { ask as askClaude } from '../claude.js';
import { linkCapture, saveLink, FACK } from '../navet.js';
import { inboxCount } from './inkorg.js';
import { isMob as telefon } from '../mob/bas.js';
import * as MAC from '../mac/idag.js';
import { rad as taskRowMac } from '../mac/uppg.js';

let parseQuick = null, PLAN = null;
import('../plan.js').then(m => { PLAN = m; emit('render'); }).catch(() => {});
import('../quickparse.js').then(m => { parseQuick = m.parseQuick; }).catch(() => {});

// ---------- widgetkatalog ----------
const W = {
  greet:      { title: 'Dagen', size: 'xl', bare: true },
  capture:    { title: 'Fånga', size: 'xl', bare: true },
  claude:     { title: 'Claude', size: 's', bare: true },
  read:       { title: 'Läslista', size: 's' },
  focus:      { title: 'Fokus', size: 's' },
  fire:       { title: 'Det som brinner', size: 'l' },
  next:       { title: 'Härnäst', size: 's' },
  agenda:     { title: 'Dagens schema', size: 'l' },
  tasks:      { title: 'Uppgifter', size: 'l' },
  week:       { title: 'Veckan', size: 'xl' },
  projects:   { title: 'Projekt', size: 'xl' },
  shoot:      { title: 'Inspelning', size: 's', when: () => cfgProjects().some(p => p.shoot) },
  waiting:    { title: 'Väntar på', size: 's' },
  stats:      { title: 'Läget', size: 'l' },
  milestones: { title: 'Milstolpar', size: 's' },
  notes:      { title: 'Anteckningar', size: 'l' },
  links:      { title: 'Snabblänkar', size: 's' },
  weather:    { title: 'Väder', size: 's' },
  contact:    { title: 'Att kontakta', size: 's' },
  mail:       { title: 'Mejl', size: 's' },
  capacity:   { title: 'Kapacitet', size: 's' },
  delegated:  { title: 'Delegerat', size: 's' },
};
// Ordningen är också ordningen på mobilen. S = sidokolumnen, L = huvudkolumnen, XL = hela bredden.
const DEFAULT = ['greet', 'capture', 'fire', 'agenda', 'tasks', 'notes', 'claude', 'next', 'focus', 'shoot', 'mail', 'waiting', 'delegated', 'capacity', 'milestones', 'week', 'projects', 'stats', 'links'];
const LKEY = '_IDAG2';
const zone = sz => sz === 'xl' ? 'full' : sz === 's' ? 'side' : 'main';
const SIZE_LABEL = { s: 'Sida', m: 'Huvud', l: 'Huvud', xl: 'Bred' };
// Tomma "lugna" widgets slås ihop till en rad i stället för att ta plats var för sig.
const CALM = {
  fire: () => !fireList().length && 'Inget brinner',
  focus: () => !tasks().some(x => /FOKUS/i.test(x.list) || (x.tags || []).includes('#FOKUS') || x.due === todayStr()) && 'Fokus är tomt',
  waiting: () => !tasks().some(x => x.waiting) && 'Du väntar inte på någon',
  delegated: () => PLAN && !PLAN.delegated().length && 'Inget delegerat',
  contact: () => !tasks().some(x => /KONTAKTA|SVARA/i.test(x.list)) && 'Ingen att kontakta',
};
let editing = false;

function layout() {
  const saved = (S.data?.layouts || {})[LKEY];
  if (saved?.length) return saved.filter(w => W[w.id]);
  return DEFAULT.filter(id => !W[id].when || W[id].when()).map(id => ({ id, size: W[id].size }));
}
const setLayout = l => { (S.data.layouts ||= {})[LKEY] = l; emit('render'); };

/* ---------- Idag som instrumentpanel (B, med Sencillos lugn) ----------
   Omslag med läget i en mening och fånga → fyra sammanfattningsrutor → tre kort (Att göra, Kalender, Väntar på)
   → kort per projekt (jobb) eller livsområde (privat) → kommande sju dagar som kolumner → "Mer" med alla
   tidigare rutor, som fälls ut på plats. Ingen funktion har tagits bort. */
const MORE = ['read', 'focus', 'next', 'shoot', 'mail', 'delegated', 'capacity', 'milestones', 'notes', 'links', 'stats', 'contact', 'weather'];
const openMore = () => pref('os_more', []);
const ring = (done, total, size = 34) => {
  const r = (size - 5) / 2, c = 2 * Math.PI * r, f = total ? Math.min(1, done / total) : 0;
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--line-2)" stroke-width="3.5"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
};
function todayTasks() {
  const t = todayStr();
  const open = tasks().filter(x => !S.done[x.id] && x.due && x.due <= t && modeCls(x.mode) !== null);
  const done = (S.data?.doneTasks || []).filter(x => String(x.completed || '').slice(0, 10) === t && modeCls(x.mode) !== null).length + Object.values(S.done).filter(Boolean).length;
  const fire = tasks().filter(x => isFire(x) && modeCls(x.mode) !== null);
  const list = [...fire, ...open.filter(x => !fire.includes(x))].sort((a, b) => ((a.mode === S.mode) ? 0 : 1) - ((b.mode === S.mode) ? 0 : 1) || (isFire(b) - isFire(a)) || (isLate(b) - isLate(a)) || String(a.due).localeCompare(String(b.due)));
  return { list, done, total: open.length + done };
}
function waitingItems() {
  const ws = tasks().filter(x => x.waiting && !S.done[x.id] && modeCls(x.mode) !== null).sort((a, b) => waitedDays(b) - waitedDays(a));
  const mails = [];
  return { ws, mails, n: ws.length + mails.length };
}
function brief() {
  const now = new Date(), t = todayStr();
  const f = fireList().length;
  const evs = events().filter(e => !e.allDay && evOnDay(e, t) && modeCls(e.mode) !== null && !isShootDup(e));
  const left = evs.filter(e => new Date(e.end) > now), nx = left.find(e => new Date(e.start) > now);
  const shootT = cfgProjects().filter(visible).flatMap(p => (p.shootDays || []).filter(d => d.date === t).map(d => `inspelningsdag ${d.day} för ${p.name}`));
  const shootN = cfgProjects().filter(visible).flatMap(p => (p.shootDays || []).filter(d => d.date > t).map(d => ({ p, d }))).sort((a, b) => a.d.date.localeCompare(b.d.date))[0];
  const w = waitingItems(), oldest = w.ws[0];
  const late = tasks().filter(x => isLate(x) && modeCls(x.mode) !== null).length;
  const parts = [];
  parts.push(f ? `${f} ${f === 1 ? 'sak brinner' : 'saker brinner'}` : 'Inget brinner');
  if (shootT.length) parts.push(shootT.join(', ').replace(/^./, c => c.toUpperCase()));
  parts.push(nx ? `nästa: ${cleanTitle(nx.title)} kl ${hhmm(nx.start)}` : left.length ? 'mitt i ett möte' : evs.length ? 'inga fler möten idag' : 'inga möten idag');
  if (oldest && waitedDays(oldest) >= 7) parts.push(`${firstName(contactOf(oldest)?.name || '') || 'någon'} har väntat ${waitedDays(oldest)} dagar`);
  if (late) parts.push(`${late} försenade`);
  if (!shootT.length && shootN && shootN.d.date <= ymd(addDays(now, 7))) parts.push(`inspelning ${dayLabel(shootN.d.date).toLowerCase()}`);
  const s = parts.join(', ') + '.';
  return s[0].toUpperCase() + s.slice(1);
}
function projCards() {
  const priv = S.mode === 'privat';
  const ps = activeProjects().filter(p => p.cfg && (priv ? p.mode === 'privat' : p.mode !== 'privat')).slice(0, 8);
  const t = todayStr();
  const card = p => {
    const c = p.cfg || {}, sd = c.shootDays || [], ph = c.phases || [];
    let prog = null, label = '';
    if (sd.length) { const d = sd.filter(x => x.date < t).length; prog = d / sd.length; label = d >= sd.length ? 'Inspelningen klar' : d ? `Inspelning dag ${d + (sd.some(x => x.date === t) ? 1 : 0)} av ${sd.length}` : `Inspelning ${dayLabel(sd[0].date).toLowerCase()}`; }
    else if (ph.length) { const a = ph.map(x => x.start).filter(Boolean).sort()[0], b = ph.map(x => x.end || x.start).filter(Boolean).sort().pop(); if (a && b && b > a) { prog = Math.max(0, Math.min(1, (parseYmd(t) - parseYmd(a)) / (parseYmd(b) - parseYmd(a)))); const cur = ph.find(x => x.start <= t && (x.end || x.start) >= t); label = cur ? cur.name : t < a ? 'Startar ' + shortDate(a) : 'Planen slut'; } }
    const ms = nextMs(p), open = p.tasks.filter(x => !S.done[x.id]).length, fire = p.fire.length;
    return `<a class="pc" href="#/projekt/${encodeURIComponent(p.tag)}" style="--tc:${tagColor(p.tag)}">
      <div class="pc-h"><span class="pc-dot"></span><b>${esc(p.name)}</b>${fire ? `<span class="pc-fire">${fire}</span>` : ''}</div>
      ${label ? `<div class="pc-l">${esc(label)}</div>` : ''}
      ${prog != null ? `<div class="pc-bar"><i style="width:${Math.round(prog * 100)}%"></i></div>` : ''}
      <div class="pc-m"><span>${open} ${open === 1 ? 'uppgift' : 'uppgifter'}</span>${ms ? `<span>${esc(ms.name)} · ${esc(shortDate(ms.date))}</span>` : ''}</div></a>`;
  };
  const add = priv ? `<button class="pc pc-add" data-addarea>${icon('plus', 16)} Ny area</button>` : `<button class="pc pc-add" data-newproject>${icon('plus', 16)} Nytt projekt</button>`;
  return { html: ps.map(card).join('') + (ps.length ? '' : add), n: ps.length, priv };
}
function upcoming() {
  const now = new Date(), days = Array.from({ length: 7 }, (_, i) => addDays(now, i + 1));
  return `<div class="up">${days.map(d => {
    const s = ymd(d);
    const { shoot, all, timed } = dayItems(s);
    const ts = tasks().filter(x => x.due === s && !S.done[x.id] && modeCls(x.mode) !== null);
    const bd = (S.data?.birthdays || []).filter(b => b.date === s);
    const dl = tasks().filter(x => deadlineOf(x) === s && !S.done[x.id]);
    const n = timed.length + all.length + ts.length;
    return `<a class="up-d ${d.getDay() % 6 === 0 ? 'we' : ''}" href="#/kalender/dag/${s}">
      <div class="up-h"><span>${DAYS[d.getDay()].slice(0, 3)}</span><b>${d.getDate()}</b>${n ? `<i>${n}</i>` : ''}</div>
      ${shoot.map(({ p, d: x }) => `<div class="up-c" style="--tc:${tagColor(p.tag)}">Inspelning ${x.day}</div>`).join('')}
      ${dl.map(x => `<div class="up-c dl">Deadline · ${esc(cleanTitle(x.title))}</div>`).join('')}
      ${bd.map(b => `<div class="up-c bd">${esc(b.title)}</div>`).join('')}
      ${[...all, ...timed].slice(0, 3).map(e => `<div class="up-e" style="--tc:${evColor(e)}">${e.allDay ? '' : `<small>${hhmm(e.start)}</small>`}${esc(cleanTitle(e.title))}</div>`).join('')}
      ${all.length + timed.length > 3 ? `<div class="up-m">+${all.length + timed.length - 3}</div>` : ''}
      ${ts.length ? `<div class="up-t">${ts.length} att göra</div>` : ''}</a>`;
  }).join('')}</div>`;
}

export function render(el) {
  if (!S.data) {
    el.innerHTML = `<div class="os">${cover()}</div>` + empty('Ingen data än. Klicka på kugghjulet i sidomenyn för att koppla KC.');
    return;
  }
  const t = todayStr(), now = new Date();
  const tt = todayTasks(), w = waitingItems(), f = fireList();
  const evs = events().filter(e => !e.allDay && evOnDay(e, t) && modeCls(e.mode) !== null && !isShootDup(e));
  const evDone = evs.filter(e => new Date(e.end) <= now).length;
  const pc = projCards();
  const more = openMore();
  const moreAvail = MORE.filter(id => W[id] && (!W[id].when || W[id].when()));
  const late = tt.list.filter(isLate).length;
  const nextEv = events().filter(e => !e.allDay && new Date(e.end) > now && modeCls(e.mode) !== null && !isShootDup(e)).sort((a, b) => String(a.start).localeCompare(String(b.start)))[0];
  const fireRows = f.slice(0, 7).map(x => x.kind === 'task' ? taskRow(x.t) : x.w
    ? `<a class="item fire" href="${esc(x.w.url || '#/projekt/' + encodeURIComponent(x.p.tag))}"><div class="glyph">${icon('flame', 16)}</div><div class="main"><div class="title">${esc(x.w.name)}</div><div class="sub">${esc(x.p.name)}</div></div></a>`
    : x.html || '').join('');
  const sec = (id, title, ic, n, body, extra = '', cls = '') => `<section class="mp-sec ${cls}" id="${id}"><header class="mp-h"><span class="mp-ic">${icon(ic, 15)}</span><h3>${title}</h3>${n ? `<span class="mp-n">${n}</span>` : ''}<span class="sp"></span>${extra}</header><div class="mp-card">${body}</div></section>`;
  const emptyLine = (txt, ic) => `<div class="mp-empty">${icon(ic, 20)}<span>${txt}</span></div>`;
  const waitRows = w.ws.slice(0, 6).map(x => { const c = contactOf(x); const d = waitedDays(x); return `<div class="wt item" data-task="${esc(x.id)}"><span class="av" style="--tc:${tagColor(x.tags?.[0] || x.list)}">${esc(initials(c?.name || cleanTitle(x.title)))}</span><div class="main"><div class="title">${esc(cleanTitle(x.title))}</div><div class="sub">${esc(c?.name || cleanName(x.list))}</div></div><span class="wd ${d >= 7 ? 'old' : ''}">${d} d</span><button class="check" aria-label="Klar"></button></div>`; }).join('');
  // ---------- bento: rutor vars storlek följer innehållet ----------
  const tile = (id, cls, title, ic, n, body, extra = '') => `<section class="bt ${cls}" data-bt="${id}"><header class="mp-h"><span class="mp-ic">${icon(ic, 15)}</span><h3>${title}</h3>${n ? `<span class="mp-n">${n}</span>` : ''}<span class="sp"></span>${extra}</header><div class="bt-b">${body}</div></section>`;
  const numTile = (id, title, n, sub, href) => `<a class="bt w2 bt-num" data-bt="${id}" href="${href}"><span class="bt-k">${title}</span><b class="num">${n}</b><span class="bt-s">${sub}</span></a>`;
  const until = nextEv ? Math.round((new Date(nextEv.start) - now) / 60e3) : 0;
  const untilTxt = !nextEv ? '' : until <= 0 ? 'Pågår nu' : until < 60 ? `Härnäst, om ${until} min` : until < 24 * 60 ? `Härnäst, om ${Math.floor(until / 60)} tim${until % 60 ? ' ' + until % 60 + ' min' : ''}` : 'Härnäst';
  const hero = nextEv
    ? `<a class="bt bt-hero" data-bt="next" href="#/mote/${encodeURIComponent(nextEv.id)}/${encodeURIComponent(nextEv.start)}" style="--tc:${evColor(nextEv)}"><span class="bt-k">${untilTxt}</span><b>${esc(cleanTitle(nextEv.title))}</b><span class="bt-s"><i></i>${evOnDay(nextEv, t) ? '' : esc(dayLabel(ymd(new Date(nextEv.start)))) + ' '}${hhmm(nextEv.start)}–${hhmm(nextEv.end)}${nextEv.location ? ', ' + esc(String(nextEv.location).split(',')[0]) : ''}</span>${joinChip(nextEv, true)}</a>`
    : `<div class="bt bt-hero calm" data-bt="next"><span class="bt-k">Kalendern</span><b>Inget mer inbokat</b><span class="bt-s">Resten av dagen är din</span></div>`;
  const todoRows = tt.list.filter(x => !isFire(x));
  const oldest = w.ws.length ? Math.max(...w.ws.map(waitedDays)) : 0;
  const soon = (S.data?.birthdays || []).filter(b => b.date >= t && b.date <= ymd(addDays(now, 14))).sort((x, y) => x.date.localeCompare(y.date)).slice(0, 3);
  const q = window.KC_QUOTES || [];
  const qi = q.length ? q[Math.floor((parseYmd(t) - new Date(2026, 0, 1)) / 864e5) % q.length] : null;
  const privOn = modeCls('privat') !== null;
  const mf = followUpHtml(), mob = isMob();
  const mac = !mob && !telefon(), dold = id => { const x = bLayout()[id]; return !!(x?.h ?? (x?.o != null ? false : mobDefault(id).h)); };
  const nere = `${pc.priv ? `<div class="os-sec"><h3>Projects och Areas</h3><a href="#/projekt">Alla</a></div>
    <div class="os-proj">${pc.html}</div>` : ''}
    <div class="os-sec"><h3>Kommande</h3><a href="#/horisont">Horisonten</a></div>
    ${upcoming()}
    <div class="os-sec"><h3>Mer</h3></div>
    <div class="os-more">${moreAvail.map(id => `<button class="chip ${more.includes(id) ? 'on' : ''}" data-more="${id}">${esc(W[id].title)}</button>`).join('')}</div>
    <div class="os-panels">${more.filter(id => moreAvail.includes(id)).map(id => `<section class="oc dw-${id}"><header><h3>${esc(W[id].title)}</h3>${headExtra(id)}<button class="oc-a" data-moreclose="${id}" aria-label="Stäng">${icon('x', 14)}</button></header>${safe(id, 'l')}</section>`).join('')}</div>`;
  // Mac och liggande iPad: tre spalter, varje sak en gång. Resten ligger längre ned.
  if (mac) el.innerHTML = `${MAC.html({ dold, mf, qi, kvall: now.getHours() >= 15, privat: privOn, brand: f, brandRad: x => x.kind === 'task' ? '' : x.w ? `<a class="id-r" href="${esc(x.w.url || '#/projekt/' + encodeURIComponent(x.p.tag))}"><i class="c-mig">${icon('flame', 18)}</i><span><b>${esc(x.w.name)}</b><small>${esc(x.p.name)}</small></span></a>` : x.html || '', lay: bLayout(), projekt: activeProjects().filter(p => p.cfg && visible(p)).slice(0, 4), projRuta: macProj, anteckningar: n => noteRader(senasteNotes(n)), filer: hasDrive() ? `<div class="os-files" id="osFiles">${filesStrip(recentCached())}</div>` : '' })}<div class="os mp bento id-nere">${nere}</div>`;
  else el.innerHTML = `<div class="os mp bento">
    ${cover(dayline())}
    <div class="bn">
      ${hero}
      ${(() => { const n = inboxCount(); return mob && !n && !EDIT ? '' : numTile('inbox', 'Inkorg', n, n ? 'att gå igenom' : 'inkorg noll', '#/inkorg'); })()}
      ${w.n ? numTile('wait', 'Väntar på svar', w.n, oldest > 0 ? `äldst ${oldest} ${oldest === 1 ? 'dag' : 'dagar'}` : 'sedan i dag', '#/uppgifter/vantar') : ''}
      ${late && !mob ? numTile('late', 'Försenat', late, late === 1 ? 'uppgift' : 'uppgifter', '#/uppgifter/forsenade') : ''}
      ${soon.length ? `<section class="bt w2 bt-bday" data-bt="bday"><span class="bt-k">${icon('gift', 14)}Fyller år</span><div class="bt-bl">${soon.map(b => `<div><b>${esc(firstName(b.title))}</b><span>${b.date === t ? 'i dag' : esc(dayLabel(b.date))}</span></div>`).join('')}</div></section>` : ''}
      ${mf ? `<div class="bt bt-mf" data-bt="follow">${mf}</div>` : ''}
      ${f.length ? `<section class="bt bt-need" data-bt="need"><header class="mp-h"><span class="mp-ic clt">${icon('spark', 15)}</span><h3>Det här behöver dig</h3><span class="mp-n">${f.length}</span><span class="sp"></span><button class="qb sm" data-clask="Vilka tre saker ska jag ta först, och varför?">Vad tar jag först?</button></header><div class="bt-b">${fireRows}</div></section>` : ''}
      ${tile('todo', 'bt-todo r2', 'Att göra idag', 'check', tt.list.length, (todoRows.slice(0, 9).map(x => taskRow(x, { noToday: mob })).join('') || emptyLine('Inget mer att göra idag', 'done')) + (todoRows.length > 3 ? `<a class="oc-more bt-more" data-n3="${todoRows.length - 3}" data-n9="${Math.max(0, todoRows.length - 9)}" href="#/uppgifter/idag"></a>` : ''), `<button class="qb icon sm" data-dnewtask title="Ny uppgift">${icon('plus', 14)}</button>`)}
      ${tile('cal', 'bt-cal r2', 'Dagen', 'calendar', 0, agenda(), `<a class="qb icon sm" href="#/kalender/dag/${t}" title="Öppna dagen">${icon('out', 13)}</a>`)}
      ${privOn && (!mob || EDIT || vanor().habits.length) ? `<div class="${modeCls('privat')} bt-wrap">${tile('vanor', 'bt-vanor', 'Vanor', 'repeat', (() => { const v = vanor(); return v.habits.filter(h => doneOn(h.id, t, v)).length; })(), vanorHtml())}</div>` : ''}
      ${projTiles()}
      ${noteTile()}
      ${qi ? `<blockquote class="bt bt-quote" data-bt="quote"><p>${esc(qi[0])}</p><cite>${esc(qi[1])}</cite></blockquote>` : ''}
      ${hasDrive() ? tile('files', 'bt-files', 'Senaste filer', 'folder', 0, `<div class="os-files" id="osFiles">${filesStrip(recentCached())}</div>`, `<a class="qb icon sm" href="https://drive.google.com/drive/recent" target="_blank" rel="noopener" title="Drive">${icon('out', 13)}</a>`) : ''}
    </div>
    ${nere}
  </div>`;
  if (mac) MAC.bind(el, { satt: (id, h) => { const l = bLayout(); l[id] = { ...(l[id] || {}), h }; saveLayoutLocal(l); emit('render'); }, las: bLayout, spara: l => { if (l) saveLayoutLocal(l); emit('render'); } });
  bind(el); bindVanor(el); bindFollowUp(el); applyLayout(el); pack(el); bindEdit(el);
  if (hasDrive() && !recentCached()) recentFiles(10).then(f => { const b = el.querySelector('#osFiles'); if (b) b.innerHTML = filesStrip(f); pack(el); }).catch(() => { const b = el.querySelector('#osFiles'); if (b) b.innerHTML = '<p class="oc-empty">Kunde inte hämta filerna.</p>'; });
}
const hasDrive = () => sources().some(s => S.raw[s.id]?.drive);
function filesStrip(fs) {
  if (!fs) return '<p class="oc-empty">Hämtar …</p>';
  return fs.slice(0, 10).map(f => { const k = kindOf(f); return `<a class="fcard2" href="${esc(f.url)}" target="_blank" rel="noopener" style="--fc:${k.color}">${fileGlyph(f)}<b>${esc(f.name.replace(/\.[a-z0-9]{2,5}$/i, ''))}</b><small>${esc(k.label)} · ${esc(relTime(f.updated))}</small></a>`; }).join('') || '<p class="oc-empty">Inga ändrade filer de senaste veckorna.</p>';
}
function cover(mid = '') {
  const now = new Date(), t = todayStr(), w = S.weather, h = now.getHours();
  // iPhone: rutan Fyller år visar redan dagens födelsedagar, om den inte är dold.
  const bdays = isMob() && !bLayout().bday?.h ? [] : (S.data?.birthdays || []).filter(b => b.date === t);
  const hello = h < 5 ? 'God natt' : h < 10 ? 'God morgon' : h < 17 ? 'Hej' : h < 22 ? 'God kväll' : 'God natt';
  const eve = h >= 15;
  return `<header class="os-cover ${h < 10 ? 'morn' : eve ? 'eve' : 'day'}">
    <div class="oc-top"><div><div class="g-hello">${DAYS[now.getDay()][0].toUpperCase() + DAYS[now.getDay()].slice(1)} ${now.getDate()} ${MONTHS[now.getMonth()]}</div>
      <div class="g-day">${hello}, ${esc(S.data?.me || 'Mathias')}</div>
      <div class="g-meta"><span>Vecka ${week(now)}</span>${w ? `<button type="button" class="vd-lank" data-vader>${Math.round(w.temp)}° ${WX(w.code)}${w.place ? ' · ' + esc(w.place) : ''}${w.days?.[0]?.upp ? ` · Sol upp ${w.days[0].upp}, ner ${w.days[0].ner}` : ''}</button>` : ''}${bdays.length ? `<span>Fyller år: ${bdays.map(b => esc(b.title)).join(', ')}</span>` : ''}</div>
      ${(() => { const q = window.KC_QUOTES || []; const x = q.length ? q[Math.floor((parseYmd(t) - new Date(2026, 0, 1)) / 864e5) % q.length] : null; return x ? `<div class="g-quote"><q>${esc(x[0])}</q> <cite>${esc(x[1])}</cite></div>` : ''; })()}</div>
      ${S.data ? `<div class="oc-cap">${widget('capture')}</div>` : ''}
      ${S.data ? `<div class="oc-ritual"><button class="btn oc-search" data-tbsearch title="Sök (eller svep nedåt mitt på skärmen)" aria-label="Sök">${icon('search', 15)}</button><button class="btn oc-claude" data-occlaude title="Fråga Claude" aria-label="Fråga Claude">${icon('spark', 15)}</button><button class="btn oc-edit" data-btedit title="Flytta, ändra storlek, dölj och färglägg rutorna" aria-label="Redigera rutor">${icon('grip', 14)}<span>Redigera rutor</span></button>${eve ? `<button class="btn solid" data-endday>Avsluta dagen</button>` : ''}</div>` : ''}</div>
    ${S.data ? `<p class="os-brief">${icon('spark', 15)}<span>${esc(brief())}</span></p>` : ''}
    ${mid}
  </header>`;
}
// ---------- redigerbara rutor: ordning, storlek, dold och färg sparas per enhetstyp ----------
const isMob = () => matchMedia('(max-width: 899px)').matches;
const BKEY = () => isMob() ? 'bento_mobil2' : 'bento_stor';
// iPhone: Mathias ordning (dec 2026). Härnäst och projekt är dolda som standard men kan slås på under Redigera rutor.
const MOB_ORDER = ['quote', 'cal', 'follow', 'inbox', 'wait', 'late', 'todo', 'vanor', 'need', 'bday', 'notes', 'files'];
const mobDefault = id => isMob() ? { o: MOB_ORDER.includes(id) ? MOB_ORDER.indexOf(id) : 50, h: id === 'next' || id.startsWith('p-') } : { h: id.startsWith('p-') }; // projekt hör hemma i projektvyn (Mathias, dec 2026)
const TINTS = ['', 'sand', 'salvia', 'dimma', 'rosa', 'lila'];
const TNAME = { '': 'Vit', sand: 'Sand', salvia: 'Salvia', dimma: 'Dimma', rosa: 'Rosa', lila: 'Lila' };
let EDIT = false;
const bLayout = () => store.get(BKEY(), {});
const saveLayoutLocal = l => store.set(BKEY(), l);
function applyLayout(el) {
  const g = el.querySelector('.bn'); if (!g) return;
  const l = bLayout(), tiles = [...g.querySelectorAll('[data-bt]')];
  tiles.forEach((b, i) => {
    const x = l[b.dataset.bt] || mobDefault(b.dataset.bt);
    b.style.order = x.o != null ? x.o : 100 + i;
    b.classList.remove('sz-s', 'sz-m', 'sz-l'); if (x.s) b.classList.add('sz-' + x.s);
    if (x.c) b.dataset.tint = x.c; else delete b.dataset.tint;
    b.classList.toggle('bt-in', x.d === 'in');
    b.hidden = !!x.h && !EDIT; b.classList.toggle('bt-off', !!x.h);
  });
}
function bindEdit(el) {
  const g = el.querySelector('.bn'); if (!g) return;
  el.querySelectorAll('[data-btedit]').forEach(b => b.onclick = () => { EDIT = !EDIT; emit('render'); });
  g.classList.toggle('editing', EDIT);
  if (!EDIT) return;
  const tiles = () => [...g.querySelectorAll('[data-bt]')].sort((a, b) => (+a.style.order) - (+b.style.order));
  const write = fn => { const l = bLayout(); tiles().forEach((b, i) => { l[b.dataset.bt] = { ...(l[b.dataset.bt] || {}), o: i }; }); fn(l); saveLayoutLocal(l); applyLayout(el); pack(el); };
  const bar = document.createElement('div');
  bar.className = 'bt-editbar';
  bar.innerHTML = `<span>${matchMedia('(pointer: coarse)').matches ? 'Använd knapparna på varje ruta: flytta, storlek, färg och dölj.' : 'Dra rutorna, eller använd knapparna på varje ruta.'} Ändringarna gäller ${matchMedia('(max-width: 899px)').matches ? 'telefonen' : 'datorn och surfplattan'}.</span>${isMob() && !vanor().habits.length && modeCls('privat') !== null ? '<button class="btn" data-btvana>Ny vana</button>' : ''}<button class="btn" data-btreset>Återställ</button><button class="btn solid" data-btdone>Klar</button>`;
  g.before(bar);
  bar.querySelector('[data-btvana]')?.addEventListener('click', () => { const n = prompt('Vad vill du göra regelbundet?'); if (n?.trim()) { addHabit(n); EDIT = false; emit('render'); } });
  bar.querySelector('[data-btdone]').onclick = () => { EDIT = false; emit('render'); };
  bar.querySelector('[data-btreset]').onclick = () => { saveLayoutLocal({}); applyLayout(el); pack(el); emit('render'); };
  tiles().forEach(b => {
    const id = b.dataset.bt, x = bLayout()[id] || {};
    const tb = document.createElement('div');
    tb.className = 'bt-tools';
    tb.innerHTML = `<button data-a="up" aria-label="Flytta tidigare">${icon('left', 13)}</button><button data-a="down" aria-label="Flytta senare">${icon('right', 13)}</button>
      <button data-a="size" aria-label="Ändra storlek">${{ s: 'Liten', m: 'Mellan', l: 'Bred' }[x.s] || 'Auto'}</button>
      <button data-a="depth" class="${x.d ? 'on' : ''}" aria-label="Upphöjd eller stansad" title="${x.d ? 'Stansad – klicka för upphöjd' : 'Upphöjd – klicka för stansad'}">${x.d ? 'Stansad' : 'Upphöjd'}</button>
      <button data-a="tint" aria-label="Byt färg"><i class="bt-sw" data-tint="${x.c || ''}"></i></button>
      <button data-a="hide" aria-label="${x.h ? 'Visa' : 'Dölj'}">${icon(x.h ? 'eye' : 'x', 13)}</button>`;
    b.appendChild(tb);
    b.draggable = true;
    b.addEventListener('dragstart', e => { b.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); });
    b.addEventListener('dragend', () => b.classList.remove('dragging'));
    b.addEventListener('dragover', e => { e.preventDefault(); b.classList.add('dropover'); });
    b.addEventListener('dragleave', () => b.classList.remove('dropover'));
    b.addEventListener('drop', e => {
      e.preventDefault(); b.classList.remove('dropover');
      const from = e.dataTransfer.getData('text/plain'); if (!from || from === id) return;
      const list = tiles().map(t => t.dataset.bt); const fi = list.indexOf(from); list.splice(fi, 1); list.splice(list.indexOf(id), 0, from);
      write(l => list.forEach((k, i) => { l[k] = { ...(l[k] || {}), o: i }; }));
    });
    tb.onclick = e => {
      const btn = e.target.closest('button'); if (!btn) return;
      e.preventDefault(); e.stopPropagation();
      const a = btn.dataset.a, list = tiles().map(t => t.dataset.bt), i = list.indexOf(id);
      if (a === 'up' && i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; write(l => list.forEach((k, j) => { l[k] = { ...(l[k] || {}), o: j }; })); }
      if (a === 'down' && i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; write(l => list.forEach((k, j) => { l[k] = { ...(l[k] || {}), o: j }; })); }
      if (a === 'size') write(l => { const c = l[id]?.s; l[id] = { ...(l[id] || {}), s: { undefined: 's', s: 'm', m: 'l', l: undefined }[c] }; });
      if (a === 'tint') write(l => { const c = l[id]?.c || ''; l[id] = { ...(l[id] || {}), c: TINTS[(TINTS.indexOf(c) + 1) % TINTS.length] || undefined }; });
      if (a === 'depth') write(l => { l[id] = { ...(l[id] || {}), d: l[id]?.d ? undefined : 'in' }; });
      if (a === 'hide') write(l => { l[id] = { ...(l[id] || {}), h: !l[id]?.h }; });
      emit('render');
    };
  });
  // Ingen navigering eller avbockning medan rutorna redigeras.
  g.addEventListener('click', e => { if (EDIT && !e.target.closest('.bt-tools')) { e.preventDefault(); e.stopPropagation(); } }, true);
}

/** Projektrutor: fas, nästa milstolpe och inspelningens framsteg. Bara aktiva projekt med registerpost. */
function projNext(p) {
  const t = todayStr(), c = p.cfg || {};
  return [...(c.deadlines || []).map(x => ({ date: x.date, name: x.name })),
    ...(c.phases || []).filter(x => x.milestone).map(x => ({ date: x.start, name: (x.film ? 'F' + x.film + ' ' : '') + x.name })),
    ...(c.shoot?.lastDay ? [{ date: c.shoot.lastDay, name: 'Sista inspelningsdag' }] : [])]
    .filter(x => x.date >= t).sort((a, b) => a.date.localeCompare(b.date))[0];
}
function projTiles() {
  return activeProjects().filter(p => p.cfg && visible(p)).slice(0, 4).map(p => {
    const sh = p.cfg.shoot, nx = projNext(p), open = p.tasks.filter(x => !S.done[x.id]).length;
    const phase = sh ? `Inspelning dag ${sh.doneDays} av ${sh.totalDays}` : (S.data?.summaries?.[p.tag] || p.cfg.phase || '').split('\n')[0];
    const pct = sh && sh.totalDays ? Math.round(sh.doneDays / sh.totalDays * 100) : null;
    return `<a class="bt w2 bt-proj ${modeCls(p.mode) || ''}" data-bt="p-${esc(p.tag)}" href="#/projekt/${encodeURIComponent(p.tag)}" style="--tc:${tagColor(p.tag)}">
      <span class="bt-k"><i class="bt-dot"></i>${esc(p.name)}</span>
      <b class="bt-pn">${nx ? esc(nx.name) : open ? `${open} öppna uppgifter` : 'Inget planerat'}</b>
      <span class="bt-s">${nx ? esc(dayLabel(nx.date)) + (phase ? ' · ' : '') : ''}${esc(phase || '')}</span>
      ${pct != null ? `<span class="bt-bar"><i style="width:${pct}%"></i></span>` : ''}</a>`;
  }).join('');
}
/** Projektet som del på Idag på Mac. Stor visar även de närmaste uppgifterna. */
function macProj(p, z) {
  const sh = p.cfg.shoot, nx = projNext(p), open = p.tasks.filter(x => !S.done[x.id]), pct = sh?.totalDays ? Math.round(sh.doneDays / sh.totalDays * 100) : null;
  const fas = sh ? `Inspelning dag ${sh.doneDays} av ${sh.totalDays}` : (S.data?.summaries?.[p.tag] || p.cfg.phase || '').split('\n')[0];
  return `<a class="id-r" href="#/projekt/${encodeURIComponent(p.tag)}" style="--tc:${tagColor(p.tag)}"><i class="id-pf"></i><span><b>${nx ? esc(nx.name) : open.length ? `${open.length} ${open.length === 1 ? 'öppen uppgift' : 'öppna uppgifter'}` : 'Inget planerat'}</b><small>${esc([nx && dayLabel(nx.date), fas].filter(Boolean).join(', '))}</small>${pct !== null ? `<u class="id-pb"><i style="width:${pct}%"></i></u>` : ''}</span></a>${z === 'l' ? open.sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9'))).slice(0, 4).map(x => taskRowMac(x, { vy: 'idag' })).join('') : ''}`;
}
const senasteNotes = n => notes().filter(x => x.modified).sort((a, b) => String(b.modified).localeCompare(String(a.modified))).slice(0, n);
const noteRader = ns => ns.map(n => `<a class="bt-nr" href="#/anteckning/${encodeURIComponent(n.id)}"><span>${esc(n.title)}</span><small>${esc(relTime(n.modified))}</small></a>`).join('');
function noteTile() {
  const ns = senasteNotes(4);
  if (!ns.length) return '';
  return `<section class="bt bt-notes" data-bt="notes"><header class="mp-h"><span class="mp-ic">${icon('note', 15)}</span><h3>Senaste anteckningar</h3><span class="sp"></span><a class="qb icon sm" href="#/anteckningar" title="Alla anteckningar">${icon('out', 13)}</a></header>
    <div class="bt-b">${noteRader(ns)}</div></section>`;
}
/** Bento-packning: varje ruta får exakt den höjd innehållet kräver och rutorna fyller luckorna (rader om 8 px). */
function pack(el) {
  const g = el.querySelector('.bn'); if (!g) return;
  const run = () => {
    // Mac: rutorna följer fasta storleksmallar i CSS (Mathias 2026-12-13), ingen höjd efter innehåll.
    if (matchMedia('(min-width: 900px)').matches) { g.querySelectorAll(':scope > .bt, :scope > .bt-wrap > .bt').forEach(b => { b.style.gridRowEnd = ''; b.style.alignSelf = ''; }); return; }
    const gap = parseFloat(getComputedStyle(g).columnGap) || 14;
    const tiles = [...g.querySelectorAll(':scope > .bt, :scope > .bt-wrap > .bt')];
    tiles.forEach(b => { b.style.gridRowEnd = ''; b.style.alignSelf = 'start'; });
    const hs = tiles.map(b => b.getBoundingClientRect().height);
    tiles.forEach((b, i) => { b.style.alignSelf = ''; b.style.gridRowEnd = 'span ' + Math.ceil((hs[i] + gap) / 8); });
  };
  run();
  if (g._ro) g._ro.disconnect();
  let w = g.clientWidth;
  g._ro = new ResizeObserver(() => { if (g.clientWidth !== w) { w = g.clientWidth; run(); } });
  g._ro.observe(g);
  g.addEventListener('input', () => requestAnimationFrame(run));
  document.fonts?.ready.then(run);
}
// ---------- mötesuppföljning: när ett möte är slut frågar KC vad som blev bestämt ----------
const MF_PROMPT = `Jag har precis haft det här mötet. Gör om mina anteckningar till:
1. **Uppgifter** som kc-uppgifter – en per åtagande. Ange vem det gäller (@namn om det är någon annan än jag), datum om det nämns, och projektets tagg om mötet hör till ett projekt.
2. **Beslut** – korta punkter med det som blev bestämt.
3. **Öppna frågor** – det som inte blev avgjort.
Hitta inte på något som inte står i anteckningarna. Svenska, kort.`;
const mfDone = () => store.get('mf_done', []);
const mfKey = e => `${e.id}|${e.start}`;
/** Senaste mötet som slutat de senaste fyra timmarna och inte följts upp (eget läge, minst en kvart långt). */
function meetingToFollowUp() {
  const now = new Date(), t = todayStr(), done = new Set(mfDone());
  return dayItems(t).timed.filter(e => modeCls(e.mode) === '' && new Date(e.end) <= now && now - new Date(e.end) < 4 * 3600e3 && new Date(e.end) - new Date(e.start) >= 15 * 60e3 && !done.has(mfKey(e)))
    .sort((a, b) => String(b.end).localeCompare(String(a.end)))[0] || null;
}
function followUpHtml() {
  const e = meetingToFollowUp(); if (!e) return '';
  return `<section class="mf" data-mf="${esc(mfKey(e))}" style="--tc:${evColor(e)}">
    <header><span class="mp-ic">${icon('calendar', 15)}</span><div class="mf-t"><small>Mötet är slut, ${hhmm(e.start)}–${hhmm(e.end)}</small><b>${esc(cleanTitle(e.title))}</b></div><button class="qb sm" data-mfskip>Inget att följa upp</button></header>
    <textarea data-mftext rows="2" placeholder="Vad blev bestämt? Skriv eller diktera några rader."></textarea>
    <footer><button class="qb sm solid" data-mfgo>${icon('spark', 13)}Gör förslag</button><a class="qb sm" href="#/mote/${encodeURIComponent(e.id)}/${encodeURIComponent(e.start)}">Öppna mötet</a><span class="mf-hint">Du godkänner varje förslag innan något sparas.</span></footer>
  </section>`;
}
function bindFollowUp(el) {
  const box = el.querySelector('.mf'); if (!box) return;
  const key = box.dataset.mf, mark = () => { store.set('mf_done', [...mfDone().slice(-60), key]); emit('render'); };
  box.querySelector('[data-mfskip]').onclick = mark;
  const ta = box.querySelector('[data-mftext]');
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(280, ta.scrollHeight + 2) + 'px'; });
  box.querySelector('[data-mfgo]').onclick = () => {
    const text = ta.value.trim(); if (!text) { ta.focus(); return; }
    const e = dayItems(todayStr()).timed.find(x => mfKey(x) === key); if (!e) return mark();
    const who = (e.attendees || []).map(a => a.name || a.email).filter(Boolean).slice(0, 12).join(', ');
    const tag = (e.tags || []).find(g => !/^#\d{6}$/.test(g)) || '';
    import('../claude.js').then(c => {
      c.open({ label: cleanTitle(e.title), text: `Möte: ${cleanTitle(e.title)}\nTid: ${e.start} – ${e.end}${who ? '\nDeltagare: ' + who : ''}${tag ? '\nProjekt: ' + tag : ''}\n\nMina anteckningar från mötet:\n${text}` });
      c.ask(MF_PROMPT, 'Följ upp mötet');
    });
    ta.blur(); mark();
  };
}
/** Dagslinjen: hela dagen som en horisont. Möten som staplar, solen står där klockan är, luckorna syns direkt. */
function dayline() {
  const now = new Date(), t = todayStr();
  const M = iso => { const d = new Date(iso); return ymd(d) > t ? 1440 : ymd(d) < t ? 0 : d.getHours() * 60 + d.getMinutes(); };
  const evs = dayItems(t).timed.filter(e => modeCls(e.mode) !== null).map(e => ({ e, a: M(e.start), b: Math.max(M(e.start) + 10, M(e.end)) }));
  const nowM = now.getHours() * 60 + now.getMinutes();
  const A = Math.floor(Math.min(7 * 60, nowM >= 5 * 60 ? nowM : 1440, ...evs.map(x => x.a)) / 60) * 60, B = Math.min(1440, Math.ceil(Math.max(19 * 60, nowM + 30, ...evs.map(x => x.b)) / 60) * 60);
  const pos = m => ((m - A) / (B - A) * 100).toFixed(2);
  const lanes = [];
  // Det andra lägets händelser (tonade) blir tunna streck på linjen: de visar när tiden är upptagen utan att ta plats.
  evs.forEach(x => { x.ghost = modeCls(x.e.mode) !== ''; if (x.ghost) return; let i = lanes.findIndex(end => end <= x.a); if (i < 0) { i = lanes.length; lanes.push(0); } lanes[i] = x.b; x.lane = Math.min(i, 2); });
  const nl = Math.max(1, Math.min(3, lanes.length));
  const step = (B - A) / 60 > 13 ? 2 : 1;
  let ticks = ''; for (let h = A / 60; h <= B / 60; h++) ticks += `<span class="dl-tick ${(h - A / 60) % step ? 'minor' : ''}" style="left:${pos(h * 60)}%">${(h - A / 60) % step ? '' : `<b>${String(h % 24).padStart(2, '0')}</b>`}</span>`;
  const bars = evs.map(x => `<a class="dl-ev item event ${x.ghost ? 'ghost' : ''} ${x.b <= nowM ? 'past' : ''} ${x.a <= nowM && x.b > nowM ? 'cur' : ''}" data-ev="${esc(x.e.id)}" data-evs="${esc(x.e.start)}" title="${esc(hhmm(x.e.start) + '–' + hhmm(x.e.end) + ' ' + cleanTitle(x.e.title))}" style="left:${pos(x.a)}%;width:calc(${((x.b - x.a) / (B - A) * 100).toFixed(2)}% - 2px);--lane:${x.lane || 0};--tc:${evColor(x.e)}">${x.ghost ? '' : `<span>${esc(cleanTitle(x.e.title))}</span>`}</a>`).join('');
  // längsta lucka mellan nu och 18 (arbetstid) – det som går att planera in något i
  const own = evs.filter(x => modeCls(x.e.mode) === '').sort((p, q) => p.a - q.a); let cur = Math.max(nowM, 8 * 60), gap = null; const end = 18 * 60;
  [...own.filter(x => x.a < end), { a: end, b: end }].forEach(x => { if (x.a > cur && x.a <= end && (!gap || x.a - cur > gap.b - gap.a)) gap = { a: cur, b: x.a }; cur = Math.max(cur, x.b); });
  const f = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const left = evs.filter(x => x.b > nowM && modeCls(x.e.mode) === '').length;
  const cap = [left ? `${left} ${left === 1 ? 'möte' : 'möten'} kvar` : evs.length ? 'Inga fler möten idag' : 'Inga möten idag', gap && gap.b - gap.a >= 45 ? `längsta luckan ${f(gap.a)}–${f(gap.b)}` : ''].filter(Boolean).join(', ');
  return `<div class="dayline" style="--lanes:${nl}"><div class="dl-cap">${esc(cap)}<a href="#/kalender/dag/${t}">Öppna dagen</a></div>
    <div class="dl-track">${nowM > A ? `<i class="dl-past" style="width:${pos(Math.min(nowM, B))}%"></i>` : ''}${ticks}${bars}${nowM >= A && nowM <= B ? `<div class="dl-now" style="left:${pos(nowM)}%"><em>${f(nowM)}</em></div>` : ''}</div></div>`;
}
function safe(id, size) { try { return widget(id, size); } catch (e) { console.error(e); return empty('Kunde inte visa: ' + esc(e.message)); } }

function headExtra(id) {
  if (id === 'tasks') { const t = pref('d_tasks', 'idag'); return `<span class="dtabs">${[['idag', 'Idag'], ['vecka', 'Veckan'], ['forsenat', 'Försenat'], ['utan', 'Utan datum']].map(([k, l]) => `<button data-dtab="${k}" class="${k === t ? 'on' : ''}">${l}</button>`).join('')}</span>`; }
  if (id === 'week') return `<a class="hlink" href="#/kalender/vecka">Kalender →</a>`;
  if (id === 'projects') return `<a class="hlink" href="#/projekt">Alla →</a>`;
  if (id === 'notes') return `<a class="hlink" href="#/anteckningar">Alla →</a>`;
  return '';
}

// ---------- widgets ----------
function widget(id, size) {
  const t = todayStr(), now = new Date();
  switch (id) {
    case 'greet': return greet();
    case 'capture': {
      const inbox = tasks().filter(x => /INBOX/i.test(x.list));
      return `<form class="capture omni" data-capture><span class="omni-i">${icon('plus', 18)}</span><input placeholder="Fånga eller fråga Claude…  ⌘K" autocomplete="off" aria-label="Fånga eller fråga">
          <button type="button" class="omni-c" data-askclaude title="Fråga Claude (⌘↵)">${icon('spark', 17)}<span>Fråga</span></button><button class="omni-go" aria-label="Lägg i inkorgen">↵</button></form>
        <div class="cap-prev" data-capprev></div>
        <div class="cap-meta"><a href="#/uppgifter">${icon('inbox', 14)} Inkorgen <b>${inbox.length}</b></a>${inbox.slice(-2).reverse().map(x => `<span class="mini" data-task="${esc(x.id)}">${esc(cleanTitle(x.title))}</span>`).join('')}</div>`;
    }
    case 'focus': {
      const f = tasks().filter(x => /FOKUS/i.test(x.list) || (x.tags || []).includes('#FOKUS'))
        .sort((a, b) => (a.due || '9').localeCompare(b.due || '9')).slice(0, 5);
      const extra = f.length < 3 ? tasks().filter(x => x.due === t && !f.includes(x)).slice(0, 3 - f.length) : [];
      const all = [...f, ...extra];
      return all.length ? `<div class="focus">${all.map(x => `<div class="fitem item task ${S.done[x.id] ? 'done' : ''}" data-task="${esc(x.id)}"><button class="check" aria-label="Bocka av"></button><div class="main"><div class="title">${esc(cleanTitle(x.title))}</div>${x.due ? `<div class="sub"><span class="due ${isFire(x) ? 'firetext' : ''}">${esc(dayLabel(x.due))}</span></div>` : ''}</div></div>`).join('')}</div>`
        : empty('Lägg uppgifter i listan FOKUS eller tagga #FOKUS.');
    }
    case 'fire': {
      const f = fireList();
      return f.length ? f.slice(0, 8).map(x => x.kind === 'task' ? taskRow(x.t) : x.kind === 'mailsum' ? `<details class="item fire mailsum"><summary><div class="glyph" style="color:var(--fire)">✉</div><div class="main"><div class="title">${x.threads.length} mejl utan svar</div><div class="sub">Äldst ${x.threads[0].days} dagar · ${esc(x.threads[0].subject)}</div></div></summary>${x.threads.slice(0, 10).map(t => `<a class="ms-row" href="${esc(t.url)}"><b>${esc(t.subject)}</b><small>${esc(t.to || t.toEmail || '')} · ${t.days} d</small></a>`).join('')}</details>` : x.t && x.kind !== 'warn' ? (x.html || taskRow(x.t)) : `<a class="item fire" href="${esc(x.w.url || '#/projekt/' + encodeURIComponent(x.p.tag))}"><div class="glyph" style="color:var(--fire)">!</div><div class="main"><div class="title">${esc(x.w.name)}</div><div class="sub">${esc(x.p.name)}</div></div></a>`).join('') + (f.length > 8 ? `<a class="more-link" href="#/uppgifter/forsenade">${f.length - 8} till</a>` : '')
        : `<div class="calm">Inget brinner. ✓</div>`;
    }
    case 'next': {
      const up = events().filter(e => !e.allDay && new Date(e.end) > now && !isShootDup(e)).sort((a, b) => a.start.localeCompare(b.start));
      const cur = up.find(e => new Date(e.start) <= now), nx = up.find(e => new Date(e.start) > now);
      const mins = nx ? Math.round((new Date(nx.start) - now) / 60e3) : 0;
      const when = m => m < 60 ? `om ${m} min` : m < 24 * 60 ? `om ${Math.floor(m / 60)} h ${m % 60 ? (m % 60) + ' min' : ''}` : dayLabel(ymd(new Date(nx.start))) + ' ' + hhmm(nx.start);
      const video = e => videoOf(e)?.url;
      const block = (e, label) => `<div class="nx item event" data-ev="${esc(e.id)}" data-evs="${esc(e.start)}"><div class="main"><div class="nx-l">${label}</div><div class="nx-t">${esc(cleanTitle(e.title))}</div><div class="sub">${hhmm(e.start)}–${hhmm(e.end)}${e.location ? '<i class="sep">·</i>' + esc(e.location) : ''}</div>${video(e) ? `<a class="btn solid nx-join" href="${esc(video(e))}" target="_blank" rel="noopener">Anslut</a>` : ''}</div></div>`;
      // Inspelningsdag (idag/imorgon) räknas som nästa sak om den börjar före nästa händelse
      const sd = cfgProjects().filter(visible).flatMap(p => (p.shootDays || []).map(d => ({ p, d })))
        .map(x => { const m = /(\d{1,2})[:.](\d{2})\s*[–-]\s*(\d{1,2})[:.](\d{2})/.exec(x.d.hours || ''); const st = parseYmd(x.d.date), en = parseYmd(x.d.date); if (m) { st.setHours(+m[1], +m[2]); en.setHours(+m[3], +m[4]); } else { st.setHours(7); en.setHours(19); } return { ...x, st, en }; })
        .filter(x => x.en > now).sort((a, b) => a.st - b.st)[0];
      const shootBlock = x => `<a class="nx item" href="#/projekt/${encodeURIComponent(x.p.tag)}/produktion/dagar/${x.d.date}" style="--tc:${tagColor(x.p.tag)}"><div class="main"><div class="nx-l">${x.st <= now ? 'Pågår nu' : x.d.date === t ? 'idag ' + hhmm(x.st.toISOString()) : dayLabel(x.d.date) + ' ' + hhmm(x.st.toISOString())}</div><div class="nx-t">Inspelning dag ${x.d.day}</div><div class="sub">${esc([x.d.note, x.d.hours, x.p.name].filter(Boolean).join(' · '))}</div></div></a>`;
      const useShoot = sd && (sd.st - now) < 36 * 36e5 && (!nx || sd.st <= new Date(nx.start) || sd.st <= now);
      return (cur ? block(cur, 'Pågår nu') : '') + (useShoot ? shootBlock(sd) : '') + (nx && !(useShoot && cur) ? block(nx, when(mins)) : '') || `<div class="calm">Inget mer i kalendern idag.</div>`;
    }
    case 'claude': return `<div class="clw"><div class="clw-h">${icon('spark', 17)}<b>Claude</b></div>
      <p>${fireList().length ? `${fireList().length} saker brinner.` : 'Inget brinner.'} ${(() => { const n = events().filter(e => !e.allDay && evOnDay(e, t) && new Date(e.end) > now).length; return n ? `${n} ${n === 1 ? 'sak' : 'saker'} kvar i kalendern idag.` : 'Kalendern är fri resten av dagen.'; })()}</p>
      <div class="clw-b"><button data-clask="Lägg upp ett realistiskt upplägg för resten av dagen utifrån kalendern och det som brinner. Föreslå tidsblock.">Planera min dag</button><button data-clask="Vilka tre saker ska jag ta först, och varför? Kort.">Vad ska jag ta först?</button><button data-clask="Vad av det här kan jag stryka, skjuta på eller lämna över? Var konkret.">Vad kan jag släppa?</button></div></div>`;
    case 'read': {
      const r = tasks().filter(x => /^\W*läsa\b/i.test(cleanName(x.list || '')) && !S.done[x.id]).slice(0, 12);
      return r.length ? r.map(x => { const u = /https?:\/\/\S+/.exec(x.notes || '')?.[0]; return `<div class="item task rl" data-task="${esc(x.id)}"><button class="check" aria-label="Läst"></button><div class="main"><div class="title">${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(cleanTitle(x.title))}</a>` : esc(cleanTitle(x.title))}</div>${u ? `<div class="sub">${esc(u.replace(/^https?:\/\/(www\.)?/, '').split('/')[0])}</div>` : ''}</div></div>`; }).join('')
        : empty('Dela en länk till KC från iPhone med genvägen Läs senare, så hamnar den här.');
    }
    case 'agenda': return agenda();
    case 'tasks': {
      const tab = pref('d_tasks', 'idag');
      const mon = monday(now), sun = ymd(addDays(mon, 6));
      const list = tab === 'vecka' ? tasks().filter(x => x.due && x.due >= t && x.due <= sun) :
        tab === 'forsenat' ? tasks().filter(isFire) : tab === 'utan' ? tasks().filter(x => !x.due && !x.waiting) : tasks().filter(x => x.due === t);
      list.sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
      return `<div class="dlist">${list.slice(0, 12).map(x => taskRow(x)).join('') || empty('Inget här.')}</div>${list.length > 12 ? `<a class="more-link" href="#/uppgifter">Alla ${list.length}</a>` : ''}<button class="addrow" data-dnewtask>+ Ny uppgift</button>`;
    }
    case 'week': return weekStrip();
    case 'projects': {
      const ps = activeProjects().filter(visible).filter(p => p.cfg || p.tasks.length).slice(0, 8);
      return `<div class="dproj">${ps.map(p => {
        const sh = p.cfg?.shoot, open = p.tasks.length;
        const next = nextMs(p);
        const pct = sh ? Math.round(sh.doneDays / sh.totalDays * 100) : null;
        return `<a class="dp" href="#/projekt/${encodeURIComponent(p.tag)}" style="--tc:${tagColor(p.tag)}">
          <div class="dp-top"><span class="dp-tag">${esc(p.tag.slice(1))}</span>${p.fire.length ? `<span class="dp-fire">${p.fire.length}</span>` : ''}</div>
          <div class="dp-name">${esc(p.name)}</div><div class="dp-phase">${esc((S.data.summaries?.[p.tag] || '').split('\n')[0] || p.cfg?.phase || '')}</div>
          ${pct != null ? `<div class="bar"><i style="width:${pct}%"></i></div><div class="dp-s">Dag ${sh.doneDays}/${sh.totalDays} · ${sh.filmed}/${sh.scenes} scener</div>` : ''}
          <div class="dp-s">${open} uppgifter${next ? ` · ${esc(next.name)} ${esc(dayLabel(next.date))}` : ''}</div></a>`;
      }).join('')}</div>`;
    }
    case 'shoot': {
      const ps = cfgProjects().filter(visible).filter(p => p.shoot);
      return ps.map(p => {
        const s = p.shoot, d = s.today || s.next;
        return `<a class="shootw" href="#/projekt/${encodeURIComponent(p.tag)}/produktion${d ? '/dagar/' + d.date : ''}">
          <div class="big"><span class="num">${s.doneDays}</span><span class="of">av ${s.totalDays} dagar · ${esc(p.name)}</span></div>
          <div class="bar"><i style="width:${Math.round(s.doneDays / s.totalDays * 100)}%"></i></div>
          ${d ? `<div class="kv"><span>${s.today ? 'Idag' : esc(dayLabel(d.date))} · Dag ${d.day}</span><b>${esc(d.note || '')}</b></div><div class="kv"><span>Tider</span><b>${esc(d.hours || '')}</b></div>` : '<div class="kv"><span>Inspelningen är klar</span></div>'}
          <div class="kv"><span>Filmat</span><b>${s.filmed}/${s.scenes}</b></div>${s.restad ? `<div class="kv"><span>Restat</span><b class="firetext">${s.restad}</b></div>` : ''}</a>`
          + (p.callsheet ? `<a class="more-link" href="${esc(p.callsheet.url)}" target="_blank" rel="noopener">Senaste callsheet</a>` : '');
      }).join('');
    }
    case 'waiting': {
      const w = tasks().filter(x => x.waiting).sort((a, b) => waitedDays(b) - waitedDays(a));
      return w.length ? w.slice(0, 8).map(x => { const c = contactOf(x); return `<div class="witem item task ${isWaitingLong(x) ? 'fire' : ''}" data-task="${esc(x.id)}"><div class="main"><div class="title">${esc(cleanTitle(x.title))}</div><div class="sub">${c ? esc(c.name) + '<i class="sep">·</i>' : ''}<span class="due">${waitedDays(x)} dagar</span></div></div></div>`; }).join('') : `<div class="calm">Du väntar inte på någon.</div>`;
    }
    case 'stats': {
      const mon = monday(now), monS = ymd(mon), sunS = ymd(addDays(mon, 6));
      const doneWeek = (S.data.doneTasks || []).filter(x => x.completed && ymd(new Date(x.completed)) >= monS).filter(visible).length;
      const meet = events().filter(e => !e.allDay && evDay(e) >= monS && evDay(e) <= sunS).reduce((s, e) => s + (new Date(e.end) - new Date(e.start)) / 36e5, 0);
      const open = tasks().filter(x => !S.done[x.id]).length, over = tasks().filter(x => isFire(x) || isLate(x)).length;
      return `<div class="stats">
        <div><b class="num">${doneWeek}</b><span>klara i veckan</span></div>
        <div><b class="num">${open}</b><span>öppna</span></div>
        <div><b class="num ${over ? 'firetext' : ''}">${over}</b><span>försenade</span></div>
        <div><b class="num">${Math.round(meet)}</b><span>tim möten resten av veckan</span></div></div>`;
    }
    case 'milestones': {
      const items = cfgProjects().filter(visible).flatMap(p => [
        ...(p.deadlines || []).map(x => ({ d: x.date, n: x.name, p })), ...(p.phases || []).filter(x => x.milestone).map(x => ({ d: x.start, n: (x.film ? 'F' + x.film + ' ' : '') + x.name, p })),
        ...(p.shoot?.lastDay ? [{ d: p.shoot.lastDay, n: 'Sista inspelningsdag', p }] : []),
      ]).filter(x => x.d >= t).sort((a, b) => a.d.localeCompare(b.d))
        .filter((x, i, a) => a.findIndex(y => y.d === x.d && y.p === x.p && (y.n === x.n || y.n.replace(/^F\d /, '') === x.n.replace(/^F\d /, '') && /^F\d /.test(y.n) !== /^F\d /.test(x.n))) === i).slice(0, 7);
      return items.length ? items.map(x => `<a class="item" href="#/projekt/${encodeURIComponent(x.p.tag)}"><div class="time"><small>${esc(MONTHS[parseYmd(x.d).getMonth()].slice(0, 3))}</small>${parseYmd(x.d).getDate()}</div><div class="main"><div class="title">${esc(x.n)}</div><div class="sub">${esc(x.p.name)}<i class="sep">·</i>${esc(dayLabel(x.d))}</div></div></a>`).join('') : empty('Inga kommande milstolpar.');
    }
    case 'notes': {
      const daily = (S.data.notes || []).find(n => (n.tags || []).includes('#' + t.slice(2).replace(/-/g, '')) && /^dag\b/i.test(n.title));
      const recent = notes().slice().sort((a, b) => String(b.modified).localeCompare(String(a.modified))).slice(0, 5);
      return (daily ? `<a class="dailycard" href="#/anteckning/${encodeURIComponent(daily.id)}"><b>${esc(daily.title)}</b><span>${esc((daily.excerpt || '').replace(/^.*\n/, '')).slice(0, 160)}</span></a>`
        : `<button class="dailycard empty-card" data-daily><span>Skriv dagens anteckning</span><span class="btn">Skapa i Notes</span></button>`) + recent.map(noteRow).join('');
    }
    case 'links': {
      const pins = S.data.pins || [];
      return `<div class="lgrid">${pins.map((p, i) => `<a class="lk" href="${esc(p.url)}" target="_blank" rel="noopener" data-pin="${i}"><span class="lk-i">${esc(p.name.slice(0, 1).toUpperCase())}</span><span>${esc(p.name)}</span></a>`).join('')}<button class="lk add" data-addpin><span class="lk-i">+</span><span>Lägg till</span></button></div>`;
    }
    case 'weather': {
      const w = S.weather; if (!w?.days) return empty('Ingen väderprognos.');
      return `<div class="wx">${w.days.map(d => `<div><span>${esc(DAYS[parseYmd(d.date).getDay()].slice(0, 3))}</span><b>${Math.round(d.max)}°</b><small>${Math.round(d.min)}° · ${esc(WX(d.code))}</small></div>`).join('')}</div>`;
    }
    case 'capacity': { if (!PLAN) return empty('Laddar…'); const d = now.getDay(); return PLAN.capacityWeekHtml(d === 0 || d === 6 ? ymd(addDays(monday(now), 7)) : t, { compact: true, rest: d !== 0 && d !== 6 }); }
    case 'delegated': return PLAN ? PLAN.delegationsHtml() : empty('Laddar…');
    case 'mail': return `<div data-mailbox='{"kind":"widget"}'><p class="empty">Hämtar mejl…</p></div>`;
    case 'contact': {
      const c = tasks().filter(x => /KONTAKTA|SVARA/i.test(x.list)).slice(0, 8);
      return c.length ? c.map(x => taskRow(x)).join('') : empty('Ingen att kontakta.');
    }
  }
  return '';
}

function greet() {
  const now = new Date(), t = todayStr(), w = S.weather;
  const q = window.KC_QUOTES || [];
  const qi = q.length ? q[Math.floor((parseYmd(t) - new Date(2026, 0, 1)) / 864e5) % q.length] : null;
  const bdays = (S.data?.birthdays || []).filter(b => b.date === t);
  const h = now.getHours();
  const hello = h < 5 ? 'God natt' : h < 10 ? 'God morgon' : h < 17 ? 'Hej' : h < 22 ? 'God kväll' : 'God natt';
  return `<div class="greet">
    <div class="g-hello">${hello}</div>
    <div class="g-day">${DAYS[now.getDay()][0].toUpperCase() + DAYS[now.getDay()].slice(1)} ${now.getDate()} ${MONTHS[now.getMonth()]}</div>
    <div class="g-meta"><span>Vecka ${week(now)}</span>${w ? `<span><b class="num">${Math.round(w.temp)}°</b> ${WX(w.code)}, ${Math.round(w.min)}°/${Math.round(w.max)}°${w.place ? ' i ' + esc(w.place) : ''}</span>` : ''}${bdays.length ? `<span>Fyller år: ${bdays.map(b => esc(b.title)).join(', ')}</span>` : ''}</div>
    ${qi ? `<blockquote class="quote"><p>${esc(qi[0])}</p><cite>${esc(qi[1])}</cite></blockquote>` : ''}
  </div>`;
}

/** Kalenderhändelser som bara upprepar en inspelningsdag ("Inspelningsdag 45") visas inte bredvid själva dagen. */
function dayItems(day) {
  const shoot = cfgProjects().filter(visible).flatMap(p => (p.shootDays || []).filter(d => d.date === day).map(d => ({ p, d })));
  const evs = events().filter(e => evOnDay(e, day)).filter(e => !(shoot.length && SHOOT_EV.test(e.title)))
    .sort((a, b) => (a.allDay === b.allDay ? String(a.start).localeCompare(String(b.start)) : a.allDay ? -1 : 1));
  const seen = new Set(), uniq = evs.filter(e => { const k = (e.allDay ? 'h' : e.start) + '|' + cleanTitle(e.title).toLowerCase().replace(/[’']s\b|\s+/g, ''); if (seen.has(k)) return false; seen.add(k); return true; });
  return { shoot, all: uniq.filter(e => e.allDay), timed: uniq.filter(e => !e.allDay) };
}
function agendaDay(day, now) {
  const { shoot, all, timed } = dayItems(day);
  const chips = shoot.map(({ p, d }) => `<a class="ag-chip" style="--tc:${tagColor(p.tag)}" href="#/projekt/${encodeURIComponent(p.tag)}/produktion/dagar/${day}">Inspelning dag ${d.day}${d.note ? ' · ' + esc(d.note) : ''}${d.hours ? ' · ' + esc(d.hours) : ''}</a>`)
    .concat(all.map(e => `<span class="ag-chip item event" data-ev="${esc(e.id)}" data-evs="${esc(e.start)}" style="--tc:${e.tags?.[0] ? tagColor(e.tags[0]) : 'var(--ink-3)'}">${esc(cleanTitle(e.title))}</span>`)).join('');
  let nowDone = !now;
  const rows = timed.map(e => {
    const past = now && new Date(e.end) < now, cur = now && new Date(e.start) <= now && new Date(e.end) > now;
    let line = '';
    if (!nowDone && new Date(e.start) > now) { nowDone = true; line = '<div class="ag-nowl"><span>' + hhmm(now.toISOString()) + '</span></div>'; }
    if (cur) nowDone = true;
    return line + `<div class="ag-row item event ${modeCls(e.mode)} ${past ? 'past' : ''} ${cur ? 'cur' : ''}" data-ev="${esc(e.id)}" data-evs="${esc(e.start)}" style="--tc:${evColor(e)}">
      <span class="ag-t">${hhmm(e.start)}<small>${hhmm(e.end)}</small></span><span class="ag-m"><b>${esc(cleanTitle(e.title))}</b>${e.location || e.cal ? `<small>${esc([e.location, e.cal].filter(Boolean).join(' · '))}</small>` : ''}</span></div>`;
  }).join('') + (!nowDone && timed.length ? '<div class="ag-nowl"><span>' + hhmm(now.toISOString()) + '</span></div>' : '');
  return { html: (chips ? `<div class="ag-all">${chips}</div>` : '') + rows, n: timed.length + all.length + shoot.length, left: now ? timed.filter(e => new Date(e.end) > now).length : timed.length };
}
/** Vilken kalendervy Dagen-rutan visar (Inställningar → Idag): lista, tidslinje, tre dagar eller veckan. */
export const IDAG_CAL = [['lista', 'Lista'], ['tidslinje', 'Tidslinje'], ['tredagar', 'Tre dagar'], ['vecka', 'Veckan']];
const idagCal = () => { const v = store.get('pref_idag_cal', 'lista'); return IDAG_CAL.some(x => x[0] === v) ? v : 'lista'; };
/** Dagen som tidslinje: timmar uppifrån och ned, händelserna som block, nu-linje. */
function timeline() {
  const now = new Date(), t = todayStr(), { shoot, all, timed } = dayItems(t);
  const hr = d => { const x = new Date(d); return x.getHours() + x.getMinutes() / 60; };
  let a = 8, b = 18;
  timed.forEach(e => { a = Math.min(a, Math.floor(hr(e.start))); b = Math.max(b, Math.ceil(hr(e.end) || hr(e.start) + 1)); });
  a = Math.max(0, Math.min(a, now.getHours())); b = Math.min(24, Math.max(b, a + 6));
  const H = 52, top = h => ((h - a) * H).toFixed(1);
  // Händelser som överlappar läggs bredvid varandra.
  const cols = [], place = timed.map(e => { const s = hr(e.start), en = Math.max(s + .4, new Date(e.end).getDate() !== new Date(e.start).getDate() ? 24 : hr(e.end));
    let c = cols.findIndex(end => end <= s); if (c < 0) { c = cols.length; cols.push(0); } cols[c] = en; return { e, s, en, c }; });
  const n = Math.max(1, cols.length);
  const chips = shoot.map(({ p, d }) => `<a class="ag-chip" style="--tc:${tagColor(p.tag)}" href="#/projekt/${encodeURIComponent(p.tag)}/produktion/dagar/${t}">Inspelning dag ${d.day}</a>`)
    .concat(all.map(e => `<span class="ag-chip item event" data-ev="${esc(e.id)}" data-evs="${esc(e.start)}" style="--tc:${e.tags?.[0] ? tagColor(e.tags[0]) : 'var(--ink-3)'}">${esc(cleanTitle(e.title))}</span>`)).join('');
  const hours = Array.from({ length: b - a + 1 }, (_, i) => `<div class="tl-h" style="top:${top(a + i)}px"><span>${String(a + i).padStart(2, '0')}</span></div>`).join('');
  const blocks = place.map(({ e, s, en, c }) => { const past = new Date(e.end) < now, cur = new Date(e.start) <= now && new Date(e.end) > now;
    return `<div class="tl-ev item event ${past ? 'past' : ''} ${cur ? 'cur' : ''}" data-ev="${esc(e.id)}" data-evs="${esc(e.start)}" style="--tc:${evColor(e)};top:${top(Math.max(s, a))}px;height:${Math.max(20, (Math.min(en, b) - Math.max(s, a)) * H - 2).toFixed(1)}px;left:calc(${(c / n * 100).toFixed(2)}% + 1px);width:calc(${(100 / n).toFixed(2)}% - 3px)"><b>${esc(cleanTitle(e.title))}</b><small>${hhmm(e.start)}–${hhmm(e.end)}${e.location ? ' · ' + esc(String(e.location).split(',')[0]) : ''}</small></div>`; }).join('');
  const nh = hr(now), nowl = nh >= a && nh <= b ? `<div class="tl-now" style="top:${top(nh)}px"><span>${hhmm(now.toISOString())}</span></div>` : '';
  return (chips ? `<div class="ag-all">${chips}</div>` : '') + `<div class="tl" style="height:${(b - a) * H + 12}px" data-tlstart="${a}">${hours}<div class="tl-evs">${blocks}</div>${nowl}</div>`;
}
/** Idag och de två nästa dagarna som listor under varandra. */
function threeDays() {
  const now = new Date();
  return [0, 1, 2].map(i => { const d = addDays(now, i), s = ymd(d), x = agendaDay(s, i ? null : now);
    return `<div class="ag-next ag-3"><div class="ag-nh">${i === 0 ? 'Idag' : i === 1 ? 'Imorgon' : esc(DAYS[d.getDay()].replace(/^./, c => c.toUpperCase()))} · ${d.getDate()}/${d.getMonth() + 1}</div><div class="ag-list">${x.n ? x.html : '<div class="calm">Inget inplanerat.</div>'}</div></div>`; }).join('');
}
function agenda() {
  const v = idagCal();
  if (v === 'tidslinje') return timeline();
  if (v === 'tredagar') return threeDays();
  if (v === 'vecka') return weekStrip();
  return agendaList();
}
/** Dagens schema som lista med nu-linje. När dagen är slut visas morgondagen under. */
function agendaList() {
  const now = new Date(), t = todayStr(), tm = ymd(addDays(now, 1));
  const a = agendaDay(t, now);
  const late = !a.left && (now.getHours() >= 15 || !a.n);
  const b = late ? agendaDay(tm, null) : null;
  return `<div class="ag-list">${a.n ? a.html : '<div class="calm">Inget i kalendern idag.</div>'}</div>` +
    (b ? `<div class="ag-next"><div class="ag-nh">Imorgon · ${esc(DAYS[addDays(now, 1).getDay()])}</div><div class="ag-list">${b.n ? b.html : '<div class="calm">Inget inplanerat.</div>'}</div></div>` : '');
}

function weekStrip() {
  const mon = monday(new Date()), t = todayStr();
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  return `<div class="wk">${days.map(d => {
    const s = ymd(d);
    const shoot = cfgProjects().filter(visible).flatMap(p => (p.shootDays || []).filter(x => x.date === s).map(x => ({ p, x })));
    const evs = events().filter(e => evOnDay(e, s)).filter(e => !(shoot.length && SHOOT_EV.test(e.title))).sort((a, b) => String(a.start).localeCompare(String(b.start)));
    const ts = tasks().filter(x => x.due === s);
    return `<a class="wkd ${s === t ? 'today' : ''} ${s < t ? 'pastd' : ''}" href="#/kalender/dag/${s}">
      <div class="wkh"><span>${DAYS[d.getDay()].slice(0, 3)}</span><b>${d.getDate()}</b></div>
      ${shoot.map(({ p, x }) => `<div class="wkc" style="--tc:${tagColor(p.tag)}">Dag ${x.day}</div>`).join('')}
      ${evs.slice(0, 4).map(e => `<div class="wke" style="--tc:${e.tags?.[0] ? tagColor(e.tags[0]) : 'var(--ink-3)'}">${e.allDay ? '' : `<i>${hhmm(e.start)}</i>`}${esc(cleanTitle(e.title))}</div>`).join('')}
      ${evs.length > 4 ? `<div class="wkm">+${evs.length - 4}</div>` : ''}
      ${ts.length ? `<div class="wkt">${ts.length} att göra</div>` : ''}</a>`;
  }).join('')}</div>`;
}

function nextMs(p) {
  const t = todayStr(), c = p.cfg || {};
  return [...(c.deadlines || []).map(x => ({ date: x.date, name: x.name })), ...(c.phases || []).filter(x => x.milestone).map(x => ({ date: x.start, name: x.name }))]
    .filter(x => x.date >= t).sort((a, b) => a.date.localeCompare(b.date))[0];
}
const evDay = e => e.allDay ? e.start : ymd(new Date(e.start));

// ---------- interaktion ----------
function bind(el) {
  el.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => document.getElementById(b.dataset.jump)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  el.querySelectorAll('[data-more]').forEach(b => b.onclick = () => { const m = openMore(), id = b.dataset.more; setPref('os_more', m.includes(id) ? m.filter(x => x !== id) : [...m, id]); emit('render'); });
  el.querySelectorAll('[data-moreclose]').forEach(b => b.onclick = () => { setPref('os_more', openMore().filter(x => x !== b.dataset.moreclose)); emit('render'); });
  el.querySelector('[data-planday]')?.addEventListener('click', () => planDay());
  el.querySelector('[data-endday]')?.addEventListener('click', () => endDay());
  el.querySelector('[data-addarea]')?.addEventListener('click', () => addArea());
  el.querySelectorAll('[data-dtab]').forEach(b => b.onclick = e => { e.stopPropagation(); setPref('d_tasks', b.dataset.dtab); emit('render'); });
  el.querySelector('[data-dnewtask]')?.addEventListener('click', () => openTask(null, { due: pref('d_tasks', 'idag') === 'idag' ? todayStr() : null }));
  el.querySelector('[data-daily]')?.addEventListener('click', makeDaily);
  el.querySelector('[data-addpin]')?.addEventListener('click', addPin);
  el.querySelectorAll('[data-pin]').forEach(a => {
    let tm; a.addEventListener('pointerdown', () => tm = setTimeout(() => removePin(Number(a.dataset.pin)), 650));
    a.addEventListener('pointerup', () => clearTimeout(tm)); a.addEventListener('pointerleave', () => clearTimeout(tm));
    a.addEventListener('contextmenu', e => { e.preventDefault(); removePin(Number(a.dataset.pin)); });
  });
  el.querySelectorAll('[data-clask]').forEach(b => b.onclick = () => askClaude(b.dataset.clask, b.textContent));
  el.querySelectorAll('.mini[data-task]').forEach(m => m.onclick = () => openTask(m.dataset.task));
  // Fånga: tolkar datum och #taggar medan man skriver
  const f = el.querySelector('[data-capture]');
  if (f) {
    const inp = f.querySelector('input'), prev = el.querySelector('[data-capprev]');
    inp.value = capDraft; if (capFocus) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    const show = () => {
      capDraft = inp.value;
      const lk = linkCapture(inp.value);
      if (lk) { prev.innerHTML = `<span class="pv">Spara länken i</span>${FACK.map(x => `<button type="button" class="pv pv-fack ${x.key === lk.fack ? 'on' : ''}" data-fack="${x.key}">${icon(x.icon, 13)}${x.short}</button>`).join('')}`;
        prev.querySelectorAll('[data-fack]').forEach(b => b.onclick = () => { const l = linkCapture(inp.value); if (!l) return; capDraft = ''; inp.value = ''; prev.innerHTML = ''; saveLink(l.url, b.dataset.fack, null, l.title).catch(e => toast('Kunde inte spara – ' + e.message)); });
        return; }
      const pc = preCapture(inp.value), r = parse(pc.text);
      prev.innerHTML = inp.value.trim() ? (pc.person ? `<span class="pv">@ ${esc(pc.person.name)}</span>` : pc.personText ? `<span class="pv">@ ${esc(pc.personText)} – okänd</span>` : '') + (pc.deadline ? `<span class="pv dl">Deadline ${esc(dayLabel(pc.deadline))}</span>` : '') + `<span>${esc(String(r.title || '…').replace(/#[0-9A-Za-zÅÄÖåäö_-]+/g, '').trim() || '…')}</span>${r.date ? `<span class="pv">${esc(dayLabel(r.date))}${r.time ? ' ' + r.time : ''}</span>` : ''}${(r.tags || []).map(g => `<span class="pv tagpv" style="--tc:${tagColor(g)}">${esc(g.slice(1))}</span>`).join('')}${r.recur ? `<span class="pv">↻ ${esc(r.recur)}</span>` : ''}` : '';
    };
    inp.addEventListener('input', show); inp.addEventListener('focus', () => capFocus = true); inp.addEventListener('blur', () => capFocus = false);
    // Mac: rutan öppnar samma fönster som ⌘K (sök, fånga och fråga Claude på ett ställe).
    if (matchMedia('(min-width: 900px)').matches) { inp.readOnly = true; inp.addEventListener('mousedown', e => { e.preventDefault(); import('../search.js').then(m => m.openPalette(inp.value, 'fanga')); }); }
    show();
    const toClaude = () => { const q = inp.value.trim(); if (!q) return askClaude('Vad är viktigast just nu?', 'Vad är viktigast just nu?'); capDraft = ''; inp.value = ''; prev.innerHTML = ''; askClaude(q); };
    f.querySelector('[data-askclaude]').onclick = toClaude;
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); toClaude(); } });
    f.onsubmit = async e => {
      e.preventDefault();
      const raw = inp.value.trim(); if (!raw) return;
      capDraft = ''; inp.value = ''; prev.innerHTML = '';
      const ok = await captureRaw(raw); if (!ok) { capDraft = raw; emit('render'); }
    };
  }
}
/** Fånga text: fråga (slutar med ?) går till Claude, länk sparas i rätt fack, annars uppgift i inkorgen. Används av Idag och ⌘K. */
export async function captureRaw(raw) {
  raw = String(raw || '').trim(); if (!raw) return true;
  if (/\?$/.test(raw)) { askClaude(raw); return true; }
  const lk = linkCapture(raw);
  if (lk) { try { await saveLink(lk.url, lk.fack, null, lk.title); return true; } catch (err) { toast('Kunde inte spara – ' + err.message); return false; } }
  const { title, notes, due, pc } = taskFrom(raw), inbox = inboxFor();
  try { await api('addTask', { title, notes, due, listId: inbox?.id || '' }, true, inbox?._src || 'jobb'); toast('I inkorgen' + (due ? ' · ' + dayLabel(due) : '') + (pc.deadline ? ' · deadline ' + dayLabel(pc.deadline).toLowerCase() : '') + (pc.person ? ' · ' + pc.person.name : '')); refresh(); return true; }
  catch (err) { toast('Kunde inte spara – ' + err.message); return false; }
}
/** Kort beskrivning av vad som händer med texten (visas i ⌘K). */
export function captureHint(raw) {
  raw = String(raw || '').trim(); if (!raw) return '';
  if (/\?$/.test(raw)) return 'Går till Claude';
  const lk = linkCapture(raw); if (lk) return 'Sparar länken';
  const { pc, r, due, clock, recur, status } = taskFrom(raw);
  return ['Uppgift i inkorgen', status ? status.name : '', due ? dayLabel(due) : '', clock ? 'kl ' + clock : '', recur || '', pc.deadline ? 'deadline ' + dayLabel(pc.deadline).toLowerCase() : '', pc.person ? pc.person.name : '', ...(r.tags || [])].filter(Boolean).join(' · ');
}
let capDraft = '', capFocus = false;
function parse(text) {
  if (parseQuick) { try { return parseQuick(text, { kind: 'task', now: new Date() }); } catch {} }
  const tags = (text.match(/#[0-9A-Za-zÅÄÖåäö_-]+/g) || []).map(x => x.toUpperCase());
  let title = text.replace(/#[0-9A-Za-zÅÄÖåäö_-]+/g, '').trim(), date = null;
  const rel = { idag: 0, imorgon: 1, 'i morgon': 1, 'i övermorgon': 2 };
  for (const k of Object.keys(rel)) if (new RegExp('\\b' + k + '\\b', 'i').test(title)) { date = ymd(addDays(new Date(), rel[k])); title = title.replace(new RegExp('\\s*\\b' + k + '\\b', 'i'), '').trim(); }
  return { title, date, tags };
}

async function makeDaily(e) {
  e.currentTarget.disabled = true;
  try { const r = await api('dailyNote', { date: todayStr() }, true); toast(r.exists ? 'Finns redan' : 'Köad – skapas i Notes inom 5 min'); }
  catch (err) { toast('Kunde inte skapa – ' + err.message); }
}
async function addPin() {
  const url = prompt('Klistra in länken du vill fästa:'); if (!url) return;
  const name = prompt('Kort namn:', ''); if (!name) return;
  const pins = [...(S.data.pins || []), { name, url }];
  S.data.pins = pins; emit('render');
  try { await api('setPins', { pins }, true); } catch { toast('Kunde inte spara'); }
}
async function removePin(i) {
  const p = (S.data.pins || [])[i]; if (!p || !confirm(`Ta bort "${p.name}"?`)) return;
  const pins = S.data.pins.filter((_, j) => j !== i); S.data.pins = pins; emit('render');
  try { await api('setPins', { pins }, true); } catch { toast('Kunde inte spara'); }
}

export function context() {
  if (!S.data) return '';
  const t = todayStr(), lines = [`Idag ${t}.`];
  fireList().forEach(x => lines.push(`- Brinner: ${x.ctx}`));
  tasks().filter(x => x.due === t).forEach(x => lines.push(`- Att göra: ${x.title}`));
  events().filter(e => evOnDay(e, t)).forEach(e => lines.push(`- ${e.allDay ? 'Heldag' : hhmm(e.start)}: ${e.title}`));
  return lines.join('\n');
}
export function key(e) {
  if (e.key === 'f' || e.key === 'i') { e.preventDefault(); if (matchMedia('(min-width: 900px)').matches) import('../search.js').then(m => m.openPalette('', 'fanga')); else document.querySelector('[data-capture] input')?.focus(); }
}
