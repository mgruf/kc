/* KC – kalendern, byggd som Sikt: dag, vecka, månad och agenda; kalenderset; ihopslagning av dubbletter;
   snabbinmatning på svenska; snabbblock; dra-för-att-skapa; hitta tid; dölj helger; detaljpanel med karta och Anslut.
   Dra uppgifter in som tidsblock, dra händelser till ny tid, dra nederkanten för längd. */
import { openDetail, closeDetail, openNy, detaljOppen } from './handelse.js';
import { sidaHtml, manadHtml, arHtml, vader, sol, bladdra, sidFlik } from './kaldelar.js';
import { hamtaInfo, infoOf, period } from '../kaltid.js';
import {
  hiddenCals, S, api, emit, go, $, $$, esc, toast, ymd, parseYmd, addDays, todayStr, hhmm, shortDate, DAYS, MONTHS, week, monday,
  events, allEventsRaw, pullSets, joinChip, holidayOn, wxGlyph, effSet, pickSet, autoOn, autoSet, projects, cfgProjects, tagColor, isDateTag, cleanTitle, modeCls, visible, ensureRange, afterPress, WX, isFire, isLate, refresh, tagHtml, calColorOf, evColor, inkOn, calPrefs, calPrefKey, setCalColor, setCalOrder,
} from '../core.js';
import { icon } from '../icons.js';
import { taskRow, section, timeBlock, moveEvent, openEvent, seg, empty, pref, setPref } from '../ui.js';
import { parseQuick } from '../quickparse.js';

const H = 48;                 // pixlar per timme
const SNAP = 15;              // minuter
const WORK = [8, 18];         // arbetstid för hitta tid och block
const MODES = [['dag', 'Dag'], ['vecka', 'Vecka'], ['manad', 'Månad'], ['ar', 'År'], ['agenda', 'Lista']];
let scrollTop = null;         // tidsrutnätets scroll mellan renders
let lastKey = '';
let slots = null;             // { len, list: [{date, a, b}] } – förslag från "hitta tid"
let quickText = '';           // snabbinmatningen överlever omritningar

let _vw = window.innerWidth; addEventListener('resize', () => { _vw = window.innerWidth; });   // innerWidth mitt i omritningen tvingade fram layout
const isDesk = () => _vw >= 900;
const isLand = () => !isDesk() && matchMedia('(orientation: landscape) and (max-height: 600px)').matches;
matchMedia('(orientation: landscape)').addEventListener?.('change', () => { if (location.hash.startsWith('#/kalender')) setTimeout(() => emit('render'), 60); });
function state(args) {
  let mode = MODES.some(m => m[0] === args[0]) ? args[0] : (isDesk() ? 'vecka' : 'manad');   // iPhone: lista med utfällbar månad som standard
  if (isLand() && mode !== 'dag') mode = 'vecka';   // iPhone liggande: veckovy
  let date = /^\d{4}-\d{2}-\d{2}$/.test(args[1] || '') ? args[1] : todayStr();
  if (mode === 'dag' && hideWE()) { const d = parseYmd(date); if (d.getDay() === 6) date = ymd(addDays(d, 2)); if (d.getDay() === 0) date = ymd(addDays(d, 1)); }
  return { mode, date };
}
const hideWE = () => !!pref('k_hidewe', false);
const isWE = d => d.getDay() === 0 || d.getDay() === 6;
function range(mode, date) {
  const d = parseYmd(date);
  if (mode === 'dag') return { from: d, to: addDays(d, 1), days: [d] };
  if (mode === 'agenda') return { from: d, to: addDays(d, 14), days: [...Array(14)].map((_, i) => addDays(d, i)) };
  if (mode === 'ar') return { from: new Date(d.getFullYear(), 0, 1), to: new Date(d.getFullYear() + 1, 0, 1), days: [] };
  if (mode === 'vecka') { const m = monday(d); return { from: m, to: addDays(m, 7), days: [...Array(7)].map((_, i) => addDays(m, i)).filter(x => !hideWE() || !isWE(x)) }; }
  const first = new Date(d.getFullYear(), d.getMonth(), 1), m = monday(first);
  return { from: m, to: addDays(m, 42), days: [...Array(42)].map((_, i) => addDays(m, i)), month: d.getMonth() };
}
const step = (mode, date, dir) => {
  const d = parseYmd(date);
  if (mode === 'dag') { let x = addDays(d, dir); while (hideWE() && isWE(x)) x = addDays(x, dir); return ymd(x); }
  if (mode === 'vecka') return ymd(addDays(d, dir * 7));
  if (mode === 'agenda') return ymd(addDays(d, dir * 14));
  if (mode === 'ar') return ymd(new Date(d.getFullYear() + dir, d.getMonth(), 1));
  return ymd(new Date(d.getFullYear(), d.getMonth() + dir, 1));
};
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- kalendrar och set ----------
const calKey = e => e.calId || e.cal || '?';
/** Alla kalendrar KC känner till: från backend, annars ur händelserna. */
// Cache: calendars() anropades en gång per händelse (calOn) – med hundratals händelser blev varje vybyte sekunder långt på iPhone.
let _cals = null, _calsKey = [];
const calsKey = () => [S.data, S.data?.events, S.data?.calendars, S.extraEvents, S.extraEvents.length, S.data?.layouts?._KCAL, S.data?.layouts?._KCALP, localStorage.getItem('kc_pref_kcal_local')];
function calendars() {
  const k = calsKey();
  if (_cals && k.every((v, i) => v === _calsKey[i])) return _cals;
  _calsKey = k; return (_cals = calendarsNow());
}
function calendarsNow() {
  const m = new Map();
  (S.data?.calendars || []).forEach(c => m.set(c.id, { id: c.id, name: c.name, mode: c.mode, writable: !!c.writable, _src: c._src, color: c.color, extra: c.extra, own: c.own }));
  (S.data?.writableCalendars || []).forEach(c => { const x = m.get(c.id); if (x) x.writable = true; else m.set(c.id, { id: c.id, name: c.name, mode: c.mode, writable: true, _src: c._src }); });
  [...(S.data?.events || []), ...S.extraEvents].forEach(e => { const k = calKey(e); if (!m.has(k)) m.set(k, { id: k, name: e.cal || k, mode: e.mode, writable: !!e.writable, _src: e._src }); });
  const ord = calPrefs().order || [], ix = c => { const i = ord.indexOf(calPrefKey(c)); return i < 0 ? 999 : i; };
  return [...m.values()].sort((a, b) => (a.mode === b.mode ? 0 : a.mode === 'jobb' ? -1 : 1) || (ix(a) - ix(b)) || (a.extra && !a.own ? 1 : 0) - (b.extra && !b.own ? 1 : 0) || String(a.name).localeCompare(String(b.name), 'sv'));
}
const calColor = c => calColorOf(c);
const SWATCH = ['#E5484D', '#E8833A', '#D9A21B', '#5FA73A', '#30A46C', '#12A594', '#2E9BD6', '#3A78D6', '#5B5BD6', '#8E5CD9', '#D4497E', '#A0703C', '#8A8A90', '#3C3C40'];
function builtinSets() {
  const cs = calendars();
  return [
    { id: 'alla', name: 'Alla', cals: null, builtin: true },
    { id: 'jobb', name: 'Jobb', cals: cs.filter(c => c.mode === 'jobb' && !hiddenCals().has(c.id)).map(c => c.id), builtin: true },
    { id: 'privat', name: 'Privat', cals: cs.filter(c => c.mode === 'privat' && !hiddenCals().has(c.id)).map(c => c.id), builtin: true },
  ];
}
const userSets = () => pref('k_sets', []);
const sortedSets = () => { const o = pref('k_setorder', []), all = [...builtinSets(), ...userSets()]; const ix = id => { const i = o.indexOf(id); return i < 0 ? 1e3 + all.findIndex(x => x.id === id) : i; }; return all.sort((a, b) => ix(a.id) - ix(b.id)); };
const allSets = () => sortedSets();
/** Egen färg per kalender-set (pref k_setcol), väljs i Redigera set. */
const setCol = id => (pref('k_setcol', {}) || {})[id] || '';
const setKeyHint = id => { const i = barSets().findIndex(s => s.id === id); return i >= 0 && i < 6 ? ` · ⌥${i + 1}` : ''; };
const barSets = () => { const h = new Set(pref('k_sethide', [])), cur = effSet('k_set'); return sortedSets().filter(s => !h.has(s.id) || s.id === cur); };
const activeSet = () => allSets().find(s => s.id === effSet('k_set')) || builtinSets()[0];
/** Kalendrar som syns just nu: setets kalendrar, minus de man bockat ur i "Alla". */
function shownCals() {
  const s = activeSet();
  if (s.cals) return new Set(s.cals);
  const hidden = hiddenCals();
  return new Set(calendars().map(c => c.id).filter(id => !hidden.has(id)));
}
let SHOWN = null;
const calOn = (e, known) => !SHOWN || SHOWN.has(calKey(e)) || !(known || new Set(calendars().map(c => c.id))).has(calKey(e));
const evs = () => { const known = new Set(calendars().map(c => c.id)); return allEventsRaw().filter(e => calOn(e, known)); };

// ---------- ihopslagning (MergeEngine) ----------
const norm = t => String(t || '').trim().toLowerCase().replace(/\s+/g, ' ');
const mergeKeyOf = e => `${norm(cleanTitle(e.title))}|${new Date(e.start).getTime() || e.start}|${new Date(e.end).getTime() || e.end}|${e.allDay ? 1 : 0}`;
const richness = e => (e.location ? 2 : 0) + (e.description ? 2 : 0) + (e.writable && !e.recurring ? 3 : 0);
/** Händelser som ligger i flera kalendrar blir ett block. Den skrivbara/rikaste varianten är primär. */
function merge(list) {
  const b = new Map();
  list.forEach(e => { const k = mergeKeyOf(e); (b.get(k) || b.set(k, []).get(k)).push(e); });
  return [...b.values()].map(g => {
    if (g.length === 1) return g[0];
    const p = g.slice().sort((x, y) => richness(y) - richness(x))[0];
    const cals = [...new Set(g.map(x => x.cal))];
    return Object.assign(Object.create(p), { _copies: g, _cals: cals, location: g.map(x => x.location).find(Boolean) || '', description: g.map(x => x.description).find(Boolean) || '' });
  });
}

// ---------- data per dag ----------
const minutesOf = iso => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };
function timedOn(s) {
  return merge(evs().filter(e => !e.allDay).filter(e => {
    const a = ymd(new Date(e.start)), b = ymd(new Date(new Date(e.end).getTime() - 1));
    return a <= s && b >= s;
  }));
}
const allDayOn = s => merge(evs().filter(e => e.allDay && e.start <= s && e.end > s));
const birthdaysOn = s => (S.data?.birthdays || []).filter(b => b.date === s);
const shootOn = s => cfgProjects().filter(visible).flatMap(p => (p.shootDays || []).filter(x => x.date === s).map(x => ({ p, x })));
const weatherOn = s => (S.weather?.days || []).find(w => w.date === s);
const tagOf = e => (e.tags || []).find(t => !isDateTag(t) && t !== '#PRIVAT');
const edge = evColor;
/** Som Apple och Google: obesvarad inbjudan är streckad, kanske är randig, nej är överstruken. */
const SV = { needsAction: 'osvarad', tentative: 'kanske', declined: 'nej' };
export const markt = e => SV[infoOf(e)?.r] || '';
/** På Mac har kalendern en sidospalt (liten månad, kommande, kalendrar, tid). Den går att fälla in. */
const sida = () => _vw >= 1120 && !document.documentElement.classList.contains('mob') && pref('k_sida', _vw >= 1180);
const stil = e => { const c = edge(e); return `--tc:${c};--ti:${inkOn(c)}`; };
/** Projektet som liten bricka i händelsen. */
const bricka = e => { const t = tagOf(e); return t ? `<em class="kpj" style="--pc:${tagColor(t)}">${esc(t.slice(1))}</em>` : ''; };
const badge = e => e._copies ? `<span class="kcopies" title="Finns i ${esc(e._cals.join(', '))}">${e._cals.length}</span>` : '';

/** Lägger överlappande händelser sida vid sida. */
function layout(list, s) {
  const items = list.map(e => {
    const a = ymd(new Date(e.start)) < s ? 0 : minutesOf(e.start);
    const b = ymd(new Date(e.end)) > s ? 24 * 60 : Math.max(a + 15, minutesOf(e.end) || 24 * 60);
    return { e, a, b };
  }).sort((x, y) => x.a - y.a || y.b - x.b);
  let cluster = [], end = -1;
  const flush = () => { const n = Math.max(...cluster.map(c => c.col)) + 1; cluster.forEach(c => c.n = n); cluster = []; };
  items.forEach(it => {
    if (it.a >= end && cluster.length) flush();
    const used = new Set(cluster.filter(c => c.b > it.a).map(c => c.col));
    let col = 0; while (used.has(col)) col++;
    it.col = col; cluster.push(it); end = Math.max(end, it.b);
  });
  if (cluster.length) flush();
  return items;
}

// ---------- hitta tid (FreeTimeFinder) ----------
function freeSlots(days, len) {
  const out = [], now = new Date();
  days.forEach(x => {
    if (isWE(x)) return;
    const s = ymd(x);
    const busy = timedOn(s).map(e => {
      const a = ymd(new Date(e.start)) < s ? 0 : minutesOf(e.start);
      const b = ymd(new Date(e.end)) > s ? 24 * 60 : minutesOf(e.end);
      return [a, b];
    }).sort((p, q) => p[0] - q[0]);
    const open = WORK[0] * 60, close = WORK[1] * 60;
    let cur = open;
    if (s === todayStr()) cur = Math.max(cur, Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30);
    if (s < todayStr()) return;
    let found = 0;
    const take = lim => { let a = Math.ceil(cur / 30) * 30; while (found < 4 && a + len <= lim) { out.push({ date: s, a, b: a + len }); found++; a += Math.max(len, 30); } };
    for (const [a, b] of busy) {
      if (b <= cur || a >= close) continue;
      if (a > cur) take(Math.min(a, close));
      cur = Math.max(cur, b);
      if (found >= 4 || cur >= close) break;
    }
    if (found < 4 && cur < close) take(close);
  });
  return out;
}

// Telefonens kalender (js/mob/kalender.js) ritar själv men räknar på samma data.
export const visaSet = () => { SHOWN = shownCals(); };
export { timedOn, allDayOn, birthdaysOn, shootOn, layout, edge, stil, evs, activeSet, openPanelSheet };

// ---------- rendering ----------
export function render(el, args) {
  _cals = null; pullSets();   // räknas om en gång per omritning
  const { mode, date } = state(args);
  const r = range(mode, date);
  if (S.data) ensureRange(ymd(r.from), ymd(r.to));
  if (S.data && mode === 'manad' && !isDesk()) ensureRange(date, ymd(addDays(parseYmd(date), 21)));
  if (S.data) { const a = ymd(r.from), b = ymd(r.to); if (mode !== 'ar') hamtaInfo(a, b); if (sida() && sidFlik(mode) === 'tid') { const f = period(mode, date).fore[2][0]; ensureRange(f, b); if (mode !== 'ar') hamtaInfo(f, b); } }
  SHOWN = shownCals();
  const key = mode + date;
  const old = el.querySelector('.kscroll');
  if (old && lastKey === key) scrollTop = old.scrollTop;
  else if (lastKey !== key && lastKey.slice(0, 3) !== key.slice(0, 3)) scrollTop = null;
  if (lastKey !== key && slots) { if (slots.keep) slots.keep = false; else slots = null; }
  lastKey = key;
  const hadFocus = document.activeElement?.id === 'kq';
  const caret = hadFocus ? document.activeElement.selectionStart : null;

  const d = parseYmd(date);
  const mn = x => `${cap(MONTHS[x.getMonth()])}`, ar = x => ` <span>${x.getFullYear()}</span>`, sl = addDays(r.to, -1);
  const title = mode === 'ar' ? String(d.getFullYear()) : mode === 'dag' ? `${d.getDate()} ${MONTHS[d.getMonth()]}${isDesk() ? ar(d) : ''}`
    : mode === 'manad' && !isDesk() ? mn(d) + (d.getFullYear() !== new Date().getFullYear() ? ar(d) : '')
    : mode === 'vecka' ? (r.from.getFullYear() !== sl.getFullYear() ? mn(r.from).slice(0, 3) + ar(r.from) + ' – ' + MONTHS[sl.getMonth()].slice(0, 3) + ar(sl) : r.from.getMonth() !== sl.getMonth() ? mn(r.from) + ' – ' + MONTHS[sl.getMonth()] + ar(sl) : mn(sl) + ar(sl))
    : mode === 'agenda' ? mn(r.from) + ar(r.from) : mn(d) + ar(d);
  const sub = mode === 'vecka' ? `Vecka ${week(r.from)}` : mode === 'dag' ? cap(DAYS[d.getDay()]) + (sida() ? '' : `, vecka ${week(d)}`) : mode === 'agenda' ? `${shortDate(ymd(r.from))} – ${shortDate(ymd(sl))}` : '';
  const nav = `<div class="knav"><button class="qb icon kmob-only kmob-cal" data-kpanel aria-label="Välj kalendrar">${icon('eye', 15)}</button><button class="qb icon" data-kgo="prev" aria-label="Föregående">${icon('left', 15)}</button><button class="qb" data-kgo="today">I dag</button><button class="qb icon" data-kgo="next" aria-label="Nästa">${icon('right', 15)}</button></div>`;
  const set = activeSet();
  const planOn = pref('k_plan', false), planN = S.data ? (S.data.tasks || []).filter(visible).filter(x => !S.done[x.id] && (isFire(x) || isLate(x) || x.due === todayStr())).length : 0;
  const sidan = sida(), setbar = `<nav class="ksetbar" aria-label="Kalender-set">${barSets().map(s => `<button class="${s.id === set.id ? 'on' : ''}" data-kset="${esc(s.id)}" draggable="true" style="${setCol(s.id) ? '--sc:' + setCol(s.id) : ''}" title="${esc(s.name)}${setKeyHint(s.id)}">${setCol(s.id) ? '<b class="ksb-dot"></b>' : ''}${esc(s.name)}${s.id === effSet('k_set_idag') ? `<i title="Visas i Idag">${icon('sun', 10)}</i>` : ''}</button>`).join('')}<button class="ksb-auto ${autoOn() ? 'on' : ''}" data-kautoset title="${autoOn() ? 'Byter själv: Jobb vardagar 8–18, annars Privat. Klicka för att stänga av.' : 'Slå på automatiskt byte: Jobb vardagar 8–18, annars Privat'}">Auto</button><button class="ksb-edit" data-ksetnew title="Nytt set">+</button><button class="ksb-edit" data-ksetedit title="Redigera set: namn, kalendrar, ordning">${icon('edit', 12)}</button></nav>`;
  const head = `<header class="kbar">${_vw >= 1120 ? `<button type="button" class="qb icon ks-t ${sidan ? 'on' : ''}" data-ksida aria-pressed="${sidan}" title="${sidan ? 'Dölj' : 'Visa'} sidospalten">${icon('panel', 16)}</button>` : ''}<h1>${title}</h1>${sub ? `<span class="ksub">${esc(sub)}</span>` : ''}${mode === 'dag' ? vader(date) : ''}<span class="sp"></span>
    ${sidan ? '' : `<button class="kcalbtn kdesk-only" data-kpanel aria-haspopup="true" title="Välj kalendrar, färg och ordning">Kalendrar<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.5 4.5l3.5 3.5 3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`}
    ${seg('kalmode', isDesk() ? MODES : MODES.filter(m => m[0] !== 'ar'), mode)}${nav}</header>${sidan ? '' : setbar}`;
  const tools = `<div class="ktools">
    <div class="krow2">
      <div class="kqwrap"><input id="kq" class="kq" placeholder="Ny händelse – t.ex. lunch med Kim tis 12 på Kaféet" autocomplete="off" value="${esc(quickText)}"><div class="kqprev" id="kqprev">${previewHtml(quickText)}</div></div>
      <div class="kbtns">
        <button class="qb kmob-only" data-kpanel title="Välj kalendrar, färg och ordning">${icon('eye', 14)}Kalendrar</button>
        <details class="kmore"><summary class="qb" title="Fler verktyg">${icon('dots', 15)}<span class="sr">Fler</span></summary><div class="kmore-m">
          <button data-kfind>Hitta ledig tid <kbd>F</kbd></button>
          <button data-kblock>Blocka nästa lediga timme <kbd>B</kbd></button>
          <button data-khidewe>${hideWE() ? 'Visa helger' : 'Dölj helger'} <kbd>H</kbd></button></div></details>
        <details class="kblockm"><summary class="qb" title="Blocka tid för arbete">${icon('clock', 14)}Blocka tid</summary><div class="kblockm-m">
          <input class="kbm-title" id="kbmTitle" value="Fokustid" aria-label="Namn på blocket">
          <div class="kbm-row">${[[60, '1 tim'], [90, '1½ tim'], [120, '2 tim'], [180, '3 tim']].map(([m, l]) => `<button data-kblocklen="${m}">${l}</button>`).join('')}</div>
          ${projects().length ? `<div class="kbm-row kbm-p">${projects().filter(p => p.tag).slice(0, 10).map(p => `<button data-kblockproj="${esc(p.tag)}" style="--tc:${tagColor(p.tag)}"><i></i>${esc(p.name || p.tag.slice(1))}</button>`).join('')}</div>` : ''}
          <p class="kbm-hint">Läggs på nästa lediga tid inom arbetstid. Du kan också dra i tom tid i kalendern.</p></div></details>
        <button class="qb ${planOn ? 'on' : ''}" data-kplan title="Uppgifter att dra in i kalendern">${icon('check', 14)}Att planera${planN ? `<b class="kpn">${planN}</b>` : ''}</button>
      </div>
    </div>
    ${slots ? `<div class="kslotbar"><span>Lediga tider · ${slots.len} min · ${slots.list.length} förslag</span>${[30, 60, 90, 120].map(n => `<button class="chip ${n === slots.len ? 'on' : ''}" data-kfindlen="${n}">${n < 60 ? n + ' min' : n / 60 + ' tim'}</button>`).join('')}<button class="btn" data-kslotclose>Stäng</button></div>` : ''}
  </div>`;

  let body;
  const plan = planOn && mode !== 'ar' && mode !== 'manad' || !isDesk();
  if (mode === 'manad') body = isDesk() ? `<div class="kwrap manad ${planOn ? '' : 'noplan'}">${manadHtml(r, date, hideWE(), innerHeight - (sidan ? 104 : 150))}${planOn ? planHtml(r, mode) : ''}</div>` : mobMonth(r, date);
  else if (mode === 'ar') body = arHtml(date);
  else if (mode === 'agenda') body = `<div class="kwrap agenda ${plan ? '' : 'noplan'}"><div class="kagenda">${agendaHtml(r)}</div>${plan ? planHtml(r, mode) : ''}</div>`;
  else {
    const strip = mode === 'dag' && !sidan ? weekStrip(d) : '';
    body = `<div class="kwrap ${mode} ${plan ? '' : 'noplan'}">${strip ? `<div class="kstrip-wrap">${strip}</div>` : ''}<div class="kgridwrap">${gridHtml(r.days)}</div>${plan ? planHtml(r, mode) : ''}</div>`;
  }
  const rull = el.querySelector('.ks-r'), rullat = rull && rull.dataset.krulla === sidFlik(mode) ? rull.scrollTop : 0;
  const inne = `${head}${tools}<div class="kmainwrap"><div class="kcontent">${body}</div></div>`;
  el.innerHTML = sidan ? `<div class="kal medsida" data-mode="${mode}" data-date="${date}">${sidaHtml({ mode, date, r, sets: setbar, panel: () => panelHtml(true) })}<div class="ks-h">${inne}</div></div>` : `<div class="kal" data-mode="${mode}" data-date="${date}">${inne}</div>`;
  if (rullat) el.querySelector('.ks-r').scrollTop = rullat;
  if ($('#kcalPop')?.classList.contains('open')) { const btn = el.querySelector('.kcalbtn'); btn?.classList.add('on'); placePop(btn); }

  const sc = el.querySelector('.kscroll');
  fitHeight(el);
  if (sc) {
    if (scrollTop == null) {
      const h = new Date().getHours();
      const first = Math.min(...r.days.flatMap(x => timedOn(ymd(x)).map(e => ymd(new Date(e.start)) === ymd(x) ? new Date(e.start).getHours() : 24)), 8);
      const startH = r.days.some(x => ymd(x) === todayStr()) && h >= 7 && h <= 18 ? h - 1 : Math.max(0, Math.min(first, 8) - 1);
      scrollTop = startH * H;
    }
    sc.scrollTop = scrollTop;
  }
  if (hadFocus) { const q = el.querySelector('#kq'); q.focus(); if (caret != null) q.setSelectionRange(caret, caret); }
  bind();
}

/** Tidsrutnätet fyller fönstret ända ner (dator). */
function fitHeight(el = document) {
  const sc = el.querySelector?.('.kal .kscroll'); if (!sc) return;
  sc.style.height = Math.max(320, window.innerHeight - sc.getBoundingClientRect().top - window.scrollY - (isDesk() ? 22 : 92)) + 'px';
}
window.addEventListener('resize', () => fitHeight());

function previewHtml(text) {
  if (!text.trim()) return '';
  const p = parseQuick(text, { kind: 'event' });
  const d = parseYmd(p.date);
  const when = p.allDay ? `${cap(DAYS[d.getDay()])} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}${p.endDate ? ' – ' + shortDate(p.endDate) : ''} · heldag`
    : `${cap(DAYS[d.getDay()])} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} · ${p.time}–${p.endTime}${p.endDate ? ' (' + shortDate(p.endDate) + ')' : ''}`;
  const cal = quickCal(p);
  return `<b>${esc(p.title)}</b><span>${esc(when)}</span>${p.location ? `<span>${esc(p.location)}</span>` : ''}${p.recur ? `<span>Upprepas ${esc(p.recur)}</span>` : ''}<span class="kqcal">${cal ? esc(cal.name) : 'Ingen skrivbar kalender'}</span><kbd>↵</kbd>`;
}
function quickCal(p) {
  // Backendens ordning gäller: första skrivbara kalendern är huvudkalendern.
  const order = (S.data?.writableCalendars || []).map(c => c.id);
  const w = calendars().filter(c => c.writable).sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99));
  if (p?.calendarHint) { const h = p.calendarHint.toLowerCase(); const c = w.find(x => x.name.toLowerCase().startsWith(h)) || w.find(x => x.name.toLowerCase().includes(h)); if (c) return c; }
  return w.find(c => c.mode === S.mode && SHOWN?.has(c.id)) || w.find(c => c.mode === S.mode) || w[0];
}

function panelHtml(iSida) {
  const cs = calendars(), shown = shownCals(), set = activeSet();
  const group = m => cs.filter(c => (c.mode || 'jobb') === m);
  const row = c => `<div class="kcal" draggable="true" data-kcalrow="${esc(c.id)}"><span class="kgrip" title="Dra för att ändra ordning">${icon('grip', 14)}</span><button class="kdot" data-kcolor="${esc(c.id)}" style="--tc:${calColor(c)}" title="Byt färg" aria-label="Byt färg på ${esc(c.name)}"></button><label><input type="checkbox" data-kcal="${esc(c.id)}" ${shown.has(c.id) ? 'checked' : ''}><span>${esc(c.name)}</span></label>${c.writable ? '' : '<small title="Läses bara">läs</small>'}</div>`;
  const idag = effSet('k_set_idag');
  return `${iSida ? '' : `<div class="kp-sec"><div class="kp-h">Set</div>${allSets().map(s => `<div class="kp-set ${s.id === set.id ? 'on' : ''}"><button data-kset="${esc(s.id)}">${esc(s.name)}</button>
        <button class="kp-idag ${s.id === idag ? 'on' : ''}" data-kidag="${esc(s.id)}" title="${s.id === idag ? 'Visas i Idag och resten av KC' : 'Visa det här setet i Idag och resten av KC'}">${icon('sun', 12)}${s.id === idag ? ' Idag' : ''}</button>
        ${s.builtin ? '' : `<button class="x" data-krenset="${esc(s.id)}" title="Byt namn">${icon('edit', 12)}</button><button class="x" data-kdelset="${esc(s.id)}" title="Ta bort setet">×</button>`}</div>`).join('')}
      <div class="kp-setbtns"><button class="kp-add" data-ksetnew>+ Nytt set</button><button class="kp-add" data-ksetedit>Redigera set …</button></div>
      <p class="kp-hint">${icon('sun', 11)} väljer vilket set som syns i Idag, Veckan och resten av KC.</p></div>`}
    ${['jobb', 'privat'].map(m => group(m).length ? `<div class="kp-sec" data-kgroup="${m}"><div class="kp-h">${m === 'jobb' ? 'Jobb' : 'Privat'}</div>${group(m).map(row).join('')}</div>` : '').join('')}
    <p class="kp-hint">Färgerna är samma som i Google och Apple. Klicka på en färg för att välja en egen i KC. Dra i handtaget för att ändra ordning. ${set.builtin && set.id === 'alla' ? 'Bocka ur kalendrar du inte vill se.' : `Setet "${esc(set.name)}" är aktivt – bockarna sparas i setet.`}</p>`;
}
function colorPop(btn) {
  $$('.kcolpop').forEach(x => x.remove());
  const c = calendars().find(x => x.id === btn.dataset.kcolor); if (!c) return;
  const cur = calColor(c), own = !!calPrefs().colors[calPrefKey(c)];
  const pop = document.createElement('div'); pop.className = 'kcolpop';
  pop.innerHTML = `<div class="kcp-g">${SWATCH.map(h => `<button style="--tc:${h}" data-kpick="${h}" class="${cur.toLowerCase() === h.toLowerCase() ? 'on' : ''}" aria-label="${h}"></button>`).join('')}</div><label class="kcp-own">Egen färg<input type="color" value="${/^#[0-9a-f]{6}$/i.test(cur) ? cur : '#3A78D6'}"></label>${own ? '<button class="kcp-reset" data-kpick="">Samma färg som i Google eller Apple</button>' : ''}`;
  document.body.appendChild(pop);
  const r = btn.getBoundingClientRect(); pop.style.left = Math.min(window.innerWidth - 216, r.left - 6) + 'px'; pop.style.top = Math.min(window.innerHeight - pop.offsetHeight - 10, r.bottom + 6) + 'px';
  const done = v => { pop.remove(); setCalColor(c, v); refreshPanels(); };
  pop.addEventListener('click', e => { const b = e.target.closest('[data-kpick]'); if (b) done(b.dataset.kpick || null); });
  pop.querySelector('input[type=color]').addEventListener('change', e => done(e.target.value));
  setTimeout(() => document.addEventListener('pointerdown', function h(e) { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('pointerdown', h); } }), 0);
}

function weekStrip(d) {
  const m = monday(d);
  return `<div class="kstrip">${[...Array(7)].map((_, i) => {
    const x = addDays(m, i), s = ymd(x);
    if (hideWE() && isWE(x)) return '';
    const n = timedOn(s).length + allDayOn(s).length;
    return `<a href="#/kalender/dag/${s}" class="${s === ymd(d) ? 'on' : ''} ${s === todayStr() ? 'today' : ''}"><span>${DAYS[x.getDay()].slice(0, 2)}</span><b>${x.getDate()}</b>${n ? '<i></i>' : '<i class="no"></i>'}</a>`;
  }).join('')}</div>`;
}

function dayHead(x) {
  const s = ymd(x), w = weatherOn(s);
  const hd = holidayOn(s);
  return `<div class="kdh ${s === todayStr() ? 'today' : ''} ${hd?.red ? 'red' : ''}" data-date="${s}">
    <a href="#/kalender/dag/${s}"><span class="wd">${DAYS[x.getDay()].slice(0, 3)}</span><span class="kdn">${x.getDate()}</span></a>
    ${w ? vader(s, 'wx') : ''}
  </div>`;
}

/** Heldagar: en händelse över flera dagar är ett enda band. Inspelningsdagarna ligger dag för dag, för de har egna platser. */
function allDayRow(days) {
  const ds = days.map(ymd), band = [], rows = [];
  const lagg = (a, b, html) => { let r = 0; while (rows[r]?.some(z => a <= z[1] && b >= z[0])) r++; (rows[r] ||= []).push([a, b]); band.push(html(`grid-column:${a + 2}/${b + 3};grid-row:${r + 1}`, ds[a])); };
  const plats = (s, col) => `data-date="${s}" data-allday="1" style="${col}`;
  ds.forEach((s, i) => { const hd = holidayOn(s); if (hd) lagg(i, i, (c, d) => `<div class="kad holi ${hd.red ? 'red' : ''}" ${plats(d, c)}" title="${hd.red ? 'Helgdag' : 'Afton'}">${esc(hd.name)}</div>`); });
  ds.forEach((s, i) => shootOn(s).forEach(({ p, x: sd }) => lagg(i, i, (c, d) => `<a class="kad shoot" ${plats(d, c)};--tc:${tagColor(p.tag)};--ti:${inkOn(tagColor(p.tag))}" href="#/projekt/${encodeURIComponent(p.tag)}/produktion/dagar/${s}" title="${esc(p.name)} · inspelningsdag ${sd.day}${sd.hours ? ' · ' + esc(sd.hours) : ''}">Dag ${sd.day}${sd.note ? ' · ' + esc(sd.note) : ''}</a>`)));
  const sett = new Map();
  ds.forEach((s, i) => allDayOn(s).forEach(e => { const k = e.id + '|' + e.start, o = sett.get(k); if (o && o.b === i - 1) o.b = i; else if (!o) sett.set(k, { e, a: i, b: i }); }));
  [...sett.values()].sort((x, y) => x.a - y.a || y.b - x.b).forEach(({ e, a, b }) => lagg(a, b, (c, d) => `<div class="item kad ${modeCls(e.mode)} ${e.pending ? 'pending' : ''} ${markt(e)} ${e.start < ds[a] ? 'fran' : ''} ${ymd(addDays(parseYmd(e.end), -1)) > ds[b] ? 'till' : ''}" data-ev="${esc(e.id)}" data-evs="${esc(e.start)}" ${plats(d, c)};${stil(e)}" title="${esc(e.title)}">${esc(cleanTitle(e.title))}${badge(e)}</div>`));
  ds.forEach((s, i) => birthdaysOn(s).forEach(x => lagg(i, i, (c, d) => `<div class="kad bday" ${plats(d, c)}" title="Fyller år">${icon('gift', 12)}${esc(x.title)}</div>`)));
  return ds.map((s, i) => `<div class="kac ${s === todayStr() ? 'today' : ''}" style="grid-column:${i + 2};grid-row:1/${rows.length + 2}" data-date="${s}" data-allday="1"></div>`).join('') + band.join('');
}

/** Natten är en aning mörkare, efter solens tider när vädret har dem. */
function natt(s) { const t = sol(s); if (!t) return ''; const ett = t.map(m => m / 60 * H), vis = curDag === 1; return `<u class="knatt" style="top:0;height:${ett[0]}px">${vis ? `<em>Sol upp ${fmtMin(t[0])}</em>` : ''}</u><u class="knatt ner" style="top:${ett[1]}px;bottom:0">${vis ? `<em>Sol ner ${fmtMin(t[1])}</em>` : ''}</u>`; }
let curDag = 7;
function gridHtml(days) {
  curDag = days.length;
  const cols = days.length;
  const nuH = days.some(x => ymd(x) === todayStr()) ? new Date().getHours() * 60 + new Date().getMinutes() : -99;
  const hours = [...Array(24)].map((_, h) => `<div class="khr ${Math.abs(h * 60 - nuH) < 14 ? 'dold' : ''} ${h < WORK[0] || h >= WORK[1] ? 'off' : ''}"><span>${h ? String(h).padStart(2, '0') + ':00' : ''}</span></div>`).join('');
  const now = new Date(), nowS = todayStr(), nowM = now.getHours() * 60 + now.getMinutes();
  const colHtml = days.map(x => {
    const s = ymd(x);
    const items = layout(timedOn(s), s).map(({ e, a, b, col, n }) => {
      const top = a / 60 * H, h = Math.max(18, (b - a) / 60 * H - 2);
      const can = e.writable && !e.recurring && !String(e.id).startsWith('tmp');
      const short = h < 34;
      return `<div class="item kev ${modeCls(e.mode)} ${e.pending ? 'pending' : ''} ${can ? 'can' : ''} ${short ? 'short' : h < 62 ? 'mellan' : ''} ${markt(e)} ${new Date(e.end) < now ? 'past' : ''}" data-ev="${esc(e.id)}" data-evs="${esc(e.start)}"
        style="top:${top}px;height:${h}px;left:calc(${col / n * 100}% + 2px);width:calc(${100 / n}% - 4px);${stil(e)}">
        <div class="kt">${esc(cleanTitle(e.title))}${badge(e)}${joinChip(e)}</div>${short ? '' : `<div class="km"><span>${hhmm(e.start)}–${hhmm(e.end)}</span>${bricka(e)}</div>${h > 62 && e.location ? `<div class="km">${esc(e.location)}</div>` : ''}`}
        ${can ? '<div class="kres" title="Dra för att ändra längd"></div>' : ''}</div>`;
    }).join('');
    const sl = (slots?.list || []).filter(z => z.date === s).map(z => `<button class="kslot" data-kslot="${s}|${z.a}|${z.b}" style="top:${z.a / 60 * H}px;height:${(z.b - z.a) / 60 * H - 2}px" title="Ledigt ${fmtMin(z.a)}–${fmtMin(z.b)} – klicka för att boka">${fmtMin(z.a)}<span> ledigt</span></button>`).join('');
    const nowLine = s === nowS ? `<div class="know" style="top:${nowM / 60 * H}px"></div>` : '';
    return `<div class="kcol ${s === nowS ? 'today' : ''} ${isWE(x) || holidayOn(s)?.red ? 'we' : ''}" data-date="${s}">${natt(s)}${items}${sl}${nowLine}</div>`;
  }).join('');
  return `<div class="kgrid" style="--cols:${cols}">
    <div class="khead"><div class="kgut">v.${week(days[0])}</div>${days.map(dayHead).join('')}</div>
    <div class="kallday"><div class="kgut">heldag</div>${allDayRow(days)}</div>
    <div class="kscroll"><div class="kbody" style="height:${24 * H}px"><div class="khours">${hours}${days.some(x => ymd(x) === nowS) ? `<b class="knu-t" style="top:${nowM / 60 * H}px">${fmtMin(nowM)}</b><i class="knu-l" style="top:${nowM / 60 * H}px"></i>` : ''}</div><div class="kcols">${colHtml}</div></div></div>
  </div>`;
}

/** På iPhone står starttiden redan till vänster och dagen i rubriken, så raden visar bara sluttiden och uppgifterna inget datum. */
function agendaHtml(r) {
  const span = e => isDesk() ? hhmm(e.start) + '–' + hhmm(e.end) : 'till ' + hhmm(e.end);
  const t = todayStr();
  const tasksOn = s => (S.data?.tasks || []).filter(visible).filter(x => x.due === s && !S.done[x.id]);
  let out = '';
  r.days.forEach(x => {
    if (hideWE() && isWE(x)) return;
    const s = ymd(x);
    const all = allDayOn(s), timed = timedOn(s).sort((a, b) => String(a.start).localeCompare(String(b.start))), sh = shootOn(s), bd = birthdaysOn(s), ts = tasksOn(s);
    const sl = (slots?.list || []).filter(z => z.date === s);
    const n = all.length + timed.length + sh.length + bd.length + ts.length + sl.length;
    const w = weatherOn(s);
    const hd = holidayOn(s);
    out += `<div class="kag ${s === t ? 'today' : ''} ${n || hd ? '' : 'emptyday'} ${hd?.red ? 'red' : ''}">
      <a class="kag-h" href="#/kalender/dag/${s}"><b>${x.getDate()}</b><span>${DAYS[x.getDay()]}${s === t ? ' · idag' : ''}</span>${(x.getDay() === 1 || x === r.days[0]) && !(r.strip && x === r.days[0]) ? `<em class="kag-wk">v.${week(x)}</em>` : ''}${hd ? `<em class="kag-holi">${esc(hd.name)}</em>` : ''}${w && !isDesk() ? `<small>${wxGlyph(w.code)} ${Math.round(w.max)}° ${esc(WX(w.code))}</small>` : ''}</a>${isDesk() ? vader(s) : ''}
      <div class="kag-b">
        ${sh.map(({ p, x: sd }) => `<a class="item" href="#/projekt/${encodeURIComponent(p.tag)}/produktion/dagar/${s}"><div class="time">Dag ${sd.day}</div><div class="main"><div class="title">${esc(sd.note || 'Inspelning')}<span class="tags">${tagHtml([p.tag])}</span></div><div class="sub">${esc(sd.hours || '')}</div></div></a>`).join('')}
        ${all.map(e => `<div class="item event kagev ${modeCls(e.mode)} ${e.pending ? 'pending' : ''} ${!e.allDay && new Date(e.end) < new Date() ? 'past' : ''}" data-ev="${esc(e.id)}" data-evs="${esc(e.start)}" style="${stil(e)}">
            <div class="time">${e.allDay ? 'Heldag' : hhmm(e.start)}</div><div class="main"><div class="title">${esc(cleanTitle(e.title))}${badge(e)}${joinChip(e)}<span class="tags">${tagHtml(e.tags)}</span></div>
            <div class="sub">${e.allDay ? '' : span(e) + '<i class="sep">·</i>'}${esc(e._cals ? e._cals.join(', ') : e.cal)}${e.location ? '<i class="sep">·</i>' + esc(e.location) : ''}</div></div></div>`).join('')}
        ${bd.map(b => `<div class="item kbday"><div class="time">${icon('gift', 14)}</div><div class="main"><div class="title">${esc(b.title)} fyller år</div></div></div>`).join('')}
        ${timed.map(e => `<div class="item event kagev ${modeCls(e.mode)} ${e.pending ? 'pending' : ''} ${!e.allDay && new Date(e.end) < new Date() ? 'past' : ''}" data-ev="${esc(e.id)}" data-evs="${esc(e.start)}" style="${stil(e)}">
            <div class="time">${e.allDay ? 'Heldag' : hhmm(e.start)}</div><div class="main"><div class="title">${esc(cleanTitle(e.title))}${badge(e)}${joinChip(e)}<span class="tags">${tagHtml(e.tags)}</span></div>
            <div class="sub">${e.allDay ? '' : span(e) + '<i class="sep">·</i>'}${esc(e._cals ? e._cals.join(', ') : e.cal)}${e.location ? '<i class="sep">·</i>' + esc(e.location) : ''}</div></div></div>`).join('')}
        ${sl.map(z => `<button class="item kslot-row" data-kslot="${s}|${z.a}|${z.b}"><div class="time">${fmtMin(z.a)}</div><div class="main"><div class="title">Ledigt ${fmtMin(z.a)}–${fmtMin(z.b)}</div><div class="sub">Klicka för att boka</div></div></button>`).join('')}
        ${ts.map(x2 => taskRow(x2, { noList: true, noDue: !isDesk() })).join('')}
        ${n ? '' : '<p class="empty">Inget inplanerat.</p>'}
      </div></div>`;
  });
  return out;
}

function planHtml(r, mode) {
  if (!S.data) return '';
  const t = todayStr(), from = ymd(r.from), to = ymd(addDays(r.to, mode === 'dag' ? 6 : 0));
  const all = (S.data.tasks || []).filter(visible).filter(x => !S.done[x.id]);
  const over = all.filter(x => isFire(x) || isLate(x));
  const today = all.filter(x => x.due === t);
  const period = all.filter(x => x.due && x.due > t && x.due >= from && x.due < to);
  const undated = all.filter(x => !x.due && !x.waiting);
  if (S.closed['kp-utan'] === undefined) S.closed['kp-utan'] = true;
  if (!isDesk() && S.closed['kp-mobil'] === undefined) S.closed['kp-mobil'] = true;
  const sec = (id, title, list, extra = '') => list.length ? section('kp-' + id, title, list.length, list.slice(0, 40).map(x => `<div class="kp-t">${taskRow(x, { noList: true })}<button class="kp-auto" data-kauto="${esc(x.id)}" title="Lägg in på nästa lediga tid">${icon('calendar', 13)}</button></div>`).join('') + (list.length > 40 ? `<p class="empty">+ ${list.length - 40} till</p>` : ''), extra) : '';
  const html = sec('over', 'Förfallna', over, 'fire') + sec('idag', 'Idag', today) + sec('period', mode === 'dag' ? 'Kommande vecka' : 'Den här perioden', period) + sec('utan', 'Utan datum', undated);
  if (!isDesk()) return section('kp-mobil', 'Att planera', over.length + today.length + period.length + undated.length, html || empty('Inget att planera.'), 'kplan');
  return `<aside class="kplan"><div class="kplan-h"><b>Att planera</b><span>Dra in i kalendern</span></div>${html || empty('Inget att planera.')}</aside>`;
}

/** iPhone: kompakt månadsrutnät med prickar överst, under det en tät lista från vald dag (som Fantastical/Calendars). */
function mobMonth(r, date) {
  const t = todayStr();
  const open = pref('k_mobgrid', false);
  const head = '<div class="kmm-h kmm-w">v</div>' + ['M', 'T', 'O', 'T', 'F', 'L', 'S'].map(x => `<div class="kmm-h">${x}</div>`).join('');
  const weeks = Math.ceil(r.days.filter((x, i) => i < 7 || x.getMonth() === r.month).length / 7);
  const selW = Math.max(0, r.days.findIndex(x => ymd(x) === date)) / 7 | 0;
  const shown = open ? r.days.slice(0, weeks * 7) : r.days.slice(selW * 7, selW * 7 + 7);
  const cells = shown.map((x, i) => {
    const s = ymd(x);
    const list = [...allDayOn(s), ...timedOn(s)];
    const dots = list.slice(0, 4).map(e => `<i style="${stil(e)}"></i>`).join('') + (shootOn(s).length ? `<i style="--tc:#D5352B"></i>` : '');
    const due = (S.data?.tasks || []).filter(visible).some(x2 => x2.due === s && !S.done[x2.id]);
    return (i % 7 === 0 ? `<div class="kmm-wk">${week(x)}</div>` : '') + `<button class="kmm-c ${x.getMonth() !== r.month ? 'out' : ''} ${s === t ? 'today' : ''} ${s === date ? 'sel' : ''}" data-kpick="${s}" aria-label="${x.getDate()} ${MONTHS[x.getMonth()]}"><b>${x.getDate()}</b><span class="kmm-d">${dots}${due ? '<i class="tk"></i>' : ''}</span></button>`;
  }).join('');
  const d = parseYmd(date);
  const days = [...Array(10)].map((_, i) => addDays(d, i));
  return `<div class="kmm ${open ? 'open' : ''}"><div class="kmm-g">${head}${cells}</div>
    <button class="kmm-tog" data-kgrid aria-expanded="${open}">${open ? 'Fäll ihop månaden' : 'Visa hela månaden'}<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="${open ? 'M2.5 7.5 6 4l3.5 3.5' : 'M2.5 4.5 6 8l3.5-3.5'}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>
    <div class="kmm-list kagenda">${agendaHtml({ days, strip: true })}</div>`;
}

// ---------- interaktion ----------
const snapMin = m => Math.max(0, Math.min(24 * 60 - SNAP, Math.round(m / SNAP) * SNAP));
const fmtMin = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function minAt(col, clientY) { const r = col.getBoundingClientRect(); return (clientY - r.top) / H * 60; }
function colAt(x, y) { const el = document.elementFromPoint(x, y); return el?.closest?.('.kal .kcol'); }
const curState = () => { const k = $('.kal'); return k ? { mode: k.dataset.mode, date: k.dataset.date } : null; };

async function createQuick() {
  const text = $('#kq')?.value.trim(); if (!text) return;
  const p = parseQuick(text, { kind: 'event' });
  const cal = quickCal(p);
  if (!cal) return toast('Ingen kalender att skriva till');
  const params = { title: p.title, date: p.date, calendarId: cal.id, location: p.location || '' };
  if (!p.allDay) { params.time = p.time; params.endTime = p.endTime; if (p.endDate) params.endDate = p.endDate; }
  else if (p.endDate) params.endDate = p.endDate;
  if (p.recur) params.description = `Upprepas ${p.recur} – ställ in upprepningen i Google Kalender.`;
  quickText = ''; $('#kq').value = ''; $('#kqprev').innerHTML = '';
  const tmp = { id: 'tmp' + Date.now(), calId: cal.id, cal: cal.name, _src: cal._src, mode: cal.mode, title: p.title, location: p.location || '', allDay: p.allDay, writable: true, pending: true, tags: p.tags,
    start: p.allDay ? p.date : new Date(`${p.date}T${p.time}`).toISOString(), end: p.allDay ? ymd(addDays(parseYmd(p.endDate || p.date), 1)) : new Date(`${p.endDate || p.date}T${p.endTime}`).toISOString() };
  S.data.events.push(tmp); emit('render');
  try {
    await api('addEvent', params, true, cal._src || 'jobb');
    toast(`${p.title} · ${shortDate(p.date)}${p.allDay ? '' : ' ' + p.time}${p.recur ? ' · upprepningen ställs in i Google Kalender' : ''}`);
    refresh();
  } catch (err) { S.data.events = S.data.events.filter(x => x !== tmp); emit('render'); toast('Kunde inte skapa – ' + err.message); }
}

async function quickBlock(len = 60, title = 'Block') {
  const st = curState() || { mode: 'dag', date: todayStr() };
  const startDay = st.date >= todayStr() ? parseYmd(st.date) : new Date();
  const days = [...Array(7)].map((_, i) => addDays(startDay, i));
  const s0 = freeSlots(days, len)[0], s = s0 && { ...s0, b: s0.a + len };
  if (!s) return toast('Ingen ledig timme inom arbetstid den kommande veckan');
  const cal = quickCal(null);
  if (!cal) return toast('Ingen kalender att skriva till');
  const tmp = { id: 'tmp' + Date.now(), calId: cal.id, cal: cal.name, _src: cal._src, mode: cal.mode, title, location: '', allDay: false, writable: true, pending: true, tags: [],
    start: new Date(`${s.date}T${fmtMin(s.a)}`).toISOString(), end: new Date(`${s.date}T${fmtMin(s.b)}`).toISOString() };
  S.data.events.push(tmp); emit('render');
  try { await api('addEvent', { title, date: s.date, time: fmtMin(s.a), endTime: fmtMin(s.b), calendarId: cal.id }, true, cal._src || 'jobb'); toast(`${title} ${shortDate(s.date)} ${fmtMin(s.a)}–${fmtMin(s.b)}`); refresh(); }
  catch (err) { S.data.events = S.data.events.filter(x => x !== tmp); emit('render'); toast('Kunde inte blocka – ' + err.message); }
}

function findTime(len) {
  const st = curState(); if (!st) return;
  let days = range(st.mode, st.date).days;
  if (st.mode === 'manad') { st.mode = 'vecka'; days = range('vecka', st.date).days; go(`kalender/vecka/${st.date >= todayStr() ? st.date : todayStr()}`); }
  if (st.mode === 'dag') days = [parseYmd(st.date)];
  days = days.filter(x => ymd(x) >= todayStr() && !isWE(x));
  if (!days.length) {
    // Perioden har passerat eller är helg: leta den kommande veckan i stället.
    days = [...Array(7)].map((_, i) => addDays(new Date(), i)).filter(x => !isWE(x));
    slots = { len, list: freeSlots(days, len), keep: true };
    go(`kalender/${st.mode === 'dag' ? 'dag' : 'vecka'}/${ymd(days[0])}`);
    return;
  }
  const list = freeSlots(days, len);
  slots = { len, list, keep: false };
  if (!list.length) toast('Inga lediga luckor inom arbetstid i den här perioden');
  emit('render');
}

function setSet(id) {
  pickSet('k_set', id);
  emit('render');
}
function toggleCal(id, on) {
  const set = activeSet();
  if (set.builtin && set.id === 'alla') {
    const h = hiddenCals(); on ? h.delete(id) : h.add(id); setPref('k_hidden', [...h]);
  } else if (set.builtin) {
    // Ändring i Jobb/Privat → börja om från "Alla" med det urvalet
    const cur = shownCals(); on ? cur.add(id) : cur.delete(id);
    setPref('k_hidden', calendars().map(c => c.id).filter(x => !cur.has(x))); pickSet('k_set', 'alla');
  } else {
    const sets = userSets().map(s => s.id === set.id ? { ...s, cals: on ? [...new Set([...s.cals, id])] : s.cals.filter(x => x !== id) } : s);
    setPref('k_sets', sets);
  }
  emit('render');
}
function saveSet() {
  const name = prompt('Namn på setet (t.ex. Inspelning):'); if (!name || !name.trim()) return;
  const s = { id: 's' + Date.now().toString(36), name: name.trim(), cals: [...shownCals()] };
  setPref('k_sets', [...userSets(), s]); pickSet('k_set', s.id); emit('render');
}
function delSet(id) {
  const s = userSets().find(x => x.id === id); if (!s || !confirm(`Ta bort setet "${s.name}"?`)) return;
  setPref('k_sets', userSets().filter(x => x.id !== id)); if (pref('k_set') === id) pickSet('k_set', 'alla'); emit('render');
}
/** Kalendrarna som en meny under knappen på datorn – inte en panel som tar plats. */
function togglePop(btn) {
  let p = $('#kcalPop');
  if (!p) { document.body.insertAdjacentHTML('beforeend', '<div id="kcalPop" class="kcalpop kpanel" role="dialog" aria-label="Kalendrar"></div>'); p = $('#kcalPop'); }
  const open = !p.classList.contains('open');
  p.classList.toggle('open', open);
  btn?.classList.toggle('on', open);
  if (open) { p.innerHTML = panelHtml(); placePop(btn); }
}
function placePop(btn) {
  const p = $('#kcalPop'); if (!p || !btn) return;
  const r = btn.getBoundingClientRect();
  p.style.top = (r.bottom + 8) + 'px';
  p.style.left = Math.max(12, Math.min(innerWidth - p.offsetWidth - 12, r.left + r.width / 2 - p.offsetWidth / 2)) + 'px';
}
function refreshPanels() { if ($('#kcalDlg')?.open) $('#kcalBody').innerHTML = panelHtml(); const p = $('#kcalPop'); if (p?.classList.contains('open')) { const st = p.scrollTop; p.innerHTML = panelHtml(); p.scrollTop = st; } }
function closePop() { const p = $('#kcalPop'); if (p?.classList.contains('open')) { p.classList.remove('open'); $$('.kcalbtn.on').forEach(b => b.classList.remove('on')); } }
function openPanelSheet() {
  let d = $('#kcalDlg');
  if (!d) {
    document.body.insertAdjacentHTML('beforeend', '<dialog id="kcalDlg" class="sheet kal-sheet"><div class="kpanel" id="kcalBody"></div><div class="actions"><span class="spacer"></span><button class="ghost" data-kcalclose>Klar</button></div></dialog>');
    d = $('#kcalDlg');
    d.addEventListener('click', e => { if (e.target.closest('[data-kcalclose]') || e.target === d) d.close(); });
  }
  $('#kcalBody').innerHTML = panelHtml();
  if (!d.open) d.showModal();
}

/** Ny händelse direkt i kalendern: ett utkast i rutnätet och rutan bredvid, som i Apple Kalender. Smalt fönster: den vanliga dialogen. */
function nyVid(date, a, b) {
  const col = $(`.kal .kcol[data-date="${date}"]`);
  if (!isDesk() || !col) return openEvent(null, null, { date, time: fmtMin(a), endTime: fmtMin(b) });
  openNy({ date, time: fmtMin(a), endTime: fmtMin(b), cal: quickCal(null) });
}
/** Utkastet ritas om när tiden ändras i rutan. Ger elementet som rutan ska ligga vid. */
export function utkast(u) {
  $$('.kutkast').forEach(x => x.remove()); if (!u || u.allDay) return null;
  const col = $(`.kal .kcol[data-date="${u.date}"]`); if (!col) return null;
  const m = t => { const [h, n] = t.split(':').map(Number); return h * 60 + n; }, a = m(u.time), b = Math.max(a + 15, m(u.endTime) || 1440), d = document.createElement('div');
  d.className = 'kutkast'; d.style.cssText = `top:${a / 60 * H}px;height:${Math.max(20, (b - a) / 60 * H - 2)}px;--tc:${u.farg};--ti:${inkOn(u.farg)}`; d.innerHTML = `<b>${esc(u.title || 'Ny händelse')}</b><span>${u.time}–${u.endTime}</span>`;
  col.appendChild(d); return d;
}
let bound = false, drag = null, create = null, suppressClick = false;
function bind() {
  if (bound) return; bound = true;
  // iPhone-månad: tryck på en dag för att visa den i listan
  document.addEventListener('click', e => { if (e.target.closest('[data-kgrid]')) { setPref('k_mobgrid', !pref('k_mobgrid', false)); emit('render'); } });
  document.addEventListener('click', e => { const b = e.target.closest('[data-kpick]'); if (!b) return; e.preventDefault(); location.hash = '#/kalender/manad/' + b.dataset.kpick; });

  // Snabbinmatning
  document.addEventListener('input', e => {
    if (e.target.id !== 'kq') return;
    quickText = e.target.value;
    const pv = $('#kqprev'); if (pv) pv.innerHTML = previewHtml(quickText);
  });
  document.addEventListener('keydown', e => {
    if (e.target.id !== 'kq') return;
    if (e.key === 'Enter') { e.preventDefault(); createQuick(); }
    if (e.key === 'Escape') { e.target.value = ''; quickText = ''; $('#kqprev').innerHTML = ''; e.target.blur(); }
  });

  // Kalenderlistan: dra för att ändra ordning (inom Jobb eller Privat)
  let calDrag = null;
  document.addEventListener('dragstart', e => { const r = e.target.closest?.('[data-kcalrow]'); if (!r) return; calDrag = r; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/kc-cal', r.dataset.kcalrow); r.classList.add('dragging'); });
  document.addEventListener('dragover', e => { if (!calDrag) return; const r = e.target.closest?.('[data-kcalrow]'); if (!r || r === calDrag || r.parentElement !== calDrag.parentElement) return; e.preventDefault(); const b = r.getBoundingClientRect(); r.parentElement.insertBefore(calDrag, e.clientY < b.top + b.height / 2 ? r : r.nextSibling); });
  document.addEventListener('dragend', () => { if (!calDrag) return; calDrag.classList.remove('dragging'); const ids = $$('[data-kcalrow]', calDrag.closest('.kpanel')).map(x => x.dataset.kcalrow); calDrag = null; const all = calendars(); setCalOrder(ids.map(id => all.find(c => c.id === id)).filter(Boolean)); refreshPanels(); });

  // Klick: navigering, verktyg, panel, förslag
  document.addEventListener('click', e => {
    if (e.target.isConnected && !e.target.closest('.kdetail') && !e.target.closest('.kal [data-ev]')) closeDetail();
    const inSheet = e.target.closest('#kcalDlg, #kcalPop');
    const k = e.target.closest('.kal') || (inSheet ? $('.kal') : null);
    if (!k) return;
    const mode = k.dataset.mode, date = k.dataset.date;
    { const a = e.target.closest('[data-ksida],[data-ksid],[data-kmini],[data-ktflik],[data-ktev],[data-ktlucka]');
      if (a) {
        if (a.hasAttribute('data-ksida')) setPref('k_sida', !sida());
        else if (a.dataset.ksid) setPref('k_sidflik', a.dataset.ksid);
        else if (a.dataset.kmini) bladdra(+a.dataset.kmini, date);
        else if (a.dataset.ktflik) setPref('k_tidflik', a.dataset.ktflik);
        else if (a.dataset.ktev) { const ev = findEv({ dataset: { ev: a.dataset.ktev, evs: a.dataset.evs } }); return ev && openDetail(ev, a); }
        else if (a.dataset.ktlucka) { const [d, x, y] = a.dataset.ktlucka.split('|'); scrollTop = Math.max(0, x / 60 - 2) * H; lastKey = 'vecka' + d; go(`kalender/vecka/${d}`); return setTimeout(() => nyVid(d, +x, Math.min(+y, +x + 60)), 90); }
        return emit('render');
      } }
    const g = e.target.closest('[data-kgo]');
    if (g) { const v = g.dataset.kgo; scrollTop = null; return go(`kalender/${mode}/${v === 'today' ? todayStr() : step(mode, date, v === 'next' ? 1 : -1)}`); }
    const sg = e.target.closest('[data-segname="kalmode"] [data-seg]');
    if (sg) return go(`kalender/${sg.dataset.seg}/${date}`);
    const cb = e.target.closest('[data-kcolor]');
    if (cb) { e.preventDefault(); return colorPop(cb); }
    { const se = e.target.closest('[data-ksetedit],[data-ksetnew]'); if (se) { e.preventDefault(); closePop(); return openSetEditor(se.hasAttribute('data-ksetnew')); } }
    if (e.target.closest('[data-kautoset]')) { setPref('k_auto', !autoOn()); toast(autoOn() ? `Auto på: just nu ${autoSet() === 'jobb' ? 'Jobb' : 'Privat'} (vardagar 8–18 Jobb, annars Privat)` : 'Auto av: setet byts bara när du väljer'); return emit('render'); }
    if (e.target.closest('[data-kplan]')) { setPref('k_plan', !pref('k_plan', false)); return emit('render'); }
    const bl = e.target.closest('[data-kblocklen],[data-kblockproj]');
    if (bl) { const ti = ($('#kbmTitle')?.value || 'Fokustid').trim(); bl.closest('details').open = false; return bl.dataset.kblocklen ? quickBlock(Number(bl.dataset.kblocklen), ti) : quickBlock(120, `${ti} ${bl.dataset.kblockproj}`); }
    const au = e.target.closest('[data-kauto]');
    if (au) { const tk = (S.data?.tasks || []).find(x => x.id === au.dataset.kauto); if (!tk) return; const st = curState() || { date: todayStr() }; const d0 = st.date >= todayStr() ? parseYmd(st.date) : new Date(); const sl = freeSlots([...Array(7)].map((_, i) => addDays(d0, i)), 60)[0]; if (!sl) return toast('Ingen ledig timme inom arbetstid den kommande veckan'); return timeBlock(tk, sl.date, fmtMin(sl.a), 60); }
    const t = e.target.closest('[data-kset],[data-kidag],[data-krenset],[data-kdelset],[data-ksaveset],[data-kpanel],[data-kfind],[data-kfindlen],[data-kslotclose],[data-kblock],[data-khidewe],[data-kslot]');
    if (t && t.closest('.kmore')) t.closest('.kmore').open = false;
    if (!t) return;
    if (t.dataset.kidag) { pickSet('k_set_idag', t.dataset.kidag); toast('Idag visar nu setet ' + (allSets().find(x => x.id === t.dataset.kidag)?.name || '')); return emit('render'); }
    if (t.dataset.krenset) { const s0 = userSets().find(x => x.id === t.dataset.krenset); const n = s0 && prompt('Nytt namn på setet:', s0.name); if (n?.trim()) { setPref('k_sets', userSets().map(x => x.id === s0.id ? { ...x, name: n.trim() } : x)); emit('render'); } return; }
    if (t.dataset.kset) setSet(t.dataset.kset);
    else if (t.dataset.kdelset) delSet(t.dataset.kdelset);
    else if (t.hasAttribute('data-ksaveset')) saveSet();
    else if (t.hasAttribute('data-kpanel')) { if (isDesk()) togglePop(t); else openPanelSheet(); }
    else if (t.hasAttribute('data-kfind')) findTime(slots?.len || 60);
    else if (t.dataset.kfindlen) findTime(Number(t.dataset.kfindlen));
    else if (t.hasAttribute('data-kslotclose')) { slots = null; emit('render'); }
    else if (t.hasAttribute('data-kblock')) quickBlock();
    else if (t.hasAttribute('data-khidewe')) { setPref('k_hidewe', !hideWE()); emit('render'); }
    else if (t.dataset.kslot) { const [d, a, b] = t.dataset.kslot.split('|'); slots = null; refreshPanels(); emit('render'); return setTimeout(() => nyVid(d, +a, +b), 30); }
    refreshPanels();
  });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('#kcalPop, .kcalbtn, .kcolpop')) closePop(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });
  addEventListener('hashchange', closePop);
  addEventListener('resize', () => placePop($('.kcalbtn.on')));
  document.addEventListener('change', e => {
    const c = e.target.closest('[data-kcal]'); if (!c) return;
    toggleCal(c.dataset.kcal, c.checked);
    refreshPanels();
  });

  // Händelse i kalendern → detaljpanel (före main.js globala klick som öppnar redigeraren)
  document.addEventListener('click', e => {
    if (suppressClick) return;
    const node = e.target.closest('.kal [data-ev]');
    const a = e.target.closest('a');
    if (!node || (a && !a.contains(node))) return;
    e.stopPropagation(); e.preventDefault();
    const ev = findEv(node); if (ev) openDetail(ev, node);
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeDetail(); if (slots) { slots = null; emit('render'); } } });

  // Klick i tom tid → ny händelse. Undertryck klick direkt efter drag.
  document.addEventListener('click', e => {
    if (suppressClick) { suppressClick = false; e.stopPropagation(); e.preventDefault(); return; }
    const mc = e.target.closest('.kal .kmc'), hd = e.target.closest('.kal .kac');
    if ((mc || hd) && !e.target.closest('a, button, [data-ev]')) { if (detaljOppen()) return; e.stopPropagation(); const s = (mc || hd).dataset.date; return openNy({ date: s, allDay: true, anchor: mc || hd }); }
    const col = e.target.closest('.kal .kcol');
    if (!col || e.target.closest('.kev, .kslot, .kutkast')) return;
    if (detaljOppen()) return;   // första klicket stänger bara rutan
    const m = Math.floor(minAt(col, e.clientY) / 30) * 30;
    e.stopPropagation(); nyVid(col.dataset.date, m, Math.min(24 * 60 - 1, m + 60));
  }, true);

  // Dra händelser (flytta), nederkant (längd), och dra i tom tid (skapa)
  document.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const ev = e.target.closest('.kal .kev.can');
    if (!ev) {
      const col = e.target.closest('.kal .kcol');
      if (col && !e.target.closest('.kev, .kslot') && e.pointerType !== 'touch') {
        const a = snapMin(minAt(col, e.clientY) - SNAP / 2);
        create = { col, a, b: a + SNAP, x0: e.clientX, y0: e.clientY, moved: false, ghost: null };
      }
      return;
    }
    const col = ev.closest('.kcol');
    const evt = findEv(ev);
    if (!evt) return;
    const resize = !!e.target.closest('.kres');
    const startMin = ymd(new Date(evt.start)) === col.dataset.date ? minutesOf(evt.start) : 0;
    const dur = (new Date(evt.end) - new Date(evt.start)) / 60000;
    drag = { el: ev, evt, resize, x0: e.clientX, y0: e.clientY, offset: minAt(col, e.clientY) - startMin, startMin, dur, moved: false, date: col.dataset.date, min: startMin, len: dur, ghost: null };
    ev.setPointerCapture?.(e.pointerId);
  });
  document.addEventListener('pointermove', e => {
    if (create) {
      if (!create.moved && Math.abs(e.clientY - create.y0) < 6) return;
      if (!create.moved) { create.moved = true; create.ghost = document.createElement('div'); create.ghost.className = 'kghost new'; }
      e.preventDefault();
      const m = snapMin(minAt(create.col, e.clientY) + SNAP / 2);
      const a = Math.min(create.a, m), b = Math.max(create.a + SNAP, m);
      create.lo = a; create.hi = b;
      placeGhostEl(create.ghost, create.col, a, b - a);
      return;
    }
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      drag.ghost = document.createElement('div');
      drag.ghost.className = 'kghost';
      drag.el.classList.add('dragging');
      closeDetail();
    }
    e.preventDefault();
    if (drag.resize) {
      const col = drag.el.closest('.kcol');
      const end = snapMin(minAt(col, e.clientY));
      drag.len = Math.max(SNAP, end - drag.startMin);
      placeGhostEl(drag.ghost, col, drag.startMin, drag.len);
    } else {
      const col = colAt(e.clientX, e.clientY) || drag.el.closest('.kcol');
      drag.date = col.dataset.date;
      drag.min = snapMin(minAt(col, e.clientY) - drag.offset);
      placeGhostEl(drag.ghost, col, drag.min, drag.dur);
    }
  });
  const end = async () => {
    if (create) {
      const c = create; create = null;
      c.ghost?.remove();
      if (!c.moved) return;
      suppressClick = true; setTimeout(() => suppressClick = false, 300);
      return nyVid(c.col.dataset.date, c.lo, Math.min(24 * 60 - 1, c.hi));
    }
    if (!drag) return;
    const d = drag; drag = null;
    d.el.classList.remove('dragging'); d.ghost?.remove();
    if (!d.moved) return;
    suppressClick = true; setTimeout(() => suppressClick = false, 300);
    const target = d.evt._copies ? d.evt._copies.find(x => x.writable && !x.recurring) || d.evt : d.evt;
    if (d.resize) { if (d.len !== d.dur) await moveEvent(target, ymd(new Date(d.evt.start)), hhmm(d.evt.start), d.len); }
    else if (d.min !== d.startMin || d.date !== ymd(new Date(d.evt.start))) await moveEvent(target, d.date, fmtMin(d.min));
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', () => { if (drag) { drag.el.classList.remove('dragging'); drag.ghost?.remove(); drag = null; } if (create) { create.ghost?.remove(); create = null; } });

  // Släpp uppgifter: på tid → tidsblock, på heldag/månadsdag → datum
  const taskDrag = e => [...(e.dataTransfer?.types || [])].includes('text/kc-task');
  document.addEventListener('dragover', e => {
    if (!taskDrag(e)) return;
    const col = e.target.closest?.('.kal .kcol');
    const day = dayAt(e);
    if (!col && !day) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
    $$('.kal .dropzone').forEach(x => x !== day && x.classList.remove('dropzone'));
    if (col) { taskGhost ||= Object.assign(document.createElement('div'), { className: 'kghost' }); placeGhostEl(taskGhost, col, snapMin(minAt(col, e.clientY) - SNAP), 60); }
    else { taskGhost?.remove(); day.classList.add('dropzone'); }
  });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget || !e.relatedTarget.closest?.('.kal')) clearDrop(); });
  document.addEventListener('drop', async e => {
    if (!taskDrag(e)) return;
    const col = e.target.closest?.('.kal .kcol');
    const day = dayAt(e);
    if (!col && !day) return;
    e.preventDefault();
    const id = e.dataTransfer.getData('text/kc-task');
    const t = (S.data?.tasks || []).find(x => x.id === id);
    clearDrop();
    if (!t) return;
    if (col) { const m = snapMin(minAt(col, e.clientY) - SNAP); await timeBlock(t, col.dataset.date, fmtMin(m), 60, quickCal(null)?.id); }
    else await setDue(t, day.dataset.date);
  });

  // Svep i sidled på styrplattan byter period, som i Apple Kalender och Fantastical
  let sx = 0, sp = 0;
  document.addEventListener('wheel', e => {
    const k = e.target.closest?.('.kal .kmainwrap'); if (!k || Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.5) return;
    e.preventDefault(); const n = Date.now(); if (n - sp < 650) return; sx += e.deltaX; clearTimeout(k._t); k._t = setTimeout(() => { sx = 0; }, 160);
    if (Math.abs(sx) > 130) { const st = curState(); sp = n; go(`kalender/${st.mode}/${step(st.mode, st.date, sx > 0 ? 1 : -1)}`); sx = 0; }
  }, { passive: false });
  addEventListener('resize', () => { const k = $('.kal'); if (k && (k.querySelector('.kmonth.ny') || k.classList.contains('medsida') !== sida())) { clearTimeout(bind._r); bind._r = setTimeout(() => emit('render'), 150); } });

  // Nu-linjen följer klockan
  setInterval(() => {
    const n = $('.kal .know'); if (!n) return;
    const now = new Date(), m = now.getHours() * 60 + now.getMinutes(); $$('.kal .know, .kal .knu-t, .kal .knu-l').forEach(x => { x.style.top = m / 60 * H + 'px'; }); const b = $('.kal .knu-t'); if (b) b.textContent = fmtMin(m);
  }, 60e3);
  document.addEventListener('scroll', e => { if (e.target.classList?.contains('kscroll')) scrollTop = e.target.scrollTop; }, true);
}

let taskGhost = null;
/** Dagen man släpper på. Ett band kan täcka flera dagar, så då gäller dagen under pekaren. */
const dayAt = e => { const d = e.target.closest?.('.kal [data-allday], .kal [data-mday]'); return d?.classList.contains('kad') ? document.elementsFromPoint(e.clientX, e.clientY).find(x => x.classList.contains('kac')) || d : d; };
function placeGhostEl(g, col, min, len) {
  if (g.parentElement !== col) col.appendChild(g);
  g.style.top = min / 60 * H + 'px';
  g.style.height = Math.max(18, len / 60 * H - 2) + 'px';
  g.textContent = `${fmtMin(min)}–${fmtMin(Math.min(24 * 60, min + len))}`;
}
function clearDrop() { taskGhost?.remove(); taskGhost = null; $$('.kal .dropzone').forEach(x => x.classList.remove('dropzone')); }

function findEv(node) {
  const id = node.dataset.ev, st = node.dataset.evs;
  const s = node.closest?.('[data-date]:not(.kal)')?.dataset.date;
  // Ihopslagna block: leta upp gruppen igen så att detaljpanelen visar alla kalendrar
  const pool = s ? [...timedOn(s), ...allDayOn(s)] : merge(evs());
  return pool.find(e => e.id === id && e.start === st) || (s && merge(evs()).find(e => e.id === id && e.start === st)) || events().find(e => e.id === id && e.start === st) || events().find(e => e.id === id);
}

async function setDue(t, date) {
  if (t.due === date) return;
  const before = t.due;
  t.due = date; t.pending = true; emit('render');
  try { await api('updateTask', { listId: t.listId, taskId: t.id, due: date }, true, t._src); t.pending = false; emit('render'); toast(`Flyttad till ${shortDate(date)}`); }
  catch (err) { t.due = before; t.pending = false; emit('render'); toast('Kunde inte flytta – ' + err.message); }
}

// ---------- kortkommandon och sammanhang ----------
export function key(e, args, id) {
  const { mode, date } = state(args);
  if (!id) return;
  if (id === 'k.quick') return $('#kq')?.focus();
  if (id === 'k.block') return quickBlock();
  if (id === 'k.find') return findTime(slots?.len || 60);
  if (id === 'k.weekend') { setPref('k_hidewe', !hideWE()); return emit('render'); }
  if (id === 'k.today') { scrollTop = null; return go(`kalender/${mode}/${todayStr()}`); }
  if (id === 'k.prev') return go(`kalender/${mode}/${step(mode, date, -1)}`);
  if (id === 'k.next') return go(`kalender/${mode}/${step(mode, date, 1)}`);
  if (id === 'k.day') return go(`kalender/dag/${date}`);
  if (id === 'k.week') return go(`kalender/vecka/${date}`);
  if (id === 'k.month') return go(`kalender/manad/${date}`);
  if (id === 'k.year') return go(`kalender/ar/${date}`);
  if (id === 'k.side') { setPref('k_sida', !sida()); return emit('render'); }
  if (id === 'k.agenda') return go(`kalender/agenda/${date}`);
  // Byt kalender-set med tangent: S/⇧S bläddrar, ⌥1–6 väljer direkt (i radens ordning)
  const bs = barSets(), cur = bs.findIndex(s => s.id === activeSet().id);
  if (id === 'k.setnext' || id === 'k.setprev') { const n = bs[(cur + (id === 'k.setnext' ? 1 : -1) + bs.length) % bs.length]; if (n) { setSet(n.id); toast(n.name); } return; }
  const m = /^k\.set(\d)$/.exec(id); if (m) { const n = bs[+m[1] - 1]; if (n) { setSet(n.id); toast(n.name); } }
}

export function context(args) {
  const { mode, date } = state(args);
  const r = range(mode, date);
  const from = ymd(r.from), to = ymd(r.to);
  SHOWN = shownCals();
  const list = merge(evs()).filter(e => { const s = e.allDay ? e.start : ymd(new Date(e.start)); return s >= from && s < to; })
    .sort((a, b) => String(a.start).localeCompare(String(b.start)));
  return [`Kalender ${mode} ${from} – ${ymd(addDays(r.to, -1))} (set: ${activeSet().name}):`, ...list.slice(0, 60).map(e => `- ${e.allDay ? e.start + ' heldag' : new Date(e.start).toLocaleString('sv-SE', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}: ${e.title}${e.location ? ' (' + e.location + ')' : ''}`)].join('\n');
}
document.addEventListener('pointerdown', e => { const m = document.querySelector('.kblockm[open]'); if (m && !m.contains(e.target)) m.open = false; });


/* ---------- Redigera kalender-set (dec 2026): allt på ett ställe, inga prompt-rutor ---------- */
let SE_SEL = null, SE_DIRTY = false;
// Kalendern bakom ritas om först när redigeraren stängs – annars blir varje klick segt (hela vyn + appen ritas om).
const seDirty = () => { SE_DIRTY = true; };
function seSave(sets) { setPref('k_sets', sets); seDirty(); }
function seOrder(ids) { setPref('k_setorder', ids); seDirty(); }
function openSetEditor(createNew) {
  let d = $('#ksetDlg');
  if (!d) {
    document.body.insertAdjacentHTML('beforeend', '<dialog id="ksetDlg" class="sheet kset-dlg" aria-label="Kalender-set"><div id="ksetBody"></div></dialog>');
    d = $('#ksetDlg'); bindSetEditor(d);
    d.addEventListener('close', () => { if (SE_DIRTY) { SE_DIRTY = false; emit('render'); } });
  }
  SE_SEL = effSet('k_set');
  if (createNew) SE_SEL = seNew();
  seRender();
  if (!d.open) d.showModal();
  if (createNew) setTimeout(() => { const i = d.querySelector(`[data-sename="${SE_SEL}"]`); i?.focus(); i?.select(); }, 30);
}
function seNew() {
  const n = userSets().length + 1;
  const s = { id: 's' + Date.now().toString(36), name: 'Nytt set' + (n > 1 ? ' ' + n : ''), cals: [...shownCals()] };
  setPref('k_sets', [...userSets(), s]); pickSet('k_set', s.id); seDirty();
  return s.id;
}
function seRender() {
  const box = $('#ksetBody'); if (!box) return;
  const sets = allSets(), sel = sets.find(x => x.id === SE_SEL) || sets[0]; SE_SEL = sel.id;
  const hide = new Set(pref('k_sethide', [])), idag = effSet('k_set_idag'), cs = calendars();
  const on = sel.cals ? new Set(sel.cals) : new Set(cs.map(c => c.id).filter(id => !hiddenCals().has(id)));
  const row = st => `<div class="kse-s ${st.id === sel.id ? 'on' : ''}" draggable="true" data-sesel="${esc(st.id)}">
      <span class="kgrip" title="Dra för att ändra ordning">${icon('grip', 14)}</span>
      ${st.builtin ? `<span class="kse-n">${esc(st.name)}</span>` : `<input class="kse-n" data-sename="${esc(st.id)}" value="${esc(st.name)}" aria-label="Namn på setet">`}
      <button class="kse-i kse-col" data-secol="${esc(st.id)}" title="Färg på setet"><i style="background:${setCol(st.id) || 'transparent'};${setCol(st.id) ? '' : 'box-shadow:inset 0 0 0 1.5px var(--ink-4)'}"></i></button>
      <button class="kse-i ${st.id === idag ? 'on' : ''}" data-seidag="${esc(st.id)}" title="${st.id === idag ? 'Visas i Idag' : 'Visa i Idag'}">${icon('sun', 13)}</button>
      <button class="kse-i ${hide.has(st.id) ? '' : 'on'}" data-sehide="${esc(st.id)}" title="${hide.has(st.id) ? 'Dold i raden – klicka för att visa' : 'Syns i raden – klicka för att dölja'}">${icon('eye', 13)}</button>
      ${st.builtin ? '<span class="kse-i ph"></span>' : `<button class="kse-i del" data-sedel="${esc(st.id)}" title="Ta bort setet">×</button>`}</div>`;
  const grp = m => { const l = cs.filter(c => (c.mode || 'jobb') === m); return l.length ? `<div class="kse-g"><div class="kp-h">${m === 'jobb' ? 'Jobb' : 'Privat'}<span class="sp"></span>${sel.builtin && sel.id !== 'alla' ? '' : `<button data-seall="${m}">Alla</button><button data-senone="${m}">Inga</button>`}</div>
      ${l.map(c => `<label class="kse-c"><input type="checkbox" data-secal="${esc(c.id)}" ${on.has(c.id) ? 'checked' : ''} ${sel.builtin && sel.id !== 'alla' ? 'disabled' : ''}><i style="--tc:${calColor(c)}"></i><span>${esc(c.name)}</span></label>`).join('')}</div>` : ''; };
  box.innerHTML = `<header class="kse-h"><h2>Kalender-set</h2><span class="sp"></span><button class="kse-done" data-seclose>Klar</button></header>
    <div class="kse-cols">
      <div class="kse-l">${sets.map(row).join('')}<button class="kse-add" data-seadd>+ Nytt set</button>
        <p class="kp-hint">Dra för att ändra ordning. ${icon('sun', 11)} = det som syns i Idag. ${icon('eye', 11)} = syns i raden.</p></div>
      <div class="kse-r"><div class="kse-rh">Kalendrar i <b>${esc(sel.name)}</b></div>
        ${sel.builtin && sel.id !== 'alla' ? `<p class="kp-hint">${esc(sel.name)} visar alla ${sel.id === 'jobb' ? 'jobb' : 'privata'}kalendrar. Gör ett eget set om du vill välja själv.</p>` : ''}
        ${sel.id === 'alla' ? '<p class="kp-hint">Det du bockar ur här göms överallt.</p>' : ''}
        ${grp('jobb')}${grp('privat')}</div></div>`;
}
function seSetCals(id, fn) {
  if (id === 'alla') { const cur = new Set(calendars().map(c => c.id).filter(x => !hiddenCals().has(x))); fn(cur); setPref('k_hidden', calendars().map(c => c.id).filter(x => !cur.has(x))); seDirty(); return; }
  seSave(userSets().map(s => { if (s.id !== id) return s; const c = new Set(s.cals); fn(c); return { ...s, cals: [...c] }; }));
}
function bindSetEditor(d) {
  let dragId = null;
  d.addEventListener('click', e => {
    if (e.target === d || e.target.closest('[data-seclose]')) return d.close();
    { const cb = e.target.closest('[data-secol]'); if (cb) { e.preventDefault(); e.stopPropagation(); const sid = cb.dataset.secol, nm = allSets().find(x => x.id === sid)?.name || '';
      return import('./projekt.js').then(m => m.colorPop(cb, '#' + nm, { title: 'Färg för ' + nm, current: setCol(sid) || '#6E6E76', own: setCol(sid), onPick: c => { const o = { ...(pref('k_setcol', {}) || {}) }; if (c) o[sid] = c; else delete o[sid]; setPref('k_setcol', o); seRender(); emit('render'); } })); } }
    const t = e.target.closest('[data-seadd],[data-seidag],[data-sehide],[data-sedel],[data-seall],[data-senone],[data-sesel]'); if (!t) return;
    if (t.hasAttribute('data-seadd')) { SE_SEL = seNew(); seRender(); const i = d.querySelector(`[data-sename="${SE_SEL}"]`); i?.focus(); i?.select(); return; }
    if (t.dataset.seidag) { pickSet('k_set_idag', t.dataset.seidag); seDirty(); return seRender(); }
    if (t.dataset.sehide) { const h = new Set(pref('k_sethide', [])); h.has(t.dataset.sehide) ? h.delete(t.dataset.sehide) : h.add(t.dataset.sehide); setPref('k_sethide', [...h]); seDirty(); return seRender(); }
    if (t.dataset.sedel) { if (!t.classList.contains('sure')) { t.classList.add('sure'); t.textContent = 'Ta bort?'; setTimeout(() => { if (t.isConnected) { t.classList.remove('sure'); t.textContent = '×'; } }, 3000); return; }
      const id = t.dataset.sedel; setPref('k_sets', userSets().filter(x => x.id !== id)); if (pref('k_set') === id) pickSet('k_set', 'alla'); if (SE_SEL === id) SE_SEL = 'alla'; seDirty(); return seRender(); }
    if (t.dataset.seall || t.dataset.senone) { const m = t.dataset.seall || t.dataset.senone, ids = calendars().filter(c => (c.mode || 'jobb') === m).map(c => c.id); seSetCals(SE_SEL, c => ids.forEach(x => t.dataset.seall ? c.add(x) : c.delete(x))); return seRender(); }
    if (t.dataset.sesel && !e.target.closest('input,button')) { SE_SEL = t.dataset.sesel; return seRender(); }
  });
  d.addEventListener('change', e => { const c = e.target.closest('[data-secal]'); if (c) { seSetCals(SE_SEL, s => c.checked ? s.add(c.dataset.secal) : s.delete(c.dataset.secal)); } });
  d.addEventListener('input', e => { const i = e.target.closest('[data-sename]'); if (!i) return; setPref('k_sets', userSets().map(s => s.id === i.dataset.sename ? { ...s, name: i.value } : s)); });
  d.addEventListener('focusout', e => { const i = e.target.closest?.('[data-sename]'); if (!i) return; if (!i.value.trim()) { i.value = 'Namnlöst set'; setPref('k_sets', userSets().map(s => s.id === i.dataset.sename ? { ...s, name: i.value } : s)); } seDirty(); afterPress('set', seRender); });
  d.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('[data-sename]')) { e.preventDefault(); e.target.blur(); } });
  d.addEventListener('focusin', e => { const i = e.target.closest?.('[data-sename]'); if (i && SE_SEL !== i.dataset.sename) { SE_SEL = i.dataset.sename; d.querySelectorAll('.kse-s').forEach(r => r.classList.toggle('on', r.dataset.sesel === SE_SEL)); } });
  d.addEventListener('dragstart', e => { const r = e.target.closest?.('[data-sesel]'); if (!r) return; dragId = r.dataset.sesel; r.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); });
  d.addEventListener('dragover', e => { if (!dragId) return; const r = e.target.closest?.('[data-sesel]'), dr = d.querySelector(`[data-sesel="${dragId}"]`); if (!r || !dr || r === dr) return; e.preventDefault(); const b = r.getBoundingClientRect(); r.parentElement.insertBefore(dr, e.clientY > b.top + b.height / 2 ? r.nextSibling : r); });
  d.addEventListener('dragend', () => { if (!dragId) return; dragId = null; seOrder([...d.querySelectorAll('[data-sesel]')].map(x => x.dataset.sesel)); seRender(); });
}
// Dra set direkt i raden (dator)
(() => {
  let id = null;
  document.addEventListener('dragstart', e => { const b = e.target.closest?.('.ksetbar [data-kset]'); if (!b) return; id = b.dataset.kset; b.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); });
  document.addEventListener('dragover', e => { if (!id) return; const b = e.target.closest?.('.ksetbar [data-kset]'), dr = document.querySelector(`.ksetbar [data-kset="${id}"]`); if (!b || !dr || b === dr) return; e.preventDefault(); const r = b.getBoundingClientRect(); b.parentElement.insertBefore(dr, e.clientX > r.left + r.width / 2 ? b.nextSibling : b); });
  document.addEventListener('dragend', () => { if (!id) return; id = null; const shown = [...document.querySelectorAll('.ksetbar [data-kset]')].map(x => x.dataset.kset); const rest = allSets().map(x => x.id).filter(x => !shown.includes(x)); setPref('k_setorder', [...shown, ...rest]); emit('render'); });
})();
// iPhone: svep vänster/höger i kalendern för nästa/föregående dag, vecka eller månad.
(() => {
  let sx = 0, sy = 0, st = 0, ok = false;
  document.addEventListener('touchstart', e => { const k = e.target.closest?.('.kal'); ok = !!k && !isDesk() && !e.target.closest('input,textarea,select,.kev,.ksetbar,.kmore,[draggable="true"]') && e.touches.length === 1; if (!ok) return; sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now(); }, { passive: true });
  document.addEventListener('touchend', e => {
    if (!ok) return; ok = false;
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (Date.now() - st > 600 || Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
    if (e.target.closest?.('.kgrid')?.scrollWidth > e.target.closest?.('.kgrid')?.clientWidth + 4) return;   // veckan som scrollar i sidled
    document.querySelector(`.kal [data-kgo="${dx < 0 ? 'next' : 'prev'}"]`)?.click();
  }, { passive: true });
})();
