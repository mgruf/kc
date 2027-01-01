/* KC på Mac och liggande iPad: Idag i tre spalter. Dagen, det jag ska göra, och allt runt omkring.
   Varje möte och varje uppgift står på ett ställe. Det man dolt under Anpassa är fortfarande dolt (samma lagring som rutorna). */
import { S, esc, WX, week, todayStr, ymd, addDays, cfgProjects, visible } from '../core.js';
import { vanor, vanorHtml } from '../vanor.js';
import { icon } from '../icons.js';
import { ic, sq, cap, dagord, antal, angra } from '../mob/bas.js';
import { saker } from '../mob/inkorg.js';
import { dagpanel, rad, stapel, idagGrupper, bind as bindDag } from './uppg.js';

const halsning = h => h < 5 ? 'God natt' : h < 10 ? 'God morgon' : h < 17 ? 'Hej' : h < 22 ? 'God kväll' : 'God natt';
const SORT = { inbjudan: ['Inbjudan', 'vecka', '#E5484D'], meddelande: ['Meddelande', 'andra', '#0B8457'], uppgift: ['Uppgift', 'upp', '#2F6FE0'], anteckning: ['Anteckning', 'ant', '#B98400'], sparat: ['Länk', 'lank', '#7A5AC8'] };
const grad = x => `${Math.round(x) < 0 ? '−' : ''}${Math.abs(Math.round(x))}°`;
/** Det som väntar på ett beslut. Samma räkning som siffran vid Inkorg. */
const beslut = () => saker().filter(x => x.sort !== 'anteckning' || x.apple);
const stallning = x => {
  const [namn, i, c] = SORT[x.sort], inn = `<i style="color:${c}">${ic(i, 20)}</i><span><b>${esc(x.titel)}</b><small>${esc(x.sort === 'uppgift' || x.sort === 'anteckning' ? `${namn}, ${x.sub[0].toLowerCase() + x.sub.slice(1)}` : x.sub || namn)}</small></span>`;
  return x.sort === 'uppgift' ? `<button type="button" class="id-r" data-idupp="${esc(x.id)}">${inn}</button>` : x.sort === 'sparat' && x.url ? `<a class="id-r" href="${esc(x.url)}" target="_blank" rel="noopener">${inn}</a>` : `<a class="id-r" href="${x.sort === 'anteckning' ? '#/anteckning/' + encodeURIComponent(x.id) : '#/inkorg'}">${inn}</a>`;
};
const till = (href, txt) => `<a class="id-l" href="#/${href}">${txt}</a>`;

/* ---------- delarna: plats (k), ordning (n), storlek (z), färg (c) och dold (h) sparas per del ----------
   Platserna är över spalterna (t), de tre spalterna (1 till 3) och under spalterna (b). I spalterna styr storleken
   hur mycket som visas, över och under styr den bredden. */
const PLATS = ['t', '1', '2', '3', 'b'];
const BAS = { cal: '1', todo: '2', need: '2', inbox: '2', wait: '3', vanor: '3', runt: '3', notes: 'b', files: 'b' };
const ORDN = Object.keys(BAS);
const STL = { s: 'Liten', m: 'Mellan', l: 'Stor' };
const FARG = [['', 'Ingen färg'], ['sand', 'Sand'], ['salvia', 'Salvia'], ['dimma', 'Dimma'], ['rosa', 'Rosa'], ['lila', 'Lila']];
let EDIT = false;
export const redigerar = () => EDIT;
const bred = k => k === 't' || k === 'b';
/** Var varje del ligger, i ordning per plats. Ren funktion. */
export function placera(ids, l) {
  const ut = Object.fromEntries(PLATS.map(k => [k, []]));
  ids.forEach((id, i) => { const x = l[id] || {}, o = ORDN.indexOf(id); ut[PLATS.includes(x.k) ? x.k : BAS[id] || 'b'].push({ id, n: x.n ?? 100 + (o < 0 ? 50 + i : o) }); });
  PLATS.forEach(k => { ut[k] = ut[k].sort((a, b) => a.n - b.n).map(x => x.id); });
  return ut;
}
/** Nya platser när en del flyttas med pilarna. null = går inte längre åt det hållet. */
export function flytta(ut, id, a) {
  const u = structuredClone(ut), k = PLATS.find(x => u[x].includes(id)), i = u[k].indexOf(id), ta = () => u[k].splice(i, 1);
  if (bred(k)) {
    if (a === 'left' || a === 'right') { const j = i + (a === 'left' ? -1 : 1); if (j < 0 || j >= u[k].length) return null; ta(); u[k].splice(j, 0, id); return u; }
    if (k === 't' && a === 'down') { ta(); u[1].unshift(id); return u; }
    if (k === 'b' && a === 'up') { ta(); u[1].push(id); return u; }
    return null;
  }
  if (a === 'left' || a === 'right') { const m = String(+k + (a === 'left' ? -1 : 1)); if (!['1', '2', '3'].includes(m)) return null; ta(); u[m].splice(Math.min(i, u[m].length), 0, id); return u; }
  const j = i + (a === 'up' ? -1 : 1); ta();
  if (j < 0) u.t.push(id); else if (j > u[k].length) u.b.unshift(id); else u[k].splice(j, 0, id);
  return u;
}

export function html({ dold, lay, mf, qi, kvall, privat, brand, brandRad, projekt, projRuta, anteckningar, filer }) {
  const now = new Date(), t = todayStr(), w = S.weather, h = now.getHours(), g = idagGrupper(), ink = beslut();
  const st = id => STL[lay[id]?.z] ? lay[id].z : 'm', antalRader = (id, s, m) => ({ s, m, l: 99 })[st(id)];
  const visade = new Set([...g.fokus, ...g.ocksa, ...g.folj].map(x => x.id)), brandU = brand.filter(x => x.kind === 'task' && !visade.has(x.t.id)).map(x => rad(x.t, { vy: 'idag' })), brandO = brand.map(brandRad).filter(Boolean);
  const vald = g.d.fokus.length, o = { tid: true, vy: 'idag' };
  const allt = [...g.fokus, ...g.ocksa], syns = allt.slice(0, { s: 1, m: Math.max(1, g.fokus.length), l: 99 }[st('todo')]), kvar = allt.length - syns.length;
  const gor = `${stapel()}${syns.map(x => rad(x, o)).join('') || '<p class="mk-tom">Inget för i dag.</p>'}${kvar ? `<a class="id-mer" href="#/uppgifter/idag">${antal(kvar, 'uppgift till i dag', 'uppgifter till i dag')}${ic('chev', 15, 2)}</a>` : ''}`;
  const fodda = dold('bday') ? [] : (S.data?.birthdays || []).filter(b => b.date >= t && b.date <= ymd(addDays(now, 14))).sort((a, b) => a.date.localeCompare(b.date)).slice(0, antalRader('runt', 1, 3));
  const insp = cfgProjects().filter(visible).flatMap(p => (p.shootDays || []).filter(d => d.date > t && d.date <= ymd(addDays(now, 14))).map(d => ({ p, d }))).sort((a, b) => a.d.date.localeCompare(b.d.date))[0];
  const runt = `${w ? `<div class="id-r lugn"><i>${ic('sol', 20)}</i><span><b>${grad(w.temp)} och ${esc((WX(w.code) || '').toLowerCase())}</b><small>${esc([w.place, w.days?.[1] ? `i morgon ${grad(w.days[1].min)} till ${grad(w.days[1].max)}` : ''].filter(Boolean).join(', '))}</small></span></div>` : ''}${fodda.map(b => `<a class="id-r" href="#/kalender/dag/${b.date}"><i>${icon('gift', 20)}</i><span><b>${esc(/fyller/i.test(b.title) ? b.title : b.title.replace(/s?\s+födelsedag$/i, '') + ' fyller år')}</b><small>${cap(dagord(b.date))}</small></span></a>`).join('')}${insp ? `<a class="id-r" href="#/projekt/${encodeURIComponent(insp.p.tag)}/produktion"><i>${sq(insp.p.tag, 13)}</i><span><b>${esc(insp.p.name)}, inspelningsdag ${esc(insp.d.day)}</b><small>${cap(dagord(insp.d.date))}</small></span></a>` : ''}`;
  // [namn, innehåll, länk i rubriken]. Dagen har egen rubrik.
  const nI = antalRader('inbox', 2, 5), nW = antalRader('wait', 2, 5), D = {
    cal: ['Dagen', dagpanel()],
    todo: [vald ? 'Tre saker i dag' : 'Mitt förslag för i dag', gor, !vald && g.fokus.length ? `<button type="button" class="mk-b liten" data-m="u-tatre">${g.fokus.length === 1 ? 'Ta den' : `Ta dessa ${{ 2: 'två', 3: 'tre' }[g.fokus.length]}`}</button>` : ''],
    need: ['Brinner', [...brandO, ...brandU].slice(0, antalRader('need', 2, 7)).join('')],
    inbox: ['Ta ställning till', ink.slice(0, nI).map(stallning).join(''), ink.length > nI ? till('inkorg', `Alla ${ink.length}`) : till('inkorg', 'Inkorgen')],
    wait: ['Följ upp', g.folj.slice(0, nW).map(x => rad(x, { folj: true, vy: 'idag' })).join(''), g.folj.length > nW ? till('uppgifter/andra', `Alla ${g.folj.length}`) : ''],
    ...(privat ? { vanor: ['Vanor', vanorHtml()] } : {}),
    runt: ['Runt omkring', runt],
    notes: ['Senaste anteckningar', anteckningar(antalRader('notes', 2, 4) > 9 ? 9 : antalRader('notes', 2, 4)), till('anteckningar', 'Alla')],
    ...(filer ? { files: ['Senaste filer', filer] } : {}),
    ...Object.fromEntries(projekt.map(p => ['p-' + p.tag, [p.name, projRuta(p, st('p-' + p.tag)), '']])),
  };
  const del = id => {
    const [namn, inn, lank = ''] = D[id], hid = dold(id); if (!EDIT && (hid || !inn)) return '';
    const c = lay[id]?.c || '', z = st(id);
    const verk = EDIT ? `<div class="id-verk"><b title="Dra för att flytta">${icon('grip', 15)}${esc(namn)}</b><span class="id-pil">${[['left', 'vänster', 180], ['up', 'upp', -90], ['down', 'ned', 90], ['right', 'höger', 0]].map(([a, l, v]) => `<button type="button" data-da="${a}" title="Flytta ${l}" aria-label="Flytta ${esc(namn)} ${l}"><i style="transform:rotate(${v}deg)">${ic('chev', 15, 2.2)}</i></button>`).join('')}</span>
      <span class="id-stl" role="group" aria-label="Storlek">${Object.entries(STL).map(([k, l]) => `<button type="button" data-dz="${k}" class="${z === k ? 'on' : ''}" aria-pressed="${z === k}">${l}</button>`).join('')}</span>
      <span class="id-farg" role="group" aria-label="Färg">${FARG.map(([k, l]) => `<button type="button" data-dc="${k}" data-tint="${k}" class="${c === k ? 'on' : ''}" aria-pressed="${c === k}" title="${l}" aria-label="${l}"></button>`).join('')}</span>
      <button type="button" class="id-doljk" data-dh>${hid ? 'Visa' : 'Dölj'}</button></div>` : '';
    return `<section class="id-s id-del z-${z} ${id === 'cal' ? 'id-cal' : ''} ${hid ? 'dold' : ''}" data-blk="${esc(id)}" ${c ? `data-tint="${c}"` : ''} ${EDIT ? 'draggable="true"' : ''}>${verk}<div class="id-in" ${EDIT ? 'inert' : ''}>${id === 'cal' ? inn : `<header><h2>${esc(namn)}</h2>${lank}</header>${inn || '<p class="mk-tom">Syns när det finns något att visa.</p>'}`}</div></section>`;
  };
  const ut = placera(Object.keys(D), lay); UT = ut;
  const zon = (k, fore = '') => { const inn = ut[k].map(del).join(''); return bred(k) && !inn && !EDIT ? '' : `<div class="id-z ${bred(k) ? 'id-bred' : 'id-sp' + k}" data-zon="${k}">${EDIT && bred(k) ? `<p class="id-tips">${k === 't' ? 'Över spalterna' : 'Under spalterna'}. Här styr storleken bredden.</p>` : ''}${fore}${inn}${EDIT && !inn ? '<p class="id-slapp">Släpp här</p>' : ''}</div>`; };
  const val = [['quote', 'Citatet'], ...Object.entries(D).map(([k, d]) => [k, k === 'todo' ? 'Dagens uppgifter' : d[0]]), ['bday', 'Födelsedagar']];
  return `<div class="mk id ${EDIT ? 'redig' : ''}"><div class="id-i"><header class="id-h"><div><h1>${halsning(h)}, ${esc(S.data?.me || 'Mathias')}</h1>${qi && !dold('quote') ? `<p class="id-c"><q>${esc(qi[0])}</q> ${esc(qi[1])}</p>` : ''}</div>${EDIT ? '<button type="button" class="mk-b" data-idater>Återställ</button><button type="button" class="mk-b mork" data-idklar>Klar</button>' : `<span>Vecka ${week(now)}</span>${kvall ? '<button type="button" class="mk-b mork" data-endday>Avsluta dagen</button>' : ''}
      <details class="tpopts"><summary title="Anpassa Idag" aria-label="Anpassa Idag">⋯</summary><div class="tpop"><button type="button" class="tpop-b" data-idredig>Flytta och ändra rutorna</button>${val.map(([k, l]) => `<label class="id-val"><input type="checkbox" data-idvisa="${esc(k)}" ${dold(k) ? '' : 'checked'}>${esc(l)}</label>`).join('')}</div></details>`}</header>
    ${zon('t')}<div class="id-sp">${zon('1')}${zon('2', mf)}${zon('3')}</div>${zon('b')}</div></div>`;
}
let UT = null;
function bindRedig(el, { las, spara }) {
  const rita = f => { const l = structuredClone(las()); f(l); spara(l); };
  const skriv = u => rita(l => PLATS.forEach(k => u[k].forEach((id, n) => { l[id] = { ...(l[id] || {}), k, n }; })));
  const fokus = (id, q) => document.querySelector(`[data-blk="${CSS.escape(id)}"] ${q}`)?.focus({ preventScroll: true });
  el.querySelector('[data-idredig]')?.addEventListener('click', () => { EDIT = true; OPPEN = false; spara(null); });
  if (!EDIT) return;
  el.querySelector('[data-idklar]').onclick = () => { EDIT = false; spara(null); };
  el.querySelector('[data-idater]').onclick = () => { const bak = structuredClone(las()); spara({}); angra('Rutorna är återställda', () => spara(bak)); };
  el.querySelectorAll('[data-blk]').forEach(b => {
    const id = b.dataset.blk;
    b.querySelector('.id-verk').onclick = e => {
      const k = e.target.closest('button'); if (!k) return; const d = k.dataset;
      if (d.da) { const u = flytta(UT, id, d.da); if (u) skriv(u); return fokus(id, `[data-da="${d.da}"]`); }
      if (d.dz) { rita(l => { l[id] = { ...(l[id] || {}), z: d.dz }; }); return fokus(id, `[data-dz="${d.dz}"]`); }
      if ('dc' in d) { rita(l => { l[id] = { ...(l[id] || {}), c: d.dc || undefined }; }); return fokus(id, `[data-dc="${d.dc}"]`); }
      rita(l => { l[id] = { ...(l[id] || {}), h: !b.classList.contains('dold') }; }); fokus(id, '[data-dh]');
    };
    b.addEventListener('dragstart', e => { DRAS = id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/kc-del', id); setTimeout(() => b.classList.add('dras'), 0); });
    b.addEventListener('dragend', () => { DRAS = null; el.querySelectorAll('.dras, .fore, .over').forEach(x => x.classList.remove('dras', 'fore', 'over')); });
  });
  el.querySelectorAll('[data-zon]').forEach(z => {
    // Delen hamnar före den första del vars mitt ligger efter pekaren.
    const fore = e => [...z.querySelectorAll(':scope > [data-blk]')].filter(b => b.dataset.blk !== DRAS).find(b => { const r = b.getBoundingClientRect(); return bred(z.dataset.zon) ? e.clientY < r.bottom && e.clientX < r.left + r.width / 2 || e.clientY < r.top : e.clientY < r.top + r.height / 2; });
    z.addEventListener('dragover', e => { if (!DRAS) return; e.preventDefault(); el.querySelectorAll('.fore, .over').forEach(x => x.classList.remove('fore', 'over')); const f = fore(e); (f || z).classList.add(f ? 'fore' : 'over'); });
    z.addEventListener('drop', e => { if (!DRAS) return; e.preventDefault(); const f = fore(e)?.dataset.blk, u = structuredClone(UT), id = DRAS; DRAS = null; PLATS.forEach(k => { u[k] = u[k].filter(x => x !== id); }); const l = u[z.dataset.zon]; l.splice(f ? l.indexOf(f) : l.length, 0, id); skriv(u); });
  });
}
let DRAS = null;
export function bind(el, { satt, las, spara }) {
  bindRedig(el, { las, spara });
  bindDag(el, { kind: 'idag' });
  el.querySelectorAll('[data-idvisa]').forEach(x => x.onchange = () => { OPPEN = true; satt(x.dataset.idvisa, !x.checked); });
  const d = el.querySelector('.id-h details'); if (d) { d.open = OPPEN; d.addEventListener('toggle', () => { OPPEN = d.open; }); }
  el.querySelectorAll('[data-idupp]').forEach(b => b.onclick = () => import('../ui.js').then(m => m.openTask(b.dataset.idupp)));
}
let OPPEN = false;
document.addEventListener('pointerdown', e => { if (!OPPEN || e.target.closest('.id-h details')) return; OPPEN = false; document.querySelector('.id-h details')?.removeAttribute('open'); });
