/* KC – Planeraren: lägg en fas som uppgift till dig själv.
   Uppgiften hamnar i Inbox i Google Tasks (samma väg som KC:s egen snabbinmatning), med projektet som #TAGG i titeln
   och fasens datum i anteckningen. Planen ändras inte, och uppgiften följer inte med om fasen flyttas sedan. */
import { addDays } from '../plan-engine.js';
import { KC, kcApi } from './io.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LEAD = [[0, 'Samma dag'], [7, '1 vecka före'], [14, '2 veckor före'], [28, '4 veckor före']];

/** Dagen uppgiften ska göras: så många dagar före fasen, men aldrig bakåt i tiden. */
export function dueFor(start, lead, today) { const d = addDays(start, -lead); return d < today ? today : d; }

/** item = { name, section, start, end } → det som skickas till addTask. */
export function taskPayload(item, { tag, title, due, url }) {
  const span = item.start === item.end ? item.start : `${item.start} till ${item.end}`;
  const t = String(title || item.name).replace(/\s+/g, ' ').trim();
  const has = tag && t.toLowerCase().split(' ').includes('#' + tag.toLowerCase());
  return {
    title: tag && !has ? `${t} #${tag}` : t,
    due: due || '',
    listId: '',
    notes: [`I planen: ${item.section ? item.section + ' · ' : ''}${item.name}, ${span}`, url ? `Länk: ${url}` : ''].filter(Boolean).join('\n'),
  };
}

const planUrl = tag => new URL('./', location.href).href + '#/plan/' + encodeURIComponent(tag);

let box = null, onKeyDown = null;
export function closeTaskForm() {
  if (!box) return;
  document.removeEventListener('keydown', onKeyDown, true);
  box.remove(); box = null;
}

/** Öppna rutan för en eller flera faser. opts: { today, toast } */
export function openTaskForm(items, { today, toast }) {
  closeTaskForm();
  let lead = 0, busy = false, rows = items.map(it => ({ it, title: it.name, due: dueFor(it.start, 0, today) }));
  box = document.createElement('div');
  box.className = 'uppg'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Lägg som uppgift');
  const mine = box;
  const draw = err => {
    mine.innerHTML = `<form><header><b>${rows.length === 1 ? 'Lägg som uppgift' : `Lägg ${rows.length} uppgifter`}</b><button class="x" type="button" data-u="close" aria-label="Stäng">×</button></header>
      <div class="lead" role="group" aria-label="När">${LEAD.map(([n, l]) => `<button class="btn" type="button" data-lead="${n}" aria-pressed="${lead === n}">${l}</button>`).join('')}</div>
      <div class="urows">${rows.map((r, i) => `<div class="urow"><input type="text" data-i="${i}" data-k="title" value="${esc(r.title)}" aria-label="Uppgift" required><input type="date" data-i="${i}" data-k="due" value="${r.due}" aria-label="Dag"></div>`).join('')}</div>
      <p class="hint">${err ? `<span class="uerr">${esc(err)}</span>` : `Hamnar i din Inbox i Google Tasks, med #${esc(KC.tag)}.`}</p>
      <footer><button class="btn" type="button" data-u="close">Avbryt</button><button class="btn primary" type="submit"${busy ? ' disabled' : ''}>${busy ? 'Lägger till …' : 'Lägg till'}</button></footer></form>`;
  };
  draw();
  mine.addEventListener('pointerdown', e => { if (e.target === mine && !busy) closeTaskForm(); });
  mine.addEventListener('input', e => { const d = e.target.dataset; if (d.k) { rows[+d.i][d.k] = e.target.value; if (d.k === 'due') { lead = null; mine.querySelectorAll('[data-lead]').forEach(b => b.setAttribute('aria-pressed', 'false')); } } });
  mine.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || busy) return;
    if (b.dataset.u === 'close') closeTaskForm();
    else if (b.dataset.lead) { lead = +b.dataset.lead; rows.forEach(r => { r.due = dueFor(r.it.start, lead, today); }); draw(); mine.querySelector(`[data-lead="${lead}"]`).focus(); }
  });
  mine.addEventListener('submit', async e => {
    e.preventDefault(); if (busy) return;
    if (rows.some(r => !r.title.trim())) { draw('Uppgiften behöver ett namn.'); return; }
    busy = true; draw();
    let n = 0, err = null;
    // en i taget: det som hunnit sparas försvinner ur rutan, så att ett nytt försök inte ger dubbletter
    while (rows.length) {
      const r = rows[0];
      try { await kcApi('addTask', taskPayload(r.it, { tag: KC.tag, title: r.title, due: r.due, url: planUrl(KC.tag) }), true); }
      catch (x) { err = (x && x.message) || 'okänt fel'; break; }
      rows.shift(); n++;
    }
    busy = false;
    if (n) { try { parent.postMessage({ kcPlan: 'saved', tag: KC.tag }, location.origin); } catch (x) {} }
    if (err) {
      const msg = `${n ? `${n} lades till. ` : ''}Kunde inte lägga till ${rows.length === 1 ? 'uppgiften' : 'resten'}: ${err}`;
      if (box === mine) draw(msg); else toast(msg, 6000);
      return;
    }
    if (box === mine) closeTaskForm();
    toast(n === 1 ? 'Uppgiften ligger i din Inbox.' : `${n} uppgifter ligger i din Inbox.`);
  });
  // rutan äger tangentbordet, så att ⌫ och ⌘Z inte når planen bakom
  onKeyDown = e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); if (!busy) closeTaskForm(); } };
  document.addEventListener('keydown', onKeyDown, true);
  document.body.appendChild(mine);
  const f = mine.querySelector('input'); f.focus(); f.select();
}
