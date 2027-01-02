/* KC på Mac (och liggande iPad): Uppgifter i tre spalter som MailPro. Listorna till vänster, uppgifterna i mitten,
   dagen eller den öppna uppgiften till höger. Logiken är gemensam med telefonen (js/mob/data.js); allt som fanns förut
   (tavla, sektioner, markera flera, egna smarta listor, granska, återkommande) ligger kvar i js/views/uppgifter.js. */
import { S, emit, esc, egnaListor, toast, ymd, parseYmd, addDays, monday, todayStr, statuses, statusOf, ctxOf, allContexts, tagColor, setMetaLine, metaLine, deadlineOf, deadlineTimeOf, timeOf, urlOf, mailHref, flagOf, prioOf, noteBody, inFocus, importance, urgency, blocks, quadOf, QUAD, tagHtml, dayLabel, eventsOnce, evOnDay, evColor, isShootDup, cleanName, people, firstName, DAYS, MONTHS, hhmm, deferOf, isDateTag, cfgProjects, visible, personByKey, isWorkday, joinChip } from '../core.js';
import { pref, setPref, timeBlock } from '../ui.js';
import { taskHoursOf } from '../plan.js';
import { recurOf, labelRule } from '../recur.js';
import { paminnOf, kortRad, tider, narText } from '../paminn.js';
import { openTaskDeck } from '../tasktriage.js';
import { projektRuta } from '../nyttprojekt.js';
import { ring, sq, cic, lic, ic, fic, ava, svg, cap, dagord, dagen_, kortdag, tim, antal, proj, projNamn, valj } from '../mob/bas.js';
import { find, oppna, mina, delar, personOf, pkey, mig, andra, uppfoljning, dagFor, kommande, sortera, inkorg, aterkommande, arInkorg, poang, skal, dagen, spara, satt, cleanTitle, statusId, valbaraProjekt } from '../mob/data.js';
import { tidText } from '../mob/tolka.js';
import * as U from '../views/uppgifter.js';

const A = s => encodeURIComponent(s);
const nu = () => new Date();
const ANDRAS = ['delegerad', 'vantar'];

// ---------- listorna som KC räknar ut ----------
/** Dagens uppgifter i tre grupper. Allt med dagens eller ett tidigare datum är med någonstans, så inget kan falla mellan stolarna. */
export function idagGrupper() {
  const d = dagen(), folj = andra().nu, med = new Set([...d.tre, ...d.utanfor, ...folj].map(t => t.id)), t0 = todayStr();
  const rest = U.viewTasks({ kind: 'idag' }).filter(t => !S.done[t.id] && !med.has(t.id) && t.due <= t0 && !(t.parent && med.has(t.parent)));
  return { d, fokus: d.tre, ocksa: [...d.utanfor, ...rest], folj };
}
const EGNA = ['inkorg', 'idag', 'mig', 'andra', 'kommande', 'aterkommande', 'eisenhower', 'ruta'];
/** Väntar på och Delegerat delas upp efter när det är dags att följa upp. */
const folja = v => v.kind === 'status' && ANDRAS.includes(v.val);
export const egen = v => EGNA.includes(v.kind) || folja(v);
/** Uppgifterna i en av KC:s egna listor (för sök, markera alla och sammanhanget till Claude). */
export function egnaUppgifter(v) {
  if (v.kind === 'idag') { const g = idagGrupper(); return [...g.fokus, ...g.ocksa, ...g.folj]; }
  return v.kind === 'inkorg' ? inkorg().alla : v.kind === 'mig' ? mig() : v.kind === 'andra' ? andra().alla : v.kind === 'kommande' ? kommande() : v.kind === 'aterkommande' ? aterkommande().alla : v.kind === 'ruta' ? mina().filter(t => quadOf(t) === +v.val) : mina();
}
/** [{ h, l, hot, knapp, o }]: rubrik, uppgifter och hur raden visas. */
function grupper(v) {
  if (v.kind === 'idag') {
    const g = idagGrupper(), vald = g.d.fokus.length;
    return [{ h: vald ? 'Fokus' : 'Mitt förslag till fokus', l: g.fokus, o: { tid: true }, knapp: !vald && g.fokus.length ? `<button type="button" class="mk-b liten" data-m="u-tatre">${g.fokus.length === 1 ? 'Ta den' : `Ta dessa ${{ 2: 'två', 3: 'tre' }[g.fokus.length]}`}</button>` : '' },
      { h: 'Också i dag', l: g.ocksa, o: { tid: true } }, { h: 'Följ upp', l: g.folj, o: { folj: true } }];
  }
  if (v.kind === 'mig') {
    const m = new Map(); mig().sort((a, b) => poang(b) - poang(a)).forEach(t => { const p = personOf(t), k = pkey(p); if (!m.has(k)) m.set(k, { h: p ? p.name : 'Utan person', l: [] }); m.get(k).l.push(t); });
    return [...m.values()];
  }
  if (v.kind === 'aterkommande') { const a = aterkommande(); return [{ h: 'Välj hur ofta', l: a.utan }, { h: a.utan.length ? 'Upprepas' : '', l: a.med }]; }
  if (v.kind === 'andra' || folja(v)) { const a = folja(v) ? andra(U.viewTasks(v).filter(t => !S.done[t.id])) : andra(); return [{ h: 'Följ upp i dag', l: a.nu, o: { folj: true } }, { h: 'Senare', l: a.sen, o: { folj: true } }, { h: 'Utan dag för uppföljning', l: a.utan, o: { folj: true }, knapp: a.utan.length > 1 ? `<button type="button" class="mk-b liten" data-m="u-sprid" data-s="${esc(folja(v) ? v.val : '')}">Sprid ut dem</button>` : '' }]; }
  if (v.kind === 'kommande') {
    const v1 = ymd(addDays(monday(nu()), 7)), v2 = ymd(addDays(monday(nu()), 14)), m = new Map();
    kommande().forEach(t => { const d = dagFor(t), k = d < v1 ? cap(dagord(d)) : d < v2 ? 'Nästa vecka' : 'Senare'; if (!m.has(k)) m.set(k, { h: k, l: [] }); m.get(k).l.push(t); });
    return [...m.values()];
  }
  if (v.kind === 'inkorg') { const i = inkorg(); return [{ h: i.dag.length ? 'Nytt' : '', l: i.nya }, { h: 'Har en dag men ingen status', l: i.dag, knapp: i.dag.length > 1 ? '<button type="button" class="mk-b liten" data-m="u-dagnasta">Gör alla till Nästa</button>' : '' }]; }
  if (v.kind === 'ruta') return [{ h: '', l: egnaUppgifter(v).sort((a, b) => poang(b) - poang(a)) }];
  return [];
}
const TOMT = { inkorg: 'Inkorgen är tom. Det du skriver ner utan status hamnar här.', idag: 'Inget för i dag. Ge något i Inkorgen en status, så föreslår KC tre att börja med.', mig: 'Ingen väntar på dig. Uppgifter med en person, kontexterna Svara och Beslut och det som blockerar någon samlas här.', andra: 'Du väntar inte på någon.', status: 'Inget här. Du väntar inte på någon.', aterkommande: 'Inget som upprepas. Skriv en uppgift här nere och välj hur ofta.', kommande: 'Inget planerat framåt.', ruta: 'Inget här.' };

/** Mitten för KC:s egna listor. q filtrerar på text. row ritar en rad och håller ordningen för piltangenterna. */
export function egenLista(v, sok, row) {
  const pass = t => !sok || (t.title + ' ' + (t.notes || '')).toLowerCase().includes(sok);
  if (v.kind === 'eisenhower') {
    const l = mina().filter(pass).sort((a, b) => poang(b) - poang(a));
    return `<div class="mk-ei">${QUAD.map((n, i) => { const x = l.filter(t => quadOf(t) === i); return `<section data-dropruta="${i}"><header><b>${n}</b><span>${['Viktigt och brådskande', 'Viktigt', 'Brådskande', 'Varken eller'][i]}</span>${x.length ? `<em>${x.length}</em>` : ''}</header><div>${x.map(t => row(t, { kort: true })).join('') || '<p class="mk-tom">Dra hit en uppgift</p>'}</div></section>`; }).join('')}</div>`;
  }
  const g = grupper(v).map(x => ({ ...x, l: x.l.filter(pass) })).filter(x => x.l.length);
  if (!g.length) return `<p class="mk-tom">${sok ? 'Inget matchar.' : TOMT[v.kind] || ''}</p>`;
  return g.map(x => `<section class="mk-g">${x.h ? `<header><h2>${esc(x.h)}</h2>${x.knapp || ''}</header>` : ''}${x.l.map(t => row(t, { ...(x.o || {}), vy: v.kind })).join('')}</section>`).join('');
}

// ---------- raden ----------
const klarRing = svg('<circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M8 12.3l2.7 2.7 5.3-5.8" stroke="var(--m-card)"/>', 21, 2);
/** Ring = status, kvadrat = projekt, rund = person. Under rubriken står skälet, inte allt som finns på uppgiften. */
function under(t, o) {
  if (o.done) return { txt: cleanName(t.list || '') };
  const s = skal(t), c = uppfoljning(t), p = personOf(t);
  if (o.folj) { const d = Math.max(0, Math.round((nu() - new Date(t.updated)) / 864e5)); return { txt: [statusId(t) === 'delegerad' ? `Delegerat${p ? ' till ' + p.name : ''}` : p ? `Väntar på ${p.name}` : 'Väntar på svar', (o.vy === 'andra' || o.vy === 'status') && c && c > todayStr() ? 'följ upp ' + dagen_(c) : d ? antal(d, 'dag', 'dagar') : ''].filter(Boolean).join(', ') }; }
  if (o.vy !== 'idag' && /^(Planerad|Gäller|Återkommer) /.test(s.txt)) s.txt = '';
  if (s.txt) return s;
  if (ANDRAS.includes(statusId(t))) return { txt: c ? `Följ upp ${dagen_(c)}` : 'Saknar dag för uppföljning' };
  if (deferOf(t) && deferOf(t) > todayStr()) return { txt: 'Visas från ' + dagord(deferOf(t)) };
  const n = noteBody(t.notes).split('\n').map(x => x.trim()).find(x => x && !/^https?:/.test(x) && !/^[\wåäö]+: ?\d{4}-\d\d-\d\d/i.test(x));
  return { txt: n ? n.slice(0, 120) : '' };
}
export function rad(t, o = {}, st = {}) {
  const done = o.done || S.done[t.id], p = personOf(t), u = under(t, { ...o, done }), g = proj(t), rec = recurOf(t), td = todayStr();
  const fler = (t.tags || []).filter(x => !isDateTag(x) && x !== g && x !== '#PRIVAT'), barn = o.child ? 0 : delar(t).filter(x => !S.done[x.id]).length;
  const dag = o.tid ? (metaLine(t, 'Tid') ? tim(taskHoursOf(t)) : '') : done ? (t.completed ? dayLabel(String(t.completed).slice(0, 10)) : '') : t.due ? dayLabel(t.due) : '', klock = done ? '' : timeOf(t);
  if (o.board) return `<div class="mkr mkb item task ${st.sel ? 'sel' : ''} ${st.ms ? 'msel' : ''} ${st.open ? 'open' : ''}" data-task="${esc(t.id)}" ${rec ? 'data-recur="1"' : ''} draggable="true"><button type="button" class="check" aria-label="Bocka av">${done ? klarRing : ring(statusId(t), 21)}</button><div class="main"><div class="title"><span class="tt" data-tt>${esc(cleanTitle(t.title))}</span></div>${u.txt ? `<div class="mkr-u ${u.hot ? 'hot' : ''}">${esc(u.txt)}</div>` : ''}<div class="mkb-f">${g ? `${sq(g, 10)}<span>${esc(projNamn(g))}</span>` : '<span></span>'}<span class="tdate ${!done && t.due && t.due < td ? 'hot' : ''}" data-due>${esc([dag, klock].filter(Boolean).join(' '))}</span>${p ? `<span class="mkr-a" title="${esc(p.name)}">${ava(p, 22)}</span>` : ''}</div></div><button type="button" class="more" data-tmenu="${esc(t.id)}" aria-label="Mer">⋯</button></div>`;
  const ink = o.vy === 'inkorg' && !done ? `<div class="mkr-st" role="group" aria-label="Välj status">${statuses().map(s => `<button type="button" data-m="u-status" data-id="${esc(t.id)}" data-s="${esc(s.id)}" title="${esc(s.name)}${s.hint ? ': ' + esc(s.hint) : ''}" aria-label="${esc(s.name)}">${ring(s.id, 19)}</button>`).join('')}</div>` : '';
  const ofta = o.vy === 'aterkommande' && !done ? `<button type="button" class="mk-b liten mkr-o" data-m="u-hurofta" data-id="${esc(t.id)}">${rec ? esc(cap(labelRule(rec))) : 'Hur ofta?'}</button>` : '';
  const mh = mailHref(t), url = urlOf(t) || (t.links || []).find(x => x.type !== 'email')?.link, pr = prioOf(t);
  return `<div class="mkr item task ${done ? 'done' : ''} ${t.pending ? 'pending' : ''} ${o.child ? 'child' : ''} ${o.kort ? 'kort' : ''} ${st.sel ? 'sel' : ''} ${st.ms ? 'msel' : ''} ${st.open ? 'open' : ''}" data-task="${esc(t.id)}" ${o.done ? 'data-isdone="1"' : ''} ${rec ? 'data-recur="1"' : ''} draggable="${o.done ? 'false' : 'true'}">
    <button type="button" class="check" title="${esc(done ? 'Återöppna' : statusOf(t)?.name || 'Utan status')}" aria-label="${done ? 'Återöppna' : 'Bocka av'}">${done ? klarRing : ring(statusId(t), 21)}</button>
    ${g ? `<span class="mkr-p" title="${esc(projNamn(g))}">${sq(g, 11)}</span>` : '<span class="mkr-p"></span>'}
    <div class="main"><div class="title"><span class="tt" ${o.done ? '' : 'data-tt'}>${esc(cleanTitle(t.title))}</span>${pr ? `<b class="mkr-pr" title="Prioritet">${'!'.repeat(pr)}</b>` : ''}${flagOf(t) ? `<i class="mkr-f" title="Flaggad">${fic('deadline', 15)}</i>` : ''}${rec ? `<i title="${esc(labelRule(rec))}">${fic('upprepa', 15)}</i>` : ''}${barn ? `<i title="${antal(barn, 'steg kvar', 'steg kvar')}">${ic('lista', 15)}${barn}</i>` : ''}${mh ? `<a href="${esc(mh)}" title="Öppna mejlet">${svg('<rect x="4" y="6" width="16" height="12" rx="2"/><path d="M4 8l8 6 8-6"/>', 15)}</a>` : ''}${url ? `<a href="${esc(url)}" target="_blank" rel="noopener" title="Öppna länken">${fic('bilaga', 15)}</a>` : ''}${fler.length ? `<span class="tags">${tagHtml(fler)}</span>` : ''}</div>${u.txt && !o.kort ? `<div class="mkr-u ${u.hot ? 'hot' : ''}">${esc(u.txt)}</div>` : ''}</div>
    ${ink}${ofta}${p ? `<span class="mkr-a" title="${esc(p.name)}">${ava(p, 26)}</span>` : ''}
    <div class="meta"><span class="tdate ${!done && !o.tid && t.due && t.due < td ? 'hot' : ''} ${dag || klock ? '' : 'ghost'}" ${done || o.tid ? '' : 'data-due'}>${esc([dag, klock].filter(Boolean).join(' ')) || (done || o.tid ? '' : 'Dag')}</span>${o.done ? '' : `<button type="button" class="more" data-tmenu="${esc(t.id)}" aria-label="Mer">⋯</button>`}</div></div>`;
}

// ---------- stapeln: vald tid mot ledig ----------
export function stapel() {
  const d = dagen(), led = d.ledigt, over = led !== null && d.timmar > led + .01, alla = d.valt; if (!alla.length && led === null) return '';
  const tal = h => tim(h, true).replace(/ (timmar|timme)$/, ''), kvar = led === null ? 0 : Math.abs(led - d.timmar);
  const txt = led === null ? `${cap(tim(d.timmar, true))} valt på en ledig dag` : led < .5 ? `Ingen ledig tid kvar i dag${d.timmar ? `, ${tim(d.timmar, true)} vald` : ''}` : d.timmar < 1 || led < 1 ? `${d.timmar ? tim(d.timmar, true) : 'Inget'} valt av ${tim(led, true)}` : `${cap(tal(d.timmar))} av ${tal(led)} ${led >= 2 ? 'lediga timmar' : 'ledig timme'} är valda`;
  const slut = led === null || kvar < .2 ? '' : over ? `${cap(tim(kvar, true))} för mycket` : led >= .5 ? `${cap(tim(kvar, true))} över` : '';
  return `<div class="mk-tid"><div class="mk-st" aria-hidden="true">${alla.slice(0, 16).map(t => `<i title="${esc(cleanTitle(t.title))}" style="flex:${taskHoursOf(t)};background:${proj(t) ? tagColor(proj(t)) : 'var(--ink-4)'}"></i>`).join('')}${led !== null && !over && led > d.timmar ? `<i class="ledig" style="flex:${led - d.timmar}"></i>` : ''}</div><p><span>${txt}</span><span class="${over ? 'hot' : ''}">${slut}</span></p></div>`;
}

// ---------- vänster: listorna ----------
export function nav(v) {
  const r = (raw, lead, namn, n, extra = '', cls = '') => `<a href="#/uppgifter/${A(raw)}" class="${v.raw === raw ? 'on' : ''} ${cls}" ${v.raw === raw ? 'aria-current="page"' : ''} ${extra}>${lead}<span>${esc(namn)}</span>${n ? `<em>${n}</em>` : ''}</a>`;
  const H = (t, knapp = '') => `<h2>${t}${knapp}</h2>`, kug = a => `<button type="button" ${a} title="Ändra" aria-label="Ändra">${ic('kug', 15)}</button>`, plus = (a, l) => `<button type="button" ${a} title="${l}" aria-label="${l}">${ic('plus', 15)}</button>`;
  const g = idagGrupper(), alla = oppna(), cfg = U.cfg(), hid = U.hiddenKeys(), per = {}; U.viewTasks({ kind: 'alla' }).forEach(t => { const s = statusOf(t); if (s && !S.done[t.id]) per[s.id] = (per[s.id] || 0) + 1; });
  const smart = (cfg.smart || []).filter(s => !hid.includes('smart:' + s.id)), fasta = [...new Set([...U.fastaListor(), ...egnaListor().filter(l => visible({ mode: l.mode }) && !U.isConsume(l) && !arInkorg(l.title))])];
  const pjAlla = U.projList(), omr = pjAlla.filter(p => p.typ === 'område'), pj = pjAlla.filter(p => p.typ !== 'område'), pj0 = 8, oppen = U.rowOpen('proj'), vald = pj.findIndex(p => 'tagg:' + p.tag.slice(1).toLowerCase() === v.raw.toLowerCase());
  const visade = oppen || pj.length <= pj0 + 1 ? pj : pj.filter((p, i) => i < pj0 || i === vald);
  const prad = p => r('tagg:' + p.tag.slice(1), `<i class="mk-sq">${sq(p.tag, 12)}</i>`, p.name, p.n, `data-dropproj="${esc(p.tag)}"`);
  const m = new Map(); alla.forEach(t => { const p = personOf(t); if (p) { const k = pkey(p); m.has(k) ? m.get(k).n++ : m.set(k, { p, n: 1 }); } });
  const folk = [...m.values()].sort((a, b) => b.n - a.n || a.p.name.localeCompare(b.p.name, 'sv')), ctxn = {}; alla.forEach(t => ctxOf(t).forEach(c => { const k = c.toLowerCase(); ctxn[k] = (ctxn[k] || 0) + 1; }));
  const isP = p => v.kind === 'person' && (String(p.email || p.name).toLowerCase() === String(v.val).toLowerCase() || (personByKey(v.val)?.key && pkey(p) === personByKey(v.val).key));
  const MER = [['alla', 'lista', 'Alla uppgifter'], ['projekt', 'proj', 'Tavla per projekt'], ['senare', 'down', 'Visas senare'], ['granska', 'lasa', 'Granska projekten'], ['klart', 'bock', 'Avklarade']].filter(([k]) => !hid.includes(k) || v.raw === k);
  const iMer = MER.some(([k]) => k === v.raw);
  const antalI = k => k === 'klart' || k === 'alla' || k === 'projekt' ? 0 : k === 'granska' ? U.reviewDue().length : U.viewTasks(U.parseView(k)).filter(t => !S.done[t.id]).length;
  const lrad = l => r('lista:' + l.id, `<i class="mk-d" style="background:${U.listColor(l)}"></i>`, cleanName(l.title), alla.filter(t => t.listId === l.id).length, `data-droplist="${esc(l.id)}" data-src="${esc(l._src)}"`);
  return `<nav class="mk-nav" aria-label="Listor" data-rulla="nav">
    ${r('inkorg', `<i class="c-ink">${lic('inkorg', '', 19)}</i>`, 'Inkorg', inkorg().alla.length, 'data-dropstatus="" title="Allt som saknar status"')}
    ${r('idag', `<i class="c-sol">${ic('sol', 19, 2)}</i>`, 'I dag', g.fokus.length + g.ocksa.length + g.folj.length, 'data-dropdag="idag"')}
    ${r('mig', `<i class="c-mig">${lic('mig', '', 19)}</i>`, 'Andra väntar på mig', mig().length)}
    ${r('kommande', `<i class="c-kom">${lic('kommande', '', 19)}</i>`, 'Kommande', kommande().length)}
    ${r('aterkommande', `<i class="c-ater">${lic('aterkommande', '', 19)}</i>`, 'Återkommande', aterkommande().alla.length)}
    ${r('eisenhower', `<i class="c-ei">${lic('eisenhower', '', 19)}</i>`, 'Eisenhower', 0, '', v.kind === 'ruta' ? 'on' : '')}
    ${smart.length || fasta.length ? H('Egna listor', plus('data-newsmart', 'Ny smart lista')) + smart.map(s => r('smart:' + s.id, `<i style="color:${esc(s.color || 'var(--ink-3)')}">${lic(s.icon || 'tag', '', 18)}</i>`, s.name, U.viewTasks({ kind: 'smart', val: s.id }).length)).join('') + fasta.map(lrad).join('') : ''}
    ${H('Status', kug('data-tptiles'))}${statuses().map(s => r('status:' + s.id, ring(s.id, 19), s.name, per[s.id] || 0, `data-dropstatus="${esc(s.id)}" title="${esc(s.hint || '')}"`)).join('')}
    ${H('Projects', plus('data-nyproj="projekt" class="syns"', 'Nytt projekt')) + visade.map(prad).join('') + (pj.length > pj0 + 1 ? `<button type="button" class="mk-fler" data-mkfler="proj">${oppen ? 'Visa färre' : `Visa ${pj.length - visade.length} till`}</button>` : '')}
    ${H('Areas', plus('data-nyproj="område" class="syns"', 'Ny area')) + omr.map(prad).join('')}
    ${folk.length ? H('Personer') + `<div class="mk-folk">${folk.slice(0, U.rowOpen('pers') ? 99 : 11).map(({ p, n }) => `<a href="#/uppgifter/${A('person:' + String(p.email || p.name).toLowerCase())}" class="${isP(p) ? 'on' : ''}" title="${esc(p.name)}, ${antal(n, 'uppgift', 'uppgifter')}" aria-label="${esc(p.name)}">${ava(p, 30)}</a>`).join('')}${folk.length > 11 ? `<button type="button" data-mkfler="pers">${U.rowOpen('pers') ? '−' : '+' + (folk.length - 11)}</button>` : ''}</div>` : ''}
    ${H('Kontext', plus('data-newctx', 'Ny kontext'))}<div class="mk-ctx">${allContexts().map(c => `<a href="#/uppgifter/${A('kontext:' + c)}" class="${v.raw.toLowerCase() === 'kontext:' + c.toLowerCase() ? 'on' : ''}" title="${esc(c)}${ctxn[c.toLowerCase()] ? ', ' + antal(ctxn[c.toLowerCase()], 'uppgift', 'uppgifter') : ''}" aria-label="${esc(c)}">${cic(c, 19)}</a>`).join('')}</div>
    <details class="mk-mer" data-mkmer ${iMer || pref('t2_fler', false) ? 'open' : ''}><summary>${ic('chev', 14, 2.2)}Fler listor</summary>${smart.length || fasta.length ? '' : `<button type="button" class="mk-ny" data-newsmart>${ic('plus', 17)}<span>Ny smart lista</span></button>`}${MER.map(([k, i, n]) => r(k, `<i class="mk-gr">${ic(i, 18)}</i>`, n, antalI(k))).join('')}</details></nav>`;
}

// ---------- höger: dagen ----------
const H0 = 8, H1 = 18;
const tal = d => d.getHours() + d.getMinutes() / 60;
const klk = h => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const punkt = s => s.replace(':', '.');
/** Lediga luckor för uppgifterna, i tur och ordning. busy = [[från, till]] i timmar. Ren funktion. */
export function passaIn(uppg, busy, fran, till, luft = 0) {
  const b = busy.map(x => x.slice()).sort((x, y) => x[0] - y[0]), ut = [];
  for (const u of uppg) {
    let s = Math.ceil(fran * 12 - 1e-6) / 12;
    for (const [a, z] of b) { if (s + u.h <= a + 1e-6) break; if (z + luft > s) s = Math.ceil((z + luft) * 12 - 1e-6) / 12; }
    if (s + u.h > till + 1e-6) continue;
    ut.push({ ...u, fran: s, till: s + u.h }); b.push([s, s + u.h]); b.sort((x, y) => x[0] - y[0]);
  }
  return ut;
}
/** Förslag på när dagens fokus ryms. Det som redan ligger i kalendern föreslås inte igen. */
function forslag(evs) {
  const n = nu(), har = new Set(evs.map(e => cleanTitle(e.title).toLowerCase())), blk = new Set(evs.map(e => e.block).filter(Boolean));
  const l = dagen().tre.filter(t => !blk.has(t.id) && !har.has(cleanTitle(t.title).toLowerCase()) && !t.pending).map(t => ({ t, h: Math.max(.25, taskHoursOf(t)) }));
  return { l, p: passaIn(l, evs.map(e => [tal(new Date(e.start)), ymd(new Date(e.end)) > todayStr() ? 24 : tal(new Date(e.end))]), Math.max(9, tal(n)), H1) };
}
export function dagpanel() {
  const t0 = todayStr(), n = nu(), d = parseYmd(t0), dag = eventsOnce().filter(e => evOnDay(e, t0) && visible(e));
  const hela = dag.filter(e => e.allDay), tid = dag.filter(e => !e.allDay && !isShootDup(e) && ymd(new Date(e.start)) === t0).sort((a, b) => String(a.start).localeCompare(String(b.start)));
  const insp = cfgProjects().filter(visible).flatMap(p => (p.shootDays || []).filter(x => x.date === t0).map(x => ({ tag: p.tag, name: p.name, day: x.day })));
  const { l, p } = forslag(tid), slutE = e => ymd(new Date(e.end)) > t0 ? 24 : tal(new Date(e.end));
  const lo = Math.min(H0, ...tid.map(e => Math.floor(tal(new Date(e.start))))), hi = Math.max(H1, ...tid.map(e => Math.ceil(slutE(e)))), y = h => ((h - lo) / (hi - lo) * 100).toFixed(3) + '%';
  const nasta = tid.find(e => new Date(e.start) > n), min = nasta ? Math.round((new Date(nasta.start) - n) / 6e4) : 0;
  // Möten som krockar ligger bredvid varandra.
  const kol = []; let grp = [], slut = -1; const stang = () => { const w = Math.max(1, ...grp.map(x => x.k + 1)); grp.forEach(x => x.w = w); grp = []; };
  tid.forEach(e => { const a = tal(new Date(e.start)), z = slutE(e); if (a >= slut - 1e-6) { stang(); slut = -1; } const upp = new Set(grp.filter(x => x.z > a + 1e-6).map(x => x.k)); let k = 0; while (upp.has(k)) k++; const o = { e, a, z, k, w: 1 }; grp.push(o); kol.push(o); slut = Math.max(slut, z); }); stang();
  const hm = tal(n);
  return `<aside class="mk-hog mk-dag" aria-label="Dagen"><header><h2>${cap(DAYS[d.getDay()])} ${d.getDate()} ${MONTHS[d.getMonth()]}</h2><a href="#/kalender/dag/${t0}" title="Öppna dagen i kalendern">${punkt(hhmm(n.toISOString()))}</a></header>
    ${insp.map(x => `<a class="mk-hel" href="#/projekt/${A(x.tag)}/produktion">${sq(x.tag, 10)}<b>${esc(x.name)}</b><span>inspelningsdag ${esc(x.day)}</span></a>`).join('')}${hela.slice(0, 3).map(e => `<a class="mk-hel" href="#/mote/${A(e.id)}/${A(e.start)}"><i class="m-sq" style="--c:${evColor(e)};width:10px;height:10px"></i><b>${esc(cleanTitle(e.title))}</b></a>`).join('')}${hela.length > 3 ? `<small class="mk-hm">och ${hela.length - 3} till hela dagen</small>` : ''}
    <div class="mk-tl" data-dagdrop data-lo="${lo}" data-hi="${hi}" style="--tim:${hi - lo}">${Array.from({ length: hi - lo + 1 }, (_, i) => `<span class="mk-h" style="top:${y(lo + i)}"><u>${String(lo + i).padStart(2, '0')}</u></span>`).join('')}
      <div class="mk-bl">${kol.map(({ e, a, z, k, w }) => { const g = (e.tags || []).find(x => !isDateTag(x)), nx = e === nasta; return `<a class="mk-e ${nx ? 'nasta' : ''} ${z <= hm ? 'forbi' : ''} ${(z - a) < .8 ? 'lag' : ''}" href="#/mote/${A(e.id)}/${A(e.start)}" style="--c:${evColor(e)};top:${y(a)};height:calc(${((z - a) / (hi - lo) * 100).toFixed(3)}% - 3px);left:${(k / w * 100).toFixed(2)}%;width:calc(${(100 / w).toFixed(2)}% - ${w > 1 ? 3 : 0}px)"><b>${g ? sq(g, 10) : `<i class="m-sq" style="--c:${evColor(e)};width:10px;height:10px"></i>`}<span>${esc(cleanTitle(e.title))}</span></b><small>${nx ? (min < 60 ? `Om ${min} min` : `Om ${tim(Math.round(min / 30) / 2)}`) : `${punkt(klk(a))} till ${punkt(klk(z))}`}${e.location ? ', ' + esc(String(e.location).split(',')[0]) : ''}</small>${joinChip(e)}</a>`; }).join('')}
      ${p.map(x => `<button type="button" class="mk-f" data-laggin="${esc(x.t.id)}" data-kl="${klk(x.fran)}" title="Lägg in ${punkt(klk(x.fran))} i kalendern" style="top:${y(x.fran)};height:calc(${(x.h / (hi - lo) * 100).toFixed(3)}% - 3px)">${ring(statusId(x.t), 17)}<span>${esc(cleanTitle(x.t.title))}</span><em>${tim(x.h)}</em></button>`).join('')}</div>
      ${hm >= lo && hm <= hi ? `<i class="mk-nu" style="top:${y(hm)}"></i>` : ''}</div>
    ${p.length ? `<footer><button type="button" class="mk-b mork" data-laggalla>Lägg in i kalendern</button><small>${p.length < l.length ? `${l.length - p.length} får inte plats i dag` : 'Streckat är förslag'}</small></footer>` : ''}</aside>`;
}

// ---------- höger: den öppna uppgiften ----------
export function uppgiftpanel(t) {
  const td = todayStr(), tm = ymd(addDays(nu(), 1)), p = personOf(t), g = proj(t), s = statusOf(t), pr = prioOf(t), rec = recurOf(t), c = ctxOf(t), steg = delar(t), kl = timeOf(t), dl = deadlineOf(t), dk = deadlineTimeOf(t), pam = paminnOf(t), lank = urlOf(t), andras = ANDRAS.includes(s?.id);
  const ls = egnaListor(t._src, t.listId), mh = mailHref(t), pj = valbaraProjekt();
  const f = (ikon, namn, fält, attr = '') => `<div class="mk-fa" ${attr}>${fic(ikon, 18)}<span>${namn}</span><div>${fält}</div></div>`;
  const dag = (attr, v, tom) => `<label class="xp pk ${v ? 'set' : ''}"><span>${v ? esc(cap(dayLabel(v))) : tom}</span><input type="date" ${attr} value="${esc(v || '')}"></label>`;
  const x = (attr, l) => `<button type="button" class="mk-x" ${attr} title="${l}" aria-label="${l}">${ic('kryss', 13, 2.2)}</button>`;
  const vx = (k, ikon, namn, sub, on) => `<button type="button" class="mk-vx" data-xmark="${k}" role="switch" aria-checked="${!!on}">${fic(ikon, 18)}<span>${namn}<small>${esc(sub)}</small></span><b class="vx-s"></b></button>`;
  const i = importance(t), u = urgency(t), varfor = o => o.own ? 'Ditt val' : 'Förslag: ' + o.why;
  const extra = !!(lank || flagOf(t) || pr || kl);
  return `<aside class="mk-hog mk-upp tpx" data-tpx="${esc(t.id)}" aria-label="Uppgiften"><header><button type="button" class="mk-b liten" data-xclose title="Tillbaka till dagen (Esc)">${ic('back', 16, 2)}Dagen</button><span></span>${mh ? `<a class="mk-ik" href="${esc(mh)}" title="Öppna mejlet">${svg('<rect x="4" y="6" width="16" height="12" rx="2"/><path d="M4 8l8 6 8-6"/>', 18)}</a>` : ''}<button type="button" class="mk-ik" data-xclaude title="Fråga Claude om uppgiften">${ic('claude', 18)}</button><button type="button" class="mk-ik" data-tmenu="${esc(t.id)}" title="Mer">⋯</button></header>
    <div class="mk-ur" data-rulla="upp">
    <textarea class="mk-ti" data-xtitle rows="1" aria-label="Rubrik">${esc(cleanTitle(t.title))}</textarea>
    <div class="mk-sta" role="group" aria-label="Status">${statuses().map(y => `<button type="button" data-xstatus="${esc(y.id)}" class="${s?.id === y.id ? 'on' : ''}" aria-pressed="${s?.id === y.id}" title="${esc(y.name)}${y.hint ? ': ' + esc(y.hint) : ''}">${ring(y.id, 21)}<small>${esc(y.name)}</small></button>`).join('')}</div>${s ? '' : '<p class="mk-ink">Ligger i Inkorgen tills du väljer en status.</p>'}
    ${f('projekt', 'Projekt', `<label class="xp">${g ? sq(g, 11) : ''}<select data-xproj aria-label="Projekt"><option value="">Inget</option>${pj.some(q => q.tag === g) || !g ? '' : `<option value="${esc(g)}" selected>${esc(projNamn(g))}</option>`}${pj.map(q => `<option value="${esc(q.tag)}" ${g === q.tag ? 'selected' : ''}>${esc(q.name)}</option>`).join('')}<option value="+">Nytt projekt eller area …</option></select></label>`)}
    ${f('person', 'Person', `<label class="xp">${p ? ava(p, 22) : ''}<input data-xperson list="tpxPeople" placeholder="Ingen" value="${esc(p?.name || '')}" autocomplete="off" aria-label="Person"></label>${p ? x('data-xnoperson', 'Ta bort personen') : ''}`)}
    ${andras ? f('uppfoljning', 'Följ upp', dag('data-xcheck', uppfoljning(t), 'Välj dag')) : ''}
    ${f('kontext', 'Kontext', `<label class="xp">${c[0] ? cic(c[0], 18) : ''}<select data-xctx aria-label="Kontext"><option value="">Ingen</option>${allContexts().map(y => `<option ${c.some(z => z.toLowerCase() === y.toLowerCase()) ? 'selected' : ''}>${esc(y)}</option>`).join('')}</select>${c.length > 1 ? `<small>och ${c.length - 1} till</small>` : ''}</label>`)}
    ${f('planerat', 'Dag', `${dag('data-xdue', t.due, 'Ingen')}${t.due ? x('data-xq=""', 'Ta bort dagen') : ''}<span class="mk-sn">${!t.due || t.due > td ? `<button type="button" class="xq" data-xq="${td}">I dag</button>` : ''}${!t.due || t.due <= td ? `<button type="button" class="xq" data-xq="${tm}">I morgon</button>` : ''}</span>`)}
    ${f('deadline', 'Deadline', `${dag('data-xdl', dl, 'Ingen')}${dl ? x('data-xnodl', 'Ta bort deadline') + `<label class="xp pk p-tid ${dk ? 'set' : ''}"><span>${dk ? punkt(dk) : 'Klockslag'}</span><input type="time" data-xdltid value="${esc(dk)}" aria-label="Klockslag för deadline"></label>` : ''}`)}
    ${f('paminn', 'Påminn', `<button type="button" class="xp" data-xpaminn title="${esc(tider(t).map(y => narText(new Date(y.at))).join(', '))}">${pam ? esc(kortRad(pam)) : 'Aldrig'}</button>`)}
    ${f('tid', 'Tid', `<label class="xp"><select data-xtid aria-label="Tid">${(() => { const h = metaLine(t, 'Tid') ? taskHoursOf(t) : 0, o = [0, .25, .5, .75, 1, 1.5, 2, 3, 4, 8]; if (!o.includes(h)) o.push(h); return o.sort((a, b) => a - b).map(z => `<option value="${z}" ${z === h ? 'selected' : ''}>${z ? tim(z) : 'Ingen'}</option>`).join(''); })()}</select></label>`)}
    ${f('upprepa', 'Upprepa', `<button type="button" class="xp" data-xrecbtn>${rec ? esc(cap(labelRule(rec))) : 'Aldrig'}</button>`)}
    <textarea class="mk-not tpx-notes" data-xnotes rows="2" placeholder="Anteckning" aria-label="Anteckning">${esc(noteBody(t.notes))}</textarea>
    <div class="tpx-subs mk-steg">${steg.map(y => `<div class="tpx-sub ${S.done[y.id] ? 'done' : ''}" data-task="${esc(y.id)}"><button type="button" class="check" aria-label="Bocka av">${S.done[y.id] ? klarRing : ring('', 19)}</button><span>${esc(cleanTitle(y.title))}</span></div>`).join('')}<form class="tpx-newsub" data-xsub>${ic('plus', 17)}<input placeholder="Nytt steg" autocomplete="off" aria-label="Nytt steg"></form></div>
    <div class="mk-vxl">${vx('Fokus', 'status', 'Fokus i dag', inFocus(t) ? 'En av dagens tre' : 'Högst tre om dagen', inFocus(t))}${vx('Viktig', 'viktig', 'Viktig', varfor(i), i.on)}${vx('Brådskande', 'bradskande', 'Brådskande', varfor(u), u.on)}${vx('Blockerar', 'blockerar', 'Blockerar någon', blocks(t) ? `${p ? firstName(p.name) : 'Någon'} kommer inte vidare utan det` : 'Ingen står still', blocks(t))}</div>
    <details class="mk-ff" data-xfler ${extra || pref('mk_fler', false) ? 'open' : ''}><summary>${ic('chev', 14, 2.2)}Fler fält</summary>
      ${f('tid', 'Klockslag', `<label class="xp pk ${kl ? 'set' : ''}"><span>${kl ? punkt(kl) : 'Inget'}</span><input type="time" data-xtime value="${esc(kl)}"></label>${kl ? x('data-xnotime', 'Ta bort klockslaget') : ''}`)}
      ${f('bilaga', 'Länk', `<label class="xp"><input data-xurl type="url" placeholder="Ingen" value="${esc(lank)}" autocomplete="off" aria-label="Länk"></label>${lank ? `<a class="mk-x" href="${esc(lank)}" target="_blank" rel="noopener" title="Öppna länken">${ic('chev', 14, 2.2)}</a>` : ''}`)}
      ${ls.length < 2 ? '' : f('visa', 'Lista', `<label class="xp"><select data-xlist aria-label="Lista i Google Tasks">${ls.map(y => `<option value="${esc(y.id)}" ${y.id === t.listId ? 'selected' : ''}>${esc(cleanName(y.title))}</option>`).join('')}</select></label>`)}
      ${f('prioritet', 'Prioritet', `<span class="mk-pr">${[[0, 'Ingen'], [1, '!'], [2, '!!'], [3, '!!!']].map(([y, l]) => `<button type="button" data-xprio="${y}" class="${pr === y ? 'on' : ''}">${l}</button>`).join('')}</span>`)}
      ${f('deadline', 'Flagga', `<button type="button" class="xp ${flagOf(t) ? 'on' : ''}" data-xflag>${flagOf(t) ? 'Flaggad' : 'Nej'}</button>`)}
      <button type="button" class="xq" data-xfull>Alla detaljer …</button></details>
    <datalist id="tpxPeople">${people().slice(0, 400).map(y => `<option value="${esc(y.name || y.email)}">${esc(y.email || '')}</option>`).join('')}</datalist></div>
    <footer>${s?.id === 'pagar' ? '<button type="button" class="mk-b mork" data-xklar>Klar</button>' : `<button type="button" class="mk-b mork" data-m="u-borja" data-id="${esc(t.id)}">Börja nu</button>`}<button type="button" class="mk-b" data-xboka>Boka tid</button><button type="button" class="mk-b" data-xdeleg>Delegera</button></footer></aside>`;
}

/** Lediga luckor de närmaste arbetsdagarna, tre per dag, att välja mellan. */
async function bokaTid(t) {
  const h = Math.max(.25, taskHoursOf(t)), rader = []; let d = parseYmd(t.due && t.due > todayStr() ? t.due : todayStr());
  for (let i = 0; i < 14 && rader.length < 9; i++, d = addDays(d, 1)) {
    if (!isWorkday(d)) continue; const s = ymd(d), idag = s === todayStr();
    const busy = eventsOnce().filter(e => !e.allDay && evOnDay(e, s) && !isShootDup(e)).map(e => [ymd(new Date(e.start)) < s ? 0 : tal(new Date(e.start)), ymd(new Date(e.end)) > s ? 24 : tal(new Date(e.end))]);
    let fran = idag ? Math.max(9, tal(nu())) : 9;
    for (let n = 0; n < 3; n++) { const [x] = passaIn([{ h }], busy, fran, H1); if (!x) break; rader.push([`${s}|${klk(x.fran)}`, '', `${cap(dagord(s))} ${punkt(klk(x.fran))}`, `till ${punkt(klk(x.till))}`]); fran = Math.max(x.till, x.fran + 2); }
  }
  if (!rader.length) return toast('Ingen lucka de närmaste dagarna');
  const v = await valj(`Boka ${tim(h)}`, rader, ''); if (!v) return;
  const [dag, kl] = v.split('|'); timeBlock(find(t.id) || t, dag, kl, Math.round(h * 60));
}

// ---------- händelser ----------
const slutaDra = () => document.querySelectorAll('.mk-slapp').forEach(x => x.remove());
export function bind(el, v, { oppen } = {}) {
  el.querySelectorAll('[data-mkfler]').forEach(b => b.onclick = () => { const k = 't2_row:' + b.dataset.mkfler; setPref(k, !pref(k, false)); emit('render'); });
  el.querySelectorAll('[data-nyproj]').forEach(b => b.onclick = async () => { const g = await projektRuta({ typ: b.dataset.nyproj }); if (g) location.hash = '#/uppgifter/' + A('tagg:' + g.slice(1)); });
  el.querySelector('[data-mkmer]')?.addEventListener('toggle', e => setPref('t2_fler', e.target.open));
  el.querySelector('[data-xfler]')?.addEventListener('toggle', e => setPref('mk_fler', e.target.open));
  el.querySelectorAll('[data-mkkort]').forEach(b => b.onclick = () => openTaskDeck(sortera()));
  // ---------- dagen ----------
  const boka = async (id, kl) => { const t = find(id); if (t) await timeBlock(t, todayStr(), kl, Math.round(Math.max(.25, taskHoursOf(t)) * 60)); };
  el.querySelectorAll('[data-laggin]').forEach(b => b.onclick = () => boka(b.dataset.laggin, b.dataset.kl));
  const alla = el.querySelector('[data-laggalla]'); if (alla) alla.onclick = async () => { alla.disabled = true; for (const [id, kl] of [...el.querySelectorAll('[data-laggin]')].map(b => [b.dataset.laggin, b.dataset.kl])) await boka(id, kl); };
  const tl = el.querySelector('[data-dagdrop]');
  if (tl) {
    const vid = e => { const r = tl.getBoundingClientRect(), lo = +tl.dataset.lo, hi = +tl.dataset.hi; return Math.max(lo, Math.min(hi - .25, lo + Math.round((e.clientY - r.top) / r.height * (hi - lo) * 4) / 4)); };
    const ok = e => e.dataTransfer.types.includes('text/kc-task');
    tl.addEventListener('dragover', e => { if (!ok(e)) return; e.preventDefault(); let s = tl.querySelector('.mk-slapp'); if (!s) { s = document.createElement('i'); s.className = 'mk-slapp'; tl.appendChild(s); } const h = vid(e); s.style.top = (h - tl.dataset.lo) / (tl.dataset.hi - tl.dataset.lo) * 100 + '%'; s.dataset.kl = punkt(klk(h)); });
    tl.addEventListener('dragleave', e => { if (!tl.contains(e.relatedTarget)) slutaDra(); });
    tl.addEventListener('drop', e => { if (!ok(e)) return; e.preventDefault(); slutaDra(); const id = e.dataTransfer.getData('text/kc-task').split(',')[0]; if (id) boka(id, klk(vid(e))); });
  }
  // ---------- den öppna uppgiften ----------
  const x = el.querySelector('.mk-upp'); if (!x) return;
  const t = find(x.dataset.tpx); if (!t) return;
  const ti = x.querySelector('.mk-ti'), hog = () => { ti.style.height = 'auto'; ti.style.height = ti.scrollHeight + 'px'; }; hog(); ti.addEventListener('input', hog);
  ti.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ti.blur(); } });
  ti.addEventListener('blur', () => { const n = ti.value.replace(/\s+/g, ' ').trim(), nu_ = find(t.id) || t; if (!n || n === cleanTitle(nu_.title)) return; const tags = String(nu_.title).match(/#[0-9A-Za-zÅÄÖåäö_-]+/g) || []; spara(nu_, { title: [n, ...new Set(tags)].join(' ') }); });
  x.querySelector('[data-xtid]').onchange = e => spara(t, { notes: setMetaLine((find(t.id) || t).notes, 'Tid', +e.target.value ? tidText(+e.target.value) : '') });
  const ck = x.querySelector('[data-xcheck]'); if (ck) ck.onchange = e => spara(t, { notes: setMetaLine((find(t.id) || t).notes, 'Avstämning', e.target.value) });
  x.querySelector('[data-xdeleg]').onclick = () => import('../plan.js').then(m => m.delegateDialog(find(t.id) || t));
  x.querySelector('[data-xboka]').onclick = () => bokaTid(find(t.id) || t);
  const klar = x.querySelector('[data-xklar]'); if (klar) klar.onclick = () => oppen.klar(t.id);
  x.querySelector('[data-xclaude]').onclick = () => import('../claude.js').then(m => { m.T.msgs = []; m.open({ label: cleanTitle(t.title), text: `Uppgiften "${cleanTitle(t.title)}"${proj(t) ? ' i ' + projNamn(proj(t)) : ''}${t.due ? ', planerad ' + t.due : ''}${deadlineOf(t) ? ', deadline ' + deadlineOf(t) : ''}${personOf(t) ? ', gäller ' + personOf(t).name : ''}.\n${noteBody(t.notes)}` }); });
}
/** Byter ruta i Eisenhower genom att dra: det blir hans eget val på både Viktig och Brådskande. */
export const sattRuta = (t, q) => spara(t, { notes: setMetaLine(setMetaLine(t.notes, 'Viktig', q < 2 ? 'ja' : 'nej'), 'Brådskande', q % 2 === 0 ? 'ja' : 'nej') });
