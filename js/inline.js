/* KC – redigera på plats: klicka på en uppgifts titel för att skriva om den, på datumet för att byta dag. */
import { spara, medDag } from './mob/data.js';
import { S, api, emit, refresh, toast, esc, ymd, addDays, todayStr, cleanTitle, dayLabel } from './core.js';

const fine = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const find = id => (S.data?.tasks || []).find(t => t.id === id);

async function save(t, patch) {
  const before = { title: t.title, due: t.due };
  Object.assign(t, patch, { pending: true }); emit('render');
  try { await api('updateTask', { listId: t.listId, taskId: t.id, ...patch }, true, t._src); t.pending = false; emit('render'); }
  catch (e) { Object.assign(t, before, { pending: false }); emit('render'); toast('Kunde inte spara – ' + e.message); refresh(); }
}

function editTitle(el, t) {
  const tags = (t.title.match(/\s#[0-9A-Za-zÅÄÖåäö_-]+/g) || []).join('');
  const orig = cleanTitle(t.title);
  el.textContent = orig; el.contentEditable = 'plaintext-only'; if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
  el.classList.add('editing'); el.closest('[draggable]')?.setAttribute('draggable', 'false');
  el.focus();
  const sel = getSelection(); sel.selectAllChildren(el); sel.collapseToEnd();
  let done = false;
  const finish = ok => {
    if (done) return; done = true;
    const v = el.textContent.replace(/\s+/g, ' ').trim();
    el.contentEditable = 'false'; el.classList.remove('editing');
    if (ok && v && v !== orig) save(t, { title: v + tags }); else emit('render');
  };
  el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } if (e.key === 'Escape') { e.preventDefault(); finish(false); } e.stopPropagation(); });
  el.addEventListener('blur', () => finish(true), { once: true });
}

let pop = null;
const closePop = () => { pop?.remove(); pop = null; };
function datePop(anchor, t) {
  closePop();
  const now = new Date(), d = n => ymd(addDays(now, n));
  const sat = (6 - now.getDay() + 7) % 7 || 7, mon = (8 - now.getDay()) % 7 || 7;
  const opts = [['Idag', d(0)], ['Imorgon', d(1)], ['Helgen', d(sat)], ['Nästa vecka', d(mon)]];
  pop = document.createElement('div'); pop.className = 'ipop';
  pop.innerHTML = opts.map(([l, v]) => `<button data-v="${v}" class="${t.due === v ? 'on' : ''}">${l}<small>${esc(dayLabel(v))}</small></button>`).join('')
    + `<label>Annat datum<input type="date" value="${esc(t.due || '')}"></label>` + (t.due ? '<button data-v="" class="clr">Inget datum</button>' : '');
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.top = Math.min(window.scrollY + r.bottom + 6, window.scrollY + window.innerHeight - pop.offsetHeight - 12) + 'px';
  pop.style.left = Math.max(12, Math.min(r.right - pop.offsetWidth, window.innerWidth - pop.offsetWidth - 12)) + 'px';
  const set = v => { closePop(); if ((t.due || '') !== v) spara(t, medDag(t, v)); };
  pop.addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) set(b.dataset.v); });
  pop.querySelector('input').addEventListener('change', e => { if (e.target.value) set(e.target.value); });
}

export function initInline() {
  // Fångas före skalets klick så att raden inte öppnar dialogen.
  document.addEventListener('click', e => {
    if (pop && !e.target.closest('.ipop')) closePop();
    if (e.target.closest('dialog, .editing, .dboard.editing, .selmode') || e.metaKey || e.ctrlKey || e.shiftKey) return;   // när man väljer flera markerar ett klick raden, var man än trycker
    const row = e.target.closest('[data-task]'); if (!row) return;
    const t = find(row.dataset.task); if (!t || S.done[t.id] || t.pending) return;
    const due = e.target.closest('[data-due]');
    if (due) { e.preventDefault(); e.stopPropagation(); return datePop(due, t); }
    const tt = e.target.closest('[data-tt]');
    if (tt && fine() && !e.metaKey && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); return editTitle(tt, t); }
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });
  window.addEventListener('hashchange', closePop);
}
