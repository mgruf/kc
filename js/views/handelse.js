/* KC – händelserutan i kalendern: det som öppnas när man klickar på en händelse (jan 2027).
   Överst vad och när, sedan Anslut, svar, plats, vilka som är med, beskrivning och kalender.
   Deltagarna hämtas först när rutan öppnas (eventMore) och sparas så länge sidan är öppen. */
import { api, $, $$, esc, toast, ymd, parseYmd, addDays, todayStr, hhmm, DAYS, MONTHS, shortDate, cleanTitle, isDateTag, tagColor, evColor,
  gcalLink, claudeUrl, initials, refresh } from '../core.js';
import { icon } from '../icons.js';
import { openEvent } from '../ui.js';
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

function html(e) {
  const can = e.writable && !String(e.id).startsWith('tmp'), t = tagOf(e), w = nar(e), besk = beskrivning(e.description), kalN = e._cals ? e._cals.join(', ') : e.cal;
  const fraga = `Kalenderhändelse: ${e.title}, ${w.dag} ${w.tid}${e.location ? ', ' + e.location : ''}${e.description ? '\n' + e.description : ''}`;
  return `<header><span class="hd-kal"><i></i>${esc(kalN)}</span>${t ? `<a class="hd-pj" style="--pc:${tagColor(t)}" href="#/projekt/${encodeURIComponent(t)}">${esc(t.slice(1))}</a>` : ''}<button type="button" class="hd-x" data-kdclose aria-label="Stäng">${icon('x', 15)}</button></header>
    <h3>${esc(cleanTitle(e.title))}</h3>
    <div class="hd-nar"><b>${esc(w.tid)}</b><span>${esc(w.dag)}</span>${w.rel ? `<small>${esc(w.rel)}</small>` : ''}</div>
    <div data-hdjoin>${anslut(confUrl(e))}</div><div data-hdsv></div>
    <div class="hd-rader">${e.location && !(CONF_RE.test(e.location) && !mappable(e.location)) ? `<div class="hd-r">${icon('pin', 16)}<div><p>${lankar(e.location)}</p>${mappable(e.location) ? `<nav>${ext('https://maps.apple.com/?q=' + enc(e.location), 'Apple Kartor')}${ext('https://www.google.com/maps/search/?api=1&query=' + enc(e.location), 'Google Maps')}${ext('https://www.google.com/maps/dir/?api=1&destination=' + enc(e.location), 'Vägbeskrivning')}</nav>` : ''}</div></div>` : ''}
      <div data-hdfolk></div>
      ${besk ? `<div class="hd-r">${icon('note', 16)}<div class="hd-besk">${besk}</div></div>` : ''}
      ${e.recurring || !e.writable ? `<div class="hd-r">${icon(e.recurring ? 'repeat' : 'eye', 16)}<div><p>${[e.recurring && 'Återkommande', !e.writable && 'Går bara att läsa'].filter(Boolean).join(', ')}</p></div></div>` : ''}</div>
    <footer><button type="button" class="hd-red" data-kdedit>${can ? 'Redigera' : 'Visa allt'}</button><span></span>${ext(claudeUrl(fraga), icon('spark', 16), 'class="hd-ik" title="Fråga Claude" aria-label="Fråga Claude"')}${e.calId ? ext(gcalLink(e), icon('out', 16), 'class="hd-ik" title="Öppna i Google Kalender" aria-label="Öppna i Google Kalender"') : ''}</footer>`;
}

function placera(box) {
  const a = box._ank?.isConnected ? box._ank : box._ev && $(`.kal [data-ev="${CSS.escape(box._ev.id)}"][data-evs="${CSS.escape(box._ev.start)}"]`);
  if (innerWidth < 900 || !a) { if (innerWidth < 900) box.classList.add('sheet'); return; }
  box._ank = a; $$('.kal .vald').forEach(x => x.classList.remove('vald')); a.classList.add('vald');
  const r = a.getBoundingClientRect(), W = box.offsetWidth; let left = r.right + 10;
  if (left + W > innerWidth - 12) left = r.left - W - 10; if (left < 12) left = Math.max(12, innerWidth - W - 24);
  Object.assign(box.style, { left: left + 'px', top: Math.max(12, Math.min(r.top - 8, innerHeight - box.offsetHeight - 12)) + 'px' });
}
function rita(box) { const e = box._ev; box.style.setProperty('--tc', evColor(e)); box.innerHTML = html(e); if (box._mer) fyll(box); placera(box); }
function fyll(box) {
  const m = box._mer, e = box._ev, $i = s => box.querySelector(s);
  if (!confUrl(e) && m.meet) $i('[data-hdjoin]').innerHTML = anslut(m.meet);
  $i('[data-hdsv]').innerHTML = svarRad(m); $i('[data-hdfolk]').innerHTML = folk(m);
}
async function hamta(box, pa) {
  const e = box._ev, k = nyckel(e); if (!e.calId || String(e.id).startsWith('tmp')) return;
  if (!pa && MER.has(k)) { box._mer = MER.get(k); fyll(box); return placera(box); }
  const r = box.querySelector('[data-hdfolk]'); if (!pa) r.innerHTML = `<div class="hd-r hd-vant">${icon('people', 16)}<div><p>Hämtar deltagare</p></div></div>`;
  let m; try { m = await api('eventMore', { calendarId: e.calId, id: e.id, start: e.start }, false, e._src); } catch (err) { if (box.isConnected && !pa) { box.querySelector('[data-hdfolk]').innerHTML = /okänd action/.test(err.message) ? '' : `<div class="hd-r hd-vant">${icon('people', 16)}<div><p>Deltagarna gick inte att hämta</p></div></div>`; placera(box); } return; }
  MER.set(k, m?.found ? m : {}); if (!box.isConnected) return; box._mer = MER.get(k); fyll(box); placera(box);
}

export function openDetail(e, anchor) {
  closeDetail();
  const box = document.createElement('div'); box.className = 'kdetail hd'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', cleanTitle(e.title));
  box._ev = e; box._ank = anchor; document.body.appendChild(box); rita(box); hamta(box);
}
export function closeDetail() { $$('.kdetail').forEach(x => x.remove()); $$('.kal .vald').forEach(x => x.classList.remove('vald')); }

async function svara(box, status, all) {
  const e = box._ev, m = box._mer, fore = m.myStatus; m.myStatus = status; fyll(box); placera(box);
  try { await api('rsvp', { calendarId: e.calId, eventId: m.eventId, recurringEventId: m.recurringEventId, status, all: !!all }, true, e._src); toast(`Svarat ${({ accepted: 'ja', tentative: 'kanske', declined: 'nej' })[status]}`); hamta(box, true); refresh?.(); }
  catch (err) { m.myStatus = fore; if (box.isConnected) { fyll(box); placera(box); } toast('Svaret gick inte iväg: ' + err.message); }
}
document.addEventListener('click', async ev => {
  const box = ev.target.closest('.kdetail.hd'); if (!box) return; const e = box._ev, q = s => ev.target.closest(s); let b;
  if (q('[data-kdclose]')) return closeDetail();
  if (q('[data-kdedit]')) { closeDetail(); return openEvent(e.id, e.start); }
  if ((b = q('[data-hdkopia]'))) { try { await navigator.clipboard.writeText(b.dataset.hdkopia); b.textContent = 'Kopierad'; setTimeout(() => { b.textContent = 'Kopiera länk'; }, 1800); } catch { toast(b.dataset.hdkopia); } return; }
  if ((b = q('[data-hdsvar]'))) {
    if (!e.recurring) return svara(box, b.dataset.hdsvar);
    box.querySelector('[data-hdsv]').innerHTML = `<div class="hd-svar" role="group" aria-label="Vad svaret gäller"><button type="button" data-hdalla="0" data-v="${b.dataset.hdsvar}">Bara den här gången</button><button type="button" data-hdalla="1" data-v="${b.dataset.hdsvar}">Hela serien</button></div>`; return;
  }
  if ((b = q('[data-hdalla]'))) return svara(box, b.dataset.v, b.dataset.hdalla === '1');
});
document.addEventListener('toggle', ev => { const b = ev.target.closest?.('.kdetail.hd'); if (b) placera(b); }, true);
