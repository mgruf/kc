/* KC på Mac och liggande iPad: Idag i tre spalter. Dagen, det jag ska göra, och allt runt omkring.
   Varje möte och varje uppgift står på ett ställe. Det man dolt under Anpassa är fortfarande dolt (samma lagring som rutorna). */
import { S, esc, WX, week, todayStr, ymd, addDays, cfgProjects, visible } from '../core.js';
import { vanor, vanorHtml } from '../vanor.js';
import { icon } from '../icons.js';
import { ic, sq, cap, dagord, antal } from '../mob/bas.js';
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
const sek = (h, inn, lank = '') => inn ? `<section class="id-s"><header><h2>${h}</h2>${lank}</header>${inn}</section>` : '';
const till = (href, txt) => `<a class="id-l" href="#/${href}">${txt}</a>`;

export function html({ dold, mf, qi, kvall, privat, brand, brandRad, projekt, filer }) {
  const now = new Date(), t = todayStr(), w = S.weather, h = now.getHours(), g = idagGrupper(), ink = dold('inbox') ? [] : beslut();
  const visade = new Set([...g.fokus, ...g.ocksa, ...g.folj].map(x => x.id)), brandU = brand.filter(x => x.kind === 'task' && !visade.has(x.t.id)).map(x => x.t), brandO = brand.map(brandRad).join('');
  const vald = g.d.fokus.length, o = { tid: true, vy: 'idag' };
  const gor = `${stapel()}${g.fokus.map(x => rad(x, o)).join('') || '<p class="mk-tom">Inget för i dag.</p>'}${g.ocksa.length ? `<a class="id-mer" href="#/uppgifter/idag">${antal(g.ocksa.length, 'uppgift till i dag', 'uppgifter till i dag')}${ic('chev', 15, 2)}</a>` : ''}`;
  const fodda = dold('bday') ? [] : (S.data?.birthdays || []).filter(b => b.date >= t && b.date <= ymd(addDays(now, 14))).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);
  const insp = cfgProjects().filter(visible).flatMap(p => (p.shootDays || []).filter(d => d.date > t && d.date <= ymd(addDays(now, 14))).map(d => ({ p, d }))).sort((a, b) => a.d.date.localeCompare(b.d.date))[0];
  const runt = `${w ? `<div class="id-r lugn"><i>${ic('sol', 20)}</i><span><b>${grad(w.temp)} och ${esc((WX(w.code) || '').toLowerCase())}</b><small>${esc([w.place, w.days?.[1] ? `i morgon ${grad(w.days[1].min)} till ${grad(w.days[1].max)}` : ''].filter(Boolean).join(', '))}</small></span></div>` : ''}${fodda.map(b => `<a class="id-r" href="#/kalender/dag/${b.date}"><i>${icon('gift', 20)}</i><span><b>${esc(/fyller/i.test(b.title) ? b.title : b.title.replace(/s?\s+födelsedag$/i, '') + ' fyller år')}</b><small>${cap(dagord(b.date))}</small></span></a>`).join('')}${insp ? `<a class="id-r" href="#/projekt/${encodeURIComponent(insp.p.tag)}/produktion"><i>${sq(insp.p.tag, 13)}</i><span><b>${esc(insp.p.name)}, inspelningsdag ${esc(insp.d.day)}</b><small>${cap(dagord(insp.d.date))}</small></span></a>` : ''}`;
  const val = [['quote', 'Citatet'], ['inbox', 'Ta ställning till'], ['wait', 'Följ upp'], ['vanor', 'Vanor'], ['bday', 'Födelsedagar'], ['notes', 'Senaste anteckningar'], ...(filer ? [['files', 'Senaste filer']] : []), ...projekt.map(p => ['p-' + p.tag, p.name])];
  return `<div class="mk id"><div class="id-i"><header class="id-h"><div><h1>${halsning(h)}, ${esc(S.data?.me || 'Mathias')}</h1>${qi && !dold('quote') ? `<p class="id-c"><q>${esc(qi[0])}</q> ${esc(qi[1])}</p>` : ''}</div><span>Vecka ${week(now)}</span>${kvall ? '<button type="button" class="mk-b mork" data-endday>Avsluta dagen</button>' : ''}
      <details class="tpopts"><summary title="Anpassa Idag" aria-label="Anpassa Idag">⋯</summary><div class="tpop">${val.map(([k, l]) => `<label class="id-val"><input type="checkbox" data-idvisa="${esc(k)}" ${dold(k) ? '' : 'checked'}>${esc(l)}</label>`).join('')}</div></details></header>
    <div class="id-sp"><div class="id-dag">${dagpanel()}</div>
    <div class="id-gor">${mf}${sek(vald ? 'Tre saker i dag' : 'Mitt förslag för i dag', gor, !vald && g.fokus.length ? `<button type="button" class="mk-b liten" data-m="u-tatre">${g.fokus.length === 1 ? 'Ta den' : `Ta dessa ${{ 2: 'två', 3: 'tre' }[g.fokus.length]}`}</button>` : '')}${sek('Brinner', brandO + brandU.map(x => rad(x, { vy: 'idag' })).join(''))}${sek('Ta ställning till', ink.slice(0, 5).map(stallning).join(''), ink.length > 5 ? till('inkorg', `Alla ${ink.length}`) : ink.length ? till('inkorg', 'Inkorgen') : '')}</div>
    <div class="id-runt">${dold('wait') ? '' : sek('Följ upp', g.folj.slice(0, 5).map(x => rad(x, { folj: true, vy: 'idag' })).join(''), g.folj.length > 5 ? till('uppgifter/andra', `Alla ${g.folj.length}`) : '')}${privat && !dold('vanor') ? sek('Vanor', vanorHtml()) : ''}${sek('Runt omkring', runt)}</div></div></div></div>`;
}
export function bind(el, { satt }) {
  bindDag(el, { kind: 'idag' });
  el.querySelectorAll('[data-idvisa]').forEach(x => x.onchange = () => { OPPEN = true; satt(x.dataset.idvisa, !x.checked); });
  const d = el.querySelector('.id-h details'); if (d) { d.open = OPPEN; d.addEventListener('toggle', () => { OPPEN = d.open; }); }
  el.querySelectorAll('[data-idupp]').forEach(b => b.onclick = () => import('../ui.js').then(m => m.openTask(b.dataset.idupp)));
}
let OPPEN = false;
document.addEventListener('pointerdown', e => { if (!OPPEN || e.target.closest('.id-h details')) return; OPPEN = false; document.querySelector('.id-h details')?.removeAttribute('open'); });
