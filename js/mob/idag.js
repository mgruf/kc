/* KC på telefonen: Idag. Morgon och dag: nästa möte, resten av dagen, inkorgen och högst tre uppgifter.
   Kväll och ledig dag: vanorna och i morgon först, arbetet i två stillsamma rader. En del utan något nytt visas inte. */
import { S, eventsOnce, evOnDay, isShootDup, cfgProjects, visible, cleanTitle, modeCls, isWorkday, DAYS, MONTHS, WX, todayStr, joinNow, firstName, deadlineOf } from '../core.js';
import { vanor, doneOn, streak, toggle, addHabit, renameHabit, removeHabit } from '../vanor.js';
import { sokB, ic, sq, bock, mer, akt, blad, fraga, cap, dagord, kl, tim, antal, proj, projNamn, esc, ymd, parseYmd, addDays } from './bas.js';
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
function uppgifter() {
  const d = dagen(), n = d.tre.length + d.utanfor.length; if (!d.tre.length) return '';
  const rest = n - d.tre.length;
  return `<section class="i-gor"><a class="m-rub" href="#/uppgifter/idag"><h2>${d.fokus.length ? 'Att göra i dag' : 'Förslag för i dag'}</h2>${rest ? `<em>${rest} till</em>` : ''}${ic('chev', 20)}</a>
    ${d.tre.slice(0, 3).map((t, i) => { const s = skal(t), dl = deadlineOf(t); return `<div class="m-u tat">${bock(t)}<button type="button" class="m-ut" data-m="opp" data-id="${esc(t.id)}">${sq(proj(t))}<b>${esc(cleanTitle(t.title))}</b></button>${i === 0 ? '<em class="rod">viktigast</em>' : s.hot && dl ? `<em class="rod">${dl < todayStr() ? 'försenad' : 'i dag'}</em>` : ''}</div>`; }).join('')}</section>`;
}
const foljUpp = () => { const n = andra().nu.length; return n ? mer('Följ upp i dag', n, 'uppgifter/andra') : ''; };

// ---------- vanorna ----------
export function vanorKort() {
  if (modeCls('privat') === null) return '';
  const d = vanor(); if (!d.habits.length) return '';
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
/** Födelsedagar den närmaste veckan, så att man hinner ordna något. */
const snart = (efter = todayStr()) => { const t = efter, lim = ymd(addDays(new Date(), 7)); return (S.data?.birthdays || []).filter(b => b.date > t && b.date <= lim).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 2).map(b => erad(cap(dagord(b.date)).slice(0, 8), fyller(b), 'kalender/dag/' + b.date)).join(''); };

export function render(el) {
  const now = new Date(), t = todayStr(), h = now.getHours(), w = S.weather, lugn = h >= 17 || h < 5 || !isWorkday(now);
  const vader = w ? `, ${lugn && h >= 17 && w.days?.[1] ? grad(Math.min(w.days[0].min, w.days[1].min)) + ' i natt' : `${grad(w.temp)} och ${(WX(w.code) || '').toLowerCase()}`}` : '';
  const topp = `<header class="m-top i-top"><div><p>${cap(DAYS[now.getDay()])} ${now.getDate()} ${MONTHS[now.getMonth()]}${vader}</p><h1>${halsning(h)}, ${esc(firstName(S.data?.me || 'Mathias'))}</h1></div>${sokB}</header>`;
  if (!S.data) { el.innerHTML = `<div class="mob">${topp}${citatHtml()}<section class="m-kort m-tomt"><b>Ingen data än</b><span>Koppla KC i inställningarna så fylls dagen i.</span><button class="m-btn mork" data-opensetup>Öppna inställningar</button></section></div>`; return; }
  const d = dagrader(t, +now), nx = d.timed[0], hast = vanorKort(), i1 = ymd(addDays(now, 1)), d1 = dagrader(i1);
  const nastaNu = nx && (!lugn || +new Date(nx.start) - now < 3 * 36e5), resten = rader({ ...d, timed: nastaNu ? d.timed.slice(1) : d.timed }, t, 'I dag');
  const dagfor = `${hast}${snart() ? `<div class="i-evs">${snart()}</div>` : ''}`, morgon = rader(d1, i1, 'Heldag');
  if (!lugn) el.innerHTML = `<div class="mob idag">${topp}${citatHtml()}${nastaNu ? nastaKort(nx) : ''}${resten ? `<div class="i-evs">${resten}</div>` : ''}${inkorgKort()}${uppgifter()}${foljUpp()}${dagfor ? `<section><div class="m-rub"><h2>Dag för dag</h2></div>${dagfor}</section>` : ''}</div>`;
  else {
    const di = dagen(), n = saker().length;
    el.innerHTML = `<div class="mob idag lugn">${topp}${nastaNu ? nastaKort(nx) : ''}${resten ? `<div class="i-evs">${resten}</div>` : ''}${hast}
      ${morgon || snart(i1) ? `<section><div class="m-rub"><h2>${morgon ? 'I morgon' : 'Snart'}</h2></div><div class="i-evs">${morgon}${snart(i1)}</div></section>` : ''}
      ${citatHtml()}<div class="i-tyst">${di.fokus.length ? mer('Kvar i fokus', di.fokus.length, 'uppgifter/idag') : ''}${n ? mer('Inkorgen', n, 'inkorg') : ''}</div></div>`;
  }
}
export const context = () => '';
