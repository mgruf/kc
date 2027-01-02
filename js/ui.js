/* KC – gemensamma byggstenar: rader, sektioner, redigerare för uppgifter och händelser, snabbinmatning. */
import {
  SET_SYNC_KEYS, pushSets, PEOPLE_SYNC_KEYS, pushPeople, calPrefs, calPrefKey, setCalOrder, calColorOf, S, api, refresh, emit, $, $$, esc, toast, ymd, parseYmd, addDays, todayStr, hhmm, shortDate, dayLabel, DAYS,
  tagHtml, cleanTitle, TAG_RE, isDateTag, modeCls, isFire, isWaitingLong, waitedDays, contactOf, contactLine, personIn,
  mailHref, firstName, cleanName, deadlineOf, setDeadlineLine, setMetaLine, isLate, ctxOf, setCtxLine, allContexts, tagColor, initials, people, knownTags, gcalLink, claudeUrl, notesUrl, go, merge, store, sources, setSources, hasApple, native,
  avatarHtml, prioOf, flagOf, timeOf, statuses, statusOf, completeTask,
  personByKey, videoOf, inboxFor, statusOfList,
} from './core.js';
import { ensureMeet, copyText, shortUrl } from './meet.js';
import { afterComplete, undoNext } from './recur.js';
import { parseQuick } from './quickparse.js';
import { icon } from './icons.js';
import { relatedHtml, eventKey } from './kopplat.js';

// ---------- rader ----------
export function taskRow(t, opt = {}) {
  const cls = ['item', 'task', modeCls(t.mode), S.done[t.id] ? 'done' : '', isFire(t) || isWaitingLong(t) ? 'fire' : '', t.pending ? 'pending' : ''].join(' ');
  const dl = deadlineOf(t);
  const due = (t.due && !(opt.noToday && t.due === todayStr()) && !opt.noDue ? `<span class="due ${isLate(t) ? 'late' : ''}" data-due>${dayLabel(t.due)}</span>` : isWaitingLong(t) ? `<span class="due">väntat ${waitedDays(t)} d</span>` : '')
    + (dl ? `<span class="dl ${dl <= todayStr() ? 'hot' : ''}" title="Deadline">${icon('flame', 12)} ${dayLabel(dl)}</span>` : '');
  const p = contactOf(t), mh = mailHref(t);
  const meta = [due, opt.noList ? '' : `<span class="lst">${esc(cleanName(t.list))}</span>`].filter(Boolean).join('<i class="sep">·</i>');
  const pr = prioOf(t), fl = flagOf(t), tm = timeOf(t);
  return `<div class="${cls} ${p ? 'hasav' : ''}" data-task="${esc(t.id)}" draggable="true">
    <button class="check" aria-label="Bocka av"></button>${p ? avatarHtml(p, 26) : ''}
    <div class="main">
      <div class="title">${pr ? `<b class="prio p${pr}" title="Prioritet">${'!'.repeat(pr)}</b>` : ''}<span class="tt" data-tt>${esc(cleanTitle(t.title))}</span>${fl ? `<span class="flg" title="Flaggad">${icon('flag', 13)}</span>` : ''}<span class="tags">${tagHtml(t.tags)}</span></div>
      ${meta || p || mh || tm ? `<div class="sub">${tm ? `<span class="due">${esc(tm)}</span><i class="sep">·</i>` : ''}${meta}${p ? `${meta ? '<i class="sep">·</i>' : ''}<span class="pn">${esc(p.name || p.email)}</span>` : ''}${mh ? `<a class="mchip" href="${esc(mh)}" title="Öppna mejlet">Mejlet</a>` : ''}</div>` : ''}
    </div></div>`;
}

export function eventRow(e, opt = {}) {
  const now = new Date();
  const past = !e.allDay && new Date(e.end) < now;
  const cur = !e.allDay && new Date(e.start) <= now && new Date(e.end) > now;
  const time = e.allDay ? 'Heldag' : hhmm(e.start);
  return `<div class="item event ${modeCls(e.mode)} ${past ? 'past' : ''} ${e.pending ? 'pending' : ''}" data-ev="${esc(e.id)}" data-evs="${esc(e.start)}">
    <div class="time ${cur ? 'now' : ''}">${opt.day ? `<small>${esc(dayLabel(e.allDay ? e.start : ymd(new Date(e.start))))}</small>` : ''}${time}</div>
    <div class="main">
      <div class="title">${esc(cleanTitle(e.title))}<span class="tags">${tagHtml(e.tags)}</span></div>
      <div class="sub">${!e.allDay ? hhmm(e.start) + '–' + hhmm(e.end) + '<i class="sep">·</i>' : ''}${esc(e.cal)}${e.location ? '<i class="sep">·</i>' + esc(e.location) : ''}</div>
    </div></div>`;
}

export function noteRow(n) {
  return `<a class="item note ${modeCls(n.mode)}" href="#/anteckning/${encodeURIComponent(n.id)}">
    <div class="glyph">≡</div>
    <div class="main">
      <div class="title">${esc(n.title)}<span class="tags">${tagHtml(n.tags)}</span></div>
      <div class="sub">${[(n.tags || []).includes(String(n.folder || '').toUpperCase()) ? '' : cleanName(n.folder), n.modified ? shortDate(ymd(new Date(n.modified))) : ''].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('<i class="sep">·</i>')}</div>
    </div></a>`;
}

export function section(id, title, n, body, extra = '', action = '') {
  const closed = S.closed[id] ? 'closed' : '';
  return `<section class="sec ${closed} ${extra}" data-sec="${id}"><h2><span class="h">${title}</span>${n != null ? `<span class="n">${n}</span>` : ''}${action}</h2><div class="body">${body}</div></section>`;
}
export const empty = s => `<p class="empty">${s}</p>`;

// Befintlig sak: fokus på själva rutan i stället för titeln (ingen markör i titeln, inget tangentbord på mobilen).
// Titlar som textrutor som växer (radbryts på mobilen); Enter sparar.
const growTitle = el => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; };
document.addEventListener('input', e => { if (e.target.matches?.('textarea.grow')) growTitle(e.target); });
document.addEventListener('keydown', e => { if (e.target.matches?.('textarea.grow') && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.form?.requestSubmit(); } });
const calmFocus = d => { d.setAttribute('tabindex', '-1'); document.activeElement?.blur(); d.focus({ preventScroll: true }); d.querySelectorAll('textarea.grow').forEach(growTitle); };

// ---------- ark (dialoger) ----------
const DIALOGS = `
<dialog id="taskDlg" class="sheet">
  <form id="taskForm">
    <textarea id="tTitle" class="big-input grow" placeholder="Uppgift" rows="1" required></textarea>
    <div class="props">
      <div class="prop"><span class="pk" title="Var i flödet uppgiften står – skriv !fokus i titeln eller välj här">Status</span><div class="pval"><div class="tagpick stpick" id="tStatus"></div></div></div>
      <div class="prop"><span class="pk" title="När du tänkt göra den – visas på Idag från den dagen">Startdag</span><div class="pval"><input type="date" id="tDue" aria-label="Datum"><div class="quick" id="tQuick"><button type="button" data-due="0">Idag</button><button type="button" data-due="1">Imorgon</button><button type="button" data-due="sat">Helgen</button><button type="button" data-due="mon">Måndag</button><button type="button" data-due="7">Om en vecka</button><button type="button" data-due="">Inget datum</button></div></div></div>
      <div class="prop"><span class="pk" title="När den måste vara klar – brinner från den dagen">Deadline</span><div class="pval"><input type="date" id="tDeadline" aria-label="Deadline"></div></div>
      <div class="prop"><span class="pk" title="Uppgiften är gömd i Idag och listorna tills den dagen">Visa från</span><div class="pval"><input type="date" id="tDefer" aria-label="Visa från"><small class="ehint">Göms tills dess</small></div></div>
      <div class="prop"><span class="pk">Lista</span><div class="pval"><select id="tList" aria-label="Lista"></select></div></div>
      <div class="prop"><span class="pk">Kontakt</span><div class="pval"><input id="tContact" placeholder="Tom – skriv ett namn" list="contactList" autocomplete="off"><datalist id="contactList"></datalist></div></div>
      <div class="prop"><span class="pk">Projekt</span><div class="pval"><div class="tagpick" id="tTags"></div></div></div>
      <div class="prop"><span class="pk" title="Var eller med vad – skriv :telefon i titeln eller välj här">Kontext</span><div class="pval"><div class="tagpick" id="tCtx"></div></div></div>
    </div>
    <textarea id="tNotes" rows="5" placeholder="Anteckning, steg eller länkar …"></textarea>
    <details id="tBlock"><summary>Boka tid i kalendern</summary>
      <div class="row"><input type="date" id="tbDate"><input type="time" id="tbTime" step="900">
        <select id="tbLen"><option value="30">30 min</option><option value="60" selected>1 tim</option><option value="90">1½ tim</option><option value="120">2 tim</option><option value="180">3 tim</option><option value="240">4 tim</option></select></div>
      <div class="row"><select id="tbCal"></select><button type="button" class="solid" id="tbAdd">Boka</button></div>
    </details>
    <div class="links" id="tLinks"></div>
    <div class="actions"><button type="button" class="ghost danger" id="tDelete">Ta bort</button><span class="spacer"></span><button type="button" class="ghost" id="tCancel">Avbryt</button><button type="submit">Spara</button></div>
  </form>
</dialog>
<dialog id="evDlg" class="sheet evdlg">
  <form id="evForm">
    <textarea id="eTitle" class="big-input grow" placeholder="Händelse" rows="1" required></textarea>
    <div class="ev-parse enew" id="eParse"></div>
    <div class="etpls ev-tpls enew" id="eTpls"></div>
    <div class="vlink" id="eLink" hidden></div>
    <div class="props">
      <div class="prop ev-tid"><span class="pk">Tid</span><div class="pval">
        <div class="ev-sum" id="eSum"></div>
        <div class="row when"><input type="date" id="eDate" aria-label="Dag"><input type="time" id="eStart" step="300" aria-label="Start"><span id="eDash" class="dash">–</span><input type="time" id="eEnd" step="300" aria-label="Slut"><span id="eDashD" class="dash" hidden>till</span><input type="date" id="eEndDate" aria-label="Sista dag" hidden><input type="checkbox" id="eAllDay" hidden></div>
        <div class="ev-chips ev-days enew" id="eDays"></div>
        <div class="ev-chips ev-dur" id="eDur"></div>
        <p class="ev-clash" id="eClash" hidden></p>
      </div></div>
      <div class="prop enew"><span class="pk">Deltagare</span><div class="pval"><div class="ev-gw"><div class="ev-gbox"><span class="ev-gchips" id="eGChips"></span><input id="eGuestQ" placeholder="Namn eller e-post" autocomplete="off" role="combobox" aria-controls="eGList"></div><div class="ev-places" id="eGList" role="listbox" hidden></div></div><div class="ev-gfreq" id="eGFreq"></div><div class="ev-ft" id="eFind" hidden></div><input type="hidden" id="eGuests"></div></div>
      <div class="prop enew"><span class="pk">Video</span><div class="pval"><div class="evid" role="group" aria-label="Videomöte">${[['', 'Inget'], ['meet', 'Meet'], ['zoom', 'Zoom'], ['teams', 'Teams'], ['facetime', 'FaceTime']].map(([k, l]) => `<button type="button" data-evid="${k}" class="${k ? '' : 'on'}">${l}</button>`).join('')}</div></div></div>
      <div class="prop"><span class="pk">Plats</span><div class="pval"><div class="ev-locw"><input id="eLoc" placeholder="Sök adress eller ställe" autocomplete="off" role="combobox" aria-autocomplete="list" aria-controls="ePlaces"><div class="ev-places" id="ePlaces" role="listbox" hidden></div></div></div></div>
      <div class="prop"><span class="pk">Kalender</span><div class="pval"><div class="ev-cals" id="eCals"></div><span class="ev-calsel enew"><span class="ev-cpick"><button type="button" class="ev-cbtn" id="eCalBtn" data-ecalbtn aria-haspopup="listbox"><i id="eCalDot"></i><span id="eCalName"></span><b>⌄</b></button><div class="ev-cmenu" id="eCalMenu" role="listbox" hidden></div></span><select id="eCal" aria-label="Kalender" hidden></select><button type="button" class="ev-calord" data-ecalorder title="Välj ordningen i listan">Ordna …</button></span></div></div>
      <details class="ev-opts enew" id="eOpts" open><summary>Restid, påminnelse och mallar</summary>
        <div class="prop"><span class="pk">Restid</span><div class="pval"><select id="eTravel" aria-label="Restid"><option value="0">Ingen</option><option value="15">15 min</option><option value="30">30 min</option><option value="45">45 min</option><option value="60">1 tim</option><option value="90">1½ tim</option><option value="120">2 tim</option></select><small class="ehint">Blockar tiden före i kalendern</small></div></div>
        <div class="prop"><span class="pk">Påminn</span><div class="pval"><select id="eRemind" aria-label="Påminnelse"><option value="">Kalenderns standard</option><option value="none">Ingen</option><option value="0">När det börjar</option><option value="5">5 min före</option><option value="10">10 min före</option><option value="15">15 min före</option><option value="30">30 min före</option><option value="60">1 tim före</option><option value="1440">1 dag före</option></select></div></div>
        <div class="prop"><span class="pk">Mall</span><div class="pval"><button type="button" class="etpl-save" data-etplsave title="Spara det du fyllt i som mall">+ Spara som mall</button></div></div>
      </details>
    </div>
    <textarea id="eDesc" rows="3" placeholder="Anteckning"></textarea>
    <div class="escope" id="eScope" hidden><span>Återkommande:</span><label><input type="radio" name="eScope" value="one" checked> Bara den här</label><label><input type="radio" name="eScope" value="all"> Hela serien</label><small id="eScopeHint"></small></div>
    <div class="emore" id="eMore"></div>
    <p class="hint" id="eHint"></p>
    <div class="links" id="eLinks"></div>
    <div class="actions"><button type="button" class="ghost danger" id="eDelete">Ta bort</button><span class="spacer"></span><button type="button" class="ghost" id="eCancel">Avbryt</button><button type="submit" id="eSave">Spara</button></div>
  </form>
</dialog>
<dialog id="addDlg" class="sheet">
  <form id="addForm">
    <div class="seg" role="group"><button type="button" data-kind="task" class="on">Uppgift</button><button type="button" data-kind="event">Händelse</button><button type="button" data-kind="note">Anteckning</button></div>
    <input id="addTitle" class="big-input" placeholder="Vad?" autocomplete="off" required>
    <textarea id="addText" placeholder="Text" rows="5" hidden></textarea>
    <div class="row" id="addWhen"><input type="date" id="addDate"><input type="time" id="addTime" step="900" hidden></div>
    <select id="addCal" hidden></select><select id="addList" hidden></select>
    <p class="hint" id="addHint"></p>
    <div class="actions"><span class="spacer"></span><button type="button" class="ghost" id="addCancel">Avbryt</button><button type="submit">Spara</button></div>
  </form>
</dialog>
<dialog id="setupDlg" class="sheet">
  <form id="setupForm">
    <h2>Inställningar</h2>
    <div id="setupLook"></div>
    <div id="setupPrefs"></div>
    <div class="v3-lab">Koppla KC</div>
    <p class="hint">Adress och nyckel till Apps Script-webbappen. Sparas bara i den här webbläsaren. Den privata källan är valfri.</p>
    <label class="lbl">Jobb</label>
    <input id="setupUrl" placeholder="https://script.google.com/macros/s/…/exec" required>
    <input id="setupKey" placeholder="Nyckel" required>
    <label class="lbl">Privat (eget Google-konto)</label>
    <input id="setupUrl2" placeholder="https://script.google.com/macros/s/…/exec">
    <input id="setupKey2" placeholder="Nyckel">
    <div id="setupApple" hidden><label class="lbl">Apple på den här enheten</label>
      <label class="inline"><input type="checkbox" id="setupAppleOn"> Visa Apple Kalender, Påminnelser och Kontakter (privat)</label>
      <p class="hint" id="setupAppleHint"></p></div>
    <label class="lbl">Claude i KC (valfritt)</label>
    <input id="setupClaude" type="password" autocomplete="off" placeholder="API-nyckel från console.anthropic.com (sk-ant-…)">
    <p class="hint" id="setupClaudeHint">Nyckeln sparas i ditt Apps Script, inte i webbläsaren. Lämna tomt för att behålla den som finns.</p>
    <div class="actions"><button type="button" class="ghost" id="setupToApp" title="Öppnar KC-appen på den här datorn med samma adresser och nycklar">Koppla KC-appen</button><button type="button" class="ghost" id="setupKeys">Kortkommandon …</button><span class="spacer"></span><button type="button" class="ghost" id="setupCancel">Avbryt</button><button type="submit">Spara</button></div>
  </form>
</dialog>`;

export function initDialogs() {
  document.body.insertAdjacentHTML('beforeend', DIALOGS);
  bindTask(); bindEvent(); bindAdd(); bindSetup();
}
/** Gick det inte att spara öppnas rutan igen, med allt man skrev kvar. */
export const reopenDlg = d => { if (!document.querySelector('dialog[open]')) d.showModal(); };
const closeAll = () => $$('dialog[open]').forEach(d => d.close());

// ---------- uppgiftsredigeraren ----------
const listOptions = src => (S.data?.taskLists || []).filter(l => !src || l._src === src).map(l => `<option value="${esc(l.id)}">${esc(cleanName(l.title))}</option>`).join('');
const calOptions = src => (S.data?.writableCalendars || []).filter(c => !src || c._src === src).map(c => `<option value="${esc(c.id)}" data-src="${esc(c._src)}">${esc(c.name)}</option>`).join('');
const findTask = id => (S.data?.tasks || []).find(t => t.id === id);
let TASK = null, TTAGS = [];

/** Öppnar en uppgift. id = null skapar ny; preset = { due, tag, title, listId, contact }. */
/** Telefonens egna rutor (js/mob/) tar över här. task(id, preset) ger true om den öppnade något. */
export const HOOK = {};
export function openTask(id, preset = {}) {
  if (HOOK.task?.(id, preset)) return;
  const t = id ? findTask(id) : null;
  if (id && !t) return;
  TASK = t || { id: null, title: preset.title || '', notes: preset.notes || '', due: preset.due || null, listId: preset.listId || '', _src: preset.src || 'jobb', mode: S.mode, tags: [] };
  closeAll();
  const raw = String(TASK.title).match(TAG_RE) || [];
  TTAGS = raw.filter(x => !isDateTag(x)).map(x => x.toUpperCase());
  if (preset.tag && !TTAGS.includes(preset.tag)) TTAGS.push(preset.tag);
  $('#tTitle').value = TASK.title ? cleanTitle(TASK.title) : '';
  $('#tDue').value = TASK.due || '';
  $('#tList').innerHTML = listOptions(TASK._src);
  const inbox = (S.data?.taskLists || []).find(l => l._src === TASK._src && /INBOX/i.test(l.title));
  $('#tList').value = TASK.listId || inbox?.id || $('#tList').value;
  const c = t ? contactOf(t) : preset.contact || null;
  $('#tContact').value = c ? (c.name !== c.email ? `${c.name} <${c.email}>` : c.email) : '';
  $('#contactList').innerHTML = people().filter(p => p.email).slice(0, 800).map(p => `<option value="${esc(p.name !== p.email ? `${p.name} <${p.email}>` : p.email)}">`).join('');
  $('#tDeadline').value = deadlineOf(TASK) || '';
  $('#tDefer').value = (/^\s*Visa från:\s*(\d{4}-\d{2}-\d{2})/mi.exec(TASK.notes || '') || [])[1] || '';
  $('#tNotes').value = String(TASK.notes || '').split('\n').filter(l => !/^\s*(Kontakt|Deadline|Kontext|Visa från|Status):/i.test(l)).join('\n').replace(/^\n+/, '');
  TCTX = ctxOf(TASK); if (preset.ctx && !TCTX.includes(preset.ctx)) TCTX.push(preset.ctx);
  TSTATUS = preset.status || statusOf(TASK)?.id || '';
  drawTagPick(); drawCtxPick(); drawStatusPick();
  $('#tbCal').innerHTML = calOptions();
  const pref = (S.data?.writableCalendars || []).find(x => x.mode === TASK.mode); if (pref) $('#tbCal').value = pref.id;
  $('#tbDate').value = TASK.due && TASK.due >= todayStr() ? TASK.due : todayStr();
  $('#tbTime').value = `${String(Math.min(new Date().getHours() + 1, 20)).padStart(2, '0')}:00`;
  $('#tBlock').open = false; $('#tBlock').hidden = !t || !(S.data?.writableCalendars || []).length;
  $('#tDelete').hidden = !t;
  const mh = t && mailHref(t);
  $('#tLinks').innerHTML = !t ? '' : [
    mh && `<a href="${esc(mh)}">Öppna mailet</a>`,
    c && `<a href="#/person/${encodeURIComponent(c.email.toLowerCase())}">Allt med ${esc(firstName(c.name))}</a>`,
    `<a href="${claudeUrl('Uppgift: ' + t.title + (t.notes ? '\n' + t.notes : ''))}" target="_blank" rel="noopener">Fråga Claude</a>`,
    t.link && `<a href="${esc(t.link)}" target="_blank" rel="noopener">Öppna i Tasks</a>`,
    `<a href="#" data-delegate>Delegera…</a>`,
  ].filter(Boolean).join('') + (t ? `<div class="dlg-rel">${safeRel(() => relatedHtml('task', t.id, cleanTitle(t.title), { compact: true }))}</div>` : '');
  $('#taskDlg').showModal(); $$('#taskDlg textarea.grow').forEach(growTitle); if (t) calmFocus($('#taskDlg'));
  if (!t) setTimeout(() => $('#tTitle').focus(), 30);
}
let TSTATUS = '';
function drawStatusPick() {
  const el = $('#tStatus'); if (!el) return;
  el.innerHTML = statuses().map(s => `<button type="button" class="stp ${TSTATUS === s.id ? 'on' : ''}" data-tstatus="${esc(s.id)}" style="--sc:${s.col}" title="${esc(s.hint || '')}">${esc(s.name)}</button>`).join('');
  if (!el._b) { el._b = 1; el.addEventListener('click', e => { const b = e.target.closest('[data-tstatus]'); if (!b) return; TSTATUS = TSTATUS === b.dataset.tstatus ? '' : b.dataset.tstatus; drawStatusPick(); }); }
}
let TCTX = [];
function drawCtxPick() {
  const all = [...new Set([...allContexts(), ...TCTX])];
  $('#tCtx').innerHTML = all.map(c => `<button type="button" class="chip cxp ${TCTX.includes(c) ? 'on' : ''}" data-tctx="${esc(c)}" style="--tc:${tagColor(':' + c.toLowerCase())}">${esc(c)}</button>`).join('') + `<button type="button" class="chip ghost" data-tctxnew>+ Ny</button>`;
}
function drawTagPick() {
  const all = [...new Set([...knownTags(), ...TTAGS])];
  $('#tTags').innerHTML = all.map(g => `<button type="button" class="chip ${TTAGS.includes(g) ? 'on' : ''}" data-ttag="${esc(g)}">${esc(g.slice(1))}</button>`).join('');
}
function bindTask() {
  $('#tTags').addEventListener('click', e => {
    const b = e.target.closest('[data-ttag]'); if (!b) return;
    const g = b.dataset.ttag; TTAGS = TTAGS.includes(g) ? TTAGS.filter(x => x !== g) : [...TTAGS, g]; drawTagPick();
  });
  $('#tCtx').addEventListener('click', e => {
    if (e.target.closest('[data-tctxnew]')) { const n = prompt('Ny kontext:'); if (n?.trim()) { const x = n.trim().replace(/^:/, ''); TCTX.push(x[0].toUpperCase() + x.slice(1)); drawCtxPick(); } return; }
    const b = e.target.closest('[data-tctx]'); if (!b) return;
    const c = b.dataset.tctx; TCTX = TCTX.includes(c) ? TCTX.filter(x => x !== c) : [...TCTX, c]; drawCtxPick();
  });
  $('#tQuick').addEventListener('click', e => {
    const b = e.target.closest('[data-due]'); if (!b) return;
    const v = b.dataset.due, d = new Date();
    if (v === '') $('#tDue').value = '';
    else if (v === 'sat') { const n = (6 - d.getDay() + 7) % 7 || 7; $('#tDue').value = ymd(addDays(d, d.getDay() === 6 ? 0 : n)); }
    else if (v === 'mon') { const n = (8 - d.getDay()) % 7 || 7; $('#tDue').value = ymd(addDays(d, n)); }
    else $('#tDue').value = ymd(addDays(d, Number(v)));
  });
  $('#tCancel').addEventListener('click', () => $('#taskDlg').close());
  $('#taskForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const t = TASK;
    const dateTags = (String(t.title).match(TAG_RE) || []).filter(isDateTag);
    const title = [$('#tTitle').value.trim() || cleanTitle(t.title), ...TTAGS, ...dateTags].join(' ');
    let notes = setCtxLine(setDeadlineLine($('#tNotes').value.replace(/\s+$/, ''), $('#tDeadline').value), TCTX);
    notes = setMetaLine(notes, 'Visa från', $('#tDefer').value || '');
    { const s = statuses().find(x => x.id === TSTATUS), fromList = s && !/^\s*Status:/mi.test(TASK.notes || '') && statusOf(TASK)?.id === s.id;   // statusen kommer redan av listan
      notes = setMetaLine(notes, 'Status', s && !fromList ? s.name : ''); }
    const c = personIn($('#tContact').value);
    if (c) notes = contactLine(c) + (notes ? '\n' + notes : '');
    const due = $('#tDue').value || '', listId = $('#tList').value;
    $('#taskDlg').close();
    if (!t.id) {
      try { await api('addTask', { title, notes, due, listId }, true, t._src); toast('Sparat'); refresh(); }
      catch (e) { toast('Kunde inte spara – ' + e.message); if (TASK === t) reopenDlg($('#taskDlg')); }
      return;
    }
    const before = { ...t };
    const list = (S.data.taskLists || []).find(l => l.id === listId);
    Object.assign(t, { title, notes, due: due || null, pending: true, listId, list: list?.title || t.list, tags: [...new Set((title.match(TAG_RE) || []).map(x => x.toUpperCase()))] });
    emit('render');
    try {
      await api('updateTask', { listId: before.listId, taskId: t.id, title, notes, due, newListId: listId !== before.listId ? listId : '' }, true, t._src);
      toast('Sparat'); refresh();
    } catch (e) { Object.assign(t, before, { pending: false }); emit('render'); toast('Kunde inte spara – ' + e.message); if (TASK === t) reopenDlg($('#taskDlg')); }
  });
  $('#tDelete').addEventListener('click', async () => {
    const t = TASK; if (!confirm(`Ta bort "${cleanTitle(t.title)}"?`)) return;
    $('#taskDlg').close();
    const i = S.data.tasks.indexOf(t); S.data.tasks.splice(i, 1); emit('render');
    try { await api('deleteTask', { listId: t.listId, taskId: t.id }, true, t._src); toast('Borttagen'); }
    catch (e) { S.data.tasks.splice(i, 0, t); emit('render'); toast('Kunde inte ta bort – ' + e.message); }
  });
  $('#tbAdd').addEventListener('click', async () => {
    const t = TASK, date = $('#tbDate').value, time = $('#tbTime').value, minutes = Number($('#tbLen').value);
    if (!date || !time) return toast('Välj dag och tid');
    $('#taskDlg').close();
    await timeBlock(t, date, time, minutes, $('#tbCal').value);
  });
}

/** Bokar tid i kalendern för en uppgift och ger uppgiften datumet om den saknar ett. Används också vid drag till kalendern. */
export async function timeBlock(t, date, time, minutes = 60, calId) {
  const cals = S.data.writableCalendars || [];
  const cal = cals.find(c => c.id === calId) || cals.find(c => c.mode === t.mode && c._src === t._src) || cals[0];
  if (!cal) return toast('Ingen kalender att skriva till');
  const tags = (t.tags || []).filter(x => !isDateTag(x)).join(' ');
  const title = cleanTitle(t.title) + (tags ? ' ' + tags : '');
  const description = [`Tidsblock för uppgiften "${cleanTitle(t.title)}" (${t.list}).`, t.link ? 'Uppgiften: ' + t.link : ''].filter(Boolean).join('\n');
  const start = new Date(`${date}T${time}`), end = new Date(start.getTime() + minutes * 60000);
  const tmp = { id: 'tmp' + Date.now(), calId: cal.id, cal: cal.name, _src: cal._src, mode: cal.mode, title, location: '', allDay: false, start: start.toISOString(), end: end.toISOString(), tags: t.tags || [], writable: true, pending: true, block: t.id };
  S.data.events.push(tmp);
  const setDue = !t.due; if (setDue) t.due = date;
  emit('render');
  try {
    await api('addEvent', { title, date, time, minutes, calendarId: cal.id, description }, true, cal._src);
    if (setDue) await api('updateTask', { listId: t.listId, taskId: t.id, due: date }, true, t._src);
    toast(`Bokat ${dayLabel(date)} ${time}`); refresh();
  } catch (e) { S.data.events = S.data.events.filter(x => x !== tmp); emit('render'); toast('Kunde inte boka – ' + e.message); }
}

const safeRel = fn => { try { return fn(); } catch (e) { console.warn(e); return ''; } };
document.addEventListener('click', e => { if (e.target.closest('[data-delegate]')) { e.preventDefault(); const t = TASK; $('#taskDlg').close(); import('./plan.js').then(m => m.delegateDialog(t)); } });
// Länkar i dialogerna stänger dialogen när man navigerar
document.addEventListener('click', e => { const a = e.target.closest('dialog a[href^="#/"]'); if (a) a.closest('dialog')?.close(); });

// ---------- händelseredigeraren ----------
let EVENT = null;
let EVX = 0;    // hela dygn utöver det klockslagen säger, för händelser över flera dagar
let EVL = 60;   // längden just nu, så att den följer med när starttiden ändras
const allEvents = () => [...(S.data?.events || []), ...S.extraEvents];
export const findEvent = (id, start) => allEvents().find(e => e.id === id && e.start === start) || allEvents().find(e => e.id === id);

/** Öppnar en händelse. id = null skapar ny; preset = { date, time, endTime, allDay, title, tag }. */
export function openEvent(id, start, preset = {}) {
  const e = id ? findEvent(id, start) : null;
  if (id && !e) return;
  closeAll();
  const isNew = !e; EVX = 0;
  const cals = S.data?.writableCalendars || [];
  EVENT = e || { id: null, title: preset.title || (preset.tag ? ' ' + preset.tag : ''), allDay: !!preset.allDay, location: '', description: '', writable: true, mode: S.mode,
    start: preset.allDay ? (preset.date || todayStr()) : new Date(`${preset.date || todayStr()}T${preset.time || defTime(preset.date)}`).toISOString(),
    end: preset.allDay ? ymd(addDays(parseYmd(preset.date || todayStr()), 1)) : new Date(new Date(`${preset.date || todayStr()}T${preset.time || defTime(preset.date)}`).getTime() + (preset.endTime ? (toMin(preset.endTime) - toMin(preset.time || defTime(preset.date)) + 1440) % 1440 || 1440 : 60) * 60e3).toISOString() };
  const editable = isNew ? !!cals.length : (e.writable && !String(e.id).startsWith('tmp'));
  $('#eTitle').value = EVENT.title;
  $('#eAllDay').checked = !!EVENT.allDay;
  if (EVENT.allDay) {
    $('#eDate').value = EVENT.start;
    const last = ymd(addDays(parseYmd(EVENT.end), -1));
    $('#eEndDate').value = last > EVENT.start ? last : EVENT.start;
    $('#eStart').value = '09:00'; $('#eEnd').value = '10:00';
  } else {
    $('#eDate').value = ymd(new Date(EVENT.start));
    $('#eStart').value = hhmm(EVENT.start); $('#eEnd').value = hhmm(EVENT.end);
    $('#eEndDate').value = ymd(new Date(EVENT.end));
    EVX = Math.max(0, Math.round((parseYmd($('#eEndDate').value) - parseYmd($('#eDate').value)) / 864e5) - (toMin($('#eEnd').value) <= toMin($('#eStart').value) ? 1 : 0));
  }
  $('#eLoc').value = EVENT.location || '';
  $('#eDesc').value = EVENT.description || '';
  $('#eCal').innerHTML = evCalOptions();
  { const oc = orderedCals(), first = oc.find(c => c.mode === S.mode) || oc[0]; if (first) $('#eCal').value = first.id; }
  calDot();
  $('#eCals').innerHTML = isNew ? '' : `<span class="ev-calname"><i style="background:${esc(e.color || (S.data?.calendars || []).find(c => c.id === e.calId)?.color || 'var(--ink-3)')}"></i>${esc(e.cal || '')}</span>`;
  $$('#evForm .enew').forEach(x => x.hidden = !isNew);
  $('#eOpts').open = true; $('#eParse').innerHTML = ''; EVP = null;
  $$('#evForm [data-touched]').forEach(x => delete x.dataset.touched);
  $('#ePlaces').hidden = true;
  $('#eTitle').placeholder = isNew ? 'T.ex. lunch med Kim tis 12 på Riche' : 'Händelse';
  $('#eTravel').value = '0'; $('#eRemind').value = ''; $('#eGuests').value = ''; FT_OPEN = false; $('#eFind').hidden = true; GUESTS = []; $('#eGuestQ').value = ''; gDraw(); loadFreq(); $$('#evForm [data-evid]').forEach(b => b.classList.toggle('on', !b.dataset.evid));
  if (isNew) renderTpls();
  setAllDay(); evSync(); if (isNew && String(EVENT.title).trim()) evParse();
  $('#evForm').querySelectorAll('input, textarea').forEach(x => x.disabled = !editable);
  $('#eSave').hidden = !editable; $('#eDelete').hidden = !editable || isNew;
  $('#eLoc').hidden = !editable && !EVENT.location; $('#eDesc').hidden = !editable && !EVENT.description;
  $('#eDur').hidden = !editable;
  $('#eCancel').textContent = editable ? 'Avbryt' : 'Stäng';
  $('#eHint').textContent = isNew ? '' : editable ? e.cal : `${e.cal} · Läses bara härifrån.`;
  $('#eScope').hidden = !(editable && !isNew && e.recurring); $('#eScope').querySelector('[value=one]').checked = true; $('#eScopeHint').textContent = '';
  $('#eMore').innerHTML = ''; MORE = null; drawLink(isNew ? null : e);
  if (!isNew && e.calId && !String(e.id).startsWith('tmp')) loadMore(e);
  $('#eLinks').innerHTML = isNew ? '' : [
    `<a href="#/mote/${encodeURIComponent(e.id)}/${encodeURIComponent(e.start)}" data-closedlg>Mötessida</a>`,
    e.calId && `<a href="${esc(gcalLink(e))}" target="_blank" rel="noopener">Öppna i Google Kalender</a>`,
    `<a href="${claudeUrl('Kalenderhändelse: ' + e.title + ' ' + (e.allDay ? e.start : new Date(e.start).toLocaleString('sv-SE')) + (e.location ? ', ' + e.location : '') + (e.description ? '\n' + e.description : ''))}" target="_blank" rel="noopener">Fråga Claude</a>`,
  ].filter(Boolean).join('') + (isNew ? '' : `<div class="dlg-rel">${safeRel(() => relatedHtml('event', eventKey(e), e.title, { compact: true }))}</div>`);
  $('#evDlg').showModal(); $$('#evDlg textarea.grow').forEach(growTitle); if (!isNew) calmFocus($('#evDlg'));
  if (isNew) setTimeout(() => { const i = $('#eTitle'); i.focus(); i.setSelectionRange(0, 0); }, 30);
}
// ---------- videolänken: syns i händelsen och direkt när den skapats, med Kopiera ----------
const linkHtml = v => `<span class="vlink-k">${esc(v.kind)}</span><a class="vlink-u" href="${esc(v.url)}" target="_blank" rel="noopener" title="Anslut till ${esc(v.kind)}">${esc(shortUrl(v.url))}</a><button type="button" class="btn small solid" data-vcopy="${esc(v.url)}">Kopiera länk</button>`;
/** Efter att en händelse skapats: se till att Meet-länken finns, visa den, och säg till om inbjudan inte gick ut. */
async function afterCreate(p, r, ev) {
  // Äldre Kod.gs svarar utan `invited` och har då inte bjudit in någon.
  const noInvite = p.guests && r?.invited == null ? `<p>Inbjudan skickades inte till ${esc(p.guests.split(',').join(', '))}. Öppna händelsen och tryck Bjud in.</p>` : '';
  if (!p.meet) { if (noInvite) linkCard(p.title, noInvite); return; }
  try {
    const url = await ensureMeet(api, { calendarId: r.calId || ev.calId, id: r.id, start: ev.start, src: ev._src }, r.meet);
    ev.meet = url; linkCard(p.title, `<div class="vlink">${linkHtml({ kind: 'Meet', url })}</div>${noInvite}`);
  } catch (err) { linkCard(p.title, `<p>Händelsen är sparad, men Meet-länken gick inte att skapa (${esc(err.message)}). Öppna händelsen och tryck Lägg till Google Meet.</p>${noInvite}`); }
}
function drawLink(e) { const v = e && videoOf(e), b = $('#eLink'); b.hidden = !v; b.innerHTML = v ? linkHtml(v) : ''; }
/** Ruta som ligger kvar tills man stänger den: länken till mötet man just skapade, eller vad som gick fel. */
function linkCard(title, body) {
  $('#vCard')?.remove();
  const c = document.createElement('div'); c.id = 'vCard'; c.className = 'vcard'; c.setAttribute('role', 'status');
  c.innerHTML = `<div class="vcard-t"><b>${esc(title)}</b><button type="button" data-vclose aria-label="Stäng">✕</button></div>${body}`;
  document.body.appendChild(c);
}
document.addEventListener('click', async ev => {
  if (ev.target.closest('[data-vclose]')) return $('#vCard')?.remove();
  const b = ev.target.closest('[data-vcopy]'); if (!b) return;
  ev.preventDefault();
  const ok = await copyText(b.dataset.vcopy, b.parentElement);
  b.textContent = ok ? 'Kopierad ✓' : 'Markera och kopiera'; setTimeout(() => { b.textContent = 'Kopiera länk'; }, 1800);
});
// ---------- deltagare, svar, Meet (Kalender 2) ----------
let MORE = null;
const RESP = { accepted: ['✓', 'Ja'], tentative: ['?', 'Kanske'], declined: ['✕', 'Nej'], needsAction: ['·', 'Inte svarat'] };
async function moreFor(e) {
  if (MORE && MORE._for === e) return MORE;
  const r = await api('eventMore', { calendarId: e.calId, id: e.id, start: e.start }, false, e._src);
  MORE = { ...r, _for: e }; return MORE;
}
async function loadMore(e) {
  const box = $('#eMore');
  box.innerHTML = '<span class="hint">Hämtar deltagare…</span>';
  try {
    const m = await moreFor(e);
    if (EVENT !== e) return;
    if (!m.found) { box.innerHTML = ''; return; }
    if (m.meet) { e.meet = m.meet; drawLink(e); }
    const ppl = (m.attendees || []).filter(a => !a.self || !m.organizer?.self);
    const others = (m.attendees || []).filter(a => !a.self);
    box.innerHTML = [
      m.meet ? '' : (e.writable && (!m.organizer || m.organizer.self) ? `<button type="button" class="btn small emeet" data-addmeet>Lägg till Google Meet</button>` : ''),
      m.myStatus && !m.organizer?.self ? `<div class="ersvp"><span>Svara:</span>${['accepted', 'tentative', 'declined'].map(st => `<button type="button" class="chip ${m.myStatus === st ? 'on' : ''}" data-rsvp="${st}">${RESP[st][1]}</button>`).join('')}</div>` : '',
      others.length ? `<div class="eppl">${m.organizer && !m.organizer.self ? `<div class="sub">Arrangör: ${esc(m.organizer.name || m.organizer.email)}</div>` : ''}${others.slice(0, 12).map(a => `<span class="eat r-${esc(a.response)}" title="${esc(a.email)} · ${esc(RESP[a.response]?.[1] || '')}"><i>${RESP[a.response]?.[0] || '·'}</i>${esc(a.name || a.email.split('@')[0])}</span>`).join('')}${others.length > 12 ? `<span class="sub">+${others.length - 12} till</span>` : ''}</div>` : '',
      e.writable && m.canInvite && (!m.organizer || m.organizer.self) ? `<div class="einv"><input id="eInvite" placeholder="Bjud in – e-post, flera med komma" autocomplete="off"><button type="button" class="btn small" data-invite>Bjud in</button></div>` : '',
    ].filter(Boolean).join('');
  } catch (err) { box.innerHTML = /okänd action/.test(err.message) ? '' : `<span class="hint">Deltagare kunde inte hämtas (${esc(err.message)}).</span>`; }
}
document.addEventListener('click', async ev => {
  const b = ev.target.closest('#eMore [data-rsvp], #eMore [data-addmeet], #eMore [data-invite]'); if (!b) return;
  const e = EVENT, m = MORE; if (!e || !m) return;
  try {
    if (b.dataset.rsvp) {
      const all = !!e.recurring && confirm('Svara för hela serien? (Avbryt = bara den här gången)');
      b.disabled = true;
      await api('rsvp', { calendarId: e.calId, eventId: m.eventId, recurringEventId: m.recurringEventId, status: b.dataset.rsvp, all }, true, e._src);
      toast('Svar skickat: ' + RESP[b.dataset.rsvp][1]); MORE = null; loadMore(e);
    } else if (b.hasAttribute('data-addmeet')) {
      b.disabled = true; b.textContent = 'Skapar…';
      e.meet = await ensureMeet(api, { calendarId: e.calId, id: e.id, start: e.start, src: e._src });
      if (EVENT === e) drawLink(e); MORE = null; loadMore(e); emit('render');
    } else if (b.hasAttribute('data-invite')) {
      const emails = $('#eInvite').value.split(/[,;\s]+/).filter(x => /@/.test(x)); if (!emails.length) return toast('Skriv en e-postadress');
      const notify = confirm(`Bjuda in ${emails.join(', ')}?\n\nOK = Google skickar inbjudan nu. Avbryt = lägg till utan att skicka.`);
      b.disabled = true;
      const r = await api('invite', { calendarId: e.calId, eventId: m.eventId, emails, notify }, true, e._src);
      toast(r.added ? `${r.added} inbjuden${notify ? ' – inbjudan skickad' : ''}` : 'Fanns redan'); MORE = null; loadMore(e);
    }
  } catch (err) { b.disabled = false; if (b.hasAttribute('data-addmeet')) b.textContent = `Gick inte (${err.message}) – försök igen`; toast('Gick inte – ' + err.message); }
});

/** Nästa halvtimme idag (minst 15 min fram), annars 09:00. */
const nextHalf = () => { const n = new Date(), m = Math.ceil((n.getHours() * 60 + n.getMinutes() + 15) / 30) * 30; return m >= 23 * 60 ? '09:00' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const defTime = d => !d || d === todayStr() ? nextHalf() : '09:00';
function setAllDay() {
  const a = $('#eAllDay').checked;
  const d = a || EVX > 0;
  $('#eStart').hidden = a; $('#eEnd').hidden = a; $('#eDash').hidden = a; $('#eEndDate').hidden = !d; $('#eDashD').hidden = !d;
}
/* ---------- Ny händelse (dec 2026): skriv som till en människa, se vad KC förstod, justera med ett tryck ---------- */
let EVP = null;   // senaste tolkningen av titeln
const DUR = [[15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 h'], [90, '1½ h'], [120, '2 h'], [180, '3 h']];
const toMin = x => { const [h, m] = String(x || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
const fmtM = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const lenTxt = m => m < 60 ? m + ' min' : (m % 60 ? (Math.floor(m / 60) + (m % 60 === 30 ? '½' : ' h ' + m % 60 + ' min')).replace(/½$/, '½ h') : m / 60 + ' h');
/* Kalender: rullista i Mathias egen ordning (samma ordning som i kalenderpanelen; ändras med Ordna …). */
function orderedCals() {
  const ord = calPrefs().order || [], ix = c => { const i = ord.indexOf(calPrefKey(c)); return i < 0 ? 999 : i; };
  return (S.data?.writableCalendars || []).slice().sort((a, b) => ix(a) - ix(b));
}
const evCalOptions = () => orderedCals().map(c => `<option value="${esc(c.id)}" data-src="${esc(c._src)}">${esc(cleanName(c.name || ''))}</option>`).join('');
function calDot() { const c = (S.data?.writableCalendars || []).find(x => x.id === $('#eCal').value); const d = $('#eCalDot'); if (d) d.style.background = c ? calColorOf(c) : 'var(--ink-3)'; const n = $('#eCalName'); if (n) n.textContent = c ? cleanName(c.name || '') : 'Välj kalender'; }
/* Egen kalenderväljare: rullista med kalenderns färg framför varje namn (en vanlig select kan inte visa färg). */
function calMenu(open) {
  const m = $('#eCalMenu'); if (!m) return;
  if (open === undefined) open = m.hidden;
  if (!open) { m.hidden = true; return; }
  const cur = $('#eCal').value;
  m.innerHTML = orderedCals().map(c => `<button type="button" role="option" class="ev-copt ${c.id === cur ? 'on' : ''}" data-ecpick="${esc(c.id)}"><i style="background:${calColorOf(c)}"></i><span>${esc(cleanName(c.name || ''))}</span><em>${c.mode === 'privat' ? 'Privat' : 'Jobb'}</em></button>`).join('');
  m.hidden = false; m.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
function calOrderDlg() {
  document.querySelector('#evCalOrd')?.remove();
  let list = orderedCals();
  const d = document.createElement('dialog'); d.id = 'evCalOrd'; d.className = 'sheet tptiles-dlg'; document.body.appendChild(d);
  const draw = () => { d.innerHTML = `<form method="dialog"><h2>Ordna kalendrar</h2><p class="tpt-hint">Dra kalendrarna i den ordning du vill ha dem i listan när du skapar en händelse. Den översta för Jobb eller Privat blir förvald. Samma ordning används i kalenderpanelen.</p>
    <div class="tpt-list">${list.map((c, i) => `<div class="tpt-r cord-r" data-ci="${i}"><span class="cord-grip" aria-hidden="true">⋮⋮</span><i class="tpdc-d" style="--tc:${calColorOf(c)};width:10px;height:10px;border-radius:50%;background:var(--tc)"></i><span class="tpt-l">${esc(cleanName(c.name || ''))}</span><span class="tpt-kind">${c.mode === 'privat' ? 'Privat' : 'Jobb'}</span></div>`).join('')}</div>
    <div class="row"><span class="sp"></span><button class="btn solid" data-cs>Spara</button></div></form>`; };
  d.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-cs')) {
      list = [...d.querySelectorAll('.cord-r')].map(r => list[+r.dataset.ci]);
      const keys = new Set(list.map(calPrefKey)), rest = (S.data?.calendars || []).filter(c => !keys.has(calPrefKey(c)));
      setCalOrder([...list, ...rest]); const cur = $('#eCal').value; $('#eCal').innerHTML = evCalOptions(); $('#eCal').value = cur; calDot(); toast('Ordningen sparad');
    }
  });
  // Dra och släpp med pekare (mus och finger): raden följer med, de andra flyttar sig.
  d.addEventListener('pointerdown', e => {
    const row = e.target.closest('.cord-r'); if (!row || e.button > 0) return;
    e.preventDefault();
    const box = row.parentElement;
    row.classList.add('drag');
    const mv = ev => {
      const rows = [...box.querySelectorAll('.cord-r')].filter(r => r !== row);
      const after = rows.find(r => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
      if (after) { if (row.nextElementSibling !== after) box.insertBefore(row, after); } else if (box.lastElementChild !== row) box.appendChild(row);
    };
    // Lyssna på dokumentet: att flytta raden i DOM:en släpper annars pekarfångsten.
    const up = () => { row.classList.remove('drag'); document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); };
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
  });
  draw(); d.showModal();
}
function calChips() {
  const cals = S.data?.writableCalendars || [], cur = $('#eCal').value;
  const col = c => c.color || (S.data?.calendars || []).find(x => x.id === c.id)?.color || 'var(--ink-3)';
  return cals.map(c => `<button type="button" class="ev-cal ${c.id === cur ? 'on' : ''}" data-ecal="${esc(c.id)}" style="--cc:${esc(col(c))}"><i></i>${esc(cleanName(c.name || c.summary || ''))}</button>`).join('');
}
function recentPlaces() {
  const cnt = {}; (S.data?.events || []).forEach(e => { const l = String(e.location || '').trim(); if (l && !/^https?:|meet\.google|zoom\.us|teams\./i.test(l) && l.length < 80) cnt[l] = (cnt[l] || 0) + 1; });
  return Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).slice(0, 40);
}
/* Plats: förslag medan man skriver – senaste platserna, Google (via Apps Script) och OpenStreetMap (Photon) som reserv. */
let PL_T = 0, PL_N = 0, PL_SEL = -1, PL_LIST = [];
const plKey = x => (x.name ? x.name + ', ' : '') + x.address;
function plDraw() {
  const box = $('#ePlaces'), q = $('#eLoc').value.trim();
  box.hidden = !PL_LIST.length || !q && !PL_LIST.length;
  box.innerHTML = PL_LIST.map((x, i) => `<button type="button" role="option" class="ev-pl ${i === PL_SEL ? 'sel' : ''}" data-pl="${i}"><span class="ev-pl-ic">${x.recent ? icon('clock', 13) : icon('pin', 13)}</span><span class="ev-pl-t"><b>${esc(x.name || x.address.split(',')[0])}</b><small>${esc(x.name ? x.address : x.address.split(',').slice(1).join(',').trim())}</small></span></button>`).join('');
}
async function plSearch() {
  const q = $('#eLoc').value.trim(), n = ++PL_N, lq = q.toLowerCase();
  const rec = recentPlaces().filter(x => !q || x.toLowerCase().includes(lq)).slice(0, q ? 3 : 5).map(x => ({ name: '', address: x, recent: true }));
  PL_LIST = rec; PL_SEL = -1; plDraw();
  if (q.length < 3 || /^https?:/i.test(q)) return;
  const src = (S.data?.writableCalendars || []).find(c => c.id === $('#eCal').value)?._src || 'jobb';
  const goog = api('places', { q }, false, src).then(r => r.places || []).catch(() => []);
  const osm = fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lat=59.33&lon=18.07`).then(r => r.json()).then(j => (j.features || []).map(f => { const p = f.properties || {}; const street = [p.street, p.housenumber].filter(Boolean).join(' '); const city = p.city || p.town || p.village || p.county || ''; const name = p.name && p.name !== street ? p.name : ''; return { name, address: [street, p.postcode && city ? p.postcode + ' ' + city : city, p.country && p.country !== 'Sverige' && p.country !== 'Sweden' ? p.country : ''].filter(Boolean).join(', ') || p.name || '' }; }).filter(x => x.address)).catch(() => []);
  const [g, o] = await Promise.all([goog, osm]);
  if (n !== PL_N) return;
  const seen = new Set(rec.map(x => plKey(x).toLowerCase()));
  PL_LIST = [...rec, ...g, ...o].filter(x => { const k = plKey(x).toLowerCase(); if (seen.has(k) && !x.recent) return false; seen.add(k); return true; }).slice(0, 8);
  plDraw();
}
function plPick(i) { const x = PL_LIST[i]; if (!x) return; $('#eLoc').value = plKey(x); $('#eLoc').dataset.touched = 1; PL_LIST = []; plDraw(); }
/* Deltagare: förslag medan man skriver, de man oftast har möten med först (EXTRA.frequentGuests i Kod.gs, annars kontakter). */
let GUESTS = [], G_SEL = -1, G_LIST = [];
async function loadFreq() {
  const c = store.get('freqGuests3', null);
  if (c && Date.now() - c.t < 6 * 3600e3) return gDraw();
  try { const r = await api('frequentGuests', {}, false, 'jobb'); store.set('freqGuests3', { t: Date.now(), list: r.guests || [] }); gDraw(); } catch { store.set('freqGuests3', { t: Date.now() - 5 * 3600e3, list: c?.list || [] }); }
}
const freq = () => store.get('freqGuests3', null)?.list || [];
function gCandidates(q) {
  const lq = q.toLowerCase(), have = new Set(GUESTS.map(g => g.email));
  const f = freq(), fm = new Map(f.map((x, i) => [x.email, i]));
  const all = new Map();
  f.forEach(x => all.set(x.email, { email: x.email, name: x.name || personByKey(x.email)?.name || '', n: x.n, v: x.v || 0 }));
  people().forEach(p => { if (p.email && !(p.emails || []).some(e => all.has(e.toLowerCase()))) all.set(p.email, { email: p.email, name: p.name || '', n: 0 }); });
  const words = lq.split(/\s+/).filter(Boolean);
  const hitOf = x => { const hay = (x.name + ' ' + x.email).toLowerCase(); return words.every(w => hay.includes(w)) ? (x.name.toLowerCase().startsWith(lq) || x.email.startsWith(lq) ? 0 : 1) : -1; };
  return [...all.values()].filter(x => !have.has(x.email) && (!q || hitOf(x) >= 0))
    .sort((a, b) => (q ? hitOf(a) - hitOf(b) : 0) || (b.v || 0) - (a.v || 0) || (fm.has(a.email) ? fm.get(a.email) : 999) - (fm.has(b.email) ? fm.get(b.email) : 999) || a.name.localeCompare(b.name, 'sv')).slice(0, 8);
}
function gDraw() {
  $('#eGuests').value = GUESTS.map(g => g.email).join(',');
  $('#eGChips').innerHTML = GUESTS.map((g, i) => `<span class="ev-gc" title="${esc(g.email)}">${avatarHtml({ name: g.name || g.email, email: g.email }, 18, false)}${esc(g.name ? firstName(g.name) : g.email)}<button type="button" data-gdel="${i}" aria-label="Ta bort">×</button></span>`).join('');
  const q = $('#eGuestQ').value.trim();
  const top = q ? [] : gCandidates('').filter(x => freq().some(f => f.email === x.email)).slice(0, 6);
  const ftb = GUESTS.length ? `<button type="button" class="ev-ftbtn ${FT_OPEN ? 'on' : ''}" data-ftopen>${icon('calendar', 13)} Hitta en tid</button>` : '';
  $('#eGFreq').innerHTML = ftb + (top.length ? `<span class="ev-gf-h">Ofta</span>${top.map(x => `<button type="button" data-gadd="${esc(x.email)}" data-gname="${esc(x.name)}">${avatarHtml({ name: x.name || x.email, email: x.email }, 16, false)}${esc(x.name ? firstName(x.name) : x.email.split('@')[0])}</button>`).join('')}` : '');
  if (FT_OPEN) ftDraw();
  const box = $('#eGList');
  box.hidden = !G_LIST.length;
  box.innerHTML = G_LIST.map((x, i) => `<button type="button" role="option" class="ev-pl ${i === G_SEL ? 'sel' : ''}" data-gpick="${i}">${avatarHtml({ name: x.name || x.email, email: x.email }, 26, false)}<span class="ev-pl-t"><b>${esc(x.name || x.email)}</b><small>${esc(x.email)}${x.v ? ` · ${x.v} videomöten` : x.n ? ` · ${x.n} möten` : ''}</small></span></button>`).join('');
}
/* Hitta en tid (som i Google Kalender): allas upptagna tider på dagen, lediga förslag med ett klick. */
let FT_OPEN = false, FT_CACHE = {};
const FT_H0 = 7, FT_H1 = 19;
async function ftLoad(date) {
  const emails = GUESTS.map(g => g.email), key = date + '|' + emails.join(',');
  if (FT_CACHE[key]) return FT_CACHE[key];
  const from = new Date(`${date}T00:00`).toISOString(), to = new Date(`${date}T23:59`).toISOString();
  const src = (S.data?.writableCalendars || []).find(c => c.id === $('#eCal').value)?._src || 'jobb';
  try { const r = await api('freeBusy', { emails: emails.join(','), from, to }, false, src); FT_CACHE[key] = r; } catch (e) { FT_CACHE[key] = { busy: {}, errors: Object.fromEntries(emails.map(x => [x, /okänd action/.test(e.message) ? 'kod' : 'fel'])) }; }
  return FT_CACHE[key];
}
function selfBusy(date) {
  return allEvents().filter(x => !x.allDay && x !== EVENT && !(EVENT?.id && x.id === EVENT.id) && evOnDate(x, date)).map(x => ({ start: x.start, end: x.end }));
}
const evOnDate = (x, date) => { const a = new Date(`${date}T00:00`).getTime(), b = a + 864e5; return new Date(x.start).getTime() < b && new Date(x.end).getTime() > a; };
const minOf = (iso, date) => Math.max(0, Math.min(24 * 60, (new Date(iso) - new Date(`${date}T00:00`)) / 60000));
function freeSlotsFor(rows, date, len) {
  const busy = rows.flatMap(r => r.busy.map(b => [minOf(b.start, date), minOf(b.end, date)]));
  const now = new Date(), isToday = date === todayStr(), out = [];
  let m = Math.max(FT_H0 * 60 + 60, isToday ? Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30 : 0);
  for (; m + len <= (FT_H1 - 1) * 60 && out.length < 5; m += 30) if (!busy.some(([a, b]) => a < m + len && b > m)) out.push(m);
  return out;
}
async function ftDraw() {
  const box = $('#eFind'); if (!box) return;
  box.hidden = !FT_OPEN || !GUESTS.length; if (box.hidden) return;
  const date = $('#eDate').value, len = evLen() || 60;
  const d = parseYmd(date), head = `${DAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${d.toLocaleDateString('sv-SE', { month: 'short' })}`;
  if (!box.dataset.date || box.dataset.date !== date + GUESTS.length) box.innerHTML = `<div class="ev-ft-h"><button type="button" data-ftday="-1" aria-label="Föregående dag">‹</button><b>${esc(head)}</b><button type="button" data-ftday="1" aria-label="Nästa dag">›</button><span class="hint">Hämtar …</span></div>`;
  const r = await ftLoad(date);
  if ($('#eDate').value !== date || !FT_OPEN) return;
  box.dataset.date = date + GUESTS.length;
  const rows = [{ name: 'Du', busy: selfBusy(date) }, ...GUESTS.map(g => ({ name: g.name ? firstName(g.name) : g.email.split('@')[0], email: g.email, busy: r.busy?.[g.email] || [], err: r.errors?.[g.email] }))];
  const span = (FT_H1 - FT_H0) * 60, pct = m => Math.max(0, Math.min(100, (m - FT_H0 * 60) / span * 100));
  const sel = $('#eAllDay').checked ? null : [toMin($('#eStart').value), toMin($('#eStart').value) + len];
  const slots = freeSlotsFor(rows.filter(x => !x.err), date, len);
  const anyErr = rows.some(x => x.err);
  box.innerHTML = `<div class="ev-ft-h"><button type="button" data-ftday="-1" aria-label="Föregående dag">‹</button><b>${esc(head)}</b><button type="button" data-ftday="1" aria-label="Nästa dag">›</button>
      <span class="ev-ft-sl">${slots.length ? slots.map(m => `<button type="button" data-ftslot="${m}">${fmtM(m)}</button>`).join('') : '<span class="hint">Ingen gemensam lucka – prova en annan dag</span>'}</span></div>
    <div class="ev-ft-g" data-ftgrid>
      <div class="ev-ft-hours">${[...Array(FT_H1 - FT_H0 + 1)].map((_, i) => `<span style="left:${i / (FT_H1 - FT_H0) * 100}%">${String(FT_H0 + i).padStart(2, '0')}</span>`).join('')}</div>
      ${rows.map(x => `<div class="ev-ft-r"><span class="ev-ft-n" title="${esc(x.email || '')}">${esc(x.name)}</span><span class="ev-ft-t">${x.err ? `<em>${x.err === 'kod' ? 'Uppdatera Kod.gs för att se andras kalendrar' : 'Kalendern är inte delad'}</em>` : x.busy.map(b => { const a = minOf(b.start, date), e = minOf(b.end, date); return e > FT_H0 * 60 && a < FT_H1 * 60 ? `<i style="left:${pct(a)}%;width:${pct(e) - pct(a)}%"></i>` : ''; }).join('')}</span></div>`).join('')}
      ${sel ? `<b class="ev-ft-sel" style="left:calc(64px + (100% - 64px) * ${pct(sel[0]) / 100});width:calc((100% - 64px) * ${(pct(sel[1]) - pct(sel[0])) / 100})"></b>` : ''}
    </div>${anyErr ? '' : ''}`;
}
function gAdd(email, name) {
  email = String(email || '').trim().toLowerCase(); if (!/^\S+@\S+\.\S+$/.test(email) || GUESTS.some(g => g.email === email)) return;
  GUESTS.push({ email, name: name || personByKey(email)?.name || '' }); $('#eGuestQ').value = ''; G_LIST = []; G_SEL = -1; gDraw();
}
function evLen() { if ($('#eAllDay').checked) return 0; let m = toMin($('#eEnd').value) - toMin($('#eStart').value); if (m <= 0) m += 24 * 60; return m + EVX * 1440; }
/** Slutdagen för en händelse med klockslag: nästa dag om den går över midnatt, plus hela dagar emellan. */
const evEndDay = () => ymd(addDays(parseYmd($('#eDate').value), EVX + (toMin($('#eEnd').value) <= toMin($('#eStart').value) ? 1 : 0)));
function setLen(m) {
  if ($('#eAllDay').checked) { $('#eAllDay').checked = false; setAllDay(); }
  EVX = 0; $('#eEnd').value = fmtM(toMin($('#eStart').value || '09:00') + m); setAllDay();
  evSync();
}
/** Sammanfattning, val som är på, och krockar. */
function evSync() {
  const a = $('#eAllDay').checked, date = $('#eDate').value; if (!date) return;
  if (!a) { EVL = evLen(); if (EVX) $('#eEndDate').value = evEndDay(); }
  const d = parseYmd(date), td = todayStr();
  const rel = date === td ? 'Idag' : date === ymd(addDays(new Date(), 1)) ? 'Imorgon' : '';
  const dl = `${DAYS[d.getDay()][0].toUpperCase() + DAYS[d.getDay()].slice(1)} ${d.getDate()} ${d.toLocaleDateString('sv-SE', { month: 'long' })}`;
  const ed = $('#eEndDate').value, multi = a && ed && ed > date;
  $('#eSum').innerHTML = `<b>${esc(rel ? rel + ', ' + dl.toLowerCase() : dl)}</b>` + (a ? `<span>${multi ? 'till ' + esc(shortDate(ed)) + ' · ' : ''}heldag</span>` : `<span>${esc($('#eStart').value)}–${EVX ? esc(shortDate(evEndDay())) + ' ' : ''}${esc($('#eEnd').value)}</span><span class="ev-len">${esc(lenTxt(evLen()))}</span>`);
  // dagar: idag, imorgon och veckans resterande dagar
  const days = [...Array(7)].map((_, i) => addDays(new Date(), i));
  $('#eDays').innerHTML = days.map((x, i) => { const v = ymd(x); return `<button type="button" data-eday="${v}" class="${v === date ? 'on' : ''}">${i === 0 ? 'Idag' : i === 1 ? 'Imorgon' : DAYS[x.getDay()].slice(0, 3)}</button>`; }).join('') + `<button type="button" data-eday="+7" title="Samma dag nästa vecka">+1 v</button>`;
  const len = evLen();
  $('#eDur').innerHTML = DUR.map(([m, l]) => `<button type="button" data-elen="${m}" class="${!a && len === m ? 'on' : ''}">${l}</button>`).join('') + `<button type="button" data-eallday class="${a ? 'on' : ''}">Heldag</button>`;
  // krockar
  let clash = [];
  if (!a) {
    const s0 = new Date(`${date}T${$('#eStart').value}`).getTime(), e0 = s0 + len * 60000;
    clash = allEvents().filter(x => !x.allDay && x !== EVENT && !(EVENT?.id && x.id === EVENT.id) && !/^Restid/i.test(x.title || '') && new Date(x.start).getTime() < e0 && new Date(x.end).getTime() > s0).slice(0, 2);
  }
  const c = $('#eClash'); c.hidden = !clash.length;
  if (FT_OPEN) ftDraw();
  c.innerHTML = clash.length ? `Krockar med ${clash.map(x => `<b>${esc(cleanTitle(x.title))}</b> ${esc(hhmm(x.start))}–${esc(hhmm(x.end))}`).join(' och ')}` : '';
}
/** Titeln tolkas medan man skriver: dag, tid, längd, plats och /kalender fyller fälten under (om man inte redan ändrat dem själv). */
function evParse() {
  if (EVENT?.id) return;
  const raw = $('#eTitle').value, touched = id => $('#' + id).dataset.touched;
  let p = null; try { p = raw.trim() ? parseQuick(raw, { kind: 'event' }) : null; } catch {}
  EVP = p && (p.hasExplicitDate || p.time || p.location || p.calendarHint) ? p : null;
  const chips = [];
  if (EVP) {
    if (EVP.time && !touched('eStart')) { $('#eAllDay').checked = false; setAllDay(); $('#eStart').value = EVP.time; $('#eEnd').value = EVP.endTime || fmtM(toMin(EVP.time) + 60); }
    if (EVP.hasExplicitDate && !touched('eDate')) { $('#eDate').value = EVP.date; if (EVP.allDay && !EVP.time) { $('#eAllDay').checked = true; setAllDay(); $('#eEndDate').value = EVP.endDate || EVP.date; } }
    if (EVP.location && !touched('eLoc')) $('#eLoc').value = EVP.location;
    if (EVP.calendarHint) { const h = EVP.calendarHint.toLowerCase(), c = (S.data?.writableCalendars || []).find(x => (x.name || '').toLowerCase().startsWith(h)) || (S.data?.writableCalendars || []).find(x => (x.name || '').toLowerCase().includes(h)); if (c) { $('#eCal').value = c.id; calDot(); chips.push(c.name); } }
    if (EVP.hasExplicitDate) chips.unshift(shortDate(EVP.date) + (EVP.endDate ? '–' + shortDate(EVP.endDate) : ''));
    if (EVP.time) chips.splice(1, 0, `${EVP.time}–${EVP.endTime || ''}`);
    if (EVP.location) chips.push('📍 ' + EVP.location);
    if (EVP.recur) chips.push('↻ ' + EVP.recur);
  }
  $('#eParse').innerHTML = EVP ? `<span class="ev-t">${esc(EVP.title || '')}</span>${chips.map(x => `<span class="ev-pc">${esc(x)}</span>`).join('')}` : '';
  evSync();
}

/** Flyttar en händelse (drag i kalendern). */
export async function moveEvent(e, date, time, minutes) {
  if (!e.writable) return toast('Kalendern går inte att ändra härifrån');
  const before = { ...e };
  const dur = minutes || (new Date(e.end) - new Date(e.start)) / 60000;
  const s = new Date(`${date}T${time}`), en = new Date(s.getTime() + dur * 60000);
  Object.assign(e, { start: s.toISOString(), end: en.toISOString(), allDay: false, pending: true });
  emit('render');
  try {
    if (e.recurring) { const m = await moreFor({ ...before, _src: e._src }).catch(() => null); if (!m?.found) throw new Error('hittar inte instansen');
      await api('updateScoped', { calendarId: e.calId, eventId: m.eventId, scope: 'one', date, time, endTime: hhmm(en.toISOString()), endDate: ymd(en) }, true, e._src); MORE = null; toast('Flyttade bara den här'); }
    else await api('updateEvent', { calendarId: e.calId, id: e.id, date, time, endTime: hhmm(en.toISOString()), endDate: ymd(en) }, true, e._src);
    e.pending = false; emit('render'); }
  catch (err) { Object.assign(e, before); emit('render'); toast('Kunde inte flytta – ' + err.message); }
}

function bindEvent() {
  $('#eAllDay').addEventListener('change', () => { setAllDay(); evSync(); });
  $('#eTitle').addEventListener('input', evParse);
  $('#eCal').addEventListener('change', calDot);
  $('#evForm').addEventListener('click', ev => {
    if (ev.target.closest('[data-ecalorder]')) { ev.preventDefault(); calMenu(false); calOrderDlg(); return; }
    if (ev.target.closest('[data-ecalbtn]')) { ev.preventDefault(); calMenu(); return; }
    const pk = ev.target.closest('[data-ecpick]'); if (pk) { ev.preventDefault(); $('#eCal').value = pk.dataset.ecpick; $('#eCal').dispatchEvent(new Event('change')); calMenu(false); return; }
    if (!ev.target.closest('#eCalMenu')) calMenu(false);
  });
  $('#evForm').addEventListener('keydown', ev => { if (ev.key === 'Escape' && !$('#eCalMenu').hidden) { ev.preventDefault(); ev.stopPropagation(); calMenu(false); } }, true);
  $('#eGuestQ').addEventListener('input', () => { const q = $('#eGuestQ').value; if (/[,;]\s*$/.test(q)) { const v = q.replace(/[,;]\s*$/, '').trim(); const c = gCandidates(v)[0]; if (/@/.test(v)) gAdd(v); else if (c) gAdd(c.email, c.name); return; } G_LIST = q.trim() ? gCandidates(q.trim()) : []; G_SEL = G_LIST.length ? 0 : -1; gDraw(); });
  $('#eGuestQ').addEventListener('focus', () => { if (!$('#eGuestQ').value.trim()) { G_LIST = gCandidates('').slice(0, 10); G_SEL = 0; gDraw(); } });
  $('#eGuestQ').addEventListener('blur', () => setTimeout(() => { const v = $('#eGuestQ').value.trim(); if (/^\S+@\S+\.\S+$/.test(v)) gAdd(v); G_LIST = []; gDraw(); }, 180));
  $('#eGuestQ').addEventListener('keydown', ev => {
    const q = $('#eGuestQ').value;
    if (ev.key === 'Backspace' && !q && GUESTS.length) { GUESTS.pop(); return gDraw(); }
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { if (!G_LIST.length) return; ev.preventDefault(); G_SEL = (G_SEL + (ev.key === 'ArrowDown' ? 1 : -1) + G_LIST.length) % G_LIST.length; return gDraw(); }
    if ((ev.key === 'Enter' || ev.key === 'Tab') && !ev.metaKey && !ev.ctrlKey && (q.trim() || (G_LIST.length && G_SEL >= 0 && ev.key === 'Enter'))) { const x = G_LIST[G_SEL]; if (x) { ev.preventDefault(); ev.stopPropagation(); return gAdd(x.email, x.name); } if (/@/.test(q)) { ev.preventDefault(); ev.stopPropagation(); return gAdd(q); } }
    if (ev.key === 'Escape' && G_LIST.length) { ev.preventDefault(); ev.stopPropagation(); G_LIST = []; gDraw(); }
  });
  $('#evForm').addEventListener('click', ev => {
    const o = ev.target.closest('[data-ftopen]'), dd = ev.target.closest('[data-ftday]'), sl = ev.target.closest('[data-ftslot]'), g = ev.target.closest('[data-ftgrid]');
    if (o) { ev.preventDefault(); FT_OPEN = !FT_OPEN; gDraw(); return; }
    if (dd) { ev.preventDefault(); $('#eDate').value = ymd(addDays(parseYmd($('#eDate').value), +dd.dataset.ftday)); $('#eDate').dataset.touched = 1; evSync(); ftDraw(); return; }
    if (sl) { ev.preventDefault(); const len = evLen() || 60, m = +sl.dataset.ftslot; if ($('#eAllDay').checked) { $('#eAllDay').checked = false; setAllDay(); } $('#eStart').value = fmtM(m); $('#eEnd').value = fmtM(m + len); $('#eStart').dataset.touched = 1; evSync(); ftDraw(); return; }
    if (g && !ev.target.closest('button')) { const r = g.querySelector('.ev-ft-t')?.getBoundingClientRect(); if (!r) return; const x = (ev.clientX - r.left) / r.width; if (x < 0 || x > 1) return; const len = evLen() || 60; const m = Math.round((FT_H0 * 60 + x * (FT_H1 - FT_H0) * 60 - len / 2) / 15) * 15; $('#eStart').value = fmtM(Math.max(0, m)); $('#eEnd').value = fmtM(Math.max(0, m) + len); $('#eStart').dataset.touched = 1; evSync(); ftDraw(); }
  });
  ['#eDate', '#eStart', '#eEnd'].forEach(id => $(id).addEventListener('change', () => { if (FT_OPEN) ftDraw(); }));
  ['#eGList', '#eGFreq', '#eGChips'].forEach(sel => $(sel).addEventListener('mousedown', ev => ev.preventDefault()));
  $('#evForm').addEventListener('click', ev => {
    const a = ev.target.closest('[data-gadd]'), p = ev.target.closest('[data-gpick]'), d = ev.target.closest('[data-gdel]');
    if (a) { ev.preventDefault(); gAdd(a.dataset.gadd, a.dataset.gname); }
    else if (p) { ev.preventDefault(); const x = G_LIST[+p.dataset.gpick]; if (x) gAdd(x.email, x.name); $('#eGuestQ').focus(); }
    else if (d) { ev.preventDefault(); GUESTS.splice(+d.dataset.gdel, 1); gDraw(); }
  });
  $('#eLoc').addEventListener('input', () => { clearTimeout(PL_T); PL_T = setTimeout(plSearch, 220); });
  $('#eLoc').addEventListener('focus', () => { if (!$('#eLoc').value.trim()) plSearch(); });
  $('#eLoc').addEventListener('blur', () => setTimeout(() => { PL_LIST = []; plDraw(); }, 180));
  $('#eLoc').addEventListener('keydown', ev => {
    if ($('#ePlaces').hidden) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); PL_SEL = (PL_SEL + (ev.key === 'ArrowDown' ? 1 : -1) + PL_LIST.length) % PL_LIST.length; plDraw(); }
    else if (ev.key === 'Enter' && PL_SEL >= 0 && !ev.metaKey && !ev.ctrlKey) { ev.preventDefault(); ev.stopPropagation(); plPick(PL_SEL); }
    else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); PL_LIST = []; plDraw(); }
  });
  $('#ePlaces').addEventListener('mousedown', ev => ev.preventDefault());
  $('#ePlaces').addEventListener('click', ev => { const b = ev.target.closest('[data-pl]'); if (b) plPick(+b.dataset.pl); });
  document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey) && $('#evDlg').open && !ev.target.matches?.('textarea.grow')) { ev.preventDefault(); $('#evForm').requestSubmit(); } });
  ['eDate', 'eStart', 'eEnd', 'eEndDate', 'eLoc'].forEach(id => $('#' + id).addEventListener('input', () => {
    $('#' + id).dataset.touched = 1; if (id === 'eLoc') return;
    if (id === 'eStart' && $('#eStart').value) $('#eEnd').value = fmtM(toMin($('#eStart').value) + EVL);   // längden följer med
    if (id === 'eEndDate' && !$('#eAllDay').checked && $('#eEndDate').value) EVX = Math.max(0, EVX + Math.round((parseYmd($('#eEndDate').value) - parseYmd(evEndDay())) / 864e5));
    evSync();
  }));
  $('#eEnd').addEventListener('change', evSync); $('#eDate').addEventListener('change', () => { if ($('#eEndDate').value < $('#eDate').value) $('#eEndDate').value = $('#eDate').value; evSync(); });
  $('#evForm').addEventListener('click', ev => {
    const t = ev.target.closest('[data-eday], [data-elen], [data-eallday], [data-ecal]'); if (!t) return;
    ev.preventDefault();
    if (t.dataset.eday) { const v = t.dataset.eday === '+7' ? ymd(addDays(parseYmd($('#eDate').value), 7)) : t.dataset.eday; const span = $('#eEndDate').value && $('#eEndDate').value > $('#eDate').value ? (parseYmd($('#eEndDate').value) - parseYmd($('#eDate').value)) / 864e5 : 0; $('#eDate').value = v; $('#eEndDate').value = ymd(addDays(parseYmd(v), span)); $('#eDate').dataset.touched = 1; }
    else if (t.dataset.elen) { setLen(+t.dataset.elen); $('#eStart').dataset.touched = 1; return; }
    else if (t.hasAttribute('data-eallday')) { $('#eAllDay').checked = !$('#eAllDay').checked; if ($('#eAllDay').checked && (!$('#eEndDate').value || $('#eEndDate').value < $('#eDate').value)) $('#eEndDate').value = $('#eDate').value; setAllDay(); }
    else if (t.dataset.ecal) { $('#eCal').value = t.dataset.ecal; calDot(); return; }
    evSync();
  });
  $('#eScope').addEventListener('change', () => { $('#eScopeHint').textContent = $('#eScope').querySelector('input:checked')?.value === 'all' ? 'Hela serien: titel, plats och beskrivning ändras. Tider ändras i Google Kalender.' : ''; });
  $('#eCancel').addEventListener('click', () => $('#evDlg').close());
  $('#evForm').addEventListener('click', ev => {
    const del = ev.target.closest('[data-etpldel]'); if (del) { ev.preventDefault(); ev.stopPropagation(); const i = +del.dataset.etpldel; const l = evTpls().filter((_, j) => j !== i); setPref('ev_tpl', l); renderTpls(); return; }
    const tb = ev.target.closest('[data-etpl]'); if (tb) { ev.preventDefault(); return applyTpl(evTpls()[+tb.dataset.etpl]); }
    if (ev.target.closest('[data-etplsave]')) { ev.preventDefault(); return saveTpl(); }
  });
  $('#evForm').addEventListener('click', ev => { const b = ev.target.closest('[data-evid]'); if (!b) return; $$('#evForm [data-evid]').forEach(x => x.classList.toggle('on', x === b)); });
  $('#evForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const e = EVENT, before = { ...e };
    const allDay = $('#eAllDay').checked, date = $('#eDate').value;
    const p = { title: (!e.id && EVP?.title ? EVP.title : $('#eTitle').value.trim()) || e.title, location: $('#eLoc').value, description: $('#eDesc').value, date };
    if (!e.id && EVP?.recur && !/Upprepas/.test(p.description)) p.description = [`Upprepas ${EVP.recur} – ställ in upprepningen i Google Kalender.`, p.description].filter(Boolean).join('\n\n');
    if (allDay) { p.endDate = $('#eEndDate').value > date ? $('#eEndDate').value : ''; }
    else { p.time = $('#eStart').value; p.endTime = $('#eEnd').value; const ed = evEndDay(); if (ed > date) p.endDate = ed; }
    if (!e.id && $('#evForm [data-evid].on')?.dataset.evid === 'meet' && $('#eCal').selectedOptions[0]?.dataset.src === 'apple') {
      $('#eHint').textContent = 'Google Meet går bara i en Google-kalender. Byt kalender ovan och spara igen.'; $('#eHint').scrollIntoView({ block: 'nearest' }); return;
    }
    $('#evDlg').close();
    if (!e.id) {
      const opt = $('#eCal').selectedOptions[0];
      const vid = $('#evForm [data-evid].on')?.dataset.evid || '';
      if (vid === 'meet') p.meet = true;
      else if (vid) {
        const NAMES = { zoom: 'Zoom', teams: 'Teams', facetime: 'FaceTime' };
        let link = pref('vlink_' + vid, '');
        if (!link) { link = (prompt(`Klistra in din personliga ${NAMES[vid]}-länk. KC sparar den och använder den varje gång.`) || '').trim(); if (link) setPref('vlink_' + vid, link); }
        if (link) { if (!p.location) p.location = link; else p.description = `${NAMES[vid]}: ${link}\n\n${p.description || ''}`.trim(); }
      }
      const tr = Number($('#eTravel').value || 0); if (tr && !allDay) p.travel = tr;
      const rm = $('#eRemind').value; if (rm) p.reminders = rm;
      const gs = $('#eGuests').value.split(/[,;]+/).map(x => x.trim()).filter(Boolean).map(x => /@/.test(x) ? x.replace(/^.*<([^>]+)>.*$/, '$1') : (people().find(q => (q.name || '').toLowerCase() === x.toLowerCase()) || people().find(q => (q.name || '').toLowerCase().startsWith(x.toLowerCase())))?.email || '').filter(x => /@/.test(x)); if (gs.length) p.guests = gs.join(',');
      const cal = (S.data?.writableCalendars || []).find(c => c.id === $('#eCal').value);
      const tmp = { id: 'tmp' + Date.now(), calId: $('#eCal').value, cal: cal?.name || '', _src: opt?.dataset.src || 'jobb', mode: cal?.mode || S.mode, title: p.title, location: p.location || '', allDay, writable: true, pending: true, tags: (p.title.match(TAG_RE) || []).map(x => x.toUpperCase()),
        start: allDay ? date : new Date(`${date}T${p.time}`).toISOString(), end: allDay ? ymd(addDays(parseYmd(p.endDate || date), 1)) : new Date(`${p.endDate || date}T${p.endTime}`).toISOString() };
      S.data.events.push(tmp); emit('render');
      try { const r = await api('addEvent', { ...p, calendarId: $('#eCal').value }, true, opt?.dataset.src || 'jobb'); toast([`${p.title} · ${shortDate(date)}${allDay ? '' : ' ' + p.time}`, p.meet ? 'skapar Meet-länk…' : '', r?.invited ? `inbjudan skickad till ${r.invited}` : '', r?.skippedSelf ? 'du är arrangör, så Google skickar ingen inbjudan till dig själv' : ''].filter(Boolean).join(' · ')); if (p.meet || p.guests) await afterCreate(p, r, tmp); refresh(); }
      catch (err) { S.data.events = S.data.events.filter(x => x !== tmp); emit('render'); toast('Kunde inte spara – ' + err.message); if (EVENT === e) reopenDlg($('#evDlg')); }
      return;
    }
    Object.assign(e, { title: p.title, location: p.location, description: p.description, allDay, pending: true });
    if (allDay) { e.start = date; e.end = ymd(addDays(parseYmd(p.endDate || date), 1)); }
    else { e.start = new Date(`${date}T${p.time}`).toISOString(); e.end = new Date(`${p.endDate || date}T${p.endTime}`).toISOString(); }
    emit('render');
    try {
      if (e.recurring) {
        const scope = $('#eScope').querySelector('input:checked')?.value || 'one';
        const mm = MORE?.eventId ? MORE : await moreFor({ ...before }); if (!mm?.eventId) throw new Error('hittar inte instansen');
        await api('updateScoped', { calendarId: e.calId, eventId: mm.eventId, recurringEventId: mm.recurringEventId, scope, ...p }, true, e._src);
        toast(scope === 'all' ? 'Sparat för hela serien (tider ändras i Google Kalender)' : 'Sparat för den här');
      } else { await api('updateEvent', { calendarId: e.calId, id: e.id, ...p }, true, e._src); toast('Sparat'); }
      refresh(); }
    catch (err) { Object.assign(e, before); emit('render'); toast('Kunde inte spara – ' + err.message); if (EVENT === e) reopenDlg($('#evDlg')); }
  });
  $('#eDelete').addEventListener('click', async () => {
    const e = EVENT; const all = e.recurring && $('#eScope').querySelector('input:checked')?.value === 'all';
    if (!confirm(all ? `Ta bort HELA serien "${e.title}"?` : `Ta bort "${e.title}"${e.recurring ? ' (bara den här gången)' : ''}?`)) return;
    $('#evDlg').close();
    const keep = S.data.events, keepX = S.extraEvents;
    S.data.events = keep.filter(x => x !== e); S.extraEvents = keepX.filter(x => x !== e); emit('render');
    try {
      if (e.recurring) { const scope = $('#eScope').querySelector('input:checked')?.value || 'one'; const mm = MORE?.eventId ? MORE : await moreFor(e);
        await api('deleteScoped', { calendarId: e.calId, eventId: mm.eventId, recurringEventId: mm.recurringEventId, scope }, true, e._src); toast(scope === 'all' ? 'Hela serien borttagen' : 'Borttagen (bara den här)'); refresh(); }
      else { await api('deleteEvent', { calendarId: e.calId, id: e.id }, true, e._src); toast('Borttagen'); } }
    catch (err) { S.data.events = keep; S.extraEvents = keepX; emit('render'); toast('Kunde inte ta bort – ' + err.message); }
  });
}

// ---------- snabbinmatning (N) ----------
let kind = 'task';
export function openAdd(k, preset = {}) {
  // En ny anteckning öppnas direkt i skrivytan, som i Notes.
  if (k === 'note' && !preset.dialog) {
    closeAll();
    return import('./notes/store.js').then(m => {
      const src = m.noteSources().find(s => s.id === (S.mode === 'privat' ? 'privat' : 'jobb'))?.id || m.noteSources()[0]?.id;
      if (!src) { toast('Koppla ett konto först'); return; }
      const id = m.newNote(src, '');
      if (preset.title || preset.text) m.edit(src, id, { title: preset.title || 'Ny anteckning', content: `# ${preset.title || ''}\n\n${preset.text || ''}` });
      location.hash = `#/anteckningar/${src}/${encodeURIComponent(id)}`;
    });
  }
  if (k === 'event') return openEvent(null, null, { title: preset.title || '', date: preset.date });
  if ((k || 'task') === 'task') { closeAll(); if (HOOK.task?.(null, { ...(preset.title && { title: preset.title }), ...(preset.date && { due: preset.date }) })) return; }
  closeAll();
  $('#addForm').reset();
  setKind(k || 'task');
  $('#addCal').innerHTML = calOptions();
  const pref = (S.data?.writableCalendars || []).find(c => c.mode === S.mode); if (pref) $('#addCal').value = pref.id;
  const inbox = inboxFor();
  $('#addList').innerHTML = listOptions(inbox?._src || 'jobb'); if (inbox) $('#addList').value = inbox.id;
  if (preset.title) $('#addTitle').value = preset.title;
  if (preset.date) $('#addDate').value = preset.date;
  $('#addDlg').showModal(); setTimeout(() => $('#addTitle').focus(), 50);
}
function setKind(k) {
  kind = k;
  $$('#addDlg .seg button').forEach(b => b.classList.toggle('on', b.dataset.kind === k));
  $('#addText').hidden = k !== 'note';
  $('#addWhen').hidden = k === 'note';
  $('#addTime').hidden = k !== 'event';
  $('#addCal').hidden = k !== 'event';
  $('#addList').hidden = k !== 'task' || !(S.data?.taskLists || []).length;
  $('#addTitle').placeholder = k === 'note' ? 'Titel' : 'Vad?';
  $('#addHint').textContent =
    k === 'task' ? 'Skriv som du tänker: imorgon, #projekt, @person, !status och varje vecka känns igen.' :
    k === 'note' ? 'Skapas i Notes när Macen synkar nästa gång. [[Länkar]] och #taggar fungerar.' :
    'Utan tid blir det en heldag.';
  if (k === 'event' && !$('#addDate').value) $('#addDate').value = todayStr();
}
function bindAdd() {
  $$('#addDlg .seg button').forEach(b => b.addEventListener('click', () => { if (b.dataset.kind === 'event') { const t = $('#addTitle').value, d = $('#addDate').value; $('#addDlg').close(); return openEvent(null, null, { title: t, date: d || undefined, time: nextHalf() }); } setKind(b.dataset.kind); }));
  $('#addCancel').addEventListener('click', () => $('#addDlg').close());
  $('#addForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const title = $('#addTitle').value.trim(); if (!title) return;
    $('#addDlg').close();
    if (kind === 'task') { const lk = (await import('./navet.js')).linkCapture(title); if (lk) { try { await (await import('./navet.js')).saveLink(lk.url, lk.fack, null, lk.title); } catch (e) { toast('Kunde inte spara – ' + e.message); } return; } }
    try {
      if (kind === 'task') { const x = (await import('./capture.js')).taskFrom(title), l = (S.data?.taskLists || []).find(y => y.id === $('#addList').value); await api('addTask', { title: x.title, notes: x.notes, due: $('#addDate').value || x.due, listId: l?.id || '' }, true, l?._src || 'jobb'); }
      if (kind === 'event') { const o = $('#addCal').selectedOptions[0]; await api('addEvent', { title, date: $('#addDate').value || todayStr(), time: $('#addTime').value || '', calendarId: $('#addCal').value }, true, o?.dataset.src || 'jobb'); }
      if (kind === 'note') await api('addNote', { title, text: $('#addText').value }, true);
      toast(kind === 'note' ? 'Köad – syns i Notes inom 5 min' : 'Sparat'); refresh();
    } catch (e) { toast('Kunde inte spara – ' + e.message); reopenDlg($('#addDlg')); }
  });
}

// ---------- koppling ----------
export function openSetup() {
  const d = $('#setupDlg'); if (d.open) return;
  const s = sources();
  $('#setupUrl').value = s[0]?.url || ''; $('#setupKey').value = s[0]?.key || '';
  const pv = s.find(x => x.id === 'privat'); $('#setupUrl2').value = pv?.url || ''; $('#setupKey2').value = pv?.key || '';
  $('#setupApple').hidden = !hasApple();
  if (hasApple()) {
    $('#setupAppleOn').checked = store.get('apple', true) !== false;
    native('status').then(r => { $('#setupAppleHint').textContent = `Kalender: ${r.calendar} · Påminnelser: ${r.reminders} · Kontakter: ${r.contacts}. Bara iCloud-kalendrar och -kontakter visas här; Bigster kommer från Google. Påminnelselistor som speglar en Google Tasks-lista visas en gång.`; }).catch(() => {});
  }
  import('./utseende.js').then(m => { const b = $('#setupLook'); b.innerHTML = m.lookHtml(); if (!b.dataset.bound) { b.dataset.bound = '1'; m.bindLook(b); } });
  import('./installningar.js').then(m => { const b = $('#setupPrefs'); b.innerHTML = m.idagHtml() + m.notifHtml(); if (!b.dataset.bound) { b.dataset.bound = '1'; m.bindPrefs(b); } m.checkSystem(b); });
  closeAll(); d.showModal();
}
function bindSetup() {
  $('#setupCancel').addEventListener('click', () => $('#setupDlg').close());
  $('#setupKeys').addEventListener('click', () => { $('#setupDlg').close(); import('./keys.js').then(m => m.openKeys()); });
  // Från webbläsaren till appen: samma källor skickas via kc://-länken och sparas i appens eget minne.
  $('#setupToApp').hidden = /KCApp\//.test(navigator.userAgent) || !sources().length;
  $('#setupToApp').addEventListener('click', () => { const d = btoa(unescape(encodeURIComponent(JSON.stringify(sources())))); location.href = 'kc://koppla?d=' + encodeURIComponent(d); });
  $('#setupForm').addEventListener('submit', ev => {
    ev.preventDefault();
    const list = [{ id: 'jobb', label: 'Jobb', url: $('#setupUrl').value.trim(), key: $('#setupKey').value.trim() }];
    if ($('#setupUrl2').value.trim() && $('#setupKey2').value.trim()) list.push({ id: 'privat', label: 'Privat', url: $('#setupUrl2').value.trim(), key: $('#setupKey2').value.trim() });
    setSources(list);
    if (hasApple()) { const on = $('#setupAppleOn').checked; store.set('apple', on); if (on) native('access').catch(() => {}); else delete S.raw.apple; }
    const ck = $('#setupClaude').value.trim(); $('#setupClaude').value = '';
    if (ck) api('claudeKey', { claudeKey: ck }, true).then(() => { toast('Claude är kopplad'); refresh(); }).catch(e => toast('Claude-nyckeln sparades inte – ' + e.message));
    Object.keys(S.raw).forEach(k => { if (k !== 'apple' && !list.some(s => s.id === k)) delete S.raw[k]; });
    $('#setupDlg').close(); refresh();
  });
}

// ---------- bocka av ----------
export async function toggleDone(id) {
  const t = (S.data?.tasks || []).find(x => x.id === id); if (!t) return;
  const done = !S.done[id];
  if (done) S.done[id] = true; else delete S.done[id];
  emit('render');
  try { await completeTask(t, done); if (!done) await undoNext(t); else if (S.done[id]) await afterComplete(t); }
  catch (e) { if (done) delete S.done[id]; else S.done[id] = true; emit('render'); toast('Kunde inte bocka av – ' + e.message); if (/finns inte/.test(e.message)) refresh(); }
}

/** Ångra en klarmarkering, även om uppgiften hunnit försvinna ur listan vid en hämtning. */
export async function reopenTask(t) {
  if (!(S.data?.tasks || []).some(x => x.id === t.id)) S.data.tasks.push(t);
  S.done[t.id] = true; return toggleDone(t.id);
}

// ---------- vyhuvud ----------
export function head(title, sub = '', actions = '') {
  return `<header class="vhead"><div><h1>${title}</h1>${sub ? `<div class="vsub">${sub}</div>` : ''}</div><div class="vact">${actions}</div></header>`;
}
/** Segmentväljare för vyer: [['lista','Lista'],...] */
export function seg(name, opts, cur) {
  return `<div class="seg small" data-segname="${esc(name)}">${opts.map(([v, l]) => `<button type="button" data-seg="${esc(v)}" class="${v === cur ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`;
}
export const pref = (k, d) => store.get('pref_' + k, d);
export const setPref = (k, v) => { store.set('pref_' + k, v); if (SET_SYNC_KEYS.includes(k)) pushSets(); if (PEOPLE_SYNC_KEYS.includes(k)) pushPeople(); };


/* ---------- Mallar för händelser (som Fantastical) ---------- */
const TPL_DEF = [
  { name: 'Fokustid', title: 'Fokustid', len: 120, remind: 'none' },
  { name: 'Videomöte', title: 'Möte', len: 30, vid: 'meet', remind: '5' },
  { name: 'Lunch', title: 'Lunch', len: 60 },
];
function evTpls() { return pref('ev_tpl', null) || TPL_DEF; }
function renderTpls() {
  const box = document.getElementById('eTpls'); if (!box) return;
  box.innerHTML = evTpls().map((t, i) => `<span class="etpl"><button type="button" data-etpl="${i}">${esc(t.name)}<small>${t.len >= 60 ? (t.len / 60).toString().replace('.', ',') + ' h' : t.len + ' min'}</small></button><button type="button" class="x" data-etpldel="${i}" title="Ta bort mallen" aria-label="Ta bort mallen ${esc(t.name)}">×</button></span>`).join('')
    ;
}
function tplAddMin(t, m) { const [h, mi] = String(t || '09:00').split(':').map(Number); const x = (h * 60 + mi + m) % 1440; return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); }
function applyTpl(t) {
  if (!t) return;
  const ti = document.getElementById('eTitle'); if (!ti.value.trim() || evTpls().some(x => x.title === ti.value.trim())) ti.value = t.title || t.name;
  if (t.len) { document.getElementById('eAllDay').checked = false; document.getElementById('eAllDay').dispatchEvent(new Event('change')); document.getElementById('eEnd').value = tplAddMin(document.getElementById('eStart').value, t.len); }
  if (t.loc != null) document.getElementById('eLoc').value = t.loc;
  if (t.desc) document.getElementById('eDesc').value = t.desc;
  if (t.cal && [...document.getElementById('eCal').options].some(o => o.value === t.cal)) document.getElementById('eCal').value = t.cal;
  document.querySelectorAll('#evForm [data-evid]').forEach(b => b.classList.toggle('on', (b.dataset.evid || '') === (t.vid || '')));
  document.getElementById('eTravel').value = String(t.travel || 0);
  document.getElementById('eRemind').value = t.remind || '';
  GUESTS = String(t.guests || '').split(/[,;]+/).map(x => x.trim()).filter(x => /@/.test(x)).map(email => ({ email, name: personByKey(email)?.name || '' })); gDraw();
  document.querySelectorAll('#eTpls [data-etpl]').forEach(b => b.classList.toggle('on', evTpls()[+b.dataset.etpl] === t));
}
function saveTpl() {
  const title = document.getElementById('eTitle').value.trim();
  const name = (prompt('Namn på mallen:', title || 'Ny mall') || '').trim(); if (!name) return;
  const s = document.getElementById('eStart').value, e = document.getElementById('eEnd').value;
  const toM = x => { const [h, m] = String(x || '0:0').split(':').map(Number); return h * 60 + m; };
  const t = { name, title: title || name, len: Math.max(15, toM(e) - toM(s)) || 60, loc: document.getElementById('eLoc').value, desc: document.getElementById('eDesc').value,
    cal: document.getElementById('eCal').value, vid: document.querySelector('#evForm [data-evid].on')?.dataset.evid || '', travel: Number(document.getElementById('eTravel').value || 0),
    remind: document.getElementById('eRemind').value, guests: document.getElementById('eGuests').value };
  setPref('ev_tpl', [...evTpls().filter(x => x.name !== name), t]); renderTpls(); toast('Mallen sparad');
}
