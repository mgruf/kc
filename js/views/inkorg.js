/* INKORG – CODE: fånga först, sortera sen. Allt som landat men inte fått en plats:
   uppgifter i inkorgslistorna, anteckningar i Notes-inkorgen och läslistan. Målet är inkorg noll. */
import { S, api, emit, refresh, esc, toast, ymd, addDays, todayStr, tasks, notes, cleanName, cleanTitle, relTime, visible, modeCls, tagColor } from '../core.js';
import { taskRow, head } from '../ui.js';
import { icon } from '../icons.js';

const isInboxList = l => /INBOX|inkorg/i.test(l || '');
export const inboxTasks = () => tasks().filter(t => isInboxList(t.list) && !S.done[t.id] && !t.due && !t.waiting);
export const inboxNotes = () => notes().filter(n => /^\W*(inbox|inkorg)\b/i.test(cleanName(n.folder || '')));
const readList = () => tasks().filter(x => /^\W*läsa\b/i.test(cleanName(x.list || '')) && !S.done[x.id]);
export const inboxCount = () => S.data ? inboxTasks().length + inboxNotes().length : 0;

function monday() { const d = new Date(); return ymd(addDays(d, ((8 - d.getDay()) % 7) || 7)); }
export async function setDue(id, due) {
  const t = (S.data?.tasks || []).find(x => x.id === id); if (!t) return;
  t.due = due; t.pending = true; emit('render');
  try { await api('updateTask', { listId: t.listId, taskId: t.id, due }, true, t._src); t.pending = false; toast(due ? 'Planerad' : 'Sparad'); refresh(); }
  catch (e) { toast('Gick inte – ' + e.message); refresh(); }
}

export function render(el) {
  if (!S.data) { el.innerHTML = head('Inkorg') + '<p class="empty">Ingen data än.</p>'; return; }
  const ts = inboxTasks(), ns = inboxNotes(), rl = readList();
  const lists = (S.data.taskLists || []).filter(l => !isInboxList(l.title) && modeCls(l.mode) !== null);
  const total = ts.length + ns.length;
  el.innerHTML = head('Inkorg', total ? `${total} saker att ge en plats` : 'Inkorg noll', `<button class="btn solid" data-inew>${icon('plus', 14)} Fånga</button>`) +
    `<p class="ik-lead">Fånga allt, sortera sen. Ge varje sak ett datum, en lista eller ett projekt – eller släpp den.</p>
    <section class="mp-sec"><header class="mp-h"><span class="mp-ic">${icon('check', 15)}</span><h3>Uppgifter</h3>${ts.length ? `<span class="mp-n">${ts.length}</span>` : ''}</header>
      <div class="mp-card ik">${ts.map(t => `<div class="ik-row">${taskRow(t)}<div class="ik-act">
        <button data-due="${todayStr()}" data-id="${esc(t.id)}">Idag</button><button data-due="${ymd(addDays(new Date(), 1))}" data-id="${esc(t.id)}">Imorgon</button><button data-due="${monday()}" data-id="${esc(t.id)}">Nästa vecka</button>
        <select data-move="${esc(t.id)}" aria-label="Flytta till lista"><option value="">Lista …</option>${lists.filter(l => l._src === t._src).map(l => `<option value="${esc(l.id)}">${esc(cleanName(l.title))}</option>`).join('')}</select></div></div>`).join('') || `<div class="mp-empty">${icon('done', 20)}<span>Inga osorterade uppgifter</span></div>`}</div></section>
    <section class="mp-sec"><header class="mp-h"><span class="mp-ic">${icon('note', 15)}</span><h3>Anteckningar i inkorgen</h3>${ns.length ? `<span class="mp-n">${ns.length}</span>` : ''}<span class="sp"></span><span class="mp-hint">Flytta dem till rätt mapp i Notes</span></header>
      <div class="mp-card">${ns.map(n => `<a class="item" href="#/anteckning/${encodeURIComponent(n.id)}"><div class="glyph">${icon('note', 15)}</div><div class="main"><div class="title">${esc(n.title)}</div><div class="sub">${esc(String(n.excerpt || '').replace(/^.*\n/, '').slice(0, 120))}<i class="sep">·</i>${n.modified ? esc(relTime(n.modified)) : ''}</div></div></a>`).join('') || `<div class="mp-empty">${icon('note', 20)}<span>Notes-inkorgen är tom</span></div>`}</div></section>
    <section class="mp-sec"><header class="mp-h"><span class="mp-ic">${icon('all', 15)}</span><h3>Läslistan</h3>${rl.length ? `<span class="mp-n">${rl.length}</span>` : ''}<span class="sp"></span><span class="mp-hint">Dela en länk till KC från iPhone</span></header>
      <div class="mp-card">${rl.slice(0, 20).map(x => taskRow(x)).join('') || `<div class="mp-empty">${icon('all', 20)}<span>Inget att läsa</span></div>`}</div></section>`;
  el.querySelectorAll('[data-due]').forEach(b => b.onclick = () => setDue(b.dataset.id, b.dataset.due));
  el.querySelectorAll('[data-move]').forEach(s => s.onchange = async () => {
    const t = (S.data.tasks || []).find(x => x.id === s.dataset.move); if (!t || !s.value) return;
    const l = (S.data.taskLists || []).find(x => x.id === s.value);
    try { await api('updateTask', { listId: t.listId, taskId: t.id, newListId: s.value }, true, t._src); toast('Flyttad till ' + cleanName(l?.title || 'listan')); refresh(); } catch (e) { toast('Gick inte – ' + e.message); }
  });
  el.querySelector('[data-inew]').onclick = () => import('../ui.js').then(m => m.openAdd('task'));
}
export function context() { const ts = inboxTasks(); return `Min inkorg: ${ts.length} osorterade uppgifter: ${ts.slice(0, 30).map(t => t.title).join('; ')}. Anteckningar i inkorgen: ${inboxNotes().map(n => n.title).join('; ')}.`; }
