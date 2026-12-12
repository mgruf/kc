/* KC – svepkort för uppgifter i inkorgen (dec 2026). Samma kortlek som mejlen i js/triage.js:
   höger = Idag, vänster = Släng, upp = Planera (öppnar uppgiften), ned = Hoppa över. Knappar flyttar till en lista. */
import { S, api, emit, esc, toast, todayStr, cleanTitle, shortDate } from './core.js';
import { icon } from './icons.js';
import { openTask } from './ui.js';

const lists = () => (S.data?.taskLists || []).filter(l => !/INBOX/i.test(l.title));

async function patch(t, p) {
  const before = { due: t.due, listId: t.listId, list: t.list };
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

export function openTaskDeck(list) {
  const items = list.slice(); let i = 0; const hist = [];
  if (!items.length) { toast('Inkorgen är tom'); return; }
  document.querySelector('dialog.dk')?.remove();
  const d = document.createElement('dialog'); d.className = 'dk dk-task-deck';
  document.body.appendChild(d); d.showModal();
  const close = () => { d.close(); d.remove(); emit('render'); };
  const card = t => `<article class="dk-card" tabindex="0">
      <div class="dk-stamp dk-s-left">${icon('trash', 22)} Släng</div><div class="dk-stamp dk-s-right">${icon('sun', 22)} Idag</div><div class="dk-stamp dk-s-up">${icon('calendar', 22)} Planera</div><div class="dk-stamp dk-s-down">Hoppa över</div>
      <header class="mv-h"><div class="mv-who"><b>${esc(t.list || 'Inbox')}</b><span>${t.due ? 'Datum ' + esc(shortDate(t.due)) : 'Inget datum'}</span></div></header>
      <h2 class="mv-sub">${esc(cleanTitle(t.title))}</h2>
      ${t.notes ? `<div class="mv-body dk-body"><p class="mv-wait">${esc(t.notes).slice(0, 600)}</p></div>` : ''}
      <div class="dk-lists"><span>Flytta till</span>${lists().map(l => `<button data-dkmove="${esc(l.id)}">${esc(l.title)}</button>`).join('')}</div></article>`;
  const draw = () => {
    const t = items[i];
    d.innerHTML = `<div class="dk-in">
      <header class="dk-top"><button class="qb icon" data-dkclose aria-label="Stäng">${icon('x', 16)}</button><b>Inkorgen</b><span class="dk-n">${t ? `${i + 1} av ${items.length}` : ''}</span><span class="sp"></span>
        <button class="btn sm" data-dkundo ${hist.length ? '' : 'disabled'}>${icon('left', 13)} Ångra</button></header>
      <div class="dk-stage">${t ? (items[i + 1] ? `<div class="dk-card dk-next"></div>` : '') + card(t) : `<div class="dk-done">${icon('done', 34)}<h3>Inkorgen är genomgången</h3><button class="btn solid" data-dkclose>Klar</button></div>`}</div>
      ${t ? `<nav class="dk-btns">
        <button data-dk="left" class="dk-b dk-trash">${icon('trash', 20)}<span>Släng</span></button>
        <button data-dk="up" class="dk-b dk-task">${icon('calendar', 20)}<span>Planera</span></button>
        <button data-dk="down" class="dk-b dk-skip">${icon('right', 20)}<span>Hoppa</span></button>
        <button data-dk="right" class="dk-b dk-arch">${icon('sun', 20)}<span>Idag</span></button></nav>
        <p class="dk-tip">Svep: höger idag, vänster släng, upp planera, ned hoppa över. Eller välj en lista på kortet.</p>` : ''}</div>`;
    d.querySelectorAll('[data-dkclose]').forEach(b => b.onclick = close);
    d.querySelector('[data-dkundo]').onclick = back;
    d.querySelectorAll('[data-dk]').forEach(b => b.onclick = () => fling(b.dataset.dk));
    d.querySelectorAll('[data-dkmove]').forEach(b => b.onclick = e => { e.stopPropagation(); go('move', b.dataset.dkmove); });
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
    c.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; on = true; sx = e.clientX; sy = e.clientY; dx = dy = 0; c.setPointerCapture(e.pointerId); c.style.transition = 'none'; });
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
  d.addEventListener('keydown', e => { const k = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key]; if (k && items[i]) { e.preventDefault(); fling(k); } });
  draw();
}
