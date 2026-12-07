/* KC – vanor. En kort lista med saker du vill göra regelbundet, med bock per dag.
   Privat: sparas på det privata kontot (_VANOR) om det finns, annars bara på enheten – aldrig på jobbkontot. */
import { S, store, api, emit, toast, sources, esc, todayStr, ymd, addDays, monday, tagColor, DAYS } from './core.js';
import { icon } from './icons.js';

const hasPriv = () => sources().some(s => s.id === 'privat');
export function vanor() {
  const remote = hasPriv() ? (S.data?.layouts || {})._VANOR : null;
  const d = remote || store.get('vanor', null) || { habits: [], log: {} };
  return { habits: d.habits || [], log: d.log || {} };
}
function save(d) {
  // Loggen hålls till de senaste 180 dagarna.
  const cut = ymd(addDays(new Date(), -180));
  Object.keys(d.log).forEach(k => { if (k < cut || !d.log[k].length) delete d.log[k]; });
  store.set('vanor', d);
  if (hasPriv() && S.data) { (S.data.layouts ||= {})._VANOR = d; api('setLayout', { tag: '_VANOR', layout: d }, true, 'privat').catch(() => toast('Vanan sparades bara på den här enheten')); }
  emit('render');
}
export const doneOn = (id, day, d = vanor()) => (d.log[day] || []).includes(id);
export function toggle(id, day = todayStr()) {
  const d = vanor(), a = new Set(d.log[day] || []);
  a.has(id) ? a.delete(id) : a.add(id); d.log[day] = [...a]; save(d);
}
export function addHabit(name) {
  name = String(name || '').trim(); if (!name) return;
  const d = vanor(); d.habits.push({ id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name }); save(d);
}
export function renameHabit(id, name) { const d = vanor(), h = d.habits.find(x => x.id === id); if (h && name.trim()) { h.name = name.trim(); save(d); } }
export function removeHabit(id) { const d = vanor(); d.habits = d.habits.filter(x => x.id !== id); Object.keys(d.log).forEach(k => d.log[k] = d.log[k].filter(x => x !== id)); save(d); }
/** Antal dagar i rad till och med idag (eller igår, om dagens inte är bockad än). */
export function streak(id, d = vanor()) {
  let n = 0, day = new Date();
  if (!doneOn(id, ymd(day), d)) day = addDays(day, -1);
  while (doneOn(id, ymd(day), d)) { n++; day = addDays(day, -1); }
  return n;
}
export const weekCount = (id, d = vanor(), from = monday(new Date())) => Array.from({ length: 7 }, (_, i) => ymd(addDays(from, i))).filter(x => doneOn(id, x, d)).length;

/** Vaneraden på Idag: en rad per vana, veckans sju dagar som prickar, dagens som knapp. */
export function vanorHtml() {
  const d = vanor(), t = todayStr(), mon = monday(new Date());
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  const rows = d.habits.map(h => {
    const st = streak(h.id, d), col = tagColor('vana:' + h.name.toLowerCase());
    return `<div class="vn-row" style="--tc:${col}">
      <button class="vn-check ${doneOn(h.id, t, d) ? 'on' : ''}" data-vn="${esc(h.id)}" aria-label="${doneOn(h.id, t, d) ? 'Ångra' : 'Klar idag'}">${icon('done', 15)}</button>
      <button class="vn-name" data-vnedit="${esc(h.id)}" title="Byt namn eller ta bort">${esc(h.name)}</button>
      <span class="vn-week">${days.map(x => { const s = ymd(x); return `<button class="${doneOn(h.id, s, d) ? 'on' : ''} ${s === t ? 'today' : ''} ${s > t ? 'future' : ''}" ${s > t ? 'disabled' : `data-vn="${esc(h.id)}" data-vnday="${s}"`} title="${esc(DAYS[x.getDay()])}">${DAYS[x.getDay()][0].toUpperCase()}</button>`; }).join('')}</span>
      <span class="vn-streak ${st >= 3 ? 'hot' : ''}" title="Dagar i rad">${st ? st + ' d' : ''}</span></div>`;
  }).join('');
  return `<div class="vn">${rows || '<p class="vn-empty">Lägg till något du vill göra varje dag eller några gånger i veckan.</p>'}
    <form class="vn-add" data-vnadd><input placeholder="Ny vana" autocomplete="off" aria-label="Ny vana"><button class="qb sm">Lägg till</button></form></div>`;
}
export function bindVanor(el) {
  el.querySelectorAll('[data-vn]').forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); toggle(b.dataset.vn, b.dataset.vnday || todayStr()); });
  el.querySelectorAll('[data-vnedit]').forEach(b => b.onclick = () => {
    const h = vanor().habits.find(x => x.id === b.dataset.vnedit); if (!h) return;
    const v = prompt('Byt namn på vanan. Lämna tomt för att ta bort den.', h.name);
    if (v === null) return;
    if (!v.trim()) { if (confirm(`Ta bort vanan "${h.name}" och dess historik?`)) removeHabit(h.id); } else renameHabit(h.id, v);
  });
  const f = el.querySelector('[data-vnadd]');
  if (f) f.onsubmit = e => { e.preventDefault(); const i = f.querySelector('input'); addHabit(i.value); };
}
