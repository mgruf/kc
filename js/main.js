/* KC – skal: navigering, rendering, globala klick, kortkommandon, drag. */
import { syncNative, nativeReady } from './notify.js';
import {
  S, store, refresh, on, emit, go, parseRoute, $, $$, esc, toast, sources, merge, api,
  fireCount, projects, activeProjects, tagColor, cleanName, isFire, isWaitingLong, claudeUrl, visible, loadContacts,
  afterPress, pressed, releasePress,
} from './core.js';
import { initDialogs, openTask, openEvent, openAdd, openSetup, toggleDone, HOOK } from './ui.js';
import { weather } from './vader.js';
import { openPalette } from './search.js';
import { bindHold } from './snabbval.js';
import { comboOf, actionFor } from './keys.js';
import * as idag from './views/idag.js';
import * as kalender from './views/kalender.js';
import * as uppgifter from './views/uppgifter.js';
import * as anteckningar from './views/anteckningar.js';
import * as personer from './views/personer.js';
import * as projekt from './views/projekt.js';
import * as taggar from './views/taggar.js';
import * as samling from './views/samling.js';
import * as horisont from './views/horisont.js';
import * as mote from './views/mote.js';
import * as vecka from './views/vecka.js';
import * as mall from './views/mall.js';
import * as plan from './views/plan.js';
import * as inkorg from './views/inkorg.js';
import * as las from './views/las.js';
import { lasCount, saveLink } from './navet.js';
import { navHtml, viewLabel, initNavMenu } from './meny.js';
import * as ekonomi from './views/ekonomi.js';
import * as hjarnan from './views/hjarnan.js';
import * as mer from './views/mer.js';
// Telefonen har egna vyer (js/mob/). iPad och Mac ritar som vanligt.
import { isMob, ic as mobIc } from './mob/bas.js';
import * as mIdag from './mob/idag.js';
import * as mInkorg from './mob/inkorg.js';
import * as mKalender from './mob/kalender.js';
import * as mUppgifter from './mob/uppgifter.js';
import * as mClaude from './mob/claude.js';
import * as mSok from './mob/sok.js';
import * as mNy from './mob/ny.js';
import { contractFire } from './views/team.js';
import { delegationFire } from './plan.js';
import { mailFireItems, loadWaiting, waitingThreads, syncWaitingTasks } from './mejl.js';
import * as C from './core.js';
import { taskRow } from './ui.js';
import './kopplat.js';
import { icon } from './icons.js';
import { initClaude, setContextProvider, toggle as toggleClaude, redraw as redrawClaude, isOpen as isClaudeOpen, setDockProvider } from './claude.js';
import { initInline } from './inline.js';
import { addArea, handleShareRoute } from './ritual.js';
import { taskFrom } from './capture.js';
import { FIRE_EXTRA } from './core.js';
// Obesvarade mejl är numera uppgifter i Väntar (syncWaitingTasks) – ingen egen brand längre.
FIRE_EXTRA.push(() => contractFire().map(x => ({ kind: 'warn', w: { name: x.text || x.name || 'Avtal saknas', text: 'Avtal', url: x.url || ('#/projekt/' + encodeURIComponent(x.tag || '') + '/team') }, p: { name: x.projectName || x.tag || '', tag: x.tag || '', mode: 'jobb' }, ctx: x.text || '' })));
FIRE_EXTRA.push(() => delegationFire().map(t => ({ kind: 'task', t, ctx: `Stäm av: ${t.title}` })));

const VIEWS = {
  idag, kalender, uppgifter, horisont,
  anteckningar, anteckning: anteckningar,
  personer, person: personer,
  projekt, taggar, samling, mote, vecka, mall, plan, inkorg, hjarnan, las, ekonomi, mer,
};
const MOB = { idag: mIdag, inkorg: mInkorg, kalender: mKalender, uppgifter: mUppgifter, mer: mSok };
const vy = v => (isMob() && MOB[v]) || VIEWS[v] || (isMob() ? mIdag : idag);
HOOK.task = (id, preset) => { if (!isMob()) return !!id && !preset?.allt && uppgifter.visa(id); if (id) { if (!S.data?.tasks.some(t => t.id === id)) return false; mNy.oppna(id); } else mNy.ny(preset || {}); return true; };

/** N och plusset: på Mac ⌘K i läget Ny (kalendern: en händelse, anteckningar: en anteckning). */
function nyNagot() { const k = S.route.view === 'kalender' ? 'event' : /^anteckning/.test(S.route.view) ? 'note' : 'task'; return k === 'task' && uppgifter.isDeskU() ? openPalette('', 'fanga') : openAdd(k); }

// ---------- navigering: menyn byggs i meny.js och kan anpassas inifrån KC ----------
const TB_LABEL = { las: 'Konsumera', ekonomi: 'Ekonomi', inkorg: 'Inkorg', hjarnan: 'Andra hjärnan', idag: 'Idag', kalender: 'Kalender', uppgifter: 'Uppgifter', anteckningar: 'Anteckningar', anteckning: 'Anteckning', personer: 'Personer', person: 'Person', horisont: 'Horisont', samling: 'Samling', mote: 'Möte', vecka: 'Veckan', mall: 'Mallar', plan: 'Produktionsplan', projekt: 'Projekt', taggar: 'Taggar' };
/** Längst ned i sidolisten: läget, Claude, sök, ny. Ingen rad ovanför innehållet (Mathias jan 2027: "fyller vi hela rutan med innehåll"). */
function drawFoot() {
  const m = $('#rfMode'); if (!m) return;
  const annat = S.mode === 'jobb' ? 'privat' : 'jobb', namn = { jobb: 'Jobb', privat: 'Privat' };
  m.innerHTML = sideOpen() ? `<div class="mode" role="group" aria-label="Läge">${['jobb', 'privat'].map(x => `<button data-mode="${x}" class="${S.mode === x ? 'on' : ''}">${namn[x]}</button>`).join('')}</div>` : `<button class="rf-mode" data-mode="${annat}" data-tip="Byt till ${namn[annat]}" aria-label="Läge: ${namn[S.mode]}. Byt till ${namn[annat]}">${namn[S.mode]}</button>`;
  $('[data-tbpanel]')?.classList.toggle('on', isClaudeOpen());
}
// ---------- sidolisten: utfälld med namn, eller smal ikonlist ----------
const sideOpen = () => store.get('side2', 'rail') === 'open';   // ihopfälld ikonlist som standard (Mathias dec 2026); fälls ut med knappen eller ⌘\\
const applySide = () => document.documentElement.classList.toggle('side-open', sideOpen());
function toggleSide() { const h = document.documentElement; h.classList.add('side-anim'); setTimeout(() => h.classList.remove('side-anim'), 260); store.set('side2', sideOpen() ? 'rail' : 'open'); applySide(); drawSideCal(); drawFoot(); }
applySide();
let mcOff = 0;
/** Liten månad i sidolisten: veckonummer, idag, prick på dagar med något i kalendern. Klick öppnar dagen. */
function drawSideCal() {
  const box = $('#sideCal'); if (!box) return;
  if (!sideOpen()) { box.innerHTML = ''; return; }
  const now = new Date(), first = new Date(now.getFullYear(), now.getMonth() + mcOff, 1), t = C.todayStr();
  const start = C.monday(first), busy = new Set(), shoot = new Set();
  if (S.data) {
    const a = C.ymd(start), b = C.ymd(C.addDays(start, 42));
    C.eventsOnce().forEach(e => { if (!visible(e)) return; const d = e.allDay ? e.start : C.ymd(new Date(e.start)); if (d >= a && d < b && !e.allDay) busy.add(d); });
    C.cfgProjects().filter(visible).forEach(p => (p.shootDays || []).forEach(d => shoot.add(d.date)));
  }
  let rows = '';
  for (let w = 0; w < 6; w++) {
    const ws = C.addDays(start, w * 7);
    if (w > 3 && ws.getMonth() !== first.getMonth() && C.addDays(ws, -1).getMonth() !== first.getMonth()) break;
    rows += `<span class="mc-w">${C.week(ws)}</span>` + Array.from({ length: 7 }, (_, i) => { const d = C.addDays(ws, i), s = C.ymd(d);
      return `<a href="#/kalender/dag/${s}" class="${d.getMonth() !== first.getMonth() ? 'out' : ''} ${s === t ? 'today' : ''} ${shoot.has(s) ? 'shoot' : busy.has(s) ? 'busy' : ''} ${i > 4 ? 'we' : ''}">${d.getDate()}</a>`; }).join('');
  }
  const name = C.MONTHS[first.getMonth()];
  box.innerHTML = `<div class="mc-h"><button data-mctoday title="Den här månaden">${name[0].toUpperCase() + name.slice(1)}${first.getFullYear() !== now.getFullYear() ? ' ' + first.getFullYear() : ''}</button><span></span><button data-mcnav="-1" aria-label="Föregående månad">‹</button><button data-mcnav="1" aria-label="Nästa månad">›</button></div>
    <div class="mc-g"><span class="mc-w"></span>${['M', 'T', 'O', 'T', 'F', 'L', 'S'].map(x => `<i>${x}</i>`).join('')}${rows}</div>`;
}
let lastView = null;
// En omritning i taget: om något (t.ex. ett fält som tappar fokus när sidan ritas om) ber om en ny mitt i, körs den direkt efteråt.
let rendering = false, renderAgain = false;
// Medan man trycker ritas inget om: ett fält som sparas när man lämnar det skulle annars byta ut knappen innan klicket hunnit fram.
function render() {
  if (rendering) { renderAgain = true; return; }
  if (pressed()) return afterPress('vy', render);
  rendering = true;
  try { renderNow(); } finally { rendering = false; if (renderAgain) { renderAgain = false; render(); } }
}
/** Det man håller på att skriva i ett fält ska överleva att vyn ritas om (t.ex. när en hämtning blir klar). */
function keepField(el, a) {
  if (!a || a.tagName !== 'INPUT' || !el.contains(a) || /^(checkbox|radio|button|submit|range|color|file)$/.test(a.type)) return null;
  const key = x => [x.type, x.id, x.name, x.placeholder, ...Object.entries(x.dataset).flat()].join('|'), k = key(a);
  const i = [...el.querySelectorAll('input')].filter(x => key(x) === k).indexOf(a), def = a.defaultValue, val = a.value;
  let s = null, e = null; try { s = a.selectionStart; e = a.selectionEnd; } catch {}
  return () => {
    const n = [...el.querySelectorAll('input')].filter(x => key(x) === k)[i]; if (!n || n === a || a.isConnected) return;
    if (val !== def && n.defaultValue === def && !n.value) n.value = val;
    if (document.activeElement === document.body) { n.focus({ preventScroll: true }); try { if (s != null) n.setSelectionRange(s, e); } catch {} }
  };
}
function renderNow() {
  setTimeout(() => { postBadge(); mClaude.pricka(); }, 0);
  const r = S.route;
  $$('.mode button').forEach(b => b.classList.toggle('on', b.dataset.mode === S.mode));
  $('#otherToggle').textContent = S.other === 'dolj' ? 'Dolt' : 'Tonat';
  $('#otherToggle').title = `${S.mode === 'jobb' ? 'Privat' : 'Jobb'} visas ${S.other === 'dolj' ? 'inte alls' : 'nedtonat'} (D)`;
  $('#nav').innerHTML = navHtml();
  drawSideCal();
  drawFoot();
  const mobileMap = isMob() ? { inkorg: 'idag', anteckning: 'anteckningar', projekt: 'uppgifter', person: 'uppgifter', personer: 'uppgifter', plan: 'uppgifter', mote: 'kalender', vecka: 'kalender' } : { las: 'inkorg', ekonomi: 'mer', projekt: 'mer', taggar: 'mer', anteckning: 'anteckningar', personer: 'mer', person: 'mer', samling: 'mer', horisont: 'mer' };
  $$('#tabs [data-v]').forEach(a => a.classList.toggle('on', a.dataset.v === (mobileMap[r.view] || r.view)));
  const n = S.data ? fireCount() : 0;
  const badge = $('#fireBadge'); badge.hidden = !n; badge.textContent = n;
  { const ib = $('#inboxBadge'), c = S.data ? inkorg.inboxCount() : 0; if (ib) { ib.hidden = !c; ib.textContent = c; } }
  $('#mTillb').hidden = !isMob() || !!MOB[r.view] || /^anteckning/.test(r.view) || !VIEWS[r.view];
  const view = vy(r.view);
  const el = $('#view');
  if (lastView !== r.view + '/' + r.args.join('/')) { el.className = 'view v-' + r.view; lastView = r.view + '/' + r.args.join('/'); }
  // Skriver man i en textruta i vyn ritas den inte om (bakgrundshämtningar skulle annars sudda texten).
  const ae = document.activeElement;
  if (ae && (ae.tagName === 'TEXTAREA' || ae.isContentEditable) && el.contains(ae) && lastView === r.view + '/' + r.args.join('/') && el.dataset.drawn === lastView) { ae.addEventListener('blur', render, { once: true }); return; }   // ritas när man är klar
  const keep = el.dataset.drawn === lastView && keepField(el, ae);
  el.dataset.drawn = lastView;
  try { view.render(el, r.args, r.view); }
  catch (e) { console.error(e); el.innerHTML = `<div class="vhead"><h1>Något gick fel</h1></div><p class="empty">${esc(e.message)}</p>`; }
  if (keep) keep();
  $('#claudeBtn').href = claudeUrl(view.context ? view.context(r.args) : idag.context());
  redrawClaude();
}
on('render', render);
on('route', () => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); releasePress(); parseRoute(); render(); window.scrollTo(0, 0); });
on('setup', () => openSetup());
window.addEventListener('hashchange', () => { if (handleShareRoute()) return; emit('route'); });

// ---------- globala klick ----------
// Anslut-knappen (videomöten) ligger inuti klickbara kort – öppna länken och stoppa kortets klick.
document.addEventListener('click', ev => { const j = ev.target.closest?.('[data-join]'); if (!j) return; ev.preventDefault(); ev.stopPropagation(); window.open(j.dataset.join, '_blank', 'noopener'); }, true);
document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.matches?.('[data-join]')) { ev.preventDefault(); window.open(ev.target.dataset.join, '_blank', 'noopener'); } }, true);
document.addEventListener('click', async ev => {
  const t = ev.target;
  const tg = t.closest('[data-tag]');
  if (tg && !t.closest('dialog')) { ev.preventDefault(); ev.stopPropagation(); return go('projekt/' + encodeURIComponent(tg.dataset.tag)); }
  const b = t.closest('button, a, h2, .item, [data-open]');
  if (!b) return;
  if (b.matches('.mode button')) { S.mode = b.dataset.mode; store.set('mode', S.mode); return render(); }
  if (b.id === 'otherToggle' || b.matches('[data-dimtoggle]')) { S.other = S.other === 'dolj' ? 'ton' : 'dolj'; store.set('other', S.other); return render(); }
  if (b.matches('[data-occlaude]')) return toggleClaude();
  if (b.id === 'tabPlus' && S.route.view === 'anteckningar') return import('./notes/app.js').then(m => m.newNote());   // i mappen man står i
  if (b.id === 'tabPlus' && isMob() && !/^anteckning/.test(S.route.view)) return S.route.view === 'kalender' ? openEvent(null, null, mKalender.nyTid()) : mNy.ny(mUppgifter.forNy());
  if (b.id === 'tabPlus') return openAdd(S.route.view === 'kalender' ? 'event' : /^anteckning/.test(S.route.view) ? 'note' : 'task');
  if (b.id === 'capBar') { if (t.closest('.cb-mic')) return toggleClaude(); return openAdd('task'); }
  if (b.id === 'addBtn') return openAdd(S.route.view === 'kalender' ? 'event' : 'task');
  if (b.id === 'searchBtn' || b.matches('[data-tbsearch]')) return openPalette();
  if (b.matches('[data-tbnew]')) return nyNagot();
  if (b.matches('[data-tbpanel]')) { toggleClaude(); store.set('dock', isClaudeOpen()); return drawFoot(); }
  if (b.matches('[data-sidetoggle]')) return toggleSide();
  if (b.matches('[data-mcnav]')) { mcOff += +b.dataset.mcnav; return drawSideCal(); }
  if (b.matches('[data-mctoday]')) { mcOff = 0; return drawSideCal(); }
  if (b.matches('[data-railmore]')) return openMore();
  if (b.id === 'setupBtn' || b.matches('[data-opensetup]')) return openSetup();
  if (b.id === 'moreBtn') { location.hash = '#/mer'; return; }
  if (b.matches('[data-newproject]')) return import('./nyttprojekt.js').then(m => m.projektRuta());
  if (b.matches('[data-newarea]')) return addArea();
  if (b.matches('[data-newcoll]')) return go('samling/_ny');
  if (b.matches('.sec > h2') && !t.closest('.act')) { const s = b.parentElement, id = s.dataset.sec; S.closed[id] = !s.classList.contains('closed'); store.set('closed', S.closed); s.classList.toggle('closed'); return; }
  if (b.matches('.check')) { ev.preventDefault(); return toggleDone(b.closest('[data-task]').dataset.task); }
  const inA = t.closest('a'), dead = inA && (inA !== b || inA.hasAttribute('href'));   // länkar inuti raden sköter sig själva, men raden kan själv vara ett <a> utan adress
  if (b.matches('.item[data-task]') && !dead) return openTask(b.dataset.task);
  if (b.matches('.item[data-ev]') && !dead) return openEvent(b.dataset.ev, b.dataset.evs);
  if (b.matches('a') && b.closest('.moresheet')) $('#moreDlg')?.close();
});

// Synktiden: håll inne för att koppla källor
let pressT;
document.addEventListener('pointerdown', e => { if (e.target.closest('#sync')) pressT = setTimeout(openSetup, 700); });
document.addEventListener('pointerup', () => clearTimeout(pressT));

// ---------- drag: uppgifter kan dras till kalendern ----------
document.addEventListener('dragstart', e => {
  const r = e.target.closest?.('[data-task]');
  if (r) {
    const ms = window.KC_MSEL, many = ms?.has(r.dataset.task) && ms.size > 1;
    e.dataTransfer.setData('text/kc-task', r.dataset.task); if (many) e.dataTransfer.setData('text/kc-tasks', [...ms].join(','));
    e.dataTransfer.effectAllowed = 'copyMove'; r.classList.add('dragging');
    if (many) { const g = document.createElement('div'); g.className = 'kc-dragn'; g.textContent = `${ms.size} uppgifter`; document.body.appendChild(g); e.dataTransfer.setDragImage(g, 20, 16); setTimeout(() => g.remove(), 0); document.querySelectorAll('.tprow.msel, .mkr.msel').forEach(x => x.classList.add('dragging')); }
  }
});
document.addEventListener('dragend', () => document.querySelectorAll('.dragging').forEach(x => x.classList.remove('dragging')));

// ---------- kortkommandon ----------
document.addEventListener('keydown', e => {
  // Alla tangenter kommer från js/keys.js och kan ändras i Inställningar → Kortkommandon.
  if (document.querySelector('#keysDlg[open]')) return;
  const act = actionFor(comboOf(e), S.route.view);
  if (act?.anywhere && !e.target.closest?.('.kne-doc')) { e.preventDefault(); return act.id === 'palette' ? openPalette() : toggleSide(); }
  if (e.target.closest('input, textarea, select, dialog, [contenteditable]') || document.querySelector('dialog.m-blad[open]') || !$('#palette').hidden) return;
  if (!act) { const view = VIEWS[S.route.view]; if (view?.key) view.key(e, S.route.args, null); return; }
  const id = act.id;
  if (id.startsWith('nav.')) return go(id.slice(4));
  if (act.view) { const view = VIEWS[S.route.view]; if (view?.key) { e.preventDefault(); view.key(e, S.route.args, id); } return; }
  e.preventDefault();
  if (id === 'search2') return openPalette();
  if (id === 'side2') return toggleSide();
  if (id === 'new') return nyNagot();
  if (id === 'mode.jobb' || id === 'mode.privat') { S.mode = id.slice(5); store.set('mode', S.mode); return render(); }
  if (id === 'dim') { S.other = S.other === 'dolj' ? 'ton' : 'dolj'; store.set('other', S.other); return render(); }
  if (id === 'refresh') return refresh();
  if (id === 'claude') return toggleClaude();
});

// ---------- Mer (mobil) ----------
function openMore() {
  let d = $('#moreDlg');
  if (!d) { document.body.insertAdjacentHTML('beforeend', '<dialog id="moreDlg" class="sheet moresheet"><div class="modebar" id="moreMode"></div><button class="search" data-close>Sök och hoppa</button><nav class="nav" id="moreNav"></nav><div class="actions"><button class="ghost" data-setup>Koppla källor</button><span class="spacer"></span><button class="ghost" data-close>Stäng</button></div></dialog>'); d = $('#moreDlg');
    d.addEventListener('click', e => { if (e.target.closest('[data-close]')) { d.close(); if (e.target.closest('.search')) openPalette(); } if (e.target.closest('[data-setup]')) { d.close(); openSetup(); } if (e.target === d) d.close(); });
  }
  $('#moreMode').innerHTML = $('.side .modebar').innerHTML;
  $('#moreNav').innerHTML = navHtml();
  d.showModal();
}

// ---------- start ----------
const VIEW_LABEL = { idag: 'Idag', kalender: 'Kalendern', uppgifter: 'Uppgifter', anteckningar: 'Anteckningar', anteckning: 'Anteckningen', personer: 'Personer', person: 'Personen', horisont: 'Horisonten', samling: 'Samlingen', mote: 'Mötet', vecka: 'Veckan', mall: 'Mallar', plan: 'Produktionsplanen', taggar: 'Taggar' };
setContextProvider(() => {
  const r = S.route, view = vy(r.view);
  let text = ''; try { text = (view.context ? view.context(r.args) : idag.context()) || ''; } catch {}
  const p = r.view === 'projekt' && r.args[0] ? projects().find(x => x.tag === r.args[0]) : null;
  return { label: p ? p.name : r.view === 'projekt' ? 'Projekten' : VIEW_LABEL[r.view] || 'KC', text };
});
initDialogs(); initClaude(); mClaude.start(); initInline(); initNavMenu();
// Panelen till höger: Dagen och Väntar (Claude ritar sin egen flik)
setDockProvider(tab => {
  if (!S.data) return '<p class="dk-empty">Ingen data än.</p>';
  const now = new Date();
  if (tab === 'dag') {
    const day = (d, label) => {
      const s = C.ymd(d);
      const evs = C.eventsOnce().filter(e => C.evOnDay(e, s) && !C.isShootDup(e)).sort((a, b) => (b.allDay - a.allDay) || String(a.start).localeCompare(String(b.start)));
      return `<div class="dk-h">${label}</div>` + (evs.map(e => { const past = !e.allDay && new Date(e.end) < now, cur = !e.allDay && new Date(e.start) <= now && new Date(e.end) > now;
        return `<a class="dk-ev ${past ? 'past' : ''} ${cur ? 'now' : ''}" href="#/mote/${encodeURIComponent(e.id)}/${encodeURIComponent(e.start)}" style="--tc:${C.evColor(e)}"><time>${e.allDay ? 'heldag' : C.hhmm(e.start)}</time><span><b>${esc(C.cleanTitle(e.title))}</b>${e.location ? `<small>${esc(e.location)}</small>` : ''}</span></a>`; }).join('') || '<p class="dk-empty">Inget i kalendern.</p>');
    };
    const t = C.todayStr(), ts = C.tasks().filter(x => x.due && x.due <= t && !S.done[x.id]).slice(0, 12);
    return day(now, 'Idag') + `<div class="dk-h">Att göra idag</div>` + (ts.map(x => taskRow(x)).join('') || '<p class="dk-empty">Inget att göra idag.</p>') + day(C.addDays(now, 1), 'Imorgon');
  }
  if (tab === 'vantar') {
    const ws = C.tasks().filter(x => x.waiting && !S.done[x.id]).sort((a, b) => C.waitedDays(b) - C.waitedDays(a));
    return `<div class="dk-h">Du väntar på</div>` + (ws.map(x => taskRow(x)).join('') || '<p class="dk-empty">Inget. Mejl du skickat som inte fått svar på en vecka hamnar här som uppgifter.</p>');
  }
  return '';
});
document.querySelector('.brand').insertAdjacentHTML('beforeend', `<button id="setupBtn" title="Koppla källor och Claude" aria-label="Koppla källor">${icon('gear', 16)}</button>`);
document.getElementById('searchBtn').insertAdjacentHTML('afterbegin', icon('search', 15));
(() => { const ic = { idag: ['sun', '#E8833A'], kalender: ['calendar', '#E5484D'], uppgifter: ['check', '#3A78D6'], anteckningar: ['note', '#E0A100'], projekt: ['folder', '#A0703C'], inkorg: ['inbox', '#8A63D2'], mer: ['dots', 'var(--ink)'] }; document.querySelectorAll('#tabs > [data-v]').forEach(a => { const [n, c] = ic[a.dataset.v] || ['dots', 'var(--ink)']; a.style.setProperty('--ic', c); a.insertAdjacentHTML('afterbegin', `<span class="tic">${icon(n, 22)}</span>`); }); })();
document.querySelectorAll('#tabs > [data-v]').forEach(a => { const n = { idag: 'sol', kalender: 'vecka', uppgifter: 'upp', anteckningar: 'ant' }[a.dataset.v]; if (n) a.insertAdjacentHTML('beforeend', `<i class="mic">${mobIc(n, 23)}</i><span class="mlb">${TB_LABEL[a.dataset.v]}</span>`); });
$('#mTillb').innerHTML = mobIc('back', 24) + 'Tillbaka'; $('#mTillb').onclick = () => history.length > 1 ? history.back() : go('mer');
// Telefonens flikrad: en + i mitten för att fånga (ersätter fånga-fältet ovanför flikarna).
document.querySelector('#tabs')?.insertAdjacentHTML('beforeend', `<button id="tabPlus" class="tab-plus" aria-label="Ny: fånga en tanke, uppgift eller händelse. Håll in för Snabbval">${icon('plus', 22)}</button>`);
bindHold(document.getElementById('tabPlus'));
document.getElementById('railFoot').innerHTML = `<div class="rf-m" id="rfMode"></div><div class="rf-k"><button data-railmore class="rf-more" data-tip="Mer: samlingar, register" aria-label="Mer">${icon('dots', 18)}</button><button data-tbpanel data-tip="Claude, dagen, väntar (C)" aria-label="Panelen med Claude">${icon('spark', 18)}</button><button id="searchBtn2" data-tbsearch data-tip="Sök (⌘K)" aria-label="Sök">${icon('search', 18)}</button><button data-tbnew class="rf-ny" data-tip="Ny (N)" aria-label="Ny">${icon('plus', 18)}</button><button data-opensetup data-tip="Inställningar" aria-label="Inställningar">${icon('gear', 18)}</button><button data-sidetoggle class="rf-toggle" data-tip="Fäll ut (§)" aria-label="Fäll ut eller ihop sidolisten">${icon('rail', 18)}</button></div><span class="rf-sync" id="sync2"></span>`;
if (store.get('dock', false) && window.matchMedia('(min-width: 1280px)').matches) setTimeout(() => { if (!isClaudeOpen()) { toggleClaude(); drawFoot(); } }, 50);
document.getElementById('claudeBtn').innerHTML = icon('spark', 20);
document.getElementById('addBtn').innerHTML = icon('plus', 22);
{ const cb = document.getElementById('capBar'); if (cb) { cb.querySelector('.cb-plus').innerHTML = icon('plus', 19); cb.querySelector('.cb-mic').innerHTML = icon('spark', 17); } }
// ---------- appen (Mac/iPhone): menykommandon in, märke ut ----------
const NATIVE = /KCApp\/[\d.]+ \((mac|ios)\)/.exec(navigator.userAgent);
if (NATIVE) document.documentElement.classList.add('native', 'native-' + NATIVE[1]);
window.kcCommand = name => {
  const i = String(name).indexOf(':'), c = i < 0 ? String(name) : String(name).slice(0, i), arg = i < 0 ? '' : String(name).slice(i + 1);
  if (c === 'done') return toggleDone(arg);
  if (c === 'klar') return klarFromApp(arg);
  if (c === 'quick') return quickCapture(arg);
  if (c === 'planday') { go('idag'); return setTimeout(() => document.querySelector('[data-planday]')?.click(), 300); }
  if (c === 'go') return go(arg);
  if (c === 'new') return uppgifter.isDeskU() ? nyNagot() : openAdd(S.route.view === 'kalender' ? 'event' : 'task');
  if (c === 'capture' && uppgifter.isDeskU()) return openPalette('', 'fanga');
  if (c === 'capture') { if (S.route.view !== 'idag') go('idag'); return setTimeout(() => document.querySelector('[data-capture] input')?.focus(), 120); }
  if (c === 'search') return openPalette();
  if (c === 'refresh') return refresh();
  if (c === 'setup') return openSetup();
  if (c === 'claude') return toggleClaude();
  if (c === 'mode') { S.mode = arg; store.set('mode', S.mode); return render(); }
};
// "Klar" i en notis på en återkommande uppgift. Hämtar först, så att den inte bockas av två gånger om det redan är gjort någon annanstans.
async function klarFromApp(id) {
  try { await refresh(); } catch {}
  if ((S.data?.tasks || []).some(x => x.id === id) && !S.done[id]) return toggleDone(id);
}
// Snabbfångst från menyradsikonen: samma tolkning som Idag (datum, #tagg, @person, :kontext, senast fre).
async function quickCapture(text) {
  const raw = String(text || '').trim(); if (!raw || !S.data) return;
  const { title, notes, due } = taskFrom(raw), inbox = C.inboxFor();
  try { await api('addTask', { title, notes, due, listId: inbox?.id || '' }, true, inbox?._src || 'jobb'); refresh(); } catch (e) { toast('Kunde inte spara – ' + e.message); }
}
// Sammanfattning till menyradsikonen i Mac-appen (läses med evaluateJavaScript).
window.kcSummary = () => {
  if (!S.data) return JSON.stringify({ ok: false });
  const now = new Date(), t = C.todayStr();
  const evs = C.eventsOnce().filter(e => C.evOnDay(e, t) && !C.isShootDup(e)).sort((a, b) => (b.allDay - a.allDay) || String(a.start).localeCompare(String(b.start)));
  const left = evs.filter(e => e.allDay || new Date(e.end) > now);
  const ts = C.tasks().filter(x => x.due && x.due <= t && !S.done[x.id]).sort((a, b) => String(a.due).localeCompare(String(b.due))).slice(0, 12);
  return JSON.stringify({ ok: true, fire: fireCount(), inbox: inkorg.inboxCount(),
    events: left.slice(0, 8).map(e => ({ title: C.cleanTitle(e.title), time: e.allDay ? 'Heldag' : C.hhmm(e.start) + '–' + C.hhmm(e.end), now: !e.allDay && new Date(e.start) <= now, color: C.evColor(e) })),
    tasks: ts.map(x => ({ id: x.id, title: C.cleanTitle(x.title), late: x.due < t, list: C.cleanName(x.list || '') })) });
};
let lastBadge = -1;
const postBadge = () => { if (!NATIVE || !S.data) return; const n = fireCount(); if (n !== lastBadge) { lastBadge = n; try { window.webkit.messageHandlers.kc.postMessage({ badge: n }); } catch {} } };

on('render', () => syncNative(window.kcSummary));
on('hamtat', () => import('./recur.js').then(m => m.taIgenNasta(S.data.tasks, S.data.doneTasks)).catch(() => {}));   // upprepade uppgifter som inte hann få sin nästa gång
nativeReady();
handleShareRoute();
parseRoute();
merge();
render();
weather();
refresh().then(() => { weather(); try { loadWaiting().then(() => syncWaitingTasks()).catch(() => {}); } catch {} emit('render'); loadContacts().then(() => setTimeout(() => personer.autoSync(), 60e3)); });   // kontakterna hämtas efter första datat så att de inte bromsar starten
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh().then(() => loadWaiting().then(() => syncWaitingTasks())).catch(() => {}); weather(); } });
setInterval(() => { if (!document.hidden) refresh(); }, 5 * 60e3);
setInterval(() => personer.autoSync(), 60 * 60e3);   // daglig kontaktsynk, körs högst en gång per dag
// Ny version: på iPhone (hemskärms-app) finns ingen ladda om-knapp, så KC letar efter uppdatering när appen öppnas
// och laddar om sig själv en gång när den nya versionen tagit över – men aldrig mitt i att man skriver.
if ('serviceWorker' in navigator) {
  const hadCtrl = !!navigator.serviceWorker.controller; let reloading = false;
  navigator.serviceWorker.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    setInterval(() => reg.update().catch(() => {}), 30 * 60e3);
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadCtrl || reloading) return;
    const typing = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable) || document.querySelector('dialog[open]'); };
    const go = () => { if (typing()) return setTimeout(go, 4000); reloading = true; location.reload(); };
    go();
  });
}
// KC-appen på iPhone och Mac (WKWebView) kör inte service workern, så där syns en ny version först när
// webbläsarcachen gått ut och appen startats om. I stället: jämför versionen i sw.js när appen kommer fram,
// hämta om alla filer förbi cachen och ladda om – men aldrig mitt i att man skriver.
(() => {
  if (navigator.serviceWorker?.controller) return;   // vanlig webbläsare med service worker sköts ovan
  // Den version som senast hämtades in förbi cachen sparas på enheten. Avviker versionen i sw.js på servern
  // hämtas alla filer om och sidan laddas om en gång. (Förr jämfördes mot versionen vid start, men startar
  // appen från gammal cache är den versionen redan den nya, så inget hände.)
  const KEY = 'kc_app_v';
  const ver = t => (String(t).match(/const V = '([^']+)'/) || [])[1] || '';
  const get = () => fetch('sw.js?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.text() : '').catch(() => '');
  let busy = false, last = 0;
  const typing = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable) || document.querySelector('dialog[open]'); };
  async function check() {
    if (busy || Date.now() - last < 20e3) return; last = Date.now();
    const t = await get(), v = ver(t); if (!v) return;
    let have = ''; try { have = localStorage.getItem(KEY) || ''; } catch {}
    if (v === have) return;
    busy = true;
    const files = [...new Set((t.match(/'([^'\s]+\.(?:js|css|html|webmanifest|json))'/g) || []).map(x => x.slice(1, -1)))];
    await Promise.allSettled(['./', 'index.html', ...files].map(f => fetch(f, { cache: 'reload' })));
    try { localStorage.setItem(KEY, v); if (localStorage.getItem(KEY) !== v) return; } catch { return; }   // utan minne: ladda aldrig om (annars i en slinga)
    const go = () => { if (typing()) return setTimeout(go, 4000); location.reload(); };
    go();
  }
  check();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  window.addEventListener('focus', check); window.addEventListener('pageshow', check);
  setInterval(() => { if (!document.hidden) check(); }, 5 * 60e3);
})();
// ---------- ihopfälld sidomeny: raden fälls ut med sitt namn när muspekaren är över (Mathias dec 2026) ----------
(() => {
  let peek = null;
  const drop = () => { if (peek) peek.parentNode?.removeChild(peek); peek = null; };
  document.addEventListener('mouseover', e => {
    if (document.documentElement.classList.contains('side-open') || !matchMedia('(hover: hover) and (min-width: 900px)').matches) return;
    const a = e.target.closest?.('.side .nav a'); if (!a || (peek && peek._src === a)) return;
    drop();
    const r = a.getBoundingClientRect();
    peek = a.cloneNode(true); peek._src = a; peek.classList.add('rail-peek'); peek.removeAttribute('data-tip');
    Object.assign(peek.style, { top: r.top + 'px', left: r.left + 'px', height: r.height + 'px', minWidth: r.width + 'px' });
    peek.addEventListener('mouseleave', drop); peek.addEventListener('click', () => setTimeout(drop, 0));
    document.body.appendChild(peek);
  });
  document.addEventListener('scroll', drop, true);
  window.addEventListener('hashchange', drop);
})();
