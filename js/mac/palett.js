/* ⌘K på Mac: det som är nytt jämfört med den gemensamma sökningen i js/search.js.
   Sök = raderna med form för sort, och en förhandsvisning till höger. Ny = raden tolkas till en uppgift eller händelse, alla fält går att ändra.
   Fråga Claude = samma samtal som i panelen (js/claude.js), med förslag som utförs när man säger ja. */
import { S, api, esc, go, toast, refresh, ymd, todayStr, hhmm, statuses, statusOf, allContexts, deadlineOf, noteBody, tagColor, evColor, evOnDay, eventsOnce, isShootDup, cleanName, people, importance, urgency, visible, inboxFor, dayLabel } from '../core.js';
import { icon } from '../icons.js';
import { toggleDone, openEvent } from '../ui.js';
import { ring, sq, cic, ic, ava, cap, dagord, tim, antal, proj, projNamn, angra } from '../mob/bas.js';
import { find, oppna, personOf, pkey, statusId, cleanTitle, valbaraProjekt, ledigt, projektFor, nastaMote } from '../mob/data.js';
import { tolka } from '../mob/tolka.js';
import { tomt, rubrik, som, varlden, fyll, sparaNy, platsForFler, platsIFokus } from '../mob/ny.js';
import { T, RUTA, SUGGEST, md, split, ask, doAct, canApi, ctx, open as oppnaPanel } from '../claude.js';
import { tips, utfor, giltig } from '../assist.js';

let P = {};
export const koppla = p => { P = p; };
export const PH = { sok: 'Sök i KC, Drive och mejl', fanga: 'Ring Erik om båtarna på fredag 15 min', claude: 'Fråga om din dag, dina projekt och mejl' };
const punkt = s => String(s || '').replace(':', '.');
const nar = e => { const d = String(e.allDay ? e.start : ymd(new Date(e.start))).slice(0, 10); return cap(dagord(d)) + (e.allDay ? '' : ` ${punkt(hhmm(e.start))} till ${punkt(hhmm(e.end))}`); };

// ---------- Sök ----------
const IK = { Kommando: 'dots', Mejl: 'mail', Drive: 'doc', Fil: 'doc', Anteckning: 'note', Samling: 'list', Sida: 'right', Plan: 'calendar', Produktion: 'folder', Scen: 'doc', Plats: 'folder' };
const form = x => x.k === 'Uppgift' && x.ref ? ring(statusId(x.ref), 20) : x.k === 'Person' && x.ref ? ava(x.ref, 24) : x.k === 'Projekt' && x.ref ? sq(x.ref.tag, 13) : x.k === 'Händelse' && x.ref ? `<i class="m-sq" style="--c:${evColor(x.ref)};width:13px;height:13px"></i>` : x.k === 'Fånga' ? icon('plus', 18) : x.k === 'Claude' ? icon('spark', 18) : icon(IK[x.k] || 'list', 18);
const SORT = { Fånga: 'Ny', Fil: 'Fil', Drive: 'Drive' };
const under = s => String(s || '').split(' · ').filter(Boolean).join(', ');
export function rad(x, i, on, titel) {
  const s = x.k === 'Fånga' ? 'Spara som ny' : x.k === 'Claude' ? 'Fråga Claude' : under(x.s);
  return `<div class="pres pr2 ${on ? 'on' : ''}" data-i="${i}"><i class="pr-f">${form(x)}</i><span class="t">${titel}</span><span class="s">${esc(s)}</span><span class="k">${esc(SORT[x.k] || x.k)}</span></div>`;
}
const knappar = (...b) => `<footer>${b.filter(Boolean).join('')}</footer>`;
const oppnaB = (l = 'Öppna') => `<button type="button" class="mk-b mork" data-p2="oppna">${l}<kbd>↵</kbd></button>`;
const blk = (h, inn) => inn ? `<section><h4>${h}</h4>${inn}</section>` : '';
const uRad = t => `<button type="button" class="p-r" data-p2="uppg" data-id="${esc(t.id)}">${ring(statusId(t), 18)}<span>${esc(cleanTitle(t.title))}</span><em>${t.due ? esc(dayLabel(t.due)) : ''}</em></button>`;
const falt = (l, v) => v ? `<div class="p-v"><span>${l}</span><b>${v}</b></div>` : '';
/** Det markerade, utan att öppna det. */
export function sida(x, mejl = []) {
  const r = x.ref;
  if (x.k === 'Person' && r) {
    const k = pkey(r), l = oppna().filter(t => { const p = personOf(t); return p && pkey(p) === k; }), e = nastaMote(r), m = mejl.filter(y => y.k === 'Mejl')[0];
    return `<div class="p-s"><div class="p-h">${ava(r, 44)}<div><h3>${esc(r.name || r.email)}</h3><p>${esc([r.title, r.org].filter(Boolean).join(', ') || r.email || '')}</p></div></div>${blk('Nästa möte', e ? `<p><b>${esc(cleanTitle(e.title))}</b>${esc(nar(e))}</p>` : '')}${blk(l.length > 1 ? 'Öppna uppgifter' : 'Öppen uppgift', l.slice(0, 4).map(uRad).join(''))}${blk('Senaste mejlet', m ? `<p><b>${esc(m.t)}</b>${esc(under(m.s))}</p>` : '')}${knappar(oppnaB(), '<button type="button" class="mk-b" data-p2="nyperson">Ny uppgift</button>')}</div>`;
  }
  if (x.k === 'Uppgift' && r) {
    const t = find(r.id) || r, p = personOf(t), g = proj(t), n = noteBody(t.notes).trim();
    return `<div class="p-s"><div class="p-h">${ring(statusId(t), 24)}<h3>${esc(cleanTitle(t.title))}</h3></div>${falt('Status', esc(statusOf(t)?.name || ''))}${falt('Projekt', g ? sq(g, 11) + esc(projNamn(g)) : '')}${falt('Person', p ? ava(p, 20) + esc(p.name) : '')}${falt('Dag', t.due ? esc(cap(dayLabel(t.due))) : '')}${falt('Deadline', deadlineOf(t) ? esc(cap(dayLabel(deadlineOf(t)))) : '')}${n ? `<p class="p-t">${esc(n.slice(0, 320))}</p>` : ''}${knappar(oppnaB(), `<button type="button" class="mk-b" data-p2="klar" data-id="${esc(t.id)}">${S.done[t.id] ? 'Återöppna' : 'Klar'}</button>`)}</div>`;
  }
  if (x.k === 'Händelse' && r) return `<div class="p-s"><div class="p-h"><i class="m-sq" style="--c:${evColor(r)};width:16px;height:16px"></i><h3>${esc(cleanTitle(r.title))}</h3></div>${falt('När', esc(nar(r)))}${falt('Var', esc(r.location || ''))}${falt('Kalender', esc(cleanName(r.cal || '')))}${r.description ? `<p class="p-t">${esc(String(r.description).replace(/<[^>]+>/g, ' ').slice(0, 320))}</p>` : ''}${knappar(oppnaB())}</div>`;
  if (x.k === 'Projekt' && r) {
    const l = oppna().filter(t => proj(t) === r.tag), now = new Date().toISOString(), e = eventsOnce().filter(y => !y.allDay && !isShootDup(y) && y.start > now && (y.tags || []).includes(r.tag)).sort((a, b) => a.start.localeCompare(b.start))[0];
    return `<div class="p-s"><div class="p-h">${sq(r.tag, 18)}<h3>${esc(r.name)}</h3></div>${blk('Nästa möte', e ? `<p><b>${esc(cleanTitle(e.title))}</b>${esc(nar(e))}</p>` : '')}${blk(l.length ? antal(l.length, 'öppen uppgift', 'öppna uppgifter') : '', l.slice(0, 5).map(uRad).join(''))}${knappar(oppnaB(), `<button type="button" class="mk-b" data-p2="nyproj" data-tag="${esc(r.tag)}">Ny uppgift</button>`)}</div>`;
  }
  if (x.k === 'Anteckning' && r) return `<div class="p-s"><div class="p-h">${icon('note', 22)}<h3>${esc(r.title)}</h3></div>${falt('Mapp', esc(r.folder || ''))}${r.excerpt ? `<p class="p-t">${esc(String(r.excerpt).slice(0, 420))}</p>` : ''}${knappar(oppnaB())}</div>`;
  if (x.k === 'Fånga') return `<div class="p-s"><div class="p-h">${icon('plus', 22)}<h3>${esc(x.t)}</h3></div><p>Spara det du skrivit som en uppgift eller en händelse.</p>${knappar(oppnaB('Fyll i'))}</div>`;
  if (x.k === 'Claude') return `<div class="p-s"><div class="p-h">${icon('spark', 22)}<h3>${esc(x.t)}</h3></div><p>Claude svarar här i rutan och ser din kalender och dina uppgifter.</p>${knappar(oppnaB('Fråga'))}</div>`;
  return `<div class="p-s"><div class="p-h">${form(x)}<h3>${esc(x.t)}</h3></div>${x.s ? `<p>${esc(under(x.s))}</p>` : ''}${knappar(oppnaB(x.k === 'Kommando' ? 'Kör' : x.k === 'Drive' || x.k === 'Mejl' || x.k === 'Fil' ? 'Öppna i webbläsaren' : 'Öppna'))}</div>`;
}
const kb = l => l.map(([k, t]) => `<span><kbd>${k}</kbd>${t}</span>`).join('');
export const fot = m => m === 'sok' ? kb([['↑↓', 'välj'], ['↵', 'öppna'], ['⌘↵', 'fråga Claude'], ['&gt;', 'kommandon'], ['⇥', 'byt läge'], ['esc', 'stäng']]) : m === 'fanga' ? kb([['↵', 'spara'], ['⌘↵', 'spara och skriv nästa'], ['⇥', 'byt läge'], ['esc', 'stäng']]) + '<span class="p-tips">! status &nbsp;# projekt &nbsp;@ person &nbsp;: kontext</span>' : kb([['↵', 'fråga'], ['⇥', 'byt läge'], ['esc', 'stäng']]);

// ---------- Ny ----------
let D = tomt(), man = {}, V = null, TYP = '', HINT = () => '', FOKUS = '';
import('../views/idag.js').then(m => { HINT = m.captureHint; }).catch(() => {});
export function nollstall(mode) {
  D = tomt(); man = {}; V = null; TYP = '';
  // N inne i ett projekt eller en projektlista: uppgiften hör dit, om man inte skriver något annat.
  if (mode !== 'fanga') return; const r = S.route, a = decodeURIComponent(r.args?.[0] || ''), tag = r.view === 'projekt' ? a : r.view === 'uppgifter' && /^tagg:/.test(a) ? '#' + a.slice(5) : '';
  if (tag && valbaraProjekt().some(p => p.tag.toLowerCase() === tag.toLowerCase())) { D.tags = [tag.toUpperCase()]; man.tags = true; }
}
export const skrivet = m => m === 'fanga' && !!P.text().trim();
const handelse = () => TYP ? TYP === 'h' : !!D.clock;
const srcN = () => inboxFor()?._src || 'jobb';
const sarskilt = q => { const h = HINT(q); return h === 'Går till Claude' || h === 'Sparar länken' ? h : ''; };
function las(q) { V ||= varlden(); const t = tolka(q, V); fyll(D, man, t); return t; }
const PID = 'pNyFolk';
export function nyHtml(q) {
  if (!q.trim()) return `<div class="p-tomt"><h3>Skriv det du vill komma ihåg</h3><p>KC fyller i projekt, person, dag och tid åt dig. Skriver du bara en rubrik hamnar den i Inkorg tills du ger den en status.</p><ul><li>Ring Erik om båtarna på fredag 15 min</li><li>Möte om budgeten onsdag 13.00</li><li>Godkänn klippschemat senast torsdag</li></ul></div>`;
  const s = sarskilt(q.trim()); if (s) return `<div class="p-tomt"><h3>${s === 'Går till Claude' ? 'Det här är en fråga' : 'Det här är en länk'}</h3><p>${s === 'Går till Claude' ? 'Tryck retur så svarar Claude här.' : 'Tryck retur så sparas den bland det du vill läsa eller titta på.'}</p></div>`;
  las(q); const H = handelse(), x = som(D, null), i = importance(x), u = urgency(x), pj = valbaraProjekt(), g = D.tags[0] || '', tider = [...new Set([0, .25, .5, .75, 1, 1.5, 2, 3, 4, 8, D.tid])].sort((a, b) => a - b);
  const f = (k, l, ikon, inn, tom, cls = '') => `<label class="p-f2 ${tom ? 'tom' : ''} ${cls}"><small>${l}</small><span>${ikon}${inn}</span></label>`;
  const val = (k, o, c) => `<select data-pf="${k}">${o.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(c) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const dat = (k, v) => `<b>${v ? esc(cap(dagord(v))) : 'Ingen'}</b><input type="date" data-pf="${k}" value="${esc(v || '')}">`;
  const vx = (k, l, o) => `<button type="button" class="p-f2 p-vx" data-pv="${k}" role="switch" aria-checked="${!!o.on}"><small>${l}</small><span><b>${o.on ? 'Ja' : 'Nej'}</b><em>${o.own ? 'ditt val' : esc(o.why ? 'förslag' : '')}</em></span></button>`;
  const falt = [
    f('proj', 'Projekt', g ? sq(g, 12) : '', val('proj', [['', 'Inget'], ...(g && !pj.some(p => p.tag === g) ? [[g, projNamn(g)]] : []), ...pj.map(p => [p.tag, p.name])], g), !g),
    !H && f('person', 'Person', D.person ? ava(D.person, 20) : '', `<input data-pf="person" list="${PID}" placeholder="Ingen" autocomplete="off" value="${esc(D.person?.name || '')}">`, !D.person, ['delegerad', 'vantar'].includes(D.status) && !D.person ? 'krav' : ''),
    !H && f('ctx', 'Kontext', D.ctx[0] ? cic(D.ctx[0], 17) : '', val('ctx', [['', 'Ingen'], ...allContexts().map(c => [c, c])], D.ctx[0] || ''), !D.ctx[0]),
    f('due', H ? 'Dag' : 'Planerad', '', dat('due', D.due || (H ? todayStr() : '')), !D.due && !H),
    H && f('clock', 'Börjar', '', `<b>${D.clock ? punkt(D.clock) : 'Välj'}</b><input type="time" data-pf="clock" value="${esc(D.clock)}">`, !D.clock, D.clock ? '' : 'krav'),
    f('tid', H ? 'Längd' : 'Tid', '', val('tid', tider.filter(z => z || !H).map(z => [z, z ? tim(z) : 'Ingen']), D.tid || (H ? 1 : 0)), !D.tid && !H),
    !H && f('status', 'Status', ring(D.status, 18), val('status', [['', 'Ingen, till Inkorg'], ...statuses().map(z => [z.id, z.name])], D.status), !D.status),
    !H && f('deadline', 'Deadline', '', dat('deadline', D.deadline), !D.deadline),
    !H && vx('viktig', 'Viktig', i), !H && vx('brad', 'Brådskande', u),
  ].filter(Boolean).join('');
  return `<div class="p-ny"><div class="p-t1">${H ? `<i class="m-sq" style="--c:${g ? tagColor(g) : 'var(--ink-3)'};width:16px;height:16px"></i>` : ring(D.status, 24)}<h3>${esc(D.title || q)}</h3></div>
    <div class="p-typ" role="group" aria-label="Sort"><button type="button" data-pt="u" class="${H ? '' : 'on'}">Uppgift</button><button type="button" data-pt="h" class="${H ? 'on' : ''}">Händelse</button><p>${H ? 'Hamnar i kalendern.' : D.status ? '' : 'Hamnar i Inkorg tills du sorterar den.'}${D.recur && !H ? ` Upprepas: ${esc(D.recur)}.` : ''}</p></div>
    <div class="p-g">${falt}</div><datalist id="${PID}">${people().slice(0, 400).map(p => `<option value="${esc(p.name || p.email)}">${esc(p.email || '')}</option>`).join('')}</datalist></div>`;
}
/** Dagen man tänker lägga det på: vad som redan ligger där och hur mycket som är ledigt. */
export function nySida() {
  const q = P.text?.().trim(); if (!q || sarskilt(q)) return '';
  const dag = D.due || todayStr(), e = eventsOnce().filter(x => visible(x) && evOnDay(x, dag) && !isShootDup(x)).sort((a, b) => a.allDay === b.allDay ? String(a.start).localeCompare(String(b.start)) : a.allDay ? -1 : 1), fri = ledigt(dag), H = handelse();
  const a = H && D.clock ? new Date(`${dag}T${D.clock}`) : null, z = a && new Date(+a + (D.tid || 1) * 36e5), krock = a && e.find(x => !x.allDay && new Date(x.start) < z && new Date(x.end) > a);
  return `<div class="p-s"><h3>${cap(dagord(dag))}</h3><p>${krock ? `<span class="hot">Krockar med ${esc(cleanTitle(krock.title))}</span>` : fri === null ? 'Ledig dag' : fri < .25 ? 'Ingen ledig tid' : `${cap(tim(fri, true))} ledigt`}</p>${e.slice(0, 7).map(x => `<div class="p-e" style="--c:${evColor(x)}"><em>${x.allDay ? 'Hela dagen' : punkt(hhmm(x.start))}</em><span>${esc(cleanTitle(x.title))}</span></div>`).join('')}${e.length > 7 ? `<p>och ${e.length - 7} till</p>` : ''}${knappar(`<button type="button" class="mk-b mork" data-p2="spara">Spara<kbd>↵</kbd></button>`, H ? '<button type="button" class="mk-b" data-p2="hela">Fler val</button>' : '')}</div>`;
}
let SPARAR = false;
export async function nySpara(fler) {
  const q = P.text().trim(); if (!q || SPARAR) return;
  const s = sarskilt(q); if (s === 'Går till Claude') return P.fraga(q);
  if (s) { P.stang(); return import('../views/idag.js').then(m => m.captureRaw(q)); }
  las(q); if (!D.title.trim()) return;
  const H = handelse();
  if (H && !D.clock) { toast('Välj när den börjar'); return fokusera('clock'); }
  if (!H && ['delegerad', 'vantar'].includes(D.status) && !D.person) { toast(D.status === 'delegerad' ? 'Vem gör det?' : 'Vem väntar du på?'); return fokusera('person'); }
  SPARAR = true;
  try {
    if (!H && D.status === 'pagar' && !(await platsForFler()) || !H && D.fokus && !(await platsIFokus())) return;
    const d = D; P.text(''); nollstall('fanga'); if (fler) P.rita(); else P.stang();
    if (H) { if (!(await sparaHandelse(d))) return tillbaka(q); }
    else { const t = await sparaNy(d, srcN()); if (!t) return tillbaka(q); toast(!d.status ? 'Sparad i Inkorg' : ['delegerad', 'vantar'].includes(d.status) ? `Sparad i ${statuses().find(s => s.id === d.status)?.name || 'Väntar på'}` : d.due ? `Sparad till ${dagord(d.due)}` : 'Sparad'); }
  } finally { SPARAR = false; }
}
/** Det gick inte att spara: texten ska inte försvinna. */
const tillbaka = q => import('../search.js').then(m => { if (!P.oppna() || !P.text()) m.openPalette(q, 'fanga'); });
const kalendern = () => { const c = S.data?.writableCalendars || []; return c.find(x => x.mode === S.mode) || c[0]; };
async function sparaHandelse(d) {
  const cal = kalendern(); if (!cal) { toast('Ingen kalender att skriva till'); return false; }
  const dag = d.due || todayStr(), minutes = Math.round((d.tid || 1) * 60);
  try { await api('addEvent', { title: rubrik(d), date: dag, time: d.clock, minutes, calendarId: cal.id }, true, cal._src); toast(`I kalendern ${dagord(dag)} ${punkt(d.clock)}`); refresh(); return true; }
  catch (e) { toast('Kunde inte spara. ' + e.message); return false; }
}
function fokusera(k) { const x = document.querySelector(`#pResults [data-pf="${k}"]`); x?.focus(); try { x?.showPicker?.(); } catch {} }
function satt(k, v) { D[k] = v; man[k] = true; P.rita(); document.querySelector(`#pResults [data-pf="${k}"], #pResults [data-pv="${k}"]`)?.focus(); }
/** Kopplas efter varje omritning. */
export function efter(mode) {
  const box = document.getElementById('pResults');
  if (mode === 'claude') { box.scrollTop = box.scrollHeight; return; }
  box.querySelectorAll('[data-pf]').forEach(x => {
    x.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); document.getElementById('pInput').focus(); } else if (e.key === 'Enter') { e.preventDefault(); x.dispatchEvent(new Event('change')); nySpara(e.metaKey || e.ctrlKey); } });
    x.onchange = () => {
      const k = x.dataset.pf, v = x.value;
      if (k === 'proj') return satt('tags', v ? [v] : []);
      if (k === 'ctx') return satt('ctx', v ? [v] : []);
      if (k === 'tid') return satt('tid', +v);
      if (k === 'person') {
        const n = v.trim(); if (n === (D.person?.name || '')) return;
        const p = n && people().find(y => [y.name, y.email].some(z => String(z || '').toLowerCase() === n.toLowerCase())); D.person = n ? p ? { name: p.name, email: p.email || '' } : { name: n, email: /@/.test(n) ? n : '' } : null;
        if (D.person && !man.tags && !D.tags.length) { const g = projektFor(D.person); if (g.length === 1) D.tags = g; } return satt('person', D.person);
      }
      satt(k, v);
    };
  });
}

// ---------- Fråga Claude ----------
RUTA.pa = () => !!P.oppna?.() && P.mode() === 'claude' && document.getElementById('palette').classList.contains('mac');
RUTA.rita = () => { if (RUTA.pa()) P.rita(); };
const hem = () => { const v = S.route.view; try { return tips(v, S.route.args || []); } catch { return []; } };
export const fraga = q => ask(q);
const ACT = { task: 'Ny uppgift', event: 'Boka', draft: 'Utkast', update: 'Ändra', done: 'Klar' };
export function claudeHtml() {
  if (!T.msgs.length && !T.busy) {
    const t = hem(), s = T.pinned ? SUGGEST._item : SUGGEST[S.route.view] || SUGGEST.idag;
    return `<div class="p-tomt">${t.length ? `<h4>Det här ser jag nu</h4>${t.map((x, i) => `<div class="p-tip"><p>${esc(x.text)}</p>${x.knapp ? `<button type="button" class="mk-b liten" data-p2="tips" data-i2="${i}">${esc(x.knapp)}</button>` : ''}</div>`).join('')}` : ''}<h4>Fråga till exempel</h4><div class="p-sug">${s.map(([l], i) => `<button type="button" class="mk-b liten" data-p2="sug" data-i2="${i}">${esc(l)}</button>`).join('')}</div>${canApi() ? '' : '<p class="p-not">Claude är inte kopplad till KC än. Tills dess öppnas frågan i Claude-appen. <button type="button" class="mk-b liten" data-opensetup>Koppla Claude</button></p>'}</div>`;
  }
  return `<div class="p-cl">${T.msgs.map((m, mi) => {
    if (m.role === 'user') return `<h3>${esc(m.show || m.content)}</h3>`;
    const { body, acts } = m.parsed ||= split(m.content), gor = acts.filter(a => a.type !== 'draft'), kvar = gor.filter(a => !a.done);
    return `<div class="p-a">${md(body)}</div>${acts.map((a, ai) => `<div class="p-act ${a.done ? 'klar' : ''}"><small>${ACT[a.type]}</small><div><b>${esc(a.b.titel)}</b><span class="${a.type === 'draft' ? 'utk' : ''}">${esc(a.b.text)}</span></div><button type="button" class="mk-b liten" data-p2="act" data-a="${mi}:${ai}">${a.done ? a.angra ? 'Ångra' : 'Klart' : a.type === 'draft' ? 'Kopiera' : 'Gör det'}</button></div>`).join('')}${kvar.length > 1 ? `<button type="button" class="mk-b mork" data-p2="allt" data-a="${mi}">Gör alla ${{ 2: 'två', 3: 'tre', 4: 'fyra', 5: 'fem' }[kvar.length] || kvar.length}</button>` : ''}`;
  }).join('')}${T.busy ? '<div class="p-vanta" role="status">Claude tänker</div>' : ''}</div>`;
}
export function claudeSida() {
  const c = ctx(), l = oppna(true).length;
  return `<div class="p-s"><h4>Claude ser</h4><div class="p-v1">${ic('lasa', 18)}<span>${esc(cap(c.label || 'KC'))}</span></div><div class="p-v1">${ring('nasta', 18)}<span>${antal(l, 'öppen uppgift', 'öppna uppgifter')}</span></div><div class="p-v1">${ic('vecka', 18)}<span>Kalendern en vecka fram</span></div><p>Inget ändras förrän du säger till. Allt som ändras i KC går att ångra.</p>${knappar(T.msgs.length ? '<button type="button" class="mk-b" data-p2="borja">Börja om</button>' : '', T.msgs.length ? '<button type="button" class="mk-b" data-p2="panel">Visa bredvid</button>' : '')}</div>`;
}

// ---------- klick ----------
export function klick(e, valj) {
  const t = e.target.closest('[data-p2], [data-pt], [data-pv]'); if (!t) return false;
  const inp = () => document.getElementById('pInput').focus();
  if (t.dataset.pt) { TYP = t.dataset.pt; P.rita(); inp(); return true; }
  if (t.dataset.pv) { const k = t.dataset.pv; satt(k, t.getAttribute('aria-checked') !== 'true'); return true; }
  const a = t.dataset.p2, i = +t.dataset.i2;
  if (a === 'oppna') valj();
  else if (a === 'uppg') { P.stang(); import('../ui.js').then(m => m.openTask(t.dataset.id)); }
  else if (a === 'klar') { toggleDone(t.dataset.id); P.rita(); inp(); }
  else if (a === 'nyperson' || a === 'nyproj') { const q = P.text(); let p = null; if (a === 'nyperson') { const h = document.querySelector('#pSide h3')?.textContent; p = people().find(x => (x.name || x.email) === h); } nollstall(); if (p) { D.person = { name: p.name, email: p.email || '' }; man.person = true; const g = projektFor(D.person); if (g.length === 1) D.tags = g; } else if (t.dataset.tag) { D.tags = [t.dataset.tag]; man.tags = true; } P.text(''); P.lage('fanga'); }
  else if (a === 'spara') nySpara(false);
  else if (a === 'hela') { const d = D; P.stang(); openEvent(null, null, { title: rubrik(d), date: d.due || todayStr(), time: d.clock }); }
  else if (a === 'sug') { const s = (T.pinned ? SUGGEST._item : SUGGEST[S.route.view] || SUGGEST.idag)[i]; ask(s[1], s[0]); }
  else if (a === 'tips') { const x = hem()[i]; if (x?.fraga) ask(x.fraga, x.knapp + ': ' + x.text); else if (x?.till) { P.stang(); go(x.till); } else if (x?.gor) { t.disabled = true; (async () => { const bak = []; for (const g of x.gor) if (giltig(g)) bak.push(await utfor(g)); angra('Gjort', async () => { for (const f of bak.reverse()) await f(); P.rita(); }); refresh(); P.rita(); })().catch(er => { toast('Gick inte, ' + er.message); P.rita(); }); } }
  else if (a === 'act') { const [mi, ai] = t.dataset.a.split(':').map(Number); t.disabled = true; doAct(mi, ai).then(() => { P.rita(); refresh(); }); }
  else if (a === 'allt') { const mi = +t.dataset.a, l = T.msgs[mi].parsed.acts; t.disabled = true; (async () => { for (let j = 0; j < l.length; j++) if (l[j].type !== 'draft' && !l[j].done) await doAct(mi, j); P.rita(); refresh(); })(); }
  else if (a === 'borja') { T.msgs = []; T.pinned = null; P.rita(); inp(); }
  else if (a === 'panel') { P.stang(); oppnaPanel(); }
  return true;
}
