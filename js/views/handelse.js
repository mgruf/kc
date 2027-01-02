/* KC – händelserutan i kalendern (jan 2027), med Apple Kalender och Fantastical som förlagor.
   Allt går att ändra direkt i rutan: titel, plats, tid, kalender, påminnelse och anteckning. Det sparas när man lämnar fältet, med Ångra.
   En ny händelse fylls i samma ruta, bredvid ett utkast i rutnätet.
   Deltagare, påminnelser och bilagor hämtas när rutan öppnas (kalMer i Kalender.gs, annars eventMore) och sparas så länge sidan är öppen. */
import { S, emit, api, $, $$, esc, toast, ymd, parseYmd, addDays, todayStr, hhmm, DAYS, MONTHS, shortDate, cleanTitle, isDateTag, tagColor, evColor,
  gcalLink, claudeUrl, initials, refresh, calColorOf, calPrefs, calPrefKey } from '../core.js';
import { icon } from '../icons.js';
import { openEvent, afterCreate, recentPlaces } from '../ui.js';
import { parseQuick } from '../quickparse.js';
import { angra } from '../mob/bas.js';
import { infoOf, satSvar, gsFinns, gsSaknas, arOkand } from '../kaltid.js';
import { timedOn, utkast } from './kalender.js';
import { shortUrl } from '../meet.js';

const CONF_RE = /https?:\/\/(?:[\w-]+\.)?(?:meet\.google\.com|zoom\.us|teams\.microsoft\.com|teams\.live\.com|whereby\.com|[\w-]+\.webex\.com)\/[^\s<>"')]+/i;
const confUrl = e => e.meet || ((e.location || '') + ' ' + (e.description || '')).match(CONF_RE)?.[0] || null;
const confNamn = u => /meet\.google/.test(u) ? 'Google Meet' : /zoom\.us/.test(u) ? 'Zoom' : /teams\./.test(u) ? 'Teams' : /whereby/.test(u) ? 'Whereby' : /webex/.test(u) ? 'Webex' : 'mötet';
const mappable = s => { const x = String(s || '').trim().toLowerCase(); return x.length > 2 && !x.startsWith('http') && !x.startsWith('www.') && !CONF_RE.test(x); };
const enc = s => encodeURIComponent(String(s).trim());
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const ext = (href, t, x = '') => `<a href="${esc(href)}" target="_blank" rel="noopener" ${x}>${t}</a>`;
const lankar = s => String(s).split(/(https?:\/\/[^\s<>"]+)/g).map((d, i) => { if (!(i % 2)) return esc(d); const u = d.replace(/[.,;:!?)\]]+$/, ''), k = shortUrl(u); return ext(u, esc(k.length > 42 ? k.slice(0, 40) + '…' : k), `title="${esc(u)}"`) + esc(d.slice(u.length)); }).join('');

/** Beskrivningen från Google kan vara HTML. Bara text, radbrytningar och webb- och mejllänkar släpps igenom; Meets egen standardtext tas bort. */
export function beskrivning(s) {
  s = String(s || '').replace(/-::~:~::[\s\S]*?::~:~::-/g, '');
  let ut;
  if (!/<\/?[a-z][^>]*>/i.test(s)) ut = lankar(s);
  else {
    const g = n => [...n.childNodes].map(x => {
      if (x.nodeType === 3) return lankar(x.data);
      if (x.nodeType !== 1 || /^(script|style|head|title|template)$/i.test(x.tagName)) return '';
      const t = x.tagName.toLowerCase(), inre = g(x);
      if (t === 'br') return '\n';
      if (t === 'a') { const h = x.getAttribute('href') || ''; return /^(https?:|mailto:)/i.test(h) && x.textContent.trim() ? ext(h, esc(/^https?:\/\//.test(x.textContent.trim()) ? shortUrl(x.textContent.trim()).slice(0, 42) : x.textContent), `title="${esc(h)}"`) : inre; }
      if (t === 'li') return '• ' + inre + '\n';
      return /^(p|div|ul|ol|h[1-6]|tr)$/.test(t) ? inre + '\n' : inre;
    }).join('');
    ut = g(new DOMParser().parseFromString(s, 'text/html').body);
  }
  return ut.replace(/[ \t\u00a0]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

const langd = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)}${m % 60 === 30 ? '½' : ''} tim${m % 60 && m % 60 !== 30 ? ` ${m % 60} min` : ''}`;
/** Hur nära händelsen är: bara samma dag, annars säger datumet det. */
function nara(e) {
  const n = Date.now(), a = +new Date(e.start), b = +new Date(e.end);
  if (b < n) return 'slut'; if (a <= n) return `pågår, ${langd(Math.max(1, Math.round((b - n) / 6e4)))} kvar`;
  return ymd(new Date(a)) === todayStr() ? 'om ' + langd(Math.max(1, Math.round((a - n) / 6e4))) : '';
}
const dagTxt = d => `${cap(DAYS[d.getDay()])} ${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`;
function nar(e) {
  if (e.allDay) { const a = parseYmd(e.start), b = addDays(parseYmd(e.end), -1), n = Math.round((b - a) / 864e5) + 1; return n > 1 ? { dag: `${dagTxt(a)} – ${shortDate(ymd(b))}`, tid: 'Hela dagen', rel: `${n} dagar` } : { dag: dagTxt(a), tid: 'Hela dagen', rel: '' }; }
  const a = new Date(e.start), b = new Date(e.end), samma = ymd(a) === ymd(new Date(+b - 1)), nr = nara(e);
  return { dag: dagTxt(a), tid: `${hhmm(e.start)}–${samma ? '' : shortDate(ymd(b)) + ' '}${hhmm(e.end)}`, rel: langd(Math.round((b - a) / 6e4)) + (nr ? ', ' + nr : '') };
}

const SVAR = { accepted: 'Kommer', tentative: 'Kanske', declined: 'Kommer inte', needsAction: 'Inte svarat' };
const MER = new Map(), nyckel = e => `${e._src || ''}|${e.calId}|${e.id}|${e.start}`;
const namn = a => a.name || cap(a.email.split('@')[0].replace(/[._]+/g, ' '));
function folk(m) {
  const l = (m.attendees || []).filter(a => !a.self).sort((a, b) => (b.organizer - a.organizer) || (a.response === 'declined') - (b.response === 'declined'));
  if (!l.length) return '';
  const ja = (m.attendees || []).filter(a => a.response === 'accepted').length, alla = (m.attendees || []).length, en = a => `<li class="r-${esc(a.response)}" title="${esc(a.email)}"><span class="hd-av" style="--ac:${tagColor('p:' + a.email)}">${esc(initials(namn(a)))}</span><b>${esc(namn(a))}</b><small class="${a.organizer ? 'org' : ''}">${a.organizer ? 'Bjuder in' : SVAR[a.response] || ''}</small></li>`;
  return `<div class="hd-r hd-folk">${icon('people', 16)}<div><p>${alla} inbjudna, ${ja} kommer</p><ul>${l.slice(0, 5).map(en).join('')}</ul>${l.length > 5 ? `<details><summary>Visa ${l.length - 5} till</summary><ul>${l.slice(5).map(en).join('')}</ul></details>` : ''}</div></div>`;
}
const svarRad = m => m.myStatus && !m.organizer?.self ? `<div class="hd-svar" role="group" aria-label="Ditt svar">${[['accepted', 'Ja'], ['tentative', 'Kanske'], ['declined', 'Nej']].map(([k, t]) => `<button type="button" class="${m.myStatus === k ? 'on' : ''}" aria-pressed="${m.myStatus === k}" data-hdsvar="${k}">${t}</button>`).join('')}</div>` : '';
const anslut = u => u ? `<div class="hd-join">${ext(u, icon('link', 15) + 'Anslut till ' + confNamn(u), 'class="hd-j"')}<button type="button" data-hdkopia="${esc(u)}" >Kopiera länk</button></div>` : '';

const tagOf = e => (e.tags || []).find(t => !isDateTag(t) && t !== '#PRIVAT');
const tmpId = e => String(e.id).startsWith('tmp');
const alla = () => [...(S.data?.events || []), ...S.extraEvents];
/** Händelsen som den är nu. Listan byts ut vid varje uppdatering, och ihopslagna block har en skrivbar förlaga. */
const levande = e => { const k = e._copies ? e._copies.find(x => x.writable && !x.recurring) || e._copies.find(x => x.writable) || e._copies[0] : e; return alla().find(x => x.id === k.id && x.start === k.start && x.calId === k.calId) || k; };
const skrivbar = e => e.writable && !tmpId(e);
const TAGG = /#[0-9A-Za-zÅÄÖåäö_-]+/g;
const arHtml = s => /<\/?[a-z][^>]*>/i.test(s || '');
const kalendrar = src => { const o = calPrefs().order || [], ix = c => { const i = o.indexOf(calPrefKey(c)); return i < 0 ? 999 : i; }; return (S.data?.writableCalendars || []).filter(c => !src || c._src === src).slice().sort((a, b) => ix(a) - ix(b)); };
const faltTid = (d, n, l) => `<input type="time" step="300" data-t="${n}" value="${d}" aria-label="${l}">`;
const tidFalt = t => `<div class="hd-tf"><input type="date" data-t="date" value="${t.date}" aria-label="Dag">${t.allDay ? `<i>till</i><input type="date" data-t="endDate" value="${t.endDate || t.date}" aria-label="Sista dag">` : `${faltTid(t.time, 'time', 'Start')}<i>–</i>${faltTid(t.endTime, 'endTime', 'Slut')}`}<label><input type="checkbox" data-t="allDay" ${t.allDay ? 'checked' : ''}>Hela dagen</label></div>`;
const tidAv = e => e.allDay ? { allDay: true, date: e.start, endDate: ymd(addDays(parseYmd(e.end), -1)), time: '09:00', endTime: '10:00' } : { allDay: false, date: ymd(new Date(e.start)), endDate: ymd(new Date(e.end)), time: hhmm(e.start), endTime: hhmm(e.end) };

/** Det Google kallar smart information: krockar, vad som ligger tätt intill och nästa gång för serier. */
function smart(e) {
  const ut = []; if (!e.allDay && +new Date(e.end) > Date.now()) {
    const a = +new Date(e.start), b = +new Date(e.end), sj = x => (x.id === e.id && x.start === e.start) || (e._copies || []).includes(x), l = timedOn(ymd(new Date(a))).filter(x => !sj(x) && x.writable && infoOf(x)?.r !== 'declined' && !infoOf(x)?.f);
    const kr = l.filter(x => +new Date(x.start) < b && +new Date(x.end) > a); kr.slice(0, 2).forEach(x => ut.push(['kr', `Krockar med ${cleanTitle(x.title)}, ${hhmm(x.start)}–${hhmm(x.end)}`]));
    if (!kr.length) {
      const fo = l.filter(x => +new Date(x.end) <= a).sort((x, y) => new Date(y.end) - new Date(x.end))[0], ef = l.filter(x => +new Date(x.start) >= b).sort((x, y) => new Date(x.start) - new Date(y.start))[0], m = (x, y) => Math.round((y - x) / 6e4);
      if (fo && m(+new Date(fo.end), a) < 30) ut.push(['', `${m(+new Date(fo.end), a) ? langd(m(+new Date(fo.end), a)) + ' efter' : 'Direkt efter'} ${cleanTitle(fo.title)}`]);
      if (ef && m(b, +new Date(ef.start)) < 30) ut.push(['', `${m(b, +new Date(ef.start)) ? langd(m(b, +new Date(ef.start))) + ' före' : 'Direkt före'} ${cleanTitle(ef.title)}`]);
    }
  }
  if (e.recurring) { const n = alla().filter(x => x.id === e.id && x.start > e.start && x.calId === e.calId).sort((x, y) => x.start.localeCompare(y.start))[0]; ut.push(['rep', n ? `Återkommande, nästa gång ${shortDate(n.allDay ? n.start : ymd(new Date(n.start)))}` : 'Återkommande']); }
  if (!e.writable) ut.push(['las', 'Går bara att läsa']);
  return ut.map(([k, t]) => `<p class="${k}">${icon(k === 'kr' ? 'flag' : k === 'rep' ? 'repeat' : k === 'las' ? 'eye' : 'clock', 14)}${esc(t)}</p>`).join('');
}
const narHtml = e => { const w = nar(e); return `<b>${esc(w.tid)}</b><span>${esc(w.dag)}</span>${w.rel ? `<small>${esc(w.rel)}</small>` : ''}`; };
const platsLank = l => mappable(l) ? `<nav>${ext('https://maps.apple.com/?q=' + enc(l), 'Apple Kartor')}${ext('https://www.google.com/maps/search/?api=1&query=' + enc(l), 'Google Maps')}${ext('https://www.google.com/maps/dir/?api=1&destination=' + enc(l), 'Vägbeskrivning')}</nav>` : '';
const pjHtml = e => { const t = tagOf(e); return t ? `<a class="hd-pj" style="--pc:${tagColor(t)}" href="#/projekt/${encodeURIComponent(t)}">${esc(t.slice(1))}</a>` : ''; };

function html(e) {
  const can = skrivbar(e), w = nar(e), besk = beskrivning(e.description), kalN = e._cals ? e._cals.join(', ') : e.cal, baraLank = CONF_RE.test(e.location || '') && !mappable(e.location);
  const fraga = `Kalenderhändelse: ${e.title}, ${w.dag} ${w.tid}${e.location ? ', ' + e.location : ''}${e.description ? '\n' + e.description : ''}`;
  return `<header><span class="hd-kalw" data-hdkal><span class="hd-kal"><i></i>${esc(kalN)}</span></span><span data-hdpj>${pjHtml(e)}</span><button type="button" class="hd-x" data-kdclose aria-label="Stäng">${icon('x', 15)}</button></header>
    ${can ? `<textarea class="hd-t" rows="1" data-f="title" aria-label="Titel">${esc(cleanTitle(e.title))}</textarea>` : `<h3>${esc(cleanTitle(e.title))}</h3>`}
    ${can ? `<button type="button" class="hd-nar" data-hdtid aria-expanded="false" title="Ändra tiden">${narHtml(e)}</button><div data-hdtf hidden>${tidFalt(tidAv(e))}</div>` : `<div class="hd-nar">${narHtml(e)}</div>`}
    <div class="hd-smart" data-hdsmart>${smart(e)}</div>
    <div data-hdjoin>${anslut(confUrl(e))}</div><div data-hdsv></div>
    <div class="hd-rader">${can || (e.location && !baraLank) ? `<div class="hd-r">${icon('pin', 16)}<div>${can ? `<div class="hd-pw"><input data-f="location" value="${esc(e.location || '')}" placeholder="Lägg till plats" autocomplete="off" aria-label="Plats"><div class="hd-fl" data-hdfl hidden></div></div>` : `<p>${lankar(e.location)}</p>`}<div data-hdkarta>${platsLank(e.location)}</div></div></div>` : ''}
      <div data-hdfolk></div><div data-hdpam></div>
      ${can && !arHtml(e.description) ? `<div class="hd-r">${icon('note', 16)}<div>${/https?:/.test(e.description || '') ? `<div class="hd-besk" data-hdbesk title="Klicka för att ändra">${besk}</div>` : ''}<textarea data-f="description" rows="1" placeholder="Lägg till anteckning" aria-label="Anteckning" ${/https?:/.test(e.description || '') ? 'hidden' : ''}>${esc(e.description || '')}</textarea></div></div>` : besk ? `<div class="hd-r">${icon('note', 16)}<div class="hd-besk">${besk}</div></div>` : ''}
      <div data-hdbil></div></div>
    <div data-hdom></div>
    <footer>${can ? `<button type="button" class="hd-ik" data-hdbort title="Ta bort" aria-label="Ta bort">${icon('trash', 16)}</button>` : ''}<button type="button" class="hd-red" data-kdedit>${can ? 'Alla val' : 'Visa allt'}</button><span></span><a class="hd-ik" href="#/mote/${encodeURIComponent(e.id)}/${encodeURIComponent(e.start)}" title="Mötessida" aria-label="Mötessida">${icon('doc', 16)}</a>${ext(claudeUrl(fraga), icon('spark', 16), 'class="hd-ik" title="Fråga Claude" aria-label="Fråga Claude"')}${e.calId ? ext(gcalLink(e), icon('out', 16), 'class="hd-ik" title="Öppna i Google Kalender" aria-label="Öppna i Google Kalender"') : ''}</footer>`;
}

const smal = () => innerWidth < 900 || document.documentElement.classList.contains('mob');
function placera(box) {
  if (smal()) { box.classList.add('sheet'); box.style.left = box.style.top = ''; return; }
  const a = box._ank?.isConnected ? box._ank : box._ev && $(`.kal .ks-h [data-ev="${CSS.escape(box._ev.id)}"][data-evs="${CSS.escape(box._ev.start)}"], .kal:not(.medsida) [data-ev="${CSS.escape(box._ev.id)}"][data-evs="${CSS.escape(box._ev.start)}"]`);
  $$('.kal .vald').forEach(x => x.classList.remove('vald'));
  if (!a) { const r = box.getBoundingClientRect(); if (box.style.left) box.style.top = Math.max(12, Math.min(r.top, innerHeight - box.offsetHeight - 12)) + 'px'; else Object.assign(box.style, { left: (innerWidth - box.offsetWidth) / 2 + 'px', top: '90px' }); return; }
  box._ank = a; if (!a.matches('.kmc, .kac')) a.classList.add('vald');
  const r = a.getBoundingClientRect(), W = box.offsetWidth; let left = r.right + 10;
  if (left + W > innerWidth - 12) left = r.left - W - 10; if (left < 12) left = Math.max(12, innerWidth - W - 24);
  Object.assign(box.style, { left: left + 'px', top: Math.max(12, Math.min(r.top - 8, innerHeight - box.offsetHeight - 12)) + 'px' });
}
const vax = t => { t.style.height = 'auto'; if (t.scrollHeight) t.style.height = t.scrollHeight + 'px'; };
function rita(box) { const e = box._ev; box.style.setProperty('--tc', evColor(e)); box.innerHTML = html(e); if (box._mer) fyll(box); $$('textarea', box).forEach(vax); placera(box); }

const PAM = [['std', 'Kalenderns vanliga'], ['none', 'Ingen'], ['0', 'När det börjar'], ['5', '5 min före'], ['10', '10 min före'], ['15', '15 min före'], ['30', '30 min före'], ['60', '1 tim före'], ['120', '2 tim före'], ['1440', '1 dag före']];
const pamTxt = m => m === 0 ? 'när det börjar' : m < 60 ? m + ' min före' : m < 1440 ? langd(m) + ' före' : m / 1440 + (m === 1440 ? ' dag före' : ' dagar före');
function pamHtml(m) {
  if (!m.pamin) return ''; const v = m.pamin.std ? 'std' : m.pamin.min.length ? m.pamin.min.join(',') : 'none', std = m.pamin.std && m.pamin.min.length ? ` (${m.pamin.min.map(pamTxt).join(', ')})` : '';
  const l = PAM.map(([k, t]) => [k, k === 'std' ? t + std : t]); if (!l.some(x => x[0] === v)) l.push([v, cap(m.pamin.min.map(pamTxt).join(', '))]);
  return `<div class="hd-r">${icon('clock', 16)}<div><select data-hdpamin aria-label="Påminnelse">${l.map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>Påminn: ${esc(t.charAt(0).toLowerCase() + t.slice(1))}</option>`).join('')}</select></div></div>`;
}
function fyll(box) {
  const m = box._mer, e = box._ev, $i = s => box.querySelector(s), can = skrivbar(e);
  if (!confUrl(e) && m.meet) $i('[data-hdjoin]').innerHTML = anslut(m.meet);
  $i('[data-hdsv]').innerHTML = svarRad(m);
  if (!$i('[data-hdfolk]').contains(document.activeElement)) $i('[data-hdfolk]').innerHTML = folk(m) + (can && m.canInvite ? `<div class="hd-r hd-bj"><i></i><div><input data-hdbjud type="text" inputmode="email" placeholder="${(m.attendees || []).length ? 'Bjud in fler' : 'Bjud in'}, e-post" autocomplete="off" aria-label="Bjud in"></div></div>` : '');
  $i('[data-hdpam]').innerHTML = can ? pamHtml(m) : '';
  $i('[data-hdbil]').innerHTML = (m.bilagor || []).length ? `<div class="hd-r">${icon('doc', 16)}<div class="hd-bil">${m.bilagor.map(b => ext(b.url, esc(b.namn))).join('')}</div></div>` : '';
  const kal = kalendrar(e._src), byt = can && m.pamin && !e.recurring && !e._copies && kal.length > 1 && (!m.organizer || m.organizer.self);
  if (byt && !$i('.hd-kalw select')) $i('[data-hdkal]').insertAdjacentHTML('beforeend', `<select data-hdflytta aria-label="Byt kalender">${kal.map(c => `<option value="${esc(c.id)}" ${c.id === e.calId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>${icon('down', 12)}`);
}
async function hamta(box, pa) {
  const e = box._ev, k = nyckel(e); if (!e.calId || tmpId(e)) return;
  if (!pa && MER.has(k)) { box._mer = MER.get(k); fyll(box); return placera(box); }
  const r = box.querySelector('[data-hdfolk]'); if (!pa) r.innerHTML = `<div class="hd-r hd-vant">${icon('people', 16)}<div><p>Hämtar deltagare</p></div></div>`;
  const q = { calendarId: e.calId, id: e.id, start: e.start }; let m;
  try {
    if (gsFinns() && e._src !== 'apple') m = await api('kalMer', q, false, e._src).catch(err => { if (!arOkand(err)) throw err; gsSaknas(); });
    m ||= await api('eventMore', q, false, e._src);
  } catch (err) { if (box.isConnected && !pa) { box.querySelector('[data-hdfolk]').innerHTML = /okänd action/.test(err.message) ? '' : `<div class="hd-r hd-vant">${icon('people', 16)}<div><p>Deltagarna gick inte att hämta</p></div></div>`; placera(box); } return; }
  MER.set(k, m?.found ? m : {}); if (!box.isConnected) return; box._mer = MER.get(k); fyll(box); placera(box);
}

const ny = (cls, label) => { const b = document.createElement('div'); b.className = 'kdetail hd ' + cls; b.setAttribute('role', 'dialog'); b.setAttribute('aria-label', label); if (smal()) { const s = document.createElement('div'); s.className = 'kdetail-bak'; document.body.appendChild(s); s.addEventListener('click', () => closeDetail()); } document.body.appendChild(b); return b; };
export const detaljOppen = () => !!$('.kdetail.hd') || Date.now() - STANGD < 60;
let STANGD = 0;
export function openDetail(e, anchor) {
  closeDetail(); const box = ny('', cleanTitle(e.title)); box._ev = e; box._ank = anchor; rita(box); hamta(box);
}
export function closeDetail() {
  const box = $('.kdetail.hd');
  if (box && !box._stangs) { box._stangs = true; if (box.contains(document.activeElement)) document.activeElement.blur(); if (box._vant) spara(box, box._vant, 'one'); STANGD = Date.now(); if (box._ny) utkast(null); }
  $$('.kdetail, .kdetail-bak').forEach(x => x.remove()); $$('.kal .vald').forEach(x => x.classList.remove('vald'));
}

// ---------- ändra direkt i rutan ----------
const lokalt = p => { const u = {}; ['title', 'location', 'description'].forEach(k => { if (p[k] != null) u[k] = p[k]; });
  if (p.date) { if (p.allDay) { u.allDay = true; u.start = p.date; u.end = ymd(addDays(parseYmd(p.endDate > p.date ? p.endDate : p.date), 1)); } else { const a = new Date(`${p.date}T${p.time}`); let b = new Date(`${p.endDate >= p.date ? p.endDate : p.date}T${p.endTime}`); if (b <= a) b = addDays(b, 1); u.allDay = false; u.start = a.toISOString(); u.end = b.toISOString(); } } return u; };
const skicka = p => { const q = {}; ['title', 'location', 'description'].forEach(k => { if (p[k] != null) q[k] = p[k]; }); if (p.date) { q.date = p.date; if (p.allDay) q.endDate = p.endDate > p.date ? p.endDate : ''; else { const u = lokalt(p); q.time = p.time; q.endTime = p.endTime; const sl = ymd(new Date(u.end)); if (sl > p.date) q.endDate = sl; } } return q; };
function efter(box) {
  if (!box.isConnected) return; const e = box._ev;
  if (!box.contains(document.activeElement) || !document.activeElement.matches('input, textarea, select')) return rita(box);
  const q = s => box.querySelector(s); q('.hd-nar').innerHTML = narHtml(e); q('[data-hdsmart]').innerHTML = smart(e); q('[data-hdpj]').innerHTML = pjHtml(e); const k = q('[data-hdkarta]'); if (k) k.innerHTML = platsLank(e.location); placera(box);
}
async function spara(box, patch, scope) {
  const e = box._ev, r = levande(e); box._vant = null;
  if (r.recurring && !scope) {
    box._vant = patch; box.querySelector('[data-hdom]').innerHTML = `<div class="hd-fraga"><p>Ändra serien?</p><div><button type="button" data-hdserie="one">Bara den här gången</button>${patch.date ? '' : '<button type="button" data-hdserie="all">Hela serien</button>'}</div></div>`; return placera(box);
  }
  const falt = ['title', 'location', 'description', 'allDay', 'start', 'end'], fore = Object.fromEntries(falt.map(k => [k, r[k]])), lok = lokalt(patch), m = box._mer, kNy = { ...r, ...lok };
  const satt = v => { Object.assign(r, v); Object.assign(e, v); };
  satt(lok); if (m) MER.set(nyckel(kNy), m); emit('render'); efter(box);
  const ut = async q => {
    if (!r.recurring) return api('updateEvent', { calendarId: r.calId, id: r.id, ...q }, true, r._src);
    const x = m?.eventId ? m : await api('eventMore', { calendarId: r.calId, id: r.id, start: fore.start }, false, r._src); if (!x?.eventId) throw new Error('hittar inte händelsen');
    return api('updateScoped', { calendarId: r.calId, eventId: x.eventId, recurringEventId: x.recurringEventId, scope: scope || 'one', ...q }, true, r._src);
  };
  try {
    await ut(skicka(patch));
    if (scope === 'all') toast('Sparat för hela serien');
    else angra(r.recurring ? 'Sparat för den här gången' : 'Sparat', async () => {
      const tillbaka = {}; Object.keys(patch).forEach(k => { if (['title', 'location', 'description'].includes(k)) tillbaka[k] = fore[k] || ''; }); if (patch.date) Object.assign(tillbaka, tidAv({ ...fore }));
      const nu = levande(r); Object.assign(nu, fore); satt(fore); emit('render'); efter(box);
      try { await ut(skicka(tillbaka)); refresh?.(); } catch (err) { toast('Gick inte att ångra: ' + err.message); refresh?.(); }
    });
    refresh?.();
  } catch (err) { satt(fore); emit('render'); efter(box); toast('Kunde inte spara: ' + err.message); }
}
async function taBort(box, scope) {
  const e = levande(box._ev), m = box._mer, a = S.data.events, b = S.extraEvents; box._vant = null; closeDetail();
  S.data.events = a.filter(x => x !== e); S.extraEvents = b.filter(x => x !== e); emit('render');
  try {
    if (e.recurring) { const x = m?.eventId ? m : await api('eventMore', { calendarId: e.calId, id: e.id, start: e.start }, false, e._src); if (!x?.eventId) throw new Error('hittar inte händelsen'); await api('deleteScoped', { calendarId: e.calId, eventId: x.eventId, recurringEventId: x.recurringEventId, scope }, true, e._src); toast(scope === 'all' ? 'Hela serien borttagen' : 'Borttagen, bara den här gången'); }
    else { await api('deleteEvent', { calendarId: e.calId, id: e.id }, true, e._src); toast('Borttagen'); }
    refresh?.();
  } catch (err) { S.data.events = a; S.extraEvents = b; emit('render'); toast('Kunde inte ta bort: ' + err.message); }
}
async function andra(box, q, klart) {
  const e = levande(box._ev), m = box._mer;
  try { await api('kalAndra', { calendarId: e.calId, eventId: m.eventId, ...q }, true, e._src); toast(klart); MER.delete(nyckel(e)); if (q.flytta) closeDetail(); else hamta(box, true); refresh?.(); }
  catch (err) { toast('Kunde inte spara: ' + err.message); if (box.isConnected) rita(box); }
}
async function svara(box, status, all) {
  const e = box._ev, m = box._mer, fore = m.myStatus; m.myStatus = status; fyll(box); placera(box); satSvar(e, status);
  try { await api('rsvp', { calendarId: e.calId, eventId: m.eventId, recurringEventId: m.recurringEventId, status, all: !!all }, true, e._src); toast(`Svarat ${({ accepted: 'ja', tentative: 'kanske', declined: 'nej' })[status]}`); hamta(box, true); refresh?.(); }
  catch (err) { m.myStatus = fore; satSvar(e, fore); if (box.isConnected) { fyll(box); placera(box); } toast('Svaret gick inte iväg: ' + err.message); }
}
async function bjudIn(box, notify) {
  const e = levande(box._ev), m = box._mer, emails = box._bjud; box._bjud = null; box.querySelector('[data-hdom]').innerHTML = '';
  try { const r = await api('invite', { calendarId: e.calId, eventId: m.eventId, emails, notify }, true, e._src); toast(r.added ? notify ? 'Inbjudan skickad' : 'Tillagd utan att skicka' : 'Fanns redan'); hamta(box, true); }
  catch (err) { toast('Gick inte att bjuda in: ' + err.message); }
}

// ---------- ny händelse ----------
/** p = { date, time, endTime, allDay, cal, anchor }. Titeln tolkas som överallt i KC: "lunch med Kim tis 12 på Riche". */
export function openNy(p) {
  closeDetail(); const kal = kalendrar(), box = ny('hd-ny', 'Ny händelse');
  const c = p.cal || kal.find(x => x.mode === S.mode) || kal[0]; if (!c) { closeDetail(); return toast('Ingen kalender att skriva till'); }
  box._ny = { title: '', rent: '', date: p.date, endDate: p.date, time: p.time || '09:00', endTime: p.endTime || '10:00', allDay: !!p.allDay, calId: c.id, location: '', description: '', meet: false }; box._ank = p.anchor;
  box.innerHTML = `<header><span class="hd-kalw"><span class="hd-kal"><i></i><span data-nykal></span></span><select data-nyc aria-label="Kalender">${kal.map(x => `<option value="${esc(x.id)}" ${x.id === c.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>${icon('down', 12)}</span><button type="button" class="hd-x" data-kdclose aria-label="Stäng">${icon('x', 15)}</button></header>
    <textarea class="hd-t" rows="1" data-ny="title" placeholder="Ny händelse" aria-label="Titel"></textarea><p class="hd-tolk" data-nytolk>Skriv till exempel lunch med Kim tis 12 på Riche</p>
    <div data-nytid></div>
    <div class="hd-rader"><div class="hd-r">${icon('pin', 16)}<div class="hd-pw"><input data-ny="location" placeholder="Lägg till plats" autocomplete="off" aria-label="Plats"><div class="hd-fl" data-hdfl hidden></div></div></div>
      <div class="hd-r" data-nymeetr>${icon('link', 16)}<div><label class="hd-kr"><input type="checkbox" data-nymeet>Google Meet-länk</label></div></div>
      <div class="hd-r">${icon('note', 16)}<div><textarea data-ny="description" rows="1" placeholder="Lägg till anteckning" aria-label="Anteckning"></textarea></div></div></div>
    <footer><button type="button" class="hd-red" data-nymer>Alla val</button><span></span><button type="button" class="hd-spara" data-nyspara>Lägg till</button></footer>`;
  nyRita(box); box.querySelector('[data-ny=title]').focus({ preventScroll: true });
}
function nyRita(box, tid = true) {
  const n = box._ny, c = kalendrar().find(x => x.id === n.calId), f = calColorOf(c); box.style.setProperty('--tc', f);
  box.querySelector('[data-nykal]').textContent = c?.name || ''; box.querySelector('[data-nymeetr]').hidden = c?._src === 'apple';
  if (tid) box.querySelector('[data-nytid]').innerHTML = tidFalt(n);
  const u = utkast({ ...n, title: n.rent, farg: f }); if (u) box._ank = u; placera(box); u?.classList.remove('vald');
}
function nyTolka(box) {
  const n = box._ny; let p = null; try { p = n.title.trim() ? parseQuick(n.title, { kind: 'event' }) : null; } catch { }
  const tr = p && (p.hasExplicitDate || p.time || p.location || p.calendarHint) ? p : null, bit = []; n.rent = (tr ? tr.title : n.title).trim(); n.recur = tr?.recur || '';
  if (tr) {
    if (tr.hasExplicitDate) { n.date = tr.date; n.endDate = tr.endDate || tr.date; bit.push(shortDate(tr.date)); if (tr.allDay && !tr.time) n.allDay = true; }
    if (tr.time) { n.allDay = false; n.time = tr.time; n.endTime = tr.endTime || hhmm(new Date(+new Date(`${n.date}T${tr.time}`) + 36e5)); bit.push(`${n.time}–${n.endTime}`); }
    if (tr.location) { n.location = tr.location; box.querySelector('[data-ny=location]').value = tr.location; bit.push(tr.location); }
    if (tr.calendarHint) { const h = tr.calendarHint.toLowerCase(), c = kalendrar().find(x => x.name.toLowerCase().startsWith(h)) || kalendrar().find(x => x.name.toLowerCase().includes(h)); if (c) { n.calId = c.id; box.querySelector('[data-nyc]').value = c.id; } }
    if (tr.recur) bit.push('upprepas ' + tr.recur + ' (ställs in i Google Kalender)');
  }
  box.querySelector('[data-nytolk]').textContent = bit.length ? `${n.rent}: ${bit.join(', ')}` : n.title ? '' : 'Skriv till exempel lunch med Kim tis 12 på Riche'; nyRita(box, !!tr);
}
async function nySpara(box) {
  const n = box._ny, c = kalendrar().find(x => x.id === n.calId); if (!n.rent) return box.querySelector('[data-ny=title]').focus();
  const p = { ...skicka({ ...n, title: n.rent, location: n.location.trim(), description: [n.recur ? `Upprepas ${n.recur} – ställ in upprepningen i Google Kalender.` : '', n.description.trim()].filter(Boolean).join('\n\n') }), calendarId: n.calId }; if (n.meet && c._src !== 'apple') p.meet = true;
  const t = { id: 'tmp' + Date.now(), calId: c.id, cal: c.name, _src: c._src, mode: c.mode, writable: true, pending: true, tags: (n.rent.match(/#[\wåäöÅÄÖ-]+/g) || []).map(x => x.toUpperCase()), ...lokalt({ ...n, title: p.title, location: p.location, description: p.description }) };
  box._ev = null; closeDetail(); S.data.events.push(t); emit('render');
  try { const r = await api('addEvent', p, true, c._src || 'jobb'); toast(`${p.title}, ${shortDate(p.date)}${p.time ? ' ' + p.time : ''}`); if (p.meet) await afterCreate(p, r, t); refresh?.(); }
  catch (err) { S.data.events = S.data.events.filter(x => x !== t); emit('render'); toast('Kunde inte spara: ' + err.message); openNy({ date: n.date, time: n.time, endTime: n.endTime, allDay: n.allDay, cal: c }); const b = $('.kdetail.hd-ny'); Object.assign(b._ny, n); ['title', 'location', 'description'].forEach(k => { b.querySelector(`[data-ny=${k}]`).value = n[k]; }); nyRita(b); }
}

// ---------- platsförslag ----------
let PT = 0, PN = 0;
async function platser(inp) {
  const fl = inp.parentElement.querySelector('[data-hdfl]'), q = inp.value.trim(), n = ++PN, lq = q.toLowerCase(), visa = l => { fl.hidden = !l.length; fl.innerHTML = l.map(x => `<button type="button" data-hdplats="${esc(x)}">${esc(x)}</button>`).join(''); };
  const sen = recentPlaces().filter(x => !q || (x.toLowerCase().includes(lq) && x !== q)).slice(0, 4); visa(sen); if (q.length < 3 || /^https?:/i.test(q)) return;
  const r = await api('places', { q }, false, 'jobb').catch(() => null); if (n !== PN || document.activeElement !== inp) return;
  visa([...new Set([...sen, ...(r?.places || []).map(x => (x.name ? x.name + ', ' : '') + x.address)])].slice(0, 6));
}
// ---------- händelser i rutan ----------
const iBox = ev => ev.target.closest?.('.kdetail.hd');
document.addEventListener('input', ev => {
  const box = iBox(ev); if (!box) return; const t = ev.target; if (t.tagName === 'TEXTAREA') vax(t);
  if (t.matches('[data-f=location], [data-ny=location]')) { clearTimeout(PT); PT = setTimeout(() => platser(t), 220); }
  if (t.dataset.ny) { box._ny[t.dataset.ny] = t.value; if (t.dataset.ny === 'title') nyTolka(box); }
});
document.addEventListener('focusin', ev => { if (iBox(ev) && ev.target.matches('[data-f=location], [data-ny=location]') && !ev.target.value) platser(ev.target); });
document.addEventListener('focusout', ev => { const box = iBox(ev); if (box) { const f = ev.target.parentElement?.querySelector('[data-hdfl]'); if (f) setTimeout(() => { f.hidden = true; }, 150); } });
document.addEventListener('mousedown', ev => { if (ev.target.closest?.('[data-hdfl]')) ev.preventDefault(); });
document.addEventListener('change', ev => {
  const box = iBox(ev); if (!box) return; const t = ev.target, e = box._ev;
  if (t.dataset.t) {
    const fore = box._ny || box._tid || tidAv(e), v = { ...fore, [t.dataset.t]: t.type === 'checkbox' ? t.checked : t.value }; if (v[t.dataset.t] === '') return;
    const m = x => { const [h, n] = x.split(':').map(Number); return h * 60 + n; }, ut = x => `${String(Math.floor(x / 60) % 24).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
    if (t.dataset.t === 'date') v.endDate = ymd(addDays(parseYmd(v.date), Math.round((parseYmd(fore.endDate || fore.date) - parseYmd(fore.date)) / 864e5)));
    if (t.dataset.t === 'time') v.endTime = ut((m(v.time) + ((m(fore.endTime) - m(fore.time) + 1440) % 1440 || 60)) % 1440);
    if (!v.allDay && (t.dataset.t === 'time' || t.dataset.t === 'endTime') && v.endDate <= v.date) v.endDate = v.date;
    if (t.dataset.t === 'allDay') v.endDate = v.allDay ? v.endDate : v.date;
    if (box._ny) { Object.assign(box._ny, v); return nyRita(box); }
    box._tid = null; return spara(box, v);
  }
  if (t.dataset.f) { const v = t.value.trim(), k = t.dataset.f; if (k === 'title' && !v) { t.value = cleanTitle(e.title); return vax(t); }
    // Projekttaggen syns som bricka, inte i fältet. Den följer med när titeln sparas.
    if (k === 'title') { if (v === cleanTitle(e.title)) return; const nya = v.match(TAGG) || [], kvar = nya.length ? [] : e.title.match(TAGG) || []; return spara(box, { ...(box._vant || {}), title: [v, ...kvar].join(' ') }); }
    if (v !== (e[k] || '')) spara(box, { ...(box._vant || {}), [k]: v }); return; }
  if (t.matches('[data-nyc]')) { box._ny.calId = t.value; return nyRita(box, false); }
  if (t.matches('[data-nymeet]')) { box._ny.meet = t.checked; return; }
  if (t.matches('[data-hdpamin]')) return andra(box, { reminders: t.value, recurringEventId: box._mer.recurringEventId, scope: e.recurring ? 'all' : 'one' }, e.recurring ? 'Påminnelsen gäller hela serien' : 'Påminnelsen är sparad');
  if (t.matches('[data-hdflytta]')) return andra(box, { flytta: t.value }, 'Flyttad till ' + t.selectedOptions[0].textContent);
  if (t.matches('[data-hdbjud]')) { const l = t.value.split(/[,;\s]+/).filter(x => /^\S+@\S+\.\S+$/.test(x)); if (!l.length) { if (t.value.trim()) toast('Skriv en e-postadress'); return; } t.value = ''; box._bjud = l; box.querySelector('[data-hdom]').innerHTML = `<div class="hd-fraga"><p>Bjuda in ${esc(l.join(', '))}?</p><div><button type="button" data-hdinb="1">Skicka inbjudan</button><button type="button" data-hdinb="0">Lägg till utan att skicka</button></div></div>`; placera(box); }
});
document.addEventListener('keydown', ev => {
  const box = iBox(ev); if (!box) return; const t = ev.target;
  if (ev.key === 'Enter' && !ev.shiftKey && t.matches('.hd-t, input:not([type=checkbox])')) { ev.preventDefault(); ev.stopPropagation(); if (box._ny) { if (t.dataset.t) t.blur(); return nySpara(box); } return t.blur(); }
  if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); ev.stopPropagation(); return box._ny ? nySpara(box) : closeDetail(); }
}, true);
document.addEventListener('click', async ev => {
  const box = iBox(ev); if (!box) return; const e = box._ev, q = s => ev.target.closest(s), om = box.querySelector('[data-hdom]'); let b;
  if (q('[data-kdclose]') || q('a[href^="#/"]')) return closeDetail();
  if ((b = q('[data-hdplats]'))) { const i = b.closest('.hd-pw').querySelector('input'); i.value = b.dataset.hdplats; if (box._ny) box._ny.location = i.value; b.parentElement.hidden = true; i.dispatchEvent(new Event('change', { bubbles: true })); return; }
  if (q('[data-nyspara]')) return nySpara(box);
  if (q('[data-nymer]')) { const n = box._ny; closeDetail(); openEvent(null, null, { title: n.title, date: n.date, time: n.time, endTime: n.endTime, allDay: n.allDay }); $('#eLoc').value = n.location; $('#eDesc').value = n.description; $('#eCal').value = n.calId; $('#eCal').dispatchEvent(new Event('change')); return; }
  if (q('[data-hdtid]')) { const f = box.querySelector('[data-hdtf]'); f.hidden = !f.hidden; q('[data-hdtid]').setAttribute('aria-expanded', String(!f.hidden)); return placera(box); }
  if (q('[data-hdbesk]') && !q('a')) { const t = box.querySelector('[data-f=description]'); q('[data-hdbesk]').hidden = true; t.hidden = false; vax(t); t.focus(); return; }
  if ((b = q('[data-hdserie]'))) { const p = box._vant; om.innerHTML = ''; return p && spara(box, p, b.dataset.hdserie); }
  if ((b = q('[data-hdinb]'))) return bjudIn(box, b.dataset.hdinb === '1');
  if (q('[data-hdbort]')) { om.innerHTML = `<div class="hd-fraga"><p>Ta bort händelsen?</p><div>${e.recurring ? '<button type="button" data-hdb="one">Bara den här gången</button><button type="button" data-hdb="all">Hela serien</button>' : '<button type="button" data-hdb="one">Ta bort</button>'}<button type="button" data-hdb="">Avbryt</button></div></div>`; return placera(box); }
  if ((b = q('[data-hdb]'))) { om.innerHTML = ''; return b.dataset.hdb ? taBort(box, b.dataset.hdb) : placera(box); }
  if (q('[data-kdedit]')) { const r = levande(e); closeDetail(); return openEvent(r.id, r.start); }
  if ((b = q('[data-hdkopia]'))) { try { await navigator.clipboard.writeText(b.dataset.hdkopia); b.textContent = 'Kopierad'; setTimeout(() => { b.textContent = 'Kopiera länk'; }, 1800); } catch { toast(b.dataset.hdkopia); } return; }
  if ((b = q('[data-hdsvar]'))) {
    if (!e.recurring) return svara(box, b.dataset.hdsvar);
    box.querySelector('[data-hdsv]').innerHTML = `<div class="hd-svar" role="group" aria-label="Vad svaret gäller"><button type="button" data-hdalla="0" data-v="${b.dataset.hdsvar}">Bara den här gången</button><button type="button" data-hdalla="1" data-v="${b.dataset.hdsvar}">Hela serien</button></div>`; return;
  }
  if ((b = q('[data-hdalla]'))) return svara(box, b.dataset.v, b.dataset.hdalla === '1');
});
document.addEventListener('toggle', ev => { const b = iBox(ev); if (b) placera(b); }, true);
