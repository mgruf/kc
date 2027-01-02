/* KC på telefonen: Uppgifter. Fyra flikar (I dag, Listor, Projekt, Personer) och listorna bakom dem.
   I dag ställer vald tid mot ledig tid och säger vad man börjar med och varför. Sortera tar en uppgift i taget. */
import { S, api, people, emit, statuses, statusOf, ctxOf, allContexts, setCtxLine, setMetaLine, metaLine, deadlineOf, egnaListor, samla, visible, blocks, quadOf, QUAD, addWorkdays, workdaysSince, threadOf, personByKey, firstName, projects, isArchived, tagColor, MONTHS, monday, TAG_RE } from '../core.js';
import { taskHoursOf } from '../plan.js';
import { recurOf, labelRule } from '../recur.js';
import { pref, setPref } from '../ui.js';
import { viewTasks, viewTitle, cfg, reopen, recDlg, setRecur } from '../views/uppgifter.js';
import { topp, sokB, under, seg, rub, mer, btn, ic, ring, sq, cic, lic, quad, ava, bock, akt, fraga, valj, angra, kvitto, cap, dagord, dagen_, kortdag, kl, tim, antal, proj, projNamn, esc, toast, ymd, parseYmd, addDays, todayStr } from './bas.js';
import { arInkorg, find, oppna, mina, personOf, pkey, nastaMote, mig, andra, uppfoljning, dagFor, kommande, sortera, inkorg, aterkommande, pagaende, poang, skal, ledigt, foreslaDag, dagen, produktioner, registret, projektFor, listaFor, radMedStatus, spara, satt, taBort, cleanTitle, statusId, nara, medTag } from './data.js';
import { tolka, tidText } from './tolka.js';
import * as ny from './ny.js';
import { projektRuta } from '../nyttprojekt.js';
import { valjKnapp, nollstall, valjer, valjSida } from './valj.js';
import { statusarSida, kontexterSida, smartIkon } from './listor.js';

const FLIKAR = [['uppgifter/idag', 'I dag'], ['uppgifter/listor', 'Listor'], ['uppgifter/projekt', 'Projekt'], ['uppgifter/personer', 'Personer']];
const ALIAS = { fokus: 'idag', vantar: 'status:vantar', granska: 'sortera', 'status:ingen': 'inkorg', planerade: 'kommande', svara: 'kontext:Svara' };
const A = s => encodeURIComponent(s);

// ---------- raden ----------
const tidH = t => metaLine(t, 'Tid') ? tim(taskHoursOf(t)) : '';
/** o = { sub, hot, right, knapp, ring, pers, dag }. Utan sub visas skälet. */
function rad(t, o = {}) {
  const s = o.sub !== undefined ? { txt: o.sub, hot: o.hot } : skal(t), p = o.pers === false ? null : personOf(t), done = !!S.done[t.id];
  const right = o.right ?? tidH(t);
  return `<div class="m-u ${s.txt ? '' : 'tat'} ${done ? 'klar' : ''}" data-id="${esc(t.id)}">${o.ring === false ? '' : bock(t)}<button type="button" class="m-ut" data-m="opp" data-id="${esc(t.id)}">${o.sq === false ? '' : sq(proj(t)) || '<i class="m-sq tom"></i>'}<span><b>${esc(cleanTitle(t.title))}</b>${s.txt ? `<small class="${s.hot ? 'rod' : ''}">${esc(s.txt)}</small>` : ''}</span>${right ? `<em>${esc(right)}</em>` : ''}</button>${o.knapp || (p ? ava(p, 28) : '')}</div>`;
}
const lista = (l, o) => `<div class="m-us">${l.map(t => rad(t, typeof o === 'function' ? o(t) : o)).join('')}</div>`;
const grupp = (namn, l, o, right = '') => l.length ? `<section>${rub(namn, right)}${lista(l, o)}</section>` : '';
const tomt = (i, a, b, knapp = '') => `<section class="m-kort m-tomt">${i}<b>${a}</b><span>${b}</span>${knapp}</section>`;
const huvud = cur => topp('Uppgifter') + seg(FLIKAR, 'uppgifter/' + cur, 'fyra');

// ---------- I dag ----------
let VISA = 6;
function idag() {
  const d = dagen(), alla = d.valt, led = d.ledigt, over = led !== null && d.timmar > led + .01; let sum = 0;
  const utan = new Set(); alla.forEach(t => { sum += taskHoursOf(t); if (led !== null && sum > led + .01) utan.add(t.id); });
  const max = Math.max(led || 0, d.timmar) || 1;
  const stapel = alla.length ? `<div class="u-st" aria-hidden="true">${alla.slice(0, 14).map(t => `<i class="${utan.has(t.id) ? 'over' : ''}" style="flex:${taskHoursOf(t) / max};--c:${proj(t) ? tagColor(proj(t)) : 'var(--m-ring)'}"></i>`).join('')}${led !== null && !over ? `<i class="ledig" style="flex:${Math.max(0, led - d.timmar) / max}"></i>` : ''}</div>` : '';
  const tid = `<div class="u-tid"><div><b>${led === null ? 'Ledig dag' : led < .5 ? 'Ingen ledig tid kvar i dag' : tim(led, true) + ' ledigt i dag'}</b>${alla.length ? `<b class="${over ? 'rod' : ''}">Valt: ${tim(d.timmar, true)}</b>` : ''}</div>${stapel}</div>`;
  const f = d.tre[0], pag = f && statusId(f) === 'pagar', s = f && skal(f), vald = d.fokus.length, trog = pagaende().find(t => workdaysSince(t.updated) >= 3 && pref('m_haller:' + t.id, '') !== todayStr());
  const kort = f ? `<section class="m-kort u-b"><button type="button" class="u-bt" data-m="opp" data-id="${esc(f.id)}"><small>${vald ? 'Börja här' : 'Mitt förslag'}, 1 av ${d.tre.length}${vald ? ' i fokus' : ''}</small><h2>${esc(cleanTitle(f.title))}</h2><p>${[proj(f) && `${sq(proj(f))}${esc(projNamn(proj(f)))}`, s.txt && `<span class="${s.hot ? 'rod' : ''}">${esc(s.txt)}</span>`].filter(Boolean).join('')}</p></button>
    <div class="m-kn">${pag ? btn('Klar', 'u-klar', 'mork', `data-id="${esc(f.id)}"`) : btn(`Börja, ${tim(taskHoursOf(f))}`, 'u-borja', 'mork', `data-id="${esc(f.id)}"`)}${btn('Inte i dag', 'u-intedag', '', `data-id="${esc(f.id)}"`)}</div></section>`
    : tomt(ic('upp', 30), 'Inget som måste göras i dag', sortera().length ? 'Ge något i Inkorgen en status, så föreslår KC tre att börja med.' : 'Njut av det, eller välj något ur Listor.');
  const utanS = t => utan.has(t.id) ? { sub: 'Får inte plats i dag', hot: true } : {};
  el_.innerHTML = `<div class="mob">${topp('Uppgifter', '', valjKnapp([...d.tre, ...d.utanfor]) + sokB) + seg(FLIKAR, 'uppgifter/idag', 'fyra')}${tid}${kort}
    ${d.tre.length > 1 ? grupp(vald ? 'Också i fokus' : 'Sedan', d.tre.slice(1), {}) : ''}${!vald && d.tre.length ? btn(d.tre.length === 1 ? 'Ta den' : `Ta dessa ${{ 2: 'två', 3: 'tre' }[d.tre.length]}`, 'u-tatre', 'bred') : ''}
    ${trog ? `<section class="m-kort u-fr"><b>Håller du fortfarande på med ${esc(cleanTitle(trog.title))}?</b><p>Den har varit orörd i ${workdaysSince(trog.updated)} arbetsdagar.</p><div class="m-kn">${btn('Ja', 'u-haller', '', `data-id="${esc(trog.id)}"`)}${btn('Lägg tillbaka', 'u-tillbaka', '', `data-id="${esc(trog.id)}"`)}</div></section>` : ''}
    ${grupp('Utanför fokus', d.utanfor.slice(0, VISA), t => ({ ...utanS(t), knapp: btn('Flytta', 'u-flytta', 'liten', `data-id="${esc(t.id)}"`) }))}${d.utanfor.length > VISA ? btn(`Visa ${d.utanfor.length - VISA} till`, 'u-fler', 'tyst bred') : ''}
    <div class="u-sl">${andra().nu.length ? mer('Följ upp i dag', andra().nu.length, 'uppgifter/andra') : ''}${sortera().length ? mer(`${sortera().length} i Inkorgen utan status`, '<b>Sortera</b>', 'uppgifter/sortera') : ''}</div></div>`;
}
let el_ = null;

// ---------- Listor ----------
function listor() {
  const ik = inkorg(), m = mig(), at = aterkommande(), k = kommande(), e = mina(), bl = m.filter(blocks).length, nd = k.map(deadlineOf).filter(Boolean).sort()[0], q0 = e.filter(t => quadOf(t) === 0).length, all = oppna();
  const l = (n, col, namn, sub, x, href, hot) => `<a class="u-l" href="#/uppgifter/${href}">${lic(n, col)}<span><b>${namn}</b><small class="${hot ? 'rod' : ''}">${sub}</small></span><em>${x}</em>${ic('chev', 18)}</a>`;
  const egna = (cfg().smart || []).filter(x => x.visa !== false), per = id => all.filter(t => statusId(t) === id).length, cn = {}; all.forEach(t => ctxOf(t).forEach(c => cn[c.toLowerCase()] = (cn[c.toLowerCase()] || 0) + 1));
  el_.innerHTML = `<div class="mob">${huvud('listor')}<nav class="u-ls" aria-label="Listor">
    ${l('inkorg', '#00809C', 'Inkorg', ik.alla.length ? 'Saknar status' : 'Allt har en status', ik.alla.length, 'inkorg')}
    ${l('mig', '#C2321C', 'Andra väntar på mig', bl ? `${bl} blockerar någon` : 'Ingen är blockerad', m.length, 'mig', !!bl)}
    ${l('kommande', '#8A2FC4', 'Kommande', nd ? `Nästa deadline ${dagen_(nd)}` : 'Uppgifter med datum', k.length, 'kommande')}
    ${l('aterkommande', '#2E8B57', 'Återkommande', at.utan.length ? `${at.utan.length} saknar hur ofta` : at.med.length ? 'Närmast: ' + esc(cleanTitle(at.med[0].title)) : 'Inget som upprepas', at.alla.length, 'aterkommande')}
    ${l('eisenhower', '#2457D6', 'Eisenhower', q0 ? `${q0} ${q0 === 1 ? 'viktig och brådskande' : 'viktiga och brådskande'}` : 'Inget viktigt som brådskar', e.length, 'eisenhower')}</nav>
    <section>${rub('Egna smarta listor')}<div class="u-eg">${egna.map(x => `<a href="#/uppgifter/${A('smart:' + x.id)}">${smartIkon(x, 22)}<span>${esc(x.name)}</span><em>${viewTasks({ kind: 'smart', val: x.id }).length}</em>${ic('chev', 18)}</a>`).join('')}<button type="button" data-m="ls-smart">${ic('plus', 22)}<span>Ny smart lista</span></button></div></section>
    <section>${rub('Status', '<a href="#/uppgifter/statusar">Ändra</a>')}<div class="u-sg">${statuses().map(x => `<a href="#/uppgifter/${A('status:' + x.id)}">${ring(x.id, 20)}<b>${esc(x.name)}</b><em>${per(x.id)}${x.id === 'pagar' ? ' av 3' : ''}</em></a>`).join('')}</div></section>
    <section>${rub('Kontext', '<a href="#/uppgifter/kontexter">Ändra</a>')}<div class="u-kg">${allContexts().map(c => `<a href="#/uppgifter/${A('kontext:' + c)}" aria-label="${esc(c)}, ${cn[c.toLowerCase()] || 0} uppgifter">${cic(c, 21)}<span>${esc(c)}</span></a>`).join('')}</div></section>
    <div class="u-sl">${mer('Alla uppgifter', all.length, 'uppgifter/alla')}${egna_().length ? mer('Egna listor', egna_().length, 'uppgifter/googlelistor') : ''}${mer('Avklarade', 'två veckor', 'uppgifter/klart')}${viewTasks({ kind: 'senare' }).length ? mer('Visas senare', viewTasks({ kind: 'senare' }).length, 'uppgifter/senare') : ''}</div></div>`;
}
/** Egna listor i Google Tasks, utan inkorgen och det som bara är en status. */
const egna_ = () => egnaListor().filter(l => visible({ mode: l.mode }) && !arInkorg(l.title));
const googlelistor = () => { const all = viewTasks({ kind: 'alla' }); el_.innerHTML = `<div class="mob">${under('Egna listor', 'Listor du har i Google Tasks', 'uppgifter/listor')}<div class="u-eg">${egna_().map(l => `<a href="#/uppgifter/${A('lista:' + l.id)}">${ic('lista', 22)}<span>${esc(l.title.replace(/^[^\p{L}\p{N}]+/u, ''))}</span><em>${all.filter(t => t.listId === l.id).length}</em>${ic('chev', 18)}</a>`).join('')}</div></div>`; };

// ---------- Andra väntar på mig / Jag väntar på andra / Kommande ----------
let MIGF = 'alla';
const har = (t, c) => ctxOf(t).some(x => x.toLowerCase() === c);
function migSida() {
  const all = mig(), F = [['alla', 'Alla', () => true], ['block', 'Blockerar', blocks], ['beslut', 'Beslut', t => har(t, 'beslut')], ['svara', 'Svara', t => har(t, 'svara')]], l = all.filter((F.find(f => f[0] === MIGF) || F[0])[2]);
  const g = new Map(); l.sort((a, b) => poang(b) - poang(a)).forEach(t => { const p = personOf(t), k = pkey(p); if (!g.has(k)) g.set(k, { p, l: [] }); g.get(k).l.push(t); });
  const knapp = t => { const s = statusId(t) === 'pagar' ? ['Fortsätt', 'opp'] : har(t, 'svara') || har(t, 'ringa') ? [har(t, 'ringa') ? 'Ring' : 'Svara', 'u-svara'] : har(t, 'beslut') ? ['Välj', 'opp'] : threadOf(t) || metaLine(t, 'Länk') ? ['Öppna', 'u-oppna'] : ['Börja', 'u-borja']; return btn(s[0], s[1], 'liten', `data-id="${esc(t.id)}"`); };
  const nar = p => { const e = nastaMote(p); if (!e) return ''; const s = ymd(new Date(e.start)); return 'Ni ses ' + (s === todayStr() ? kl(e.start) : dagen_(s)); };
  const sub = t => { const s = skal(t); return s.hot ? { sub: s.txt, hot: true } : { sub: [ctxOf(t)[0] || (statusId(t) === 'pagar' ? 'Pågående' : ''), tidH(t) || (deadlineOf(t) ? 'klart senast ' + dagord(deadlineOf(t)) : '')].filter(Boolean).join(', ') }; };
  const np = [...g.values()].filter(x => x.p).length;
  el_.innerHTML = `<div class="mob">${under('Andra väntar på mig', `${antal(all.length, 'sak', 'saker')}${np ? ', ' + antal(np, 'person', 'personer') : ''}`, 'uppgifter/listor', valjKnapp([...g.values()].flatMap(x => x.l)))}
    <div class="m-chips" role="group" aria-label="Filter">${F.map(([k, n]) => `<button type="button" data-m="u-migf" data-k="${k}" class="${k === MIGF ? 'on' : ''}" aria-pressed="${k === MIGF}">${n}</button>`).join('')}</div>
    ${[...g.values()].map(({ p, l }) => `<section class="u-pg"><header>${p ? `<a href="#/uppgifter/${A('person:' + (p.email || p.name))}">${ava(p, 32)}<b>${esc(p.name)}</b></a><small>${nar(p)}</small>` : '<b>Utan person</b>'}</header>${lista(l, t => ({ ...sub(t), ring: false, pers: false, right: '', knapp: knapp(t) }))}</section>`).join('') || tomt(lic('mig', '#C2321C', 30), MIGF === 'alla' ? 'Ingen väntar på dig' : 'Inget här', 'Uppgifter med en person, kontexterna Svara och Beslut och det som blockerar någon samlas här.')}</div>`;
}
let ANDRA_ALLA = false;
/** Följ upp: allt jag väntar på, eller bara en av statusarna Väntar på och Delegerat. */
function andraSida(id = '') {
  const a = id ? andra(viewTasks({ kind: 'status', val: id }).filter(t => !S.done[t.id])) : andra(), dagar = t => { const n = Math.max(0, Math.round((Date.now() - new Date(t.updated)) / 864e5)); return n ? antal(n, 'dag', 'dagar') : 'i dag'; };
  const vem = t => { const p = personOf(t); return statusId(t) === 'delegerad' ? `Delegerat${p ? ' till ' + p.name : ''}` : p ? `Väntar på ${p.name}` : 'Väntar på svar'; };
  const sen = a.sen.slice(0, ANDRA_ALLA ? 999 : 6), rest = a.sen.length - sen.length;
  el_.innerHTML = `<div class="mob">${under(id ? `${ring(id, 24)}<span>${esc(statuses().find(s => s.id === id)?.name || '')}</span>` : 'Följ upp', `${antal(a.alla.length, 'sak', 'saker')}${a.nu.length ? `, ${a.nu.length} att påminna i dag` : ''}`, 'uppgifter/listor', valjKnapp([...a.nu, ...a.sen, ...a.utan]))}
    ${grupp('Följ upp i dag', a.nu, t => ({ sub: `${vem(t)}, ${dagar(t)}`, right: '', pers: false, knapp: btn('Påminn', 'u-paminn', 'liten', `data-id="${esc(t.id)}"`) }))}
    ${grupp('Senare', sen, t => { const c = uppfoljning(t) || t.due; return { sub: `${statusId(t) === 'delegerad' ? 'Delegerat' : 'Väntar på'}, följ upp ${dagen_(c)}`, right: '' }; })}
    ${rest ? `<button type="button" class="m-mer" data-m="u-andralla"><span>Visa alla</span><em>${rest} till</em>${ic('chev', 18)}</button>` : ''}
    ${grupp('Utan dag för uppföljning', a.utan, t => ({ sub: `${vem(t)}, ${dagar(t)}`, right: '', pers: false, knapp: btn('Välj dag', 'u-check', 'liten', `data-id="${esc(t.id)}"`) }), a.utan.length > 1 ? btn('Sprid ut alla', 'u-sprid', 'lank', `data-s="${id}"`) : '')}
    ${a.alla.length ? '' : tomt(lic('andra', '#B06A00', 30), 'Du väntar inte på någon', 'När du delegerar något eller väntar på svar hamnar det här.')}
    <p class="m-txt">När du lämnar över något föreslår KC uppföljning efter tre arbetsdagar. Tills dess syns det bara här.</p></div>`;
}
function aterkommandeSida() {
  const a = aterkommande(), o = t => { const r = recurOf(t); return { sub: dagFor(t) ? cap(dagord(dagFor(t))) : '', right: '', pers: false, knapp: btn(r ? esc(cap(labelRule(r))) : 'Hur ofta?', 'u-hurofta', 'liten', `data-id="${esc(t.id)}"`) }; };
  el_.innerHTML = `<div class="mob">${under('Återkommande', antal(a.alla.length, 'uppgift', 'uppgifter'), 'uppgifter/listor', valjKnapp(a.alla))}${grupp('Välj hur ofta', a.utan, o)}${a.utan.length ? grupp('Upprepas', a.med, o) : a.med.length ? lista(a.med, o) : ''}${a.alla.length ? '' : tomt(lic('aterkommande', '#2E8B57', 30), 'Inget som upprepas', 'Välj Upprepa på en uppgift så hamnar den här.')}</div>`;
}
let SENARE = false;
function kommandeSida() {
  const l = kommande(), t0 = todayStr(), v1 = ymd(addDays(monday(new Date()), 7)), v2 = ymd(addDays(monday(new Date()), 14)), g = new Map();
  const add = (k, t) => g.set(k, [...(g.get(k) || []), t]); l.forEach(t => { const d = dagFor(t); add(d < v1 ? cap(dagord(d)) : d < v2 ? 'Nästa vecka' : 'Senare', t); });
  const sen = g.get('Senare') || []; g.delete('Senare');
  const o = t => { const d = dagFor(t), dl = deadlineOf(t); return { sub: d >= v1 ? cap(kortdag(d)) : '', right: dl === d ? 'deadline' : tidH(t) }; };
  el_.innerHTML = `<div class="mob">${under('Kommande', antal(l.length, 'uppgift', 'uppgifter') + ' med datum', 'uppgifter/listor', valjKnapp(l))}${[...g].map(([k, x]) => grupp(k, x, o)).join('')}
    ${sen.length ? (SENARE ? grupp('Senare', sen, o) : `<button type="button" class="m-mer luft" data-m="u-senare"><span>Senare</span><em>${sen.length}</em>${ic('chev', 18)}</button>`) : ''}${l.length ? '' : tomt(lic('kommande', '#8A2FC4', 30), 'Inget planerat framåt', 'Uppgifter med dag eller deadline efter i dag visas här.')}</div>`;
}

// ---------- Projekt ----------
/** Faserna som får plats på en rad: grupperade om de är många, aldrig ovanpå varandra. */
export function faser(c) {
  let l = (c?.phases || []).filter(x => !x.milestone && !x.background && x.start).map(x => ({ name: x.name, group: x.group || '', film: x.film, start: x.start, end: x.end || x.start }));
  if (l.length > 5 && l.some(x => x.group)) { const m = new Map(); l.forEach(x => { const k = x.group || x.name, o = m.get(k); if (!o) m.set(k, { ...x, name: k }); else { if (x.start < o.start) o.start = x.start; if (x.end > o.end) o.end = x.end; } }); l = [...m.values()]; }
  const sd = (c?.shootDays || []).map(x => x.date).sort(); if (sd.length && !l.some(x => /insp/i.test(x.name))) l.push({ name: 'Inspelning', start: sd[0], end: sd.at(-1) });
  l.sort((a, b) => a.start.localeCompare(b.start)); let slut = '';
  return l.map(x => ({ ...x, fran: slut && x.start <= slut ? ymd(addDays(parseYmd(slut), 1)) : x.start, insp: /insp/i.test(x.name) })).filter(x => { if (x.fran > x.end) return false; slut = x.end; return true; });
}
const nastaSteg = tag => mina().filter(t => (t.tags || []).includes(tag));
function projektFlik() {
  const reg = registret(), l = produktioner(), now = new Date(), m0 = new Date(now.getFullYear(), now.getMonth(), 1), m3 = new Date(now.getFullYear(), now.getMonth() + 3, 1), W = m3 - m0, px = s => Math.max(0, Math.min(100, (parseYmd(s) - m0) / W * 100));
  let val = pref('m_proj', ''); if (!l.some(p => p.tag === val)) val = l.slice().sort((a, b) => nastaSteg(b.tag).length - nastaSteg(a.tag).length)[0]?.tag || '';
  const c = l.find(p => p.tag === val), oppn = p => p.tasks.filter(t => !S.done[t.id]).length, alla = projects(), av = typ => reg.filter(p => p.typ === typ).map(p => alla.find(x => x.tag === p.tag)).sort((a, b) => a.name.localeCompare(b.name, 'sv')), sma = av('projekt'), omr = av('område'), ovr = alla.filter(p => !p.cfg && !isArchived(p.tag) && oppn(p));
  const rader2 = (namn, x) => x.length ? `<section>${rub(namn)}<div class="u-eg">${x.map(p => `<a href="#/uppgifter/${A('tagg:' + p.tag.slice(1))}">${sq(p.tag, 13)}<span>${esc(p.name)}</span><em>${oppn(p) || ''}</em>${ic('chev', 18)}</a>`).join('')}</div></section>` : '';
  const rader = l.map(p => { const f = faser(p).filter(x => x.end >= ymd(m0) && x.start < ymd(m3)), st = nastaSteg(p.tag).length; return `<button type="button" class="u-g ${p.tag === val ? 'on' : ''}" data-m="u-proj" data-id="${esc(p.tag)}" style="--c:${tagColor(p.tag)}" aria-pressed="${p.tag === val}"><span>${sq(p.tag)}<b>${esc(p.name)}</b></span><div>${f.map(x => { const a = px(x.fran), b = px(ymd(addDays(parseYmd(x.end), 1))); return `<i class="${x.start <= todayStr() ? 'nu' : ''}" style="left:${a.toFixed(2)}%;width:${Math.max(2, b - a).toFixed(2)}%">${b - a > 13 ? esc(x.name) : ''}</i>`; }).join('')}${st ? '' : `<em class="rod ${f.length ? 'h' : ''}">Inget nästa steg</em>`}</div></button>`; }).join('');
  const lage = () => {
    const sd = (c.shootDays || []).map(x => x.date).sort(), t = todayStr(), nx = sd.find(x => x >= t), f = faser(c).find(x => x.start <= t && x.end >= t), dl = [...nastaSteg(c.tag)].filter(x => deadlineOf(x) && (!nx || deadlineOf(x) < nx)).length;
    let s = ''; if (nx && nx === sd[0]) { const n = Math.round((parseYmd(nx) - parseYmd(t)) / 864e5); s = `Inspelningen börjar ${n < 14 ? (n === 0 ? 'i dag' : 'om ' + antal(n, 'dag', 'dagar')) : 'om ' + antal(Math.round(n / 7), 'vecka', 'veckor')}.`; } else if (nx) s = `Inspelning pågår, ${sd.filter(x => x >= t).length} dagar kvar.`; else if (f) s = `${f.name} till ${dagord(f.end)}.`;
    return s + (dl ? ` ${cap(['', 'en sak', 'två saker', 'tre saker', 'fyra saker', 'fem saker'][dl] || dl + ' saker')} har deadline${nx && nx === sd[0] ? ' innan' : ''}.` : '');
  };
  const det = c ? (() => { const all = oppna().filter(t => (t.tags || []).includes(c.tag)), eg = all.filter(t => !['delegerad', 'vantar', 'framtid'].includes(statusId(t))).sort((a, b) => poang(b) - poang(a)), an = all.filter(t => ['delegerad', 'vantar'].includes(statusId(t))), ng = all.filter(t => statusId(t) === 'framtid'); return `<section class="u-pd"><header><h2>${esc(c.name)}</h2><a class="m-btn liten" href="#/projekt/${A(c.tag)}${(c.phases || []).length || c.planSheetUrl ? '/plan' : ''}">${(c.phases || []).length || c.planSheetUrl ? 'Öppna planen' : 'Öppna projektet'}</a></header>${lage() ? `<p>${esc(lage())}</p>` : ''}${eg.length ? lista(eg, {}) : '<p class="rod">Inget nästa steg. Vad är det första som behöver hända?</p>'}${btn('Lägg till nästa steg', 'nyupp', 'bred', `data-tag="${esc(c.tag)}" data-status="nasta"`)}${grupp('Väntar på andra', an, {})}${ng.length ? mer('Någon gång', ng.length, 'uppgifter/' + A('tagg:' + c.tag.slice(1))) : ''}${mer('Projektsidan', 'Team, anteckningar, filer', 'projekt/' + A(c.tag))}</section>`; })() : '';
  el_.innerHTML = `<div class="mob">${huvud('projekt')}${btn(ic('plus', 20) + 'Nytt projekt eller area', 'u-nyproj', 'bred u-np')}${l.length ? `<div class="u-gt"><div class="u-gm"><span></span>${[0, 1, 2].map(i => `<small>${MONTHS[(now.getMonth() + i) % 12].slice(0, 3)}</small>`).join('')}</div>${rader}<u class="u-nu" style="--x:${px(todayStr()) / 100}"></u></div>${det}` : ''}
    ${rader2('Projects', sma)}${rader2('Areas', omr)}${rader2('Taggar utan projekt', ovr)}</div>`;
}

// ---------- Personer ----------
function folk() {
  const m = new Map(), g = p => { const k = pkey(p); if (!m.has(k)) m.set(k, { p, mig: [], andra: [], mote: nastaMote(p) }); return m.get(k); };
  mina().forEach(t => { const p = personOf(t); if (p) g(p).mig.push(t); }); andra().alla.forEach(t => { const p = personOf(t); if (p) g(p).andra.push(t); });
  const idag = x => x.mote && ymd(new Date(x.mote.start)) === todayStr();
  return [...m.values()].sort((a, b) => !!idag(b) - !!idag(a) || (idag(a) && idag(b) ? String(a.mote.start).localeCompare(String(b.mote.start)) : 0) || b.mig.length + b.andra.length - a.mig.length - a.andra.length || a.p.name.localeCompare(b.p.name, 'sv'));
}
const motesrad = x => { if (!x.mote) return ''; const s = ymd(new Date(x.mote.start)); return `Ni ses ${s === todayStr() ? 'i dag ' : dagen_(s) + ' '}${kl(x.mote.start)}`; };
function personKort(x, lank = true) {
  const f = esc(firstName(x.p.name));
  const sen = t => { const n = workdaysSince(t.updated); return blocks(t) || (deadlineOf(t) && deadlineOf(t) < todayStr()) ? skal(t) : { txt: n > 1 ? `${n} arbetsdagar` : '', hot: n >= 3 }; };
  return `<section class="m-kort u-pk"><${lank ? `a href="#/uppgifter/${A('person:' + (x.p.email || x.p.name))}"` : 'div'} class="u-ph">${ava(x.p, 44)}<span><b>${esc(x.p.name)}</b><small>${motesrad(x) || (x.p.email ? esc(x.p.email) : 'Ingen mejladress')}</small></span></${lank ? 'a' : 'div'}>
    ${x.mig.length ? `<h3>${f} väntar på dig</h3>${lista(x.mig.sort((a, b) => poang(b) - poang(a)), t => { const s = sen(t); return { sub: s.txt, hot: s.hot, pers: false, right: '' }; })}` : ''}${x.andra.length ? `<h3>Du väntar på ${f}</h3>${lista(x.andra, t => ({ sub: uppfoljning(t) ? `Följ upp ${dagen_(uppfoljning(t))}` : `Sedan ${dagord(ymd(new Date(t.updated)))}`, pers: false, right: '' }))}` : ''}</section>`;
}
function personer() {
  const l = folk();
  el_.innerHTML = `<div class="mob">${huvud('personer')}${l.length ? personKort(l[0]) + `<div class="u-pl">${l.slice(1).map(x => `<a href="#/uppgifter/${A('person:' + (x.p.email || x.p.name))}">${ava(x.p, 38)}<span><b>${esc(x.p.name)}</b><small>${x.mig.length ? `Väntar på ${x.mig.length} från dig` : 'Inget från dig'}</small></span>${x.andra.length ? `<em>Du väntar på ${x.andra.length}</em>` : ''}${ic('chev', 18)}</a>`).join('')}</div>` : tomt(ic('folk', 30), 'Inga personer på uppgifterna', 'Skriv ett namn när du lägger till en uppgift, så samlas allt ni har ihop här.')}
    ${mer('Alla kontakter', '', 'personer')}</div>`;
}
function personSida(k) {
  const q = personByKey(k), x = folk().find(y => pkey(y.p) === (q ? q.key : '') || [y.p.email, y.p.name].some(v => String(v || '').toLowerCase() === k.toLowerCase())) || { p: q || { name: k, email: k.includes('@') ? k : '' }, mig: [], andra: [], mote: null };
  el_.innerHTML = `<div class="mob">${under(esc(x.p.name), x.mig.length + x.andra.length ? antal(x.mig.length + x.andra.length, 'sak', 'saker') + ' mellan er' : 'Inget mellan er just nu', 'uppgifter/personer')}${personKort(x, false)}${btn('Ny uppgift med ' + esc(firstName(x.p.name)), 'u-nyper', 'bred', `data-id="${esc(x.p.email || x.p.name)}" data-namn="${esc(x.p.name)}"`)}${x.p.email ? mer('Kontaktkortet', 'Mejl, telefon, historik', 'person/' + A(x.p.email)) : ''}</div>`;
}

// ---------- Sortera ----------
const HOPPA = new Set(); let SUG = null;
const varlden = () => { const n = nara(), k = new Set(n.map(pkey)); return { kontexter: allContexts(), personer: [...n.map(p => ({ ...p, nara: true })), ...people().filter(p => !k.has(pkey(p)))], projekt: projects().filter(p => p.cfg || p.tasks.length).map(p => ({ tag: p.tag, name: p.name, aktiv: !!p.cfg })), projektFor }; };
function forslag(t) {
  if (SUG?.id === t.id) return SUG;
  const r = tolka(cleanTitle(t.title), varlden()), h = metaLine(t, 'Tid') ? taskHoursOf(t) : r.tid, c = ctxOf(t);
  const d = r.due && r.due > todayStr() ? { dag: r.due, ledigt: null } : foreslaDag(h || .5);
  return (SUG = { id: t.id, tag: proj(t) || r.tags[0] || '', person: personOf(t) || r.person || null, ctx: c.length ? c : r.ctx, tid: h || 0, dag: t.due && t.due >= todayStr() ? t.due : d.dag, led: d.ledigt, deadline: deadlineOf(t) || r.deadline || '', viktig: null, brad: null });
}
function sortNotes(t, g) {
  let n = t.notes || ''; n = setCtxLine(n, g.ctx || []); if (g.tid) n = setMetaLine(n, 'Tid', tidText(g.tid)); if (g.deadline && !deadlineOf(t)) n = `Deadline: ${g.deadline}\n${n}`.trim();
  if (g.viktig !== null) n = setMetaLine(n, 'Viktig', g.viktig ? 'ja' : 'nej'); if (g.brad !== null) n = setMetaLine(n, 'Brådskande', g.brad ? 'ja' : 'nej');
  return n;
}
function sorteraSida(id) {
  const all = sortera(), l = all.filter(t => !HOPPA.has(t.id)); let t = (id && find(id)) || l[0]; if (id && t && (S.done[t.id] || HOPPA.has(t.id))) t = l[0];
  if (!t) { el_.innerHTML = `<div class="mob">${under('Sortera Inkorgen', HOPPA.size && all.length ? `${all.length} kvar som du hoppade över` : 'Allt har en plats', 'uppgifter/listor')}${tomt(ic('inkorg', 30), all.length ? 'Genomgången är klar' : 'Inget att sortera', all.length ? 'De du hoppade över ligger kvar.' : 'Det du skriver ner utan status hamnar här.', all.length ? btn('Ta dem nu', 'so-om', 'mork') : `<a class="m-btn mork" href="#/uppgifter/idag">Till I dag</a>`)}</div>`; return; }
  const g = forslag(t), x = { ...t, notes: sortNotes(t, g), tags: g.tag ? [g.tag] : [], due: null }, dg = Math.round((Date.now() - new Date(t.updated)) / 864e5), q = quadOf(x);
  const urs = threadOf(t) ? 'Uppgift från ett mejl' : `Från ${/INBOX|inkorg/i.test(t.list) ? 'Inkorg' : esc(t.list.replace(/^[^\p{L}\p{N}]+/u, ''))}`;
  const c = (k, h, tomt) => `<button type="button" data-m="so-f" data-k="${k}" class="${h ? '' : 'tom'}">${h || ic('plus', 16) + tomt}</button>`, pf = g.person && firstName(g.person.name), up = dagord(ymd(addWorkdays(new Date(), 3)));
  const v = (s, sub, on) => `<button type="button" class="${on ? 'on' : ''}" data-m="so-v" data-k="${s}"><b>${ring(s, 19)}${s === 'delegerad' ? 'Delegera' : esc(statuses().find(y => y.id === s)?.name || s)}</b><small>${sub}</small></button>`;
  const nr = Math.max(1, all.length - l.length + 1);
  el_.innerHTML = `<div class="mob so" data-id="${esc(t.id)}">${under('Sortera Inkorgen', all.length > 1 ? `${nr} av ${all.length}. Välj en status, så är den klar` : 'Den sista', 'uppgifter/listor', btn('Hoppa över', 'so-hoppa', 'liten'))}
    <section class="m-kort so-k"><button type="button" class="so-t" data-m="opp" data-id="${esc(t.id)}"><small>${urs}, ${dg < 1 ? 'i dag' : antal(dg, 'dag', 'dagar') + ' sedan'}</small><h2>${esc(cleanTitle(t.title))}</h2></button><h3>Mitt förslag, tryck för att ändra</h3><div class="so-c">${c('tag', g.tag && sq(g.tag, 12) + esc(projNamn(g.tag)), 'Projekt')}${c('person', g.person && ava(g.person, 22) + esc(g.person.name), 'Person')}${c('ctx', g.ctx.length && cic(g.ctx[0], 18) + esc(g.ctx.join(', ')), 'Kontext')}${c('tid', g.tid && tim(g.tid), 'Tid')}${c('dag', cap(dagord(g.dag)), 'Dag')}${c('ruta', quad(q, 18) + ['Viktig och brådskande', 'Viktig, inte brådskande', 'Brådskande', 'Inte viktig'][q], '')}</div></section>
    <section>${rub('Vad händer med den?')}<div class="so-v">${v('nasta', `${cap(dagord(g.dag))}${g.led ? ', ' + tim(g.led) + ' ledigt' : ''}`, true)}${v('pagar', 'Jag har börjat')}${v('planera', 'Måste delas upp')}${v('delegerad', pf ? `${esc(pf)}, följ upp ${up}` : 'Välj person')}${v('vantar', pf ? `På ${esc(pf)}` : 'Välj person')}${v('framtid', 'Inget löfte')}</div></section>${valjKnapp(all) ? btn('Ändra flera på en gång', 'v-in', 'bred') : ''}${btn('Ta bort, den behövs inte', 'so-bort', 'tyst bred')}</div>`;
}
akt({ 'u-nyproj': async () => { const g = await projektRuta(); if (g) location.hash = '#/uppgifter/' + A('tagg:' + g.slice(1)); } });
const SORT_T = () => find(el_.querySelector('.so')?.dataset.id);
const vidare = () => { SUG = null; if (/sortera(%3A|:)/i.test(location.hash)) history.replaceState(null, '', '#/uppgifter/sortera'), S.route.args = ['sortera']; emit('render'); scrollTo(0, 0); };
akt({
  'so-om': () => { HOPPA.clear(); emit('render'); },
  'so-hoppa': () => { const t = SORT_T(); if (t) HOPPA.add(t.id); vidare(); },
  'so-f': async b => {
    const t = SORT_T(), g = SUG; if (!t || !g) return; let v;
    if (b.dataset.k === 'tag') { v = await ny.valjProjekt(g.tag); if (v !== undefined) g.tag = v; }
    if (b.dataset.k === 'person') { v = await ny.valjPerson(g.person); if (v !== undefined) g.person = v; }
    if (b.dataset.k === 'ctx') { v = await ny.valjKontext(g.ctx); if (v) g.ctx = v; }
    if (b.dataset.k === 'tid') { v = await ny.valjTid(g.tid); if (v !== undefined) g.tid = v; }
    if (b.dataset.k === 'dag') { v = await ny.valjDag('När gör du den?', g.dag, { tim: g.tid || .5, utan: false }); if (v) { g.dag = v; g.led = ledigt(v); } }
    if (b.dataset.k === 'ruta') { v = await ny.valjRuta({ ...t, notes: sortNotes(t, g), due: null }); if (v !== undefined) { g.viktig = v < 2; g.brad = v % 2 === 0; } }
    emit('render');
  },
  'so-v': async b => {
    const t = SORT_T(), g = SUG, s = b.dataset.k; if (!t || !g) return;
    if ((s === 'delegerad' || s === 'vantar') && !g.person) { const p = await ny.valjPerson(null, s === 'delegerad' ? 'Vem gör det?' : 'Vem väntar du på?'); if (!p) return; g.person = p; }
    if (s === 'pagar' && !(await ny.platsForFler(t))) return;
    const f = { title: t.title, notes: t.notes, due: t.due || '', listId: t.listId }, namn = statuses().find(y => y.id === s)?.name, due = s === 'nasta' || s === 'planera' ? g.dag : s === 'pagar' ? todayStr() : '';
    const notes = radMedStatus({ ...t, notes: sortNotes(t, g) }, s, { person: g.person }), listId = listaFor(t._src, t.listId, s), fl = t.listId;
    spara(t, { title: medTag(t, g.tag), notes, due, ...(listId ? { listId } : {}) });
    angra(`${namn}: ${cleanTitle(f.title)}`, () => spara(t, { title: f.title, notes: f.notes, due: f.due, ...(listId ? { listId: fl } : {}) })); vidare();
  },
  'so-bort': () => { const t = SORT_T(); if (!t) return; HOPPA.add(t.id); let kvar = true; angra('Borttagen: ' + cleanTitle(t.title), () => { kvar = false; HOPPA.delete(t.id); emit('render'); }); setTimeout(() => kvar && taBort(t), 6200); vidare(); },
});

// ---------- Eisenhower ----------
const RUTX = ['Viktig och brådskande', 'Viktig, inte brådskande', 'Brådskande, inte viktig', 'Varken eller'];
function eisenhower() {
  const l = mina().sort((a, b) => poang(b) - poang(a)), q = [0, 1, 2, 3].map(i => l.filter(t => quadOf(t) === i));
  el_.innerHTML = `<div class="mob ei">${under('Eisenhower', antal(l.length, 'uppgift', 'uppgifter') + ' du kan göra själv', 'uppgifter/listor')}<div class="ei-h"><span>Brådskande</span><span>Inte brådskande</span></div>
    <div class="ei-g">${q.map((x, i) => `<section data-q="${i}" class="${i ? '' : 'mork'}" aria-label="${RUTX[i]}"><a href="#/uppgifter/${A('ruta:' + i)}"><b>${QUAD[i]}</b><em>${x.length}</em></a>${x.slice(0, 5).map(t => `<button type="button" data-id="${esc(t.id)}">${sq(proj(t), 11)}<span>${esc(cleanTitle(t.title))}</span></button>`).join('')}${x.length > 5 ? `<a class="ei-m" href="#/uppgifter/${A('ruta:' + i)}">${x.length - 5} till</a>` : ''}</section>`).join('')}</div>
    <p class="m-txt">Övre raden är viktig. Håll in en uppgift och dra den för att ändra. Brådskande räknar KC ut varje dag ur datum och vad som blockerar.</p>${S.data?.claude ? btn('Låt Claude föreslå vad som är viktigt', 'ei-claude', 'bred') : ''}</div>`;
  el_.querySelectorAll('.ei-g button[data-id]').forEach(b => dra(b));
}
function dra(b) {
  let T = null, g = null, x0, y0;
  const mal = (x, y) => document.elementsFromPoint(x, y).find(e => e.matches?.('.ei-g section'));
  const slut = (e, avbryt) => { clearTimeout(T); T = null; if (!g) return; const m = !avbryt && mal(e.clientX, e.clientY), i = m ? +m.dataset.q : -1; g.remove(); g = null; b.classList.remove('dras'); el_.querySelectorAll('.ei-g .over').forEach(s => s.classList.remove('over'));
    const t = find(b.dataset.id); if (i < 0 || !t || quadOf(t) === i) return; const f = t.notes || ''; spara(t, { notes: setMetaLine(setMetaLine(t.notes, 'Viktig', i < 2 ? 'ja' : 'nej'), 'Brådskande', i % 2 === 0 ? 'ja' : 'nej') }); angra(`${QUAD[i]}: ${cleanTitle(t.title)}`, () => spara(t, { notes: f })); };
  const ror = e => { if (!g) { if (Math.hypot(e.clientX - x0, e.clientY - y0) > 9) { clearTimeout(T); T = null; } return; } g.style.transform = `translate(${e.clientX - x0}px,${e.clientY - y0}px)`; const m = mal(e.clientX, e.clientY); el_.querySelectorAll('.ei-g section').forEach(s => s.classList.toggle('over', s === m)); };
  b.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; const r = b.getBoundingClientRect(); T = setTimeout(() => { navigator.vibrate?.(12); try { b.setPointerCapture(e.pointerId); } catch {} g = b.cloneNode(true); g.className = 'ei-sp'; Object.assign(g.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px' }); document.body.appendChild(g); b.classList.add('dras'); b.dataset.nyss = 1; }, 320); });
  b.addEventListener('pointermove', ror); b.addEventListener('pointerup', e => slut(e)); b.addEventListener('pointercancel', e => slut(e, true));
  b.addEventListener('touchmove', e => { if (g) e.preventDefault(); }, { passive: false }); b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('click', () => { if (b.dataset.nyss) { delete b.dataset.nyss; return; } ny.oppna(b.dataset.id); });
}
akt({ 'ei-claude': async b => {
  const l = mina().slice(0, 80); if (!l.length) return; b.disabled = true; b.textContent = 'Claude läser uppgifterna …';
  try {
    const r = await api('claude', { context: `I dag är ${todayStr()}. Uppgifter:\n` + l.map((t, i) => `${i + 1}. ${cleanTitle(t.title)}${proj(t) ? ` [${projNamn(proj(t))}]` : ''}${deadlineOf(t) ? ` deadline ${deadlineOf(t)}` : ''}${blocks(t) ? ' blockerar någon' : ''}`).join('\n'), messages: [{ role: 'user', content: 'Vilka uppgifter är viktiga enligt Eisenhower, alltså har tydliga följder för en produktion, en människa eller ett åtagande? Svara bara med JSON: [{"n":1,"v":true,"why":"högst sex ord"}] för varje uppgift.' }] }, true);
    const a = JSON.parse((/\[[\s\S]*\]/.exec(r.text || '') || ['[]'])[0]), t = { ...(S.data.layouts?._VIKTIG?.t || {}) }; const finns = new Set((S.data.tasks || []).map(x => x.id)); Object.keys(t).forEach(k => finns.has(k) || delete t[k]);
    let n = 0; a.forEach(x => { const y = l[x.n - 1]; if (y) { t[y.id] = { v: !!x.v, why: y.mode === 'privat' ? 'enligt Claude' : String(x.why || '').slice(0, 60) }; if (x.v) n++; } }); if (!a.length) throw new Error('inget svar att läsa');
    (S.data.layouts ||= {})._VIKTIG = { t }; await api('setLayout', { tag: '_VIKTIG', layout: { t } }, true); kvitto(`Claude ser ${n} som viktiga. Dina egna val är orörda.`);
  } catch (e) { toast('Claude kunde inte svara. ' + e.message); }
  emit('render');
} });

// ---------- övriga listor ----------
function allman(v) {
  const klart = v.kind === 'klart', ruta = v.kind === 'ruta'; let l = ruta ? mina().filter(t => quadOf(t) === +v.val) : viewTasks(v);
  const titel = ruta ? QUAD[+v.val] : klart ? 'Avklarade' : v.kind === 'senare' ? 'Visas senare' : v.kind === 'alla' ? 'Alla uppgifter' : viewTitle(v).replace(/^[^\p{L}\p{N}#]+/u, ''), ids = new Set(l.map(t => t.id)); l = klart ? l : l.filter(t => !S.done[t.id] && !(t.parent && ids.has(t.parent)));
  if (!klart && v.kind !== 'senare') l = l.slice().sort((a, b) => poang(b) - poang(a) || String(dagFor(a) || '9').localeCompare(dagFor(b) || '9'));
  const sm = v.kind === 'smart' && (cfg().smart || []).find(x => x.id === v.val); if (sm) l = ordnad(l, sm.ordna);
  const ik = v.kind === 'status' && v.val !== 'ingen' ? ring(v.val, 24) : v.kind === 'kontext' ? cic(v.val, 24) : sm ? smartIkon(sm, 24) : v.kind === 'tagg' ? sq('#' + String(v.val).toUpperCase(), 16) : '';
  const nyb = { status: `data-status="${esc(v.val)}"`, tagg: `data-tag="#${esc(String(v.val).toUpperCase())}"` }[v.kind], right = sm ? btn('Ändra', 'ls-smart', 'liten', `data-id="${esc(sm.id)}"`) : nyb ? btn('Ny', 'nyupp', 'liten', nyb) : v.kind === 'kontext' ? btn('Ny', 'u-nyctx', 'liten', `data-id="${esc(v.val)}"`) : '';
  const hint = v.kind === 'status' ? statuses().find(s => s.id === v.val)?.hint : ruta ? RUTX[+v.val] : '';
  const grp = sm?.grupp ? delaUpp(l, sm.grupp) : [['', l]], o = t => klart ? { ring: false, sub: t.completed ? 'Klar ' + dagord(ymd(new Date(t.completed))) : '', right: '', pers: false, knapp: btn('Ångra', 'u-ater', 'liten', `data-id="${esc(t.id)}"`) } : v.kind === 'status' && v.val === 'vantar' ? {} : {};
  el_.innerHTML = `<div class="mob">${under(`${ik}<span>${esc(titel)}</span>`, `${antal(l.length, 'uppgift', 'uppgifter')}${hint ? '. ' + esc(hint) : ''}`, ruta ? 'uppgifter/eisenhower' : v.kind === 'lista' ? 'uppgifter/googlelistor' : v.kind === 'tagg' ? 'uppgifter/projekt' : 'uppgifter/listor', right + (klart ? '' : valjKnapp(grp.flatMap(x => x[1]))))}${l.length ? grp.map(([n, x]) => n ? grupp(n, x, o) : lista(x.slice(0, 200), o)).join('') : tomt(ic('upp', 30), 'Inget här', klart ? 'Det du bockar av de senaste två veckorna visas här.' : v.kind === 'tagg' ? 'Vad är det första som behöver hända?' : 'Uppgifter som passar in dyker upp av sig själva.', v.kind === 'tagg' ? btn('Lägg till nästa steg', 'nyupp', 'mork', `data-tag="#${esc(String(v.val).toUpperCase())}" data-status="nasta"`) : '')}</div>`;
}
/** Ordning och gruppering för egna smarta listor. */
export function ordnad(l, hur) { const d = t => dagFor(t) || '9'; return l.slice().sort(hur === 'dag' ? (a, b) => d(a).localeCompare(d(b)) : hur === 'tid' ? (a, b) => taskHoursOf(a) - taskHoursOf(b) : hur === 'namn' ? (a, b) => cleanTitle(a.title).localeCompare(cleanTitle(b.title), 'sv') : (a, b) => poang(b) - poang(a)); }
export function delaUpp(l, hur) { const m = new Map(), k = t => hur === 'projekt' ? projNamn(proj(t)) || 'Utan projekt' : hur === 'person' ? personOf(t)?.name || 'Utan person' : hur === 'kontext' ? ctxOf(t)[0] || 'Utan kontext' : statusOf(t)?.name || 'Utan status'; l.forEach(t => m.set(k(t), [...(m.get(k(t)) || []), t])); return [...m]; }
export { rad, lista as radlista };

// ---------- knapparna ----------
const T = b => find(b.dataset.id);
async function borja(t) {
  if (!(await ny.platsForFler(t)) || !(await ny.platsIFokus(t))) return;
  const f = { notes: t.notes || '', due: t.due || '' }; satt(t, 'pagar', {}, {}); spara(t, { notes: setMetaLine(t.notes, 'Fokus', todayStr()) });
  angra('Du har börjat', () => spara(t, f));
}
/** En status direkt från raden i inkorgen. Delegerat och Väntar på behöver en person. */
async function geStatus(t, s) {
  let person = personOf(t);
  if ((s === 'delegerad' || s === 'vantar') && !person) { person = await ny.valjPerson(null, s === 'delegerad' ? 'Vem gör det?' : 'Vem väntar du på?'); if (!person) return; }
  if (s === 'pagar' && !(await ny.platsForFler(t))) return;
  t = find(t.id) || t; const f = { notes: t.notes || '', listId: t.listId }; satt(t, s, { person });
  angra(`${statuses().find(x => x.id === s)?.name}: ${cleanTitle(t.title)}`, () => { const n = find(t.id) || t; spara(n, { notes: f.notes, ...(n.listId !== f.listId ? { listId: f.listId } : {}) }); });
}
akt({
  'u-status': b => { const t = T(b); if (t) geStatus(t, b.dataset.s); },
  'u-dagnasta': () => { const l = inkorg().dag.map(t => [t, t.notes || '']); samla(() => l.forEach(([t]) => satt(t, 'nasta'))); angra(`${antal(l.length, 'uppgift', 'uppgifter')} till Nästa`, () => samla(() => l.forEach(([t, notes]) => spara(t, { notes })))); },
  'u-borja': b => borja(T(b)),
  'u-klar': b => import('../ui.js').then(m => { const t = T(b); m.toggleDone(t.id); angra('Klar: ' + cleanTitle(t.title), () => S.done[t.id] && m.toggleDone(t.id)); }),
  'u-intedag': b => { const t = T(b), d = foreslaDag(taskHoursOf(t)).dag, f = { notes: t.notes || '', due: t.due || '' }; spara(t, { due: d, notes: setMetaLine(t.notes, 'Fokus', '') }); angra('Flyttad till ' + dagord(d), () => spara(t, f)); },
  'u-tatre': () => { const l = dagen().forslag; l.forEach(t => spara(t, { notes: setMetaLine(t.notes, 'Fokus', todayStr()) })); angra(l.length === 1 ? 'I fokus i dag' : 'Dagens tre är valda', () => l.forEach(t => spara(t, { notes: setMetaLine(t.notes, 'Fokus', '') }))); },
  'u-haller': b => { setPref('m_haller:' + b.dataset.id, todayStr()); emit('render'); },
  'u-tillbaka': b => { const t = T(b), f = t.notes || ''; satt(t, 'nasta'); angra('Tillbaka till Nästa', () => spara(t, { notes: f })); },
  'u-fler': () => { VISA += 20; emit('render'); },
  'u-flytta': async b => { const t = T(b), v = await ny.valjDag('Flytta till', '', { tim: taskHoursOf(t) }); if (!v) return; const f = { due: t.due || '' }; spara(t, { due: v }); angra('Flyttad till ' + dagord(v), () => spara(t, f)); },
  'u-migf': b => { MIGF = b.dataset.k; emit('render'); },
  'u-andralla': () => { ANDRA_ALLA = true; emit('render'); }, 'u-senare': () => { SENARE = true; emit('render'); },
  'u-proj': b => { setPref('m_proj', b.dataset.id); emit('render'); },
  'u-ater': b => reopen(b.dataset.id),
  'u-nyctx': b => ny.ny({ ctx: [b.dataset.id] }),
  'u-nyper': b => ny.ny({ person: { name: b.dataset.namn, email: b.dataset.id.includes('@') ? b.dataset.id : '' } }),
  'u-svara': b => { const t = T(b), p = personOf(t), k = p?.email && personByKey(p.email), ring_ = har(t, 'ringa'); if (ring_ && k?.phones?.[0]) location.href = 'tel:' + String(k.phones[0]).replace(/[^+\d]/g, ''); else oppnaKalla(t, p); },
  'u-oppna': b => { const t = T(b); oppnaKalla(t, null); },
  'u-check': async b => { const t = T(b), v = await ny.valjDag('Följ upp', ymd(addWorkdays(new Date(), 3)), { lugn: true, utan: false }); if (v) satt(t, statusId(t), { check: v }); },
  'u-hurofta': b => { const t = T(b); if (t) recDlg(recurOf(t) || 'varje vecka', r => setRecur(t, r || '')); },
  'u-sprid': async b => { const l = andra().utan.filter(t => !b.dataset.s || statusId(t) === b.dataset.s); if (await fraga('Sprid ut uppföljningarna?', `${l.length} saker får varsin dag, tre om dagen från nästa arbetsdag. Det äldsta kommer först.`, [['ja', 'Sprid ut', 'mork'], ['', 'Avbryt', 'tyst']]) !== 'ja') return; for (let i = 0; i < l.length; i++) { await satt(l[i], statusId(l[i]), { check: ymd(addWorkdays(new Date(), 1 + Math.floor(i / 3))) }); } kvitto('Alla har en dag'); },
  'u-paminn': async b => {
    const t = T(b), p = personOf(t), k = p?.email && personByKey(p.email), tel = k?.phones?.[0];
    const v = await valj('Påminn' + (p ? ' ' + firstName(p.name) : ''), [...(threadOf(t) ? [['trad', ic('med', 22), 'Öppna mejltråden']] : []), ...(p?.email ? [['mejl', ic('med', 22), 'Skriv ett mejl']] : []), ...(tel ? [['sms', ic('med', 22), 'Skicka sms'], ['ring', ic('folk', 22), 'Ring']] : []), ['klar', ic('bock', 22), 'Jag har fått svar'], ['sen', ic('vecka', 22), 'Vänta tre arbetsdagar till']], ''); if (!v) return;
    if (v === 'klar') { const st = await fraga('Vad händer nu?', cleanTitle(t.title), [['nasta', 'Min tur, lägg i Nästa', 'mork'], ['done', 'Den är klar'], ['', 'Avbryt', 'tyst']]); if (st === 'nasta') satt(t, 'nasta', { check: '' }, { due: foreslaDag(taskHoursOf(t)).dag }); if (st === 'done') import('../ui.js').then(m => m.toggleDone(t.id)); return; }
    satt(t, statusId(t), { check: ymd(addWorkdays(new Date(), 3)) }); kvitto(v === 'sen' ? 'Kommer tillbaka om tre arbetsdagar' : 'Ny uppföljning om tre arbetsdagar');
    const tx = `Hej ${firstName(p?.name || '')}! Hur går det med ${cleanTitle(t.title).replace(/^./, c => c.toLowerCase())}?`, nr = String(tel || '').replace(/[^+\d]/g, '');
    const url = { trad: 'mailpro://thread/' + threadOf(t), mejl: `mailto:${p?.email}?subject=${A(cleanTitle(t.title))}&body=${A(tx)}`, sms: `sms:${nr}&body=${A(tx)}`, ring: 'tel:' + nr }[v]; if (url) location.href = url;
  },
});
function oppnaKalla(t, p) { const id = threadOf(t), l = metaLine(t, 'Länk'); if (id) location.href = 'mailpro://thread/' + id; else if (/^https?:/.test(l)) window.open(l, '_blank', 'noopener'); else if (p?.email) location.href = `mailto:${p.email}?subject=${A(cleanTitle(t.title))}`; else ny.oppna(t.id); }

/** Det som plusknappen fyller i från listan man står i. */
export function forNy() {
  if (S.route.view !== 'uppgifter') return {}; let a = S.route.args[0] || pref('m_upp', 'idag'); try { a = decodeURIComponent(a); } catch {}
  const i = a.indexOf(':'), k = a.slice(0, i), v = a.slice(i + 1); if (i < 0) return {};
  if (k === 'tagg') return { tag: '#' + v.toUpperCase() }; if (k === 'status' && v !== 'ingen') return { status: v }; if (k === 'kontext') return { ctx: [v] };
  if (k === 'person') { const p = personByKey(v); return { person: { name: p?.name || v, email: p?.email || (v.includes('@') ? v : '') } }; } return {};
}

// ---------- vägen ----------
function inkorgSida() {
  const i = inkorg(), o = t => ({ sub: '', knapp: `<a class="m-btn liten" href="#/uppgifter/${A('sortera:' + t.id)}">Sortera</a>` }), n = i.alla.length;
  el_.innerHTML = `<div class="mob">${under('Inkorg', n ? antal(n, 'uppgift', 'uppgifter') + ' utan status' : 'Allt har en status', 'uppgifter/listor', valjKnapp(i.alla))}
    ${n ? `<p class="m-txt">Välj en status så lämnar uppgiften Inkorgen. Ger du den en dag blir den Nästa.</p>${n > 1 ? '<a class="m-btn mork bred" href="#/uppgifter/sortera">Ta en i taget</a>' : ''}${i.dag.length ? grupp('Nytt', i.nya, o) : i.nya.length ? lista(i.nya, o) : ''}${grupp('Har en dag men ingen status', i.dag, t => ({ ...o(t), sub: dagFor(t) ? cap(dagord(dagFor(t))) : 'Upprepas' }), i.dag.length > 1 ? btn('Gör alla till Nästa', 'u-dagnasta', 'liten') : '')}` : tomt(ic('inkorg', 30), 'Inkorgen är tom', 'Det du skriver ner utan status hamnar här.')}</div>`;
}
const SIDOR = { inkorg: inkorgSida, idag, listor, projekt: projektFlik, personer, mig: migSida, andra: () => andraSida(), 'status:vantar': () => andraSida('vantar'), 'status:delegerad': () => andraSida('delegerad'), aterkommande: aterkommandeSida, kommande: kommandeSida, eisenhower, sortera: () => sorteraSida(''), googlelistor, statusar: () => statusarSida(el_), kontexter: () => kontexterSida(el_) };
export function render(el, args) {
  el_ = el; if (!S.data) { el.innerHTML = `<div class="mob">${topp('Uppgifter')}${tomt(ic('upp', 30), 'Ingen data än', 'Koppla KC i inställningarna.')}</div>`; return; }
  let a = args[0] || pref('m_upp', 'idag'); try { a = decodeURIComponent(a); } catch {} a = ALIAS[a] || (a === 'status:fokus' ? 'idag' : a === 'status:svara' ? 'kontext:Svara' : a);
  if (FLIKAR.some(f => f[0] === 'uppgifter/' + a) && pref('m_upp', 'idag') !== a) setPref('m_upp', a);
  if (valjer() && valjSida(el)) return; nollstall();
  if (SIDOR[a]) return SIDOR[a]();
  if (a.startsWith('sortera:')) return sorteraSida(a.slice(8)); if (a.startsWith('person:')) return personSida(a.slice(7));
  const i = a.indexOf(':'), v = i < 0 ? { kind: a, val: null, raw: a } : { kind: a.slice(0, i), val: a.slice(i + 1), raw: a };
  return allman(v);
}
