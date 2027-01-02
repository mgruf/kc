/* KC på telefonen: uppgiften. En ny uppgift skrivs som en rad som KC fyller i ("Ring Erik om båtarna på fredag 15 min"),
   en befintlig öppnas med alla fält. Samma utkast (D) ligger bakom båda, och bara det som ändrats skrivs tillbaka. */
import { S, api, people, on, refresh, TAG_RE, statuses, ctxOf, setCtxLine, allContexts, ctxIcon, deadlineOf, deadlineTimeOf, setDeadlineLine, metaLine, setMetaLine, noteBody, withBody, inFocus, FOCUS_MAX, blocks, importance, urgency, quadOf, QUAD, timeOf, mailHref, firstName, addWorkdays, monday, isWorkday, MONTHS, events, isShootDup, inboxFor, egnaListor } from '../core.js';
import { recurOf, withRule, RULES, labelRule } from '../recur.js';
import { paminnOf, tolkaEn, tolkaRad, textEn, radAv, kortRad, bas, nar, narText } from '../paminn.js';
import { taskHoursOf, capSettings } from '../plan.js';
import { timeBlock } from '../ui.js';
import { recDlg } from '../views/uppgifter.js';
import { tolka, markera, tidText } from './tolka.js';
import { ic, fic, ring, sq, cic, quad, ava, svg, cap, dagord, kortdag, langdag, tim, blad, fraga, valj, kvitto, angra, akt, projNamn, esc, toast, ymd, parseYmd, addDays, todayStr } from './bas.js';
import { fickId, find, delar, personOf, pkey, nara, uppfoljning, ledigt, valbaraProjekt, projektFor, listaFor, radMedStatus, spara, skapa, taBort, statusId, proj, cleanTitle, mina, oppna as oppnaUppg, pagaende } from './data.js';
import { KI } from './ikon.js';
import { projektRuta } from '../nyttprojekt.js';

const ANDRAS = new Set(['delegerad', 'vantar']);
const jn = (t, k) => { const v = metaLine(t, k); return /^ja/i.test(v) ? true : /^nej/i.test(v) ? false : null; };
const klon = o => structuredClone(o);

// ---------- utkastet ----------
function franUppgift(t) {
  const g = [...new Set((String(t.title).match(TAG_RE) || []))], p = proj({ tags: g.map(x => x.toUpperCase()) });
  return { title: cleanTitle(t.title), body: noteBody(t.notes), tags: p ? [p] : [], rest: g.filter(x => x.toUpperCase() !== p), status: statusId(t), person: personOf(t), ctx: ctxOf(t),
    tid: metaLine(t, 'Tid') ? taskHoursOf(t) : 0, due: t.due || '', deadline: deadlineOf(t) || '', dltid: deadlineTimeOf(t), paminn: paminnOf(t), check: uppfoljning(t) || '', recur: recurOf(t) || '', viktig: jn(t, 'Viktig'), brad: jn(t, 'Brådskande'),
    block: metaLine(t, 'Blockerar'), lank: metaLine(t, 'Länk'), fokus: inFocus(t), clock: timeOf(t), listId: t.listId };
}
export const tomt = () => ({ title: '', body: '', tags: [], rest: [], status: '', person: null, ctx: [], tid: 0, due: '', deadline: '', dltid: '', paminn: '', check: '', recur: '', viktig: null, brad: null, block: '', lank: '', fokus: false, clock: '', listId: '' });
/** Anteckningen med de rader som ändrats sedan D0. Allt annat i texten lämnas orört. */
export function rader(notes, D, D0, t = {}) {
  let n = notes || ''; const ny = k => JSON.stringify(D[k] ?? '') !== JSON.stringify(D0[k] ?? '');
  if (ny('body')) n = withBody(n, D.body);
  if (ny('ctx')) n = setCtxLine(n, D.ctx);
  if (ny('status') || ny('person') || ny('check')) {
    if (!D.person) n = setMetaLine(n, 'Från', '');
    n = radMedStatus({ ...t, notes: n }, D.status, { person: D.person, check: ANDRAS.has(D.status) ? D.check || undefined : '' });
  }
  if (ny('deadline')) n = setDeadlineLine(n, D.deadline);
  if (ny('dltid') || ny('deadline')) n = setMetaLine(n, 'Deadlinetid', D.deadline ? D.dltid : '');
  if (ny('paminn')) n = setMetaLine(n, 'Påminn', D.paminn);
  if (ny('tid')) n = setMetaLine(n, 'Tid', tidText(D.tid));
  if (ny('recur')) n = withRule(n, D.recur || null);
  if (ny('clock')) n = setMetaLine(n, 'Klockan', D.clock);
  if (ny('viktig')) n = setMetaLine(n, 'Viktig', D.viktig === null ? '' : D.viktig ? 'ja' : 'nej');
  if (ny('brad')) n = setMetaLine(n, 'Brådskande', D.brad === null ? '' : D.brad ? 'ja' : 'nej');
  if (ny('block')) n = setMetaLine(n, 'Blockerar', D.block);
  if (ny('lank')) n = setMetaLine(n, 'Länk', D.lank);
  if (ny('fokus')) n = setMetaLine(n, 'Fokus', D.fokus && !ANDRAS.has(D.status) ? todayStr() : '');
  return n;
}
export const rubrik = D => [D.title.trim().replace(/\s*\n\s*/g, ' '), ...D.tags, ...D.rest].filter(Boolean).join(' ');
/** Utkastet som en låtsasuppgift, så att Viktig och Brådskande räknas som på en riktig. */
export const som = (D, t) => ({ ...(t || {}), title: rubrik(D), tags: [...D.tags, ...D.rest].map(x => x.toUpperCase()), due: D.due || null, notes: rader(t?.notes || '', D, t ? franUppgift(t) : tomt(), t || {}), waiting: D.status === 'vantar' });
export const varlden = () => { const near = new Set(nara().map(pkey)); return { kontexter: allContexts(), personer: [...nara().map(p => ({ ...p, nara: true })), ...people().filter(p => !near.has(pkey(p)))], projekt: valbaraProjekt().map(p => ({ tag: p.tag, name: p.name, aktiv: !!p.cfg })), projektFor }; };

/** Lägger det KC tolkat ur raden i utkastet. Det man själv valt (man) rörs inte. Används av telefonens rad och ⌘K på Mac. */
export function fyll(D, man, T) {
  for (const k of ['title', 'due', 'deadline', 'recur', 'clock', 'tid', 'tags', 'person', 'ctx', 'status', 'fokus']) if (!man[k]) D[k] = T[k];
  if (!man.status && !D.status && (man.due || man.person || man.ctx || man.tid || man.deadline || man.tags)) D.status = 'nasta';
}
export const sparaNy = (D, src) => skapa({ title: rubrik(D), notes: rader('', D, tomt()), due: D.due, listId: D.listId || listaFor(src, '', D.status) || '', src });

// ---------- öppna ----------
export const oppna = id => { const t = find(id); if (t) return editor(t); };
/** Ny uppgift. p = { title, due, tag, person, status, ctx, deadline, listId, src }. Det som följer med rör inte tolkningen. */
export function ny(p = {}) {
  const D = tomt(), man = {};
  const in_ = (k, v) => { if (v && (!Array.isArray(v) || v.length)) { D[k] = v; man[k] = true; } };
  in_('due', p.due || p.date); in_('tags', p.tag ? [p.tag] : p.tags); in_('person', p.person || p.contact); in_('status', p.status); in_('ctx', p.ctx); in_('deadline', p.deadline); in_('listId', p.listId); in_('fokus', p.fokus); in_('body', p.notes);
  return editor(null, D, man, p);
}

function editor(t, D = franUppgift(t), man = {}, p = {}) {
  const D0 = t ? klon(D) : tomt(), ny = !t; let full = !!t, rad = p.title || '', T = null, v = ny ? varlden() : null;
  const src = t?._src || p.src || inboxFor()?._src || 'jobb';
  const lista = () => egnaListor(src, D.listId);
  const andrad = () => ny ? !!(rad.trim() || D.title.trim() || D.body.trim()) : JSON.stringify(D) !== JSON.stringify(D0);
  return blad('', { full: true, cls: 'n-dlg', bind: d => {
    // ---------- raden ----------
    const las = () => {
      T = tolka(rad, v);
      fyll(D, man, T);
    };
    // ---------- fälten ----------
    const val = (k, ikon, namn, v, extra = '') => `<button type="button" class="n-f" data-f="${k}">${fic(ikon)}<span>${namn}${extra ? `<small>${extra}</small>` : ''}</span><b class="${v ? '' : 'tom'}">${v || { upprepa: 'Aldrig', paminn: 'Aldrig', lank: 'Lägg till' }[k] || 'Ingen'}</b>${ic('chev', 18)}</button>`;
    const v_ = {
      person: () => D.person ? ava(D.person, 24) + esc(D.person.name) : '', projekt: () => D.tags[0] ? sq(D.tags[0], 12) + esc(projNamn(D.tags[0])) : '',
      kontext: () => D.ctx.length ? D.ctx.slice(0, 2).map(c => cic(c, 18) + esc(c)).join(' ') + (D.ctx.length > 2 ? ` +${D.ctx.length - 2}` : '') : '',
      tid: () => D.tid ? tim(D.tid) : '', due: () => D.due ? kortdag(D.due) + (D.clock ? ' ' + D.clock.replace(':', '.') : '') : '', deadline: () => D.deadline ? kortdag(D.deadline) + (D.dltid ? ' ' + D.dltid.replace(':', '.') : '') : '', paminn: () => esc(kortRad(D.paminn)), upprepa: () => D.recur ? esc(cap(labelRule(D.recur))) : '',
      lank: () => D.lank ? esc(D.lank.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]) : '', check: () => kortdag(D.check || ymd(addWorkdays(new Date(), 3))),
    };
    const f = {
      person: () => val('person', 'person', 'Person', v_.person()), projekt: () => val('projekt', 'projekt', 'Projekt', v_.projekt()), kontext: () => val('kontext', 'kontext', 'Kontext', v_.kontext()), tid: () => val('tid', 'tid', 'Tid', v_.tid()),
      due: () => val('due', 'planerat', 'Planerat', v_.due()), deadline: () => val('deadline', 'deadline', 'Deadline', v_.deadline()), paminn: () => val('paminn', 'paminn', 'Påminn', v_.paminn()), upprepa: () => val('upprepa', 'upprepa', 'Upprepa', v_.upprepa()), lank: () => val('lank', 'bilaga', 'Länk', v_.lank()),
      check: () => val('check', 'uppfoljning', 'Uppföljning', v_.check(), D.check ? '' : 'Om tre arbetsdagar'),
    };
    const vaxel = (k, ikon, namn, sub, on) => `<button type="button" class="n-f n-v" data-v="${k}" role="switch" aria-checked="${!!on}">${fic(ikon)}<span>${namn}<small>${esc(sub)}</small></span><i class="m-vx"></i></button>`;
    const vaxlar = () => {
      const x = som(D, t), i = importance(x), u = urgency(x), forsl = o => o.own ? 'Ditt val' : 'Förslag: ' + o.why, b = !!D.block && !/^nej/i.test(D.block);
      return `<div class="m-kort n-k">${vaxel('fokus', 'status', 'I fokus i dag', D.fokus ? 'En av dagens tre' : 'Högst tre om dagen', D.fokus)}${vaxel('viktig', 'viktig', 'Viktig', forsl(i), i.on)}${vaxel('brad', 'bradskande', 'Brådskande', forsl(u), u.on)}${vaxel('block', 'blockerar', 'Blockerar någon', b ? (/^ja$/i.test(D.block) ? `${D.person ? firstName(D.person.name) : 'Någon'} kommer inte vidare utan det` : D.block) : 'Ingen väntar på den nu', b)}
        ${b ? `<input class="n-bl" data-block placeholder="Vem eller vad väntar? (frivilligt)" value="${esc(/^ja$/i.test(D.block) ? '' : D.block)}" aria-label="Vem eller vad väntar">` : ''}</div>`;
    };
    const statusar = () => `<div class="n-st">${statuses().map(s => `<button type="button" data-s="${esc(s.id)}" class="${s.id === D.status ? 'on' : ''}" aria-pressed="${s.id === D.status}">${ring(s.id, 18)}${esc(s.name)}</button>`).join('')}</div>`;
    const deluppg = () => { const l = delar(t); return `<div class="m-lab">Steg</div><div class="m-kort n-k">${l.map(x => `<div class="n-del ${S.done[x.id] ? 'klar' : ''}"><button type="button" class="m-bock" data-del="${esc(x.id)}" aria-label="Markera klar">${S.done[x.id] ? svg('<circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M8 12.3l2.7 2.7 5.3-5.8" stroke="var(--m-card)"/>', 20, 2) : ring('', 20)}</button><span>${esc(cleanTitle(x.title))}</span></div>`).join('')}<form class="n-nd">${ic('plus', 20)}<input placeholder="Lägg till ett steg" aria-label="Nytt steg" enterkeyhint="done" autocomplete="off"></form></div>`; };
    const slut = () => {
      const l = lista(), L = l.find(x => x.id === D.listId), mail = t && mailHref(t);
      const rd = (a, i, n, r = '') => `<button type="button" class="n-f" data-g="${a}">${i}<span>${n}</span>${r ? `<b>${r}</b>` : ''}${ic('chev', 18)}</button>`;
      return `<div class="m-kort n-k">${l.length > 1 ? rd('lista', `<i class="m-fi">${ic('lista', 20)}</i>`, 'Lista i Google', esc(String(L?.title || 'Inkorg').replace(/^[^\p{L}\p{N}]+/u, ''))) : ''}
        ${t ? rd('boka', `<i class="m-fi">${ic('vecka', 20)}</i>`, 'Boka tid i kalendern') + (mail ? rd('mejl', `<i class="m-fi">${svg(KI.kuvert, 20)}</i>`, 'Öppna mejlet') : '') + rd('claude', `<i class="m-fi">${ic('claude', 20)}</i>`, 'Fråga Claude om den') : ''}</div>
        ${t ? `<button type="button" class="m-btn n-bort" data-g="bort">Ta bort uppgiften</button>` : ''}`;
    };
    const andrasText = () => { const c = D.check || ymd(addWorkdays(new Date(), 3)); return `<p class="m-txt">Den syns under ${esc(statuses().find(s => s.id === D.status)?.name || 'Väntar på')}. ${cap(dagord(c) === 'i dag' ? 'i dag' : /^\d/.test(dagord(c)) ? 'den ' + dagord(c) : (dagord(c).startsWith('i ') ? '' : 'på ') + dagord(c))} kommer den upp i Idag.</p>`; };
    const falt = () => {
      const a = ANDRAS.has(D.status);
      return `<div class="m-lab">Status</div>${statusar()}${D.status ? '' : '<p class="m-txt n-ink">Ligger i Inkorgen tills du väljer en status.</p>'}
        ${a ? `<div class="m-lab">${D.status === 'delegerad' ? 'Behövs när du delegerar' : 'Vem du väntar på'}</div><div class="m-kort n-k">${f.person()}${f.check()}</div><div class="m-lab">Om du vill</div><div class="m-kort n-k">${f.deadline()}${f.projekt()}${f.kontext()}${f.tid()}${f.due()}${f.paminn()}${f.upprepa()}${f.lank()}</div>`
          : `<div class="m-kort n-k">${f.due()}${f.deadline()}${f.paminn()}${f.tid()}${f.upprepa()}</div><div class="m-kort n-k">${f.projekt()}${f.person()}${f.kontext()}${f.lank()}</div>`}
        ${vaxlar()}${t ? deluppg() : ''}${a ? andrasText() : ''}${slut()}`;
    };
    // ---------- chipsen under raden ----------
    const chips = () => {
      const c = (k, l, h) => `<button type="button" class="n-c" data-f="${k}"><small>${l}</small><b>${h}</b></button>`, x = som(D, null), q = quadOf(x), on = [importance(x).on && 'Viktig', urgency(x).on && 'brådskande'].filter(Boolean);
      const o = [D.status && c('status', 'Status', ring(D.status, 18) + esc(statuses().find(s => s.id === D.status)?.name || '')), D.person && c('person', 'Person', v_.person()), D.tags[0] && c('projekt', T?.projGissad && !man.tags ? 'Projekt, förslag' : 'Projekt', v_.projekt()),
        D.due && c('due', 'Planerat', v_.due()), D.deadline && c('deadline', 'Deadline', v_.deadline()), ANDRAS.has(D.status) && c('check', 'Uppföljning', v_.check()), D.tid && c('tid', 'Tid', v_.tid()), D.ctx.length && c('kontext', 'Kontext', v_.kontext()), D.recur && c('upprepa', 'Upprepa', v_.upprepa()),
        D.fokus && c('fokus', 'I dag', 'Fokus'), D.status && !ANDRAS.has(D.status) && on.length && c('prio', 'Prioritet', quad(q, 18) + cap(on.join(' och ').toLowerCase()))].filter(Boolean);
      return o.length ? `<div class="m-lab">KC fyller i, tryck för att ändra</div><div class="n-cs">${o.join('')}</div>` : '';
    };
    const tips = () => {
      const a = d.querySelector('.n-in'); if (!a) return '';
      const m = /(^|\s)([!#@:])([^\s!#@:]*)$/.exec(a.value.slice(0, a.selectionStart)); if (!m) return '';
      const q = m[3].toLowerCase(), hit = s => !q || String(s).toLowerCase().split(/[\s-]+/).some(w => w.startsWith(q)) || String(s).toLowerCase().startsWith(q);
      const l = m[2] === '!' ? statuses().filter(s => hit(s.name)).map(s => ['status', s.id, ring(s.id, 18), s.name]) : m[2] === '#' ? valbaraProjekt().filter(x => hit(x.name) || hit(x.tag.slice(1))).map(x => ['tags', x.tag, sq(x.tag), x.name])
        : m[2] === '@' ? v.personer.filter(x => hit(x.name)).map(x => ['person', pkey(x), ava(x, 22), x.name]) : allContexts().filter(hit).map(x => ['ctx', x, cic(x, 18), x]);
      return l.slice(0, 8).map(([k, id, i, n]) => `<button type="button" data-tip="${k}" data-id="${esc(id)}">${i}${esc(n)}</button>`).join('');
    };
    const bar = () => { const b = d.querySelector('.n-bar'); if (b) { const t_ = tips(); b.classList.toggle('tips', !!t_); b.innerHTML = t_ || [['!', 'Status'], ['#', 'Projekt'], ['@', 'Person'], [':', 'Kontext']].map(([s, l]) => `<button type="button" data-tk="${s}"><i>${s}</i>${l}</button>`).join(''); } };
    // ---------- ritning ----------
    const hog = a => { if (!a) return; a.style.height = 'auto'; a.style.height = a.scrollHeight + 'px'; };
    const knapp = () => { const b = d.querySelector('[data-g=spara]'); if (b) b.disabled = full ? !D.title.trim() : !(T?.title || D.title).trim(); };
    const ritaRad = () => { las(); d.querySelector('.n-mk').innerHTML = markera(rad, T.ord, esc); d.querySelector('.n-chips').innerHTML = chips(); bar(); knapp(); };
    const ritaFalt = () => { const y = d.scrollTop; d.querySelector('.n-falt').innerHTML = falt(); d.scrollTop = y; knapp(); };
    const rita = () => full ? ritaFalt() : ritaRad();
    const skal = () => {
      d.innerHTML = `<div class="n-in0"><header class="n-h"><button type="button" class="n-av" data-g="avbryt">${ny ? 'Avbryt' : 'Stäng'}</button><b>${ny ? 'Ny uppgift' : 'Uppgift'}</b><button type="button" class="m-btn mork liten" data-g="spara">Spara</button></header>
        ${full ? `<div class="m-kort n-t">${t ? `<button type="button" class="m-bock" data-g="klar" aria-label="Markera klar">${ring(D.status, 26)}</button>` : ''}<div><textarea class="n-ti" rows="1" placeholder="Vad ska göras?" aria-label="Rubrik" enterkeyhint="done">${esc(D.title)}</textarea><textarea class="n-bo" rows="1" placeholder="Anteckning" aria-label="Anteckning">${esc(D.body)}</textarea></div></div><div class="n-falt"></div>`
          : `<div class="m-kort n-r"><div class="n-mk" aria-hidden="true"></div><textarea class="n-in" rows="2" placeholder="Ring Erik om båtarna på fredag 15 min" aria-label="Ny uppgift" enterkeyhint="done" autocapitalize="sentences">${esc(rad)}</textarea></div><div class="n-chips"></div>
            <button type="button" class="m-mer n-alla" data-g="alla"><span>Alla fält</span><em>Deadline, påminn, upprepa</em>${ic('chev', 18)}</button><p class="m-txt">Skriver du bara en rubrik hamnar den i Inkorg, tills du ger den en status.</p>`}</div>${full ? '' : '<div class="n-bar"></div>'}`;
      const a = d.querySelector('.n-in'), ti = d.querySelector('.n-ti'), bo = d.querySelector('.n-bo');
      if (a) { a.oninput = () => { rad = a.value.replace(/\n/g, ' '); if (rad !== a.value) a.value = rad; ritaRad(); hog(a); }; a.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); klar(); } }; a.onclick = a.onkeyup = bar; a.focus(); a.setSelectionRange(a.value.length, a.value.length); hog(a); }
      if (ti) { ti.oninput = () => { D.title = ti.value.replace(/\n/g, ' '); hog(ti); knapp(); }; ti.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ti.blur(); } }; hog(ti); }
      if (bo) { bo.oninput = () => { D.body = bo.value; hog(bo); }; hog(bo); }
      rita();
    };
    // ---------- ändra ett fält ----------
    const satt = (k, x) => { D[k] = x; man[k] = true; rita(); };
    const uppr = r => { if (r && !D.due && !D.deadline) D.due = todayStr(); if (r && !D.status) { D.status = 'nasta'; man.status = true; } satt('recur', r); };
    const andra = {
      status: async () => { const s = await valj('Status', statuses().map(s => [s.id, ring(s.id, 22), s.name, '']), D.status, { tom: 'Ingen, lägg i Inkorg' }); if (s !== undefined) satt('status', s); },
      person: async () => { const x = await valjPerson(D.person); if (x !== undefined) { if (x && !man.tags && !D.tags.length) { const g = projektFor(x); if (g.length === 1) D.tags = g; } satt('person', x); } },
      projekt: async () => { const x = await valjProjekt(D.tags[0]); if (x !== undefined) satt('tags', x ? [x] : []); },
      kontext: async () => { const x = await valjKontext(D.ctx); if (x) satt('ctx', x); },
      tid: async () => { const x = await valjTid(D.tid); if (x !== undefined) satt('tid', x); },
      due: async () => { const x = await valjDag('Planerat', D.due, { tim: D.tid || .5 }); if (x !== undefined) { if (!x) D.clock = ''; else if (!D.status) { D.status = 'nasta'; man.status = true; } satt('due', x); } },
      deadline: async () => { const x = await valjDag('Deadline', D.deadline, { lugn: true, kl: D.dltid, sattKl: k => { D.dltid = k; if (D.deadline) satt('dltid', k); } }); if (x !== undefined) { if (!x) D.dltid = ''; satt('deadline', x); } },
      paminn: async () => { const x = await valjPaminn(D); if (x) { Object.assign(D, x); satt('paminn', x.paminn); } },
      check: async () => { const x = await valjDag('Uppföljning', D.check || ymd(addWorkdays(new Date(), 3)), { lugn: true, utan: false }); if (x) satt('check', x); },
      upprepa: async () => { const x = await valj('Upprepa', [...RULES.map(([r, l]) => [r, '', l]), ['egen', '', 'Egen regel …']], D.recur, { tom: 'Aldrig' }); if (x === 'egen') recDlg(D.recur || 'varje vecka', uppr); else if (x !== undefined) uppr(x);  },
      lank: async () => { const x = await valjLank(D.lank); if (x !== undefined) satt('lank', x); },
      fokus: () => satt('fokus', false),
      prio: async () => { const q = await valjRuta(som(D, null)); if (q !== undefined) { D.viktig = q < 2; D.brad = q % 2 === 0; satt('viktig', D.viktig); } },
    };
    const klar = async () => {
      if (!full) las();
      if (!D.title.trim()) return;
      if (ANDRAS.has(D.status) && !D.person) { const x = await valjPerson(null, D.status === 'delegerad' ? 'Vem gör det?' : 'Vem väntar du på?'); if (!x) return; D.person = x; }
      if (D.status === 'pagar' && D0.status !== 'pagar' && !(await platsForFler(t))) return;
      if (D.fokus && !D0.fokus && !(await platsIFokus(t))) return;
      d.klar('sparad');
      if (ny) {
        sparaNy(D, src);
        kvitto(!D.status ? 'Sparad i Inkorg' : ANDRAS.has(D.status) ? `Sparad i ${statuses().find(s => s.id === D.status)?.name || 'Väntar på'}` : D.due ? `Sparad till ${dagord(D.due)}` : 'Sparad');
      } else if (andrad()) {
        const nu = find(t.id) || t, notes = rader(nu.notes, D, D0, nu), title = rubrik(D), P = {};
        if (title !== rubrik(D0)) P.title = title; if (notes !== nu.notes) P.notes = notes; if (D.due !== D0.due) P.due = D.due;
        const L = D.listId !== D0.listId ? D.listId : D.status !== D0.status ? listaFor(nu._src, nu.listId, D.status) : ''; if (L) P.listId = L;
        if (Object.keys(P).length) spara(nu, P);
      }
    };
    const stang = async () => {
      if (!andrad()) return d.klar();
      const x = await fraga(ny ? 'Spara uppgiften?' : 'Spara ändringarna?', '', [['ja', 'Spara', 'mork'], ['nej', ny ? 'Släng' : 'Släng ändringarna'], ['', 'Fortsätt skriva', 'tyst']]);
      if (x === 'ja') klar(); else if (x === 'nej') d.klar();
    };
    d.addEventListener('cancel', e => { e.preventDefault(); stang(); });
    const gor = {
      avbryt: stang, spara: klar,
      alla: () => { las(); full = true; Object.keys(D).forEach(k => man[k] = true); skal(); },
      klar: () => { d.klar(); document.activeElement?.blur?.(); import('../ui.js').then(m => { m.toggleDone(t.id); angra('Klar: ' + D.title, () => S.done[t.id] && m.toggleDone(t.id)); }); },
      bort: async () => { if (await fraga('Ta bort uppgiften?', 'Den försvinner ur Google Tasks och går inte att få tillbaka.', [['ja', 'Ta bort', 'rod'], ['', 'Avbryt', 'tyst']]) === 'ja') { d.klar(); taBort(t).then(ok => ok && kvitto('Borttagen')); } },
      lista: async () => { const x = await valj('Lista i Google', lista().map(l => [l.id, '', String(l.title).replace(/^[^\p{L}\p{N}]+/u, '')]), D.listId); if (x) satt('listId', x); },
      mejl: () => { location.href = mailHref(t); },
      boka: async () => { const x = await valjTidpunkt(D.tid || taskHoursOf(t), D.due); if (x) { d.klar(); timeBlock(find(t.id) || t, x.dag, x.kl, Math.round((D.tid || taskHoursOf(t)) * 60)); } },
      claude: () => { d.klar(); import('../claude.js').then(m => { m.T.msgs = []; m.open({ label: D.title, text: `Uppgiften "${D.title}"${D.tags[0] ? ' i ' + projNamn(D.tags[0]) : ''}${D.due ? ', planerad ' + D.due : ''}${D.deadline ? ', deadline ' + D.deadline : ''}${D.person ? ', gäller ' + D.person.name : ''}.${D.body ? '\n' + D.body : ''}` }); }); },
    };
    d.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
      if (x.f) { const k = x.f === 'status' && full ? null : x.f; return andra[k]?.(); }
      if (x.s !== undefined) return satt('status', D.status === x.s ? '' : x.s);
      if (x.g) return gor[x.g]?.();
      if (x.v) { const o = som(D, t); if (x.v === 'viktig') D.viktig = !importance(o).on; if (x.v === 'brad') D.brad = !urgency(o).on; if (x.v === 'block') D.block = blocks(o) ? '' : 'ja'; if (x.v === 'fokus') D.fokus = !D.fokus; return rita(); }
      if (x.del) { const m = await import('../ui.js'); await m.toggleDone(x.del); return; }
      const a = d.querySelector('.n-in');
      if (x.tk) { a.focus(); const i = a.selectionStart, f0 = a.value.slice(0, i), s = (f0 && !/\s$/.test(f0) ? ' ' : '') + x.tk; a.setRangeText(s, i, i, 'end'); rad = a.value; return ritaRad(); }
      if (x.tip) {
        const i = a.selectionStart, f0 = a.value.slice(0, i).replace(/[!#@:][^\s!#@:]*$/, '').replace(/\s+$/, ' ');
        a.value = f0 + a.value.slice(i); a.focus(); a.setSelectionRange(f0.length, f0.length); rad = a.value;
        if (x.tip === 'tags') D.tags = [x.id]; if (x.tip === 'status') D.status = x.id; if (x.tip === 'ctx') D.ctx = [...new Set([...D.ctx, x.id])]; if (x.tip === 'person') D.person = (p_ => p_ && { name: p_.name, email: p_.email || '' })(v.personer.find(y => pkey(y) === x.id));
        man[x.tip] = true; return ritaRad();
      }
    });
    d.addEventListener('change', e => { if (e.target.matches('[data-block]')) { D.block = e.target.value.trim() || 'ja'; } });
    d.addEventListener('submit', async e => {
      e.preventDefault(); const i = e.target.querySelector('input'), s = i.value.trim(); if (!s) return; i.value = '';
      const tmp = { id: 'tmp' + Date.now(), title: s, notes: '', due: null, parent: t.id, listId: t.listId, list: t.list, _src: t._src, mode: t.mode, tags: [], pending: true, updated: new Date().toISOString(), position: '~' };
      S.data.tasks.push(tmp); ritaFalt(); d.querySelector('.n-nd input')?.focus();
      try { const r = await api('addTask', { title: s, listId: t.listId, parent: t.id }, true, t._src); fickId(tmp, r.id); refresh(); } catch (err) { S.data.tasks = S.data.tasks.filter(x => x !== tmp); toast('Kunde inte lägga till steget. ' + err.message); ritaFalt(); }
    });
    // Tangentbordet: raden med genvägar ligger precis ovanför det.
    const vv = window.visualViewport, kb = () => { if (!d.isConnected) return; d.style.setProperty('--kb', Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px'); };
    if (vv) { vv.addEventListener('resize', kb); vv.addEventListener('scroll', kb); d.addEventListener('close', () => { vv.removeEventListener('resize', kb); vv.removeEventListener('scroll', kb); }); kb(); }
    LIVE.add(d); d.rita = () => { if (full && t && !d.contains(document.activeElement?.closest?.('input, textarea'))) ritaFalt(); }; d.addEventListener('close', () => LIVE.delete(d));
    skal();
  } });
}
const LIVE = new Set();
on('render', () => LIVE.forEach(d => d.rita()));   // steg som bockas av syns direkt

// ---------- högst tre ----------
/** Högst tre pågående. Är det fullt får man välja vilken som läggs tillbaka till Nästa. */
export async function platsForFler(t) {
  const p = pagaende().filter(x => x.id !== t?.id); if (p.length < 3) return true;
  const { satt } = await import('./data.js');
  const x = await valj('Tre är redan i gång. Vilken lägger du tillbaka?', p.map(y => [y.id, ring('pagar'), cleanTitle(y.title)]), ''); if (!x) return false;
  satt(find(x), 'nasta'); return true;
}
/** Högst tre i fokus. */
export async function platsIFokus(t) {
  const p = mina().filter(x => inFocus(x) && x.id !== t?.id); if (p.length < FOCUS_MAX) return true;
  const x = await valj('Tre är redan i fokus. Vilken får vänta?', p.map(y => [y.id, ring(statusId(y)), cleanTitle(y.title)]), ''); if (!x) return false;
  const y = find(x); spara(y, { notes: setMetaLine(y.notes, 'Fokus', '') }); return true;
}

// ---------- väljarna ----------
const sokRuta = (ph, v = '') => `<label class="m-sokf">${ic('sok', 20)}<input type="search" placeholder="${ph}" value="${esc(v)}" autocomplete="off" autocorrect="off" enterkeyhint="done"></label>`;
/** Ger { name, email }, null för ingen, undefined om man ångrar sig. */
export function valjPerson(cur, titel = 'Person') {
  const near = nara(), keys = new Set(near.map(pkey)), alla = [...near, ...people().filter(p => !keys.has(pkey(p)))];
  return blad(`<h2>${titel}</h2>${sokRuta('Sök eller skriv ett namn')}<div class="m-val m-lang"></div>`, { cls: 'hog', bind: d => {
    const i = d.querySelector('input'), box = d.querySelector('.m-val'); let l = [];
    const rita = () => {
      const q = i.value.trim().toLowerCase(); l = (q ? alla.filter(p => String(p.name).toLowerCase().split(/\s+/).some(w => w.startsWith(q)) || String(p.name).toLowerCase().includes(q) || String(p.email || '').toLowerCase().startsWith(q)) : alla).slice(0, 40);
      const exakt = l.some(p => String(p.name).toLowerCase() === q);
      box.innerHTML = (cur && !q ? '<button type="button" data-i="ingen"><span>Ingen</span></button>' : '') + (q && !exakt ? `<button type="button" data-i="ny">${ic('plus', 22)}<span>Använd ”${esc(i.value.trim())}”</span><em>utan mejladress</em></button>` : '')
        + l.map((p, n) => `<button type="button" data-i="${n}" class="${pkey(p) === pkey(cur) ? 'on' : ''}">${ava(p, 30)}<span>${esc(p.name)}</span>${pkey(p) === pkey(cur) ? ic('bock', 20, 2.2) : ''}</button>`).join('');
    };
    const valt = x => x === 'ingen' ? d.klar(null) : x === 'ny' ? d.klar({ name: i.value.trim(), email: '' }) : d.klar({ name: l[x].name, email: l[x].email || '' });
    i.oninput = rita; i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (l.length || i.value.trim()) valt(l.length ? 0 : 'ny'); } };
    box.onclick = e => { const b = e.target.closest('[data-i]'); if (b) valt(b.dataset.i); }; rita();
  } });
}
export async function valjProjekt(cur, mode = '') {
  const v = await valj('Projekt', [['+', ic('plus', 18), 'Nytt projekt eller area'], ...valbaraProjekt().map(p => [p.tag, sq(p.tag, 14), p.name || p.tag.slice(1), p.cfg?.typ === 'område' ? 'Area' : ''])], cur || '', { tom: 'Inget projekt' });
  return v === '+' ? projektRuta({ mode }) : v;
}
/** Kontexter: flera går att välja, en ny skapas direkt och hamnar i listan. Ger listan, eller undefined. */
export function valjKontext(cur, { text = '', rensa = false } = {}) {
  const sel = [...cur], antal = {}; oppnaUppg().forEach(t => ctxOf(t).forEach(c => { const k = c.toLowerCase(); antal[k] = (antal[k] || 0) + 1; }));
  return blad(`<div class="m-bh"><h2>Kontext</h2><button type="button" class="m-btn mork liten" data-k="klar">Klar</button></div>${text ? `<p class="m-txt">${text}</p>` : ''}<div class="m-valda"></div>${sokRuta('Sök eller skriv en ny')}<div class="m-val m-lang"></div>${rensa ? '<button type="button" class="m-btn" data-k="rensa">Ta bort alla kontexter</button>' : ''}<button type="button" class="m-mer" data-k="lista"><span>Ändra listan</span><em>Namn, ikon, färg, ta bort</em>${ic('chev', 18)}</button>`, { cls: 'hog', bind: d => {
    const i = d.querySelector('input'), box = d.querySelector('.m-val'), vb = d.querySelector('.m-valda'), har = c => sel.some(x => x.toLowerCase() === c.toLowerCase());
    const rita = () => {
      const q = i.value.trim(), l = allContexts().filter(c => !har(c) && (!q || c.toLowerCase().includes(q.toLowerCase()))), finns = allContexts().some(c => c.toLowerCase() === q.toLowerCase());
      vb.innerHTML = sel.map(c => `<button type="button" data-bort="${esc(c)}" aria-label="Ta bort ${esc(c)}">${svg(KI[ctxIcon(c)] || KI.etikett, 18, 1.9)}${esc(c)}${ic('kryss', 15, 2.2)}</button>`).join('');
      box.innerHTML = (q && !finns ? `<button type="button" data-ny>${ic('plus', 22)}<span><b>Skapa ”${esc(q)}”</b></span><em>sparas i listan</em></button>` : '') + l.map(c => `<button type="button" data-c="${esc(c)}">${cic(c, 22)}<span>${esc(c)}</span><em>${antal[c.toLowerCase()] || ''}</em></button>`).join('');
    };
    const skapaNy = async () => { const q = cap(i.value.trim()); if (!q) return; const C = await import('../core.js'); C.saveCtxCfg([...C.ctxCfg(), q]); sel.push(q); i.value = ''; rita(); };
    i.oninput = rita; i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); const f = box.querySelector('[data-c]'); if (f) { sel.push(f.dataset.c); i.value = ''; rita(); } else skapaNy(); } };
    d.querySelector('.m-blin').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k === 'klar') return d.klar(sel); if (b.dataset.k === 'rensa') return d.klar(null);
      if (b.dataset.k === 'lista') return import('./listor.js').then(m => m.kontextBlad()).then(rita);
      if (b.dataset.bort !== undefined) { sel.splice(sel.indexOf(b.dataset.bort), 1); return rita(); }
      if ('ny' in b.dataset) return skapaNy();
      if (b.dataset.c) { sel.push(b.dataset.c); i.value = ''; rita(); }
    }); rita();
  } });
}
export function valjTid(cur) {
  const l = [.0834, .25, .5, .75, 1, 1.5, 2, 3, 4, 8];
  return blad(`<h2>Hur lång tid tar det?</h2><div class="m-rut3">${l.map(h => `<button type="button" data-h="${h}" class="${Math.abs(h - cur) < .01 ? 'on' : ''}">${h === 4 ? 'Halvdag' : h === 8 ? 'Heldag' : tim(h)}</button>`).join('')}<button type="button" data-h="0">Vet inte</button></div>`, { bind: d => d.querySelectorAll('[data-h]').forEach(b => b.onclick = () => d.klar(+b.dataset.h)) });
}
export const valjLank = cur => blad(`<h2>Länk</h2><form class="m-kol"><input class="m-inp" type="url" inputmode="url" placeholder="https://" value="${esc(cur)}" aria-label="Länk"><button class="m-btn mork">Spara</button>${cur ? `<a class="m-btn" href="${esc(/^https?:/i.test(cur) ? cur : '#')}" target="_blank" rel="noopener">Öppna länken</a><button type="button" class="m-btn tyst" data-bort>Ta bort länken</button>` : ''}</form>`, { bind: d => {
  const i = d.querySelector('input'); i.focus(); d.querySelector('form').onsubmit = e => { e.preventDefault(); const v = i.value.trim(); d.klar(v && !/^[a-z]+:/i.test(v) ? 'https://' + v : v); }; d.querySelector('[data-bort]')?.addEventListener('click', () => d.klar(''));
} });
/** Eisenhower som fyra rutor. Ger 0–3. */
export const valjRuta = (t, q = quadOf(t)) => { return blad(`<h2>Prioritet</h2><div class="m-rut2">${QUAD.map((n, i) => `<button type="button" data-q="${i}" class="${i === q ? 'on' : ''}">${quad(i, 22)}<b>${n}</b><small>${['Viktig och brådskande', 'Viktig, inte brådskande', 'Brådskande, inte viktig', 'Varken eller'][i]}</small></button>`).join('')}</div>`, { bind: d => d.querySelectorAll('[data-q]').forEach(b => b.onclick = () => d.klar(+b.dataset.q)) }); };
/** Dag: genvägar överst, hela månaden under. Ger 'ÅÅÅÅ-MM-DD', '' för ingen dag, undefined om man ångrar sig. */
export function valjDag(titel, cur, { tim: h = 0, lugn = false, utan = true, bort = !!cur, kl, sattKl } = {}) {
  const t0 = new Date(), i1 = ymd(addDays(t0, 1)), na = ymd(addDays(monday(t0), 7)); let m = parseYmd(cur || todayStr()); m = new Date(m.getFullYear(), m.getMonth(), 1);
  const fre = ymd(addDays(monday(t0), 4)), snabb = [[todayStr(), 'I dag'], [i1, 'I morgon'], ...(fre > i1 ? [[fre, 'På fredag']] : [[ymd(addWorkdays(t0, 3)), cap(dagord(ymd(addWorkdays(t0, 3))))]]), [na, 'Nästa måndag']].filter(([d], i, a) => a.findIndex(x => x[0] === d) === i);
  const fri = s => { if (lugn) return kortdag(s); const l = ledigt(s); return l === null ? 'Ledig dag' : l < .5 ? 'Fullt' : tim(l) + ' ledigt'; };
  return blad(`${sattKl ? `<div class="m-bh p-dh"><h2>${titel}</h2><button type="button" class="m-btn mork liten" data-kl-klar>Klar</button></div>` : `<h2>${titel}</h2>`}<div class="m-rut2 dag">${snabb.map(([s, l]) => `<button type="button" data-d="${s}" class="${s === cur ? 'on' : ''}"><b>${l}</b><small>${fri(s)}</small></button>`).join('')}</div><div class="m-man"></div>${sattKl ? `<label class="p-kl"><span>Klockslag</span><input type="time" value="${esc(kl || '')}" aria-label="Klockslag"></label>` : ''}${utan && bort ? '<button type="button" class="m-btn tyst" data-d="">Ta bort datumet</button>' : ''}`, { bind: d => {
    const box = d.querySelector('.m-man');
    const rita = () => {
      const s0 = monday(m), t = todayStr();
      box.innerHTML = `<div class="mh"><button type="button" data-n="-1" aria-label="Föregående månad">${ic('back', 22)}</button><b>${cap(MONTHS[m.getMonth()])}${m.getFullYear() !== t0.getFullYear() ? ' ' + m.getFullYear() : ''}</b><button type="button" data-n="1" aria-label="Nästa månad">${ic('chev', 22)}</button></div><div class="mg">${['M', 'T', 'O', 'T', 'F', 'L', 'S'].map(x => `<i>${x}</i>`).join('')}${Array.from({ length: 42 }, (_, i) => addDays(s0, i)).map((x, i) => x.getMonth() !== m.getMonth() ? (i < 7 || x < addDays(m, 31) ? '<span></span>' : '') : `<button type="button" data-d="${ymd(x)}" class="${ymd(x) === cur ? 'on' : ''} ${ymd(x) === t ? 'nu' : ''} ${ymd(x) < t ? 'forr' : ''} ${isWorkday(x) ? '' : 'we'}">${x.getDate()}</button>`).join('')}</div>`;
    };
    rita(); if (sattKl) d.querySelector('.p-kl input').onchange = e => sattKl(e.target.value);
    d.querySelector('.m-blin').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.klKlar !== undefined) return d.klar(); if (b.dataset.n) { m = new Date(m.getFullYear(), m.getMonth() + +b.dataset.n, 1); return rita(); } if (b.dataset.d !== undefined) d.klar(b.dataset.d); });
  } });
}
/** Lediga starttider en dag, varje halvtimme under arbetsdagen. */
export function ledigaTider(dag, h) {
  const s = capSettings(), a0 = Math.min(s.dayStart + 1, 8), out = [], l = events().filter(e => !e.allDay && !isShootDup(e) && ymd(new Date(e.start)) === dag).map(e => [+new Date(e.start), +new Date(e.end)]);
  for (let m = a0 * 60; m + h * 60 <= 21 * 60; m += 30) { const d = parseYmd(dag); d.setMinutes(m); const a = +d, b = a + h * 36e5; if (a > Date.now() && !l.some(([x, y]) => x < b && y > a)) out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`); }
  return out;
}
async function valjTidpunkt(h, due) {
  const dag = await valjDag('Boka tid', due && due >= todayStr() ? due : todayStr(), { tim: h, utan: false }); if (!dag) return;
  const l = ledigaTider(dag, h); if (!l.length) { kvitto(`Ingen lucka på ${tim(h)} ${dagord(dag)}`); return; }
  const k = await blad(`<h2>${langdag(dag)}, ${tim(h)}</h2><div class="m-rut3">${l.map(x => `<button type="button" data-k="${x}">${x.replace(':', '.')}</button>`).join('')}</div>`, { bind: d => d.querySelectorAll('[data-k]').forEach(b => b.onclick = () => d.klar(b.dataset.k)) });
  return k ? { dag, kl: k } : undefined;
}
akt({ nyupp: b => ny({ tag: b.dataset.tag, status: b.dataset.status, due: b.dataset.due }) });
/** Påminnelser: välj hur många man vill. v = { deadline, dltid, due, clock, paminn }. Ger samma fält tillbaka, eller undefined om inget ändrats. */
const PSNABB = ['1 vecka innan', '2 dagar innan', '1 dag innan', 'dagen innan kl 19:00', '3 timmar innan', '1 timme innan', 'samma dag kl 07:00', 'när det är dags'];
export async function valjPaminn(v) {
  const V = { deadline: v.deadline || '', dltid: v.dltid || '', due: v.due || '', clock: v.clock || '', paminn: v.paminn || '' }, V0 = JSON.stringify(V);
  const pt = s => cap(s.replace(/(\d{2}):(\d{2})/, '$1.$2'));
  await blad('', { cls: 'p-blad', bind: d => {
    const box = d.querySelector('.m-blin'); box.insertAdjacentHTML('beforeend', '<div class="p-in"></div>'); const in_ = box.querySelector('.p-in');
    const rita = () => {
      const b = bas(V), l = tolkaRad(V.paminn), har = new Set(l.map(textEn));
      in_.innerHTML = `<div class="m-bh"><h2>Påminn</h2><button type="button" class="m-btn mork liten" data-p="klar">Klar</button></div>
        ${b ? `<label class="p-kl"><span>${b.deadline ? 'Deadline' : 'Planerad'} ${esc(kortdag(b.dag))}<small>${b.exakt ? 'Påminnelserna räknas härifrån' : 'Utan klockslag räknas de från 9.00'}</small></span><input type="time" value="${esc(b.exakt ? b.kl : '')}" aria-label="Klockslag"></label>`
          : '<p class="m-txt">Påminnelser räknas från en deadline eller en planerad dag. Den här uppgiften har ingen ännu.</p>'}
        ${b && b.deadline ? '' : `<button type="button" class="m-btn p-dl" data-p="deadline">${b ? 'Räkna från en deadline i stället' : 'Välj deadline'}</button>`}
        ${l.length ? `<div class="p-l">${l.map((p, i) => { const t = b && nar(p, b); return `<div><span>${esc(pt(textEn(p)))}${t ? `<small>${esc(narText(t))}${t < new Date() ? ', har redan varit' : ''}</small>` : ''}</span><button type="button" data-bort="${i}" aria-label="Ta bort ${esc(textEn(p))}">${ic('kryss', 18, 2.2)}</button></div>`; }).join('')}</div>` : ''}
        <div class="m-rut2 p-s">${PSNABB.filter(x => !har.has(x)).map(x => `<button type="button" data-ny="${esc(x)}">${esc(pt(x).replace(' kl ', ' '))}</button>`).join('')}</div>
        <form class="p-e"><input type="number" min="1" max="999" inputmode="numeric" value="2" aria-label="Antal"><select aria-label="Enhet"><option value="minuter">minuter</option><option value="timmar" selected>timmar</option><option value="dagar">dagar</option><option value="veckor">veckor</option></select><span>innan</span><input type="time" aria-label="Klockslag den dagen" hidden><button class="m-btn">Lägg till</button></form>`;
      const e = in_.querySelector('.p-e'), [n, kl] = e.querySelectorAll('input'), en = e.querySelector('select');
      en.onchange = () => { kl.hidden = en.value !== 'dagar'; };
      e.onsubmit = x => { x.preventDefault(); const p = tolkaEn(`${Math.round(+n.value)} ${en.value} innan${!kl.hidden && kl.value ? ' kl ' + kl.value : ''}`); if (+n.value >= 1 && p) lagg(p); };
      const k = in_.querySelector('.p-kl input'); if (k) k.onchange = () => { V[bas(V).deadline ? 'dltid' : 'clock'] = k.value; rita(); };
    };
    const lagg = p => { V.paminn = radAv([...tolkaRad(V.paminn), p]); rita(); };
    in_.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
      if (x.ny) lagg(tolkaEn(x.ny)); else if (x.bort) { V.paminn = radAv(tolkaRad(V.paminn).filter((_, i) => i !== +x.bort)); rita(); }
      else if (x.p === 'klar') d.klar(); else if (x.p === 'deadline') { const s = await valjDag('Deadline', V.due, { lugn: true, bort: false }); if (s) { V.deadline = s; rita(); } }
    });
    rita();
  } });
  return JSON.stringify(V) === V0 ? undefined : V;
}
