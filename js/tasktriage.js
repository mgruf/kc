/* KC – svepkort för uppgifter i inkorgen (dec 2026). Samma kortlek som mejlen i js/triage.js:
   höger = Idag, vänster = Släng, upp = Planera (öppnar uppgiften), ned = Hoppa över. Knappar flyttar till en lista. */
import { afterPress, isArchived, mailHref, S, api, emit, esc, toast, todayStr, cleanTitle, shortDate, ymd, addDays, parseYmd, projects, allContexts, ctxOf, setCtxLine, contactOf, contactLine, deadlineOf, people, avatarHtml, flagOf, setStatusLine, setMetaLine, tagColor, isDateTag, cleanName, statuses, statusOf } from './core.js';
import { icon } from './icons.js';
import { openTask } from './ui.js';

const CONSUME = /^(titta|lyssna|läsa|lasa|läs|köpa|kopa|se|filmer|böcker|poddar|serier)\b/i;
/** Listor att flytta till: inte inkorgen, inte Väntar på (det är en status) och inte konsumera-listorna; samma namn bara en gång. */
const lists = (cur) => { const seen = new Set(); return (S.data?.taskLists || []).filter(l => { if (l.id === cur) return true; const n = cleanName(l.title).toLowerCase(); if (/INBOX/i.test(l.title) || l.waiting || CONSUME.test(cleanName(l.title)) || seen.has(n)) return false; seen.add(n); return true; }); };
const hiddenProj = () => S.data?.layouts?._TASKS?.hideProj || [];
/** Aktiva projekt (ej arkiverade eller dolda), flest öppna uppgifter först. */
const pickProjects = cur => { const open = p => p.tasks.filter(t => !S.done[t.id]).length; return projects().filter(p => p.tag && (cur.includes(p.tag) || !hiddenProj().includes(p.tag) && !isArchived(p.tag) && open(p) > 0)).sort((a, b) => (cur.includes(b.tag) - cur.includes(a.tag)) || open(b) - open(a)).slice(0, 12); };
const projTags = t => (t.tags || []).filter(x => !isDateTag(x) && x !== '#PRIVAT');
const setContact = (notes, c) => { const rest = String(notes || '').split('\n').filter(l => !/^\s*(Kontakt|Från):/i.test(l)); while (rest.length && !rest[rest.length - 1].trim()) rest.pop(); return (c ? [...rest, contactLine(c)] : rest).join('\n'); };
const nextWeekday = (n) => { const d = new Date(); const add = ((n - d.getDay()) + 7) % 7 || 7; return ymd(addDays(d, add)); };
/** Personer som ofta är taggade i uppgifter först, sedan kontakter. */
function frequentPeople() {
  const cnt = new Map(); (S.data?.tasks || []).forEach(t => { const c = contactOf(t); if (c?.email) { const k = c.email.toLowerCase(); const x = cnt.get(k) || { c, n: 0 }; x.n++; cnt.set(k, x); } });
  return [...cnt.values()].sort((a, b) => b.n - a.n).map(x => x.c).slice(0, 10);
}

async function patch(t, p) {
  const before = { due: t.due, listId: t.listId, list: t.list, title: t.title, notes: t.notes, tags: t.tags };
  if (p.title !== undefined) { t.title = p.title; t.tags = (p.title.match(/#[0-9A-Za-zÅÄÖåäö_-]+/g) || []).map(x => x.toUpperCase()); }
  if (p.notes !== undefined) t.notes = p.notes;
  try {
    await api('updateTask', { listId: t.listId, taskId: t.id, ...p }, true, t._src);
    if (p.due !== undefined) t.due = p.due;
    if (p.newListId) { const l = (S.data.taskLists || []).find(x => x.id === p.newListId); t.listId = p.newListId; if (l) t.list = l.title; }
  } catch (e) { Object.assign(t, before); toast('Gick inte – ' + e.message); }
}
async function del(t) {
  const i = S.data.tasks.indexOf(t); if (i >= 0) S.data.tasks.splice(i, 1);
  try { await api('deleteTask', { listId: t.listId, taskId: t.id }, true, t._src); } catch (e) { if (i >= 0) S.data.tasks.splice(i, 0, t); toast('Kunde inte ta bort – ' + e.message); }
}

/** Anteckningens text utan egenskapsrader (Öppna mailet:, Kontakt: …) och utan länkar. */
const noteTxt = t => String(t.notes || '').split('\n').filter(l => !/^\s*[A-Za-zÅÄÖåäö ]{2,24}:\s/.test(l)).join(' ').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 600);
export function openTaskDeck(list) {
  const items = list.slice(); let i = 0; const hist = [];
  if (!items.length) { toast('Inkorgen är tom'); return; }
  document.querySelector('dialog.dk')?.remove();
  const d = document.createElement('dialog'); d.className = 'dk dk-task-deck';
  document.body.appendChild(d); d.showModal();
  const close = () => { d.close(); d.remove(); emit('render'); };
  const chips = (k, items) => items.length ? `<div class="dkt-g"><span class="dkt-h">${k}</span><div class="dkt-c">${items.join('')}</div></div>` : '';
  const card = t => {
    const tags = projTags(t), cx = ctxOf(t), who = contactOf(t), td = todayStr();
    const dates = [['Idag', td], ['Imorgon', ymd(addDays(new Date(), 1))], ['Lördag', nextWeekday(6)], ['Måndag', nextWeekday(1)], ['Inget', '']];
    const ppl = frequentPeople(); if (who && !ppl.some(p => p.email?.toLowerCase() === who.email?.toLowerCase())) ppl.unshift(who);
    return `<article class="dk-card dkt" tabindex="0">
      <div class="dk-stamp dk-s-left">${icon('trash', 22)} Släng</div><div class="dk-stamp dk-s-right">${icon('sun', 22)} Idag</div><div class="dk-stamp dk-s-up">${icon('calendar', 22)} Öppna</div><div class="dk-stamp dk-s-down">Nästa</div>
      <header class="dkt-top"><span>${esc(cleanName(t.list || 'Inbox'))}${t.due ? ' · ' + esc(shortDate(t.due)) : ''}${deadlineOf(t) ? `<em class="tdeadl">Deadline ${esc(shortDate(deadlineOf(t)))}</em>` : ''}</span><button data-dkflag class="dkt-flag ${flagOf(t) ? 'on' : ''}" title="Flagga">${icon('flag', 14)}</button></header>
      <h2 class="mv-sub">${esc(cleanTitle(t.title))}</h2>
      ${noteTxt(t) ? `<p class="dkt-notes">${esc(noteTxt(t))}</p>` : ''}${mailHref(t) ? `<a class="dkt-mail" href="${esc(mailHref(t))}" target="_blank" rel="noopener">${icon('mail', 13)} Öppna mejlet</a>` : ''}
      <div class="dkt-grid">
        ${chips('Datum', [...dates.map(([l, d]) => `<button data-dkdue="${d}" class="${(t.due || '') === d ? 'on' : ''}">${l}</button>`), `<label class="dkt-date">${icon('calendar', 12)}<input type="date" data-dkdate value="${esc(t.due || '')}"></label>`])}
        ${chips('Status', statuses().map(s => `<button data-dkstatus="${esc(s.id)}" class="${statusOf(t)?.id === s.id ? 'on' : ''}" style="--tc:${s.col}"><i></i>${esc(s.name)}</button>`))}
        ${chips('Lista', lists(t.listId).map(l => `<button data-dkmove="${esc(l.id)}" class="${t.listId === l.id ? 'on' : ''}">${esc(cleanName(l.title))}</button>`))}
        ${chips('Projekt', [`<button data-dknoproj class="none ${tags.length ? '' : 'on'}">Inget</button>`, ...pickProjects(tags).map(p => `<button data-dktag="${esc(p.tag)}" class="${tags.includes(p.tag) ? 'on' : ''}" style="--tc:${tagColor(p.tag)}"><i></i>${esc(p.name || p.tag.slice(1))}</button>`)])}
        ${chips('Kontext', [...allContexts().map(c => `<button data-dkctx="${esc(c)}" class="${cx.some(x => x.toLowerCase() === c.toLowerCase()) ? 'on' : ''}">${esc(c)}</button>`), `<button data-dknewctx class="add">+ Ny</button>`])}
        ${chips('Person', [`<button data-dknowho class="none ${who ? '' : 'on'}">Ingen</button>`, ...ppl.map(p => `<button data-dkwho="${esc(p.email)}" class="${who?.email?.toLowerCase() === p.email?.toLowerCase() ? 'on' : ''}">${avatarHtml(p, 16, false)}${esc(p.name || p.email)}</button>`), `<input class="dkt-who" data-dkwhoin list="dktPeople" placeholder="Annan person …"><datalist id="dktPeople">${people().slice(0, 400).map(p => `<option value="${esc(p.email)}">${esc(p.name || '')}</option>`).join('')}</datalist>`])}
      </div></article>`;
  };
  const draw = () => {
    const t = items[i];
    d.innerHTML = `<div class="dk-in">
      <header class="dk-top"><button class="qb icon" data-dkclose aria-label="Stäng">${icon('x', 16)}</button><b>Inkorgen</b><span class="dk-n">${t ? `${i + 1} av ${items.length}` : ''}</span><span class="sp"></span>
        <button class="btn sm" data-dkundo ${hist.length ? '' : 'disabled'}>${icon('left', 13)} Ångra</button></header>
      <div class="dk-stage">${t ? (items[i + 1] ? `<div class="dk-card dk-next"></div>` : '') + card(t) : `<div class="dk-done">${icon('done', 34)}<h3>Inkorgen är genomgången</h3><button class="btn solid" data-dkclose>Klar</button></div>`}</div>
      ${t ? `<nav class="dk-btns">
        <button data-dk="left" class="dk-b dk-trash">${icon('trash', 20)}<span>Släng</span></button>
        <button data-dk="up" class="dk-b dk-task">${icon('calendar', 20)}<span>Öppna</span></button>
        <button data-dk="down" class="dk-b dk-skip">${icon('right', 20)}<span>Nästa</span></button>
        <button data-dk="right" class="dk-b dk-arch">${icon('sun', 20)}<span>Idag</span></button></nav>
        <p class="dk-tip">Tagga på kortet, svep sedan: höger idag, vänster släng, upp öppna, ned nästa. Piltangenterna fungerar också.</p>` : ''}</div>`;
    d.querySelectorAll('[data-dkclose]').forEach(b => b.onclick = close);
    d.querySelector('[data-dkundo]').onclick = back;
    d.querySelectorAll('[data-dk]').forEach(b => b.onclick = () => fling(b.dataset.dk));
    const t0 = items[i], redraw = () => afterPress('kort', draw);
    d.querySelectorAll('[data-dkmove]').forEach(b => b.onclick = async e => { e.stopPropagation(); await patch(t0, { newListId: b.dataset.dkmove }); redraw(); });
    d.querySelectorAll('[data-dkdue]').forEach(b => b.onclick = async e => { e.stopPropagation(); await patch(t0, { due: b.dataset.dkdue }); redraw(); });
    d.querySelector('[data-dkdate]')?.addEventListener('change', async e => { await patch(t0, { due: e.target.value }); redraw(); });
    d.querySelector('[data-dknoproj]')?.addEventListener('click', async e => { e.stopPropagation(); const tg = projTags(t0); if (!tg.length) return; await patch(t0, { title: t0.title.split(/\s+/).filter(w => !tg.includes(w.toUpperCase())).join(' ') }); redraw(); });
    d.querySelector('[data-dknowho]')?.addEventListener('click', async e => { e.stopPropagation(); if (!contactOf(t0)) return; await patch(t0, { notes: setContact(t0.notes, null) }); redraw(); });
    d.querySelectorAll('[data-dktag]').forEach(b => b.onclick = async e => { e.stopPropagation(); const g = b.dataset.dktag; const has = projTags(t0).includes(g); const title = has ? t0.title.split(/\s+/).filter(w => w.toUpperCase() !== g.toUpperCase()).join(' ') : `${t0.title.trim()} ${g}`; await patch(t0, { title }); redraw(); });
    d.querySelectorAll('[data-dkstatus]').forEach(b => b.onclick = async e => { e.stopPropagation(); const s = statuses().find(x => x.id === b.dataset.dkstatus); await patch(t0, { notes: setStatusLine(t0.notes, statusOf(t0)?.id === s.id ? '' : s.name) }); redraw(); });
    d.querySelectorAll('[data-dkctx]').forEach(b => b.onclick = async e => { e.stopPropagation(); const c = b.dataset.dkctx, cur = ctxOf(t0); const next = cur.some(x => x.toLowerCase() === c.toLowerCase()) ? cur.filter(x => x.toLowerCase() !== c.toLowerCase()) : [...cur, c]; await patch(t0, { notes: setCtxLine(t0.notes, next) }); redraw(); });
    d.querySelector('[data-dknewctx]')?.addEventListener('click', async e => { e.stopPropagation(); const n = (prompt('Ny kontext (t.ex. Telefon, Dator):') || '').trim().replace(/^:/, ''); if (!n) return; await patch(t0, { notes: setCtxLine(t0.notes, [...ctxOf(t0), n[0].toUpperCase() + n.slice(1)]) }); redraw(); });
    const setWho = async email => { const c = people().find(p => p.email?.toLowerCase() === email.toLowerCase()) || frequentPeople().find(p => p.email?.toLowerCase() === email.toLowerCase()) || { name: '', email }; const cur = contactOf(t0); await patch(t0, { notes: setContact(t0.notes, cur?.email?.toLowerCase() === email.toLowerCase() ? null : c) }); redraw(); };
    d.querySelectorAll('[data-dkwho]').forEach(b => b.onclick = e => { e.stopPropagation(); setWho(b.dataset.dkwho); });
    d.querySelector('[data-dkwhoin]')?.addEventListener('change', e => { const v = e.target.value.trim(); if (/@/.test(v)) setWho(v); });
    d.querySelector('[data-dkflag]')?.addEventListener('click', async e => { e.stopPropagation(); await patch(t0, { notes: setMetaLine(t0.notes, 'Flagga', flagOf(t0) ? '' : 'ja') }); redraw(); });
    const c = d.querySelector('.dk-card:not(.dk-next)'); if (c) drag(c);
  };
  const go = (op, arg) => {
    const t = items[i]; hist.push({ i, t, op, before: { due: t.due, listId: t.listId } });
    if (op === 'right') patch(t, { due: todayStr() });
    else if (op === 'left') del(t);
    else if (op === 'move') patch(t, { newListId: arg });
    else if (op === 'up') { close(); openTask(t.id); return; }
    i++; draw();
  };
  const fling = dir => {
    const c = d.querySelector('.dk-card:not(.dk-next)'); if (!c) return;
    const x = dir === 'left' ? -1 : dir === 'right' ? 1 : 0, y = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
    c.style.transition = 'transform .22s ease-in, opacity .22s'; c.style.transform = `translate(${x * 120}vw, ${y * 110}vh) rotate(${x * 18}deg)`; c.style.opacity = '0';
    setTimeout(() => go(dir), 200);
  };
  const back = () => {
    const h = hist.pop(); if (!h) return; i = h.i; const t = h.t;
    if (h.op === 'right') patch(t, { due: h.before.due || '' });
    if (h.op === 'move') patch(t, { newListId: h.before.listId });
    if (h.op === 'left') toast('En slängd uppgift går inte att ångra här');
    draw();
  };
  function drag(c) {
    let sx = 0, sy = 0, dx = 0, dy = 0, on = false;
    const dirOf = () => Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy < 0 ? 'up' : 'down');
    c.addEventListener('pointerdown', e => { if (e.target.closest('button, input, label, select')) return; on = true; sx = e.clientX; sy = e.clientY; dx = dy = 0; c.setPointerCapture(e.pointerId); c.style.transition = 'none'; });
    c.addEventListener('pointermove', e => {
      if (!on) return; dx = e.clientX - sx; dy = e.clientY - sy;
      c.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 22}deg)`;
      const dir = dirOf(), p = Math.min(1, Math.hypot(dx, dy) / 110);
      c.querySelectorAll('.dk-stamp').forEach(s => s.style.opacity = s.classList.contains('dk-s-' + dir) ? p : 0);
    });
    const end = () => {
      if (!on) return; on = false;
      if (Math.hypot(dx, dy) > 110) return fling(dirOf());
      c.style.transition = 'transform .2s'; c.style.transform = ''; c.querySelectorAll('.dk-stamp').forEach(s => s.style.opacity = 0);
    };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  }
  // Piltangenter = svep. Lyssnar på hela dokumentet så att de fungerar även när fokus hamnat utanför kortet (t.ex. efter ett klick på en knapp).
  const onKey = e => { if (!d.isConnected || !d.open) return document.removeEventListener('keydown', onKey, true); if (e.target.closest?.('input, textarea, select')) return; if (!/^Arrow/.test(e.key) || [...document.querySelectorAll('dialog[open]')].some(x => x !== d)) return; e.stopPropagation(); const k = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key]; if (k && items[i]) { e.preventDefault(); fling(k); } };
  document.addEventListener('keydown', onKey, true);
  draw();
}
