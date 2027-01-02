/* KC på telefonen: Idag. Morgon och dag: nästa möte, resten av dagen, inkorgen och högst tre uppgifter.
   Kväll, natt och ledig dag: kalendern, vädret, det som kommer och vanorna först, sedan inkorgen och tre uppgifter.
   Den ordningen måste hålla även utan möten och vanor: Idag får aldrig bli en nästan tom sida (Mathias jan 2027). */
import { S, eventsOnce, evOnDay, isShootDup, cfgProjects, visible, cleanTitle, modeCls, isWorkday, DAYS, MONTHS, WX, todayStr, joinNow, firstName, deadlineOf } from '../core.js';
import { vanor, doneOn, streak, toggle, addHabit, renameHabit, removeHabit } from '../vanor.js';
import { sokB, svg, ic, sq, bock, mer, akt, blad, fraga, cap, dagord, kl, tim, antal, proj, projNamn, esc, ymd, parseYmd, addDays } from './bas.js';
import { VI } from './ikon.js';
import { dagen, andra, skal } from './data.js';
import { saker, aldst } from './inkorg.js';

const halsning = h => h < 5 ? 'God natt' : h < 10 ? 'God morgon' : h < 17 ? 'Hej' : h < 22 ? 'God kväll' : 'God natt';
export function citat() { const q = window.KC_QUOTES || []; return q.length ? q[Math.floor((parseYmd(todayStr()) - new Date(2026, 0, 1)) / 864e5) % q.length] : null; }
const citatHtml = () => { const q = citat(); return q ? `<blockquote class="i-cit"><p>${esc(q[0])}</p><cite>${esc(q[1])}</cite></blockquote>` : ''; };
const grad = x => `${Math.round(x) < 0 ? '−' : ''}${Math.abs(Math.round(x))}°`;

/** Dagens händelser: tider i ordning, heldagar, inspelning och födelsedagar. */
export function dagrader(day, fran = 0) {
  const evs = eventsOnce().filter(e => evOnDay(e, day) && modeCls(e.mode) !== null && !isShootDup(e));
  const timed = evs.filter(e => !e.allDay && +new Date(e.end) > fran).sort((a, b) => String(a.start).localeCompare(String(b.start)));
  const shoot = cfgProjects().filter(visible).flatMap(p => (p.shootDays || []).filter(x => x.date === day).map(x => ({ p, x })));
  const bd = (S.data?.birthdays || []).filter(b => b.date === day);
  return { timed, heldag: evs.filter(e => e.allDay), shoot, bd };
}
const fyller = b => /fyller/i.test(b.title) ? b.title : `${b.title.replace(/s?\s+födelsedag$/i, '')} fyller år`;
const erad = (a, t, href, col = '') => `<a class="i-ev" href="#/${href}"><time>${a}</time>${col ? sq(col, 9) : ''}<span>${esc(t)}</span></a>`;
const mote = e => `mote/${encodeURIComponent(e.id)}/${encodeURIComponent(e.start)}`;
const rader = (d, day, ord) => [
  ...d.shoot.map(({ p, x }) => erad(ord, `${p.name || projNamn(p.tag)}, inspelningsdag ${x.day}`, `projekt/${encodeURIComponent(p.tag)}/produktion/dagar/${day}`)),
  ...d.timed.map(e => erad(+new Date(e.start) < Date.now() && day === todayStr() ? 'Nu' : kl(e.start), cleanTitle(e.title), mote(e))),
  ...d.heldag.map(e => erad(ord, cleanTitle(e.title), 'kalender/dag/' + day)),
  ...d.bd.map(b => erad(ord, fyller(b), 'kalender/dag/' + day)),
].join('');

function nastaKort(e) {
  const a = +new Date(e.start), now = Date.now(), m = Math.round((a - now) / 6e4), plats = String(e.location || '').split(',')[0].replace(/^https?:.*$/, '');
  const om = a <= now ? `Pågår till ${kl(e.end)}` : m < 60 ? `Om ${antal(Math.max(1, m), 'minut', 'minuter')}` : m < 240 ? `Om ${tim(m / 60, true)}` : 'Nästa möte', j = joinNow(e);
  return `<a class="i-nx" href="#/${mote(e)}"><small>${om}</small><b>${esc(cleanTitle(e.title))}</b><span>${kl(e.start)}${plats ? ' på ' + esc(plats) : ''}</span>${j ? `<i class="i-anslut" role="link" data-join="${esc(j.url)}">Anslut till ${esc(j.kind)}</i>` : ''}</a>`;
}
function inkorgKort() {
  const l = saker(); if (!l.length) return '';
  return `<a class="m-kort i-ink" href="#/inkorg"><i class="ik-i" style="--c:#0B8457">${ic('inkorg', 23)}</i><span><small>Inkorg</small><b>${l.length} att ta ställning till</b><em>${esc(aldst(l))}</em></span>${ic('chev', 20)}</a>`;
}
function uppgifter(rubrik) {
  const d = dagen(), n = d.tre.length + d.utanfor.length; if (!d.tre.length) return '';
  const rest = n - d.tre.length;
  return `<section class="i-gor"><a class="m-rub" href="#/uppgifter/idag"><h2>${d.fokus.length ? 'Att göra i dag' : rubrik || 'Förslag för i dag'}</h2>${rest ? `<em>${rest} till</em>` : ''}${ic('chev', 20)}</a>
    ${d.tre.slice(0, 3).map((t, i) => { const s = skal(t), dl = deadlineOf(t); return `<div class="m-u tat">${bock(t)}<button type="button" class="m-ut" data-m="opp" data-id="${esc(t.id)}">${sq(proj(t))}<b>${esc(cleanTitle(t.title))}</b></button>${i === 0 ? '<em class="rod">viktigast</em>' : s.hot && dl ? `<em class="rod">${dl < todayStr() ? 'försenad' : 'i dag'}</em>` : ''}</div>`; }).join('')}</section>`;
}
const foljUpp = () => { const n = andra().nu.length; return n ? mer('Följ upp i dag', n, 'uppgifter/andra') : ''; };

// ---------- vanorna ----------
export function vanorKort() {
  if (modeCls('privat') === null) return '';
  const d = vanor(); if (!d.habits.length) return `<button type="button" class="m-kort i-ink i-nyv" data-m="vana-ny"><i class="ik-i" style="--c:#8A2FC4">${ic('bock', 23)}</i><span><b>Lägg till en vana</b><em>Bocka av den här varje dag</em></span>${ic('plus', 20)}</button>`;
  const t = todayStr(), sju = Array.from({ length: 7 }, (_, i) => ymd(addDays(new Date(), i - 6)));
  return `<div class="m-kort i-van">${d.habits.map(h => {
    const on = doneOn(h.id, t, d), s = streak(h.id, d), v = sju.filter(x => doneOn(h.id, x, d)).length;
    return `<div class="i-va"><button type="button" class="i-vb ${on ? 'on' : ''}" data-m="vana" data-id="${esc(h.id)}" aria-pressed="${on}" aria-label="${esc(h.name)}">${on ? ic('bock', 18, 2.6) : ''}</button><button type="button" class="i-vt" data-m="vana-andra" data-id="${esc(h.id)}"><b>${esc(h.name)}</b><small>${s > 2 ? `${s} dagar i rad` : `${v} av 7 dagar`}</small></button><span class="i-vp" aria-hidden="true">${sju.map(x => `<i class="${doneOn(h.id, x, d) ? 'on' : ''}"></i>`).join('')}</span></div>`;
  }).join('')}</div>`;
}
const namnblad = (titel, v, extra = '') => blad(`<h2>${titel}</h2><form class="m-kol"><input class="m-inp" value="${esc(v)}" placeholder="Till exempel Läsa manus" aria-label="Namn" autocomplete="off"><button class="m-btn mork">Spara</button>${extra}</form>`, { bind: d => { const i = d.querySelector('input'); i.focus(); d.querySelector('form').onsubmit = e => { e.preventDefault(); d.klar({ namn: i.value.trim() }); }; d.querySelectorAll('[data-v]').forEach(b => b.onclick = () => d.klar({ v: b.dataset.v })); } });
export async function nyVana() { const r = await namnblad('Ny vana', ''); if (r?.namn) addHabit(r.namn); }
akt({
  vana: b => { navigator.vibrate?.(8); toggle(b.dataset.id); },
  'vana-ny': nyVana,
  'vana-andra': async b => {
    const h = vanor().habits.find(x => x.id === b.dataset.id); if (!h) return;
    const r = await namnblad('Vana', h.name, '<button type="button" class="m-btn" data-v="ny">Ny vana</button><button type="button" class="m-btn tyst" data-v="bort">Ta bort vanan</button>');
    if (r?.namn) renameHabit(h.id, r.namn); if (r?.v === 'ny') nyVana();
    if (r?.v === 'bort' && await fraga(`Ta bort ${h.name}?`, 'Alla dagar du bockat av försvinner också.', [['ja', 'Ta bort', 'rod'], ['', 'Avbryt', 'tyst']]) === 'ja') removeHabit(h.id);
  },
});
// ---------- vädret och det som kommer ----------
const vikon = c => c === 0 ? 'sol' : c <= 2 ? 'halv' : c === 3 ? 'moln' : c <= 48 ? 'dimma' : c <= 67 ? 'regn' : c <= 77 ? 'sno' : c <= 82 ? 'regn' : c <= 86 ? 'sno' : 'aska';
const veckodag = s => cap(DAYS[parseYmd(s).getDay()].slice(0, 3));
/** Fem dagar. Sparat väder kan vara gammalt, så bara dagar från och med i dag räknas. */
function vaderKort() {
  const l = (S.weather?.days || []).filter(x => x.date >= todayStr()).slice(0, 5); if (l.length < 2) return '';
  return `<section class="m-kort i-vad" aria-label="Vädret i ${esc(S.weather.place || 'Stockholm')}">${l.map((x, i) => `<div><small>${i ? veckodag(x.date) : 'I dag'}</small>${svg(VI[vikon(x.code)], 30, 1.7)}<b>${grad(x.max)}</b><em>${grad(x.min)}</em><span class="i-dold">${WX(x.code)}</span></div>`).join('')}</section>`;
}
/** Det som kommer de närmaste sju dagarna efter dagen "fran", högst n rader. En händelse över flera dagar visas en gång. */
function kommande(fran, n) {
  const ut = [], sett = new Set(eventsOnce().filter(e => e.allDay && evOnDay(e, fran)).map(e => e.id + e.start));
  for (let i = 1; i <= 7 && ut.length < n; i++) {
    const day = ymd(addDays(parseYmd(fran), i)), d = dagrader(day), v = veckodag(day);
    d.shoot.forEach(({ p, x }) => ut.push(erad(v, `${p.name || projNamn(p.tag)}, inspelningsdag ${x.day}`, `projekt/${encodeURIComponent(p.tag)}/produktion/dagar/${day}`)));
    d.heldag.forEach(e => { const k = e.id + e.start; if (!sett.has(k)) { sett.add(k); ut.push(erad(v, cleanTitle(e.title), 'kalender/dag/' + day)); } });
    d.bd.forEach(b => ut.push(erad(v, fyller(b), 'kalender/dag/' + day)));
    d.timed.filter(e => ymd(new Date(e.start)) === day).forEach(e => ut.push(erad(`${v} ${kl(e.start)}`, cleanTitle(e.title), mote(e))));
  }
  return ut.slice(0, n).join('');
}
/** Födelsedagar den närmaste veckan, så att man hinner ordna något. */
const snart = () => { const t = todayStr(), lim = ymd(addDays(new Date(), 7)); return (S.data?.birthdays || []).filter(b => b.date > t && b.date <= lim).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 2).map(b => erad(cap(dagord(b.date)).slice(0, 8), fyller(b), 'kalender/dag/' + b.date)).join(''); };
const del = (rubrik, rader, href = '', cls = '') => rader ? `<section>${href ? `<a class="m-rub" href="#/${href}"><h2>${rubrik}</h2>${ic('chev', 20)}</a>` : `<div class="m-rub"><h2>${rubrik}</h2></div>`}<div class="i-evs ${cls}">${rader}</div></section>` : '';
const inget = t => `<p class="i-inget">${t}</p>`;

export function render(el) {
  const now = new Date(), t = todayStr(), h = now.getHours(), w = S.weather, lugn = h >= 17 || h < 5 || !isWorkday(now);
  const vader = w ? `, ${lugn && h >= 17 && w.days?.[1] ? grad(Math.min(w.days[0].min, w.days[1].min)) + ' i natt' : `${grad(w.temp)} och ${(WX(w.code) || '').toLowerCase()}`}` : '';
  const topp = `<header class="m-top i-top"><div><p>${cap(DAYS[now.getDay()])} ${now.getDate()} ${MONTHS[now.getMonth()]}${vader}</p><h1>${halsning(h)}, ${esc(firstName(S.data?.me || 'Mathias'))}</h1></div>${sokB}</header>`;
  if (!S.data) { el.innerHTML = `<div class="mob">${topp}${citatHtml()}<section class="m-kort m-tomt"><b>Ingen data än</b><span>Koppla KC i inställningarna så fylls dagen i.</span><button class="m-btn mork" data-opensetup>Öppna inställningar</button></section></div>`; return; }
  const d = dagrader(t, +now), nx = d.timed[0], i1 = ymd(addDays(now, 1));
  const nastaNu = nx && (!lugn || +new Date(nx.start) - now < 3 * 36e5), resten = rader({ ...d, timed: nastaNu ? d.timed.slice(1) : d.timed }, t, 'I dag');
  const kort = nastaNu ? nastaKort(nx) : '', hast = vanorKort(), dagens = resten ? `<div class="i-evs">${resten}</div>` : '';
  if (!lugn) {
    const dagfor = `${vaderKort()}${hast}${snart() ? `<div class="i-evs">${snart()}</div>` : ''}`;
    el.innerHTML = `<div class="mob idag">${topp}${citatHtml()}${kort}${dagens || (kort ? '' : inget('Inga fler möten i dag.'))}${inkorgKort()}${uppgifter()}${foljUpp()}${dagfor ? `<section class="i-dfd"><div class="m-rub"><h2>Dag för dag</h2></div>${dagfor}</section>` : ''}</div>`;
    return;
  }
  // På kvällen är morgondagen viktigast, på en ledig dag det som kommer.
  const kvall = h >= 17, morgon = kvall ? rader(dagrader(i1), i1, 'Heldag') : '', n = morgon ? 2 : 4, sen = kommande(kvall ? i1 : t, n);
  el.innerHTML = `<div class="mob idag lugn">${topp}${citatHtml()}${kort}${dagens || (kort || kvall ? '' : inget('Inget i kalendern i dag.'))}${vaderKort()}
    ${del('I morgon', morgon || (kvall ? inget('Inget i kalendern i morgon.') : ''), 'kalender/dag/' + i1)}${del('Kommande', sen, 'kalender/lista', 'bred')}
    ${hast}${inkorgKort()}${uppgifter(kvall ? 'Om du hinner mer' : 'Om du vill få något gjort')}</div>`;
}
export const context = () => '';
