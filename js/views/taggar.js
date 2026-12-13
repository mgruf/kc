/* TAGGAR – egen sida för att städa taggar, och samma redigerare för projekt (används av Projekt-sidan).
   Projekt = finns i Projektregistret. Tagg = allt annat med #. Det som arkiveras, döljs eller raderas
   försvinner ur huvudlistan och hamnar i en ihopfälld lista längst ned, där det kan återställas. */
import { S, api, emit, esc, toast, projects, isArchived, setArchived, tagColor, isDateTag, go } from '../core.js';
import { head, empty } from '../ui.js';

const tcfg = () => (S.data?.layouts || {})._TASKS || { smart: [] };
async function saveT(c) {
  (S.data.layouts ||= {})._TASKS = c;
  try { await api('setLayout', { tag: '_TASKS', layout: c }, true); } catch { toast('Kunde inte spara'); }
}
const ST = { proj: { sel: new Set(), q: '', sort: 'n', open: false }, tag: { sel: new Set(), q: '', sort: 'n', open: false } };

function rowsOf(kind) {
  const open = {}, tot = {};
  (S.data?.tasks || []).forEach(t => (t.tags || []).forEach(g => { tot[g] = (tot[g] || 0) + 1; if (!S.done[t.id] && t.status !== 'completed') open[g] = (open[g] || 0) + 1; }));
  const hid = tcfg().hideProj || [];
  return projects().filter(p => p.tag && !isDateTag(p.tag) && (kind === 'proj' ? !!p.cfg : !p.cfg)).map(p => ({
    tag: p.tag, name: p.cfg?.name || p.tag.slice(1), n: open[p.tag] || 0, tot: tot[p.tag] || 0, ev: p.events.length, no: p.notes.length,
    arch: isArchived(p.tag), hid: hid.includes(p.tag), phase: p.cfg?.phase || '',
  }));
}

/** Ritar redigeraren i el. kind = 'proj' | 'tag'. onDone: knappen Klar (Projekt-sidan går tillbaka till korten). */
export function manage(host, kind, onDone) {
  const st = ST[kind], isP = kind === 'proj';
  // Eget inre element: händelselyssnarna följer med det och försvinner när vyn byts.
  const scroller = () => { for (let x = host.parentElement; x && x !== document.body; x = x.parentElement) { const o = getComputedStyle(x).overflowY; if ((o === 'auto' || o === 'scroll') && x.scrollHeight > x.clientHeight) return x; } return document.scrollingElement; };
  // KC ritar om vyn när data sparas eller hämtas; läs scrollen innan innehållet töms, annars hoppar sidan upp.
  let top0 = host.querySelector('.tg-page') ? scroller().scrollTop : null;
  const el = document.createElement('div'); el.className = 'tg-page'; host.innerHTML = ''; host.appendChild(el);
  const draw = () => {
    const sc = scroller(), top = st.top ?? top0 ?? sc.scrollTop; top0 = null;
    const all = rowsOf(kind), q = st.q.toLowerCase();
    const match = r => !q || (r.name + ' ' + r.tag).toLowerCase().includes(q);
    const sorter = st.sort === 'az' ? (a, b) => a.name.localeCompare(b.name, 'sv') : (a, b) => b.n - a.n || b.tot - a.tot || a.name.localeCompare(b.name, 'sv');
    const act = all.filter(r => !r.arch && !r.hid && match(r)).sort(sorter);
    const gone = all.filter(r => (r.arch || r.hid) && match(r)).sort(sorter);
    [...st.sel].forEach(t => { if (!all.some(r => r.tag === t)) st.sel.delete(t); });
    const selAct = act.filter(r => st.sel.has(r.tag)), selGone = gone.filter(r => st.sel.has(r.tag));
    const row = (r, off) => `<label class="tg-r ${off ? 'off' : ''} ${st.sel.has(r.tag) ? 'sel' : ''}"><input type="checkbox" data-tsel="${esc(r.tag)}" ${st.sel.has(r.tag) ? 'checked' : ''}>
      <i class="tg-d" style="--tc:${tagColor(r.tag)}" data-tcol="${esc(r.tag)}" title="Byt färg"></i><span class="tg-n"><b>${esc(r.name)}</b>${r.name.toUpperCase() !== r.tag.slice(1) ? `<em>${esc(r.tag)}</em>` : ''}${r.phase ? `<em>${esc(r.phase)}</em>` : ''}</span>
      <span class="tg-c" title="Öppna uppgifter">${r.n || ''}</span><span class="tg-c dim" title="Händelser och anteckningar">${r.ev + r.no || ''}</span>
      ${off ? `<span class="tg-why">${r.arch ? 'Arkiverad' : 'Dold'}</span>` : `<a class="tg-go" href="#/projekt/${encodeURIComponent(r.tag)}" title="Öppna">›</a>`}</label>`;
    const n = selAct.length + selGone.length;
    el.innerHTML = head(isP ? 'Redigera projekt' : 'Taggar', isP ? `${act.length} aktiva · ${gone.length} arkiverade eller dolda` : `${act.length} i bruk · ${gone.length} dolda`,
      `${isP ? '<a class="btn" href="#/taggar">Taggar</a>' : '<a class="btn" href="#/projekt">Projekt</a>'}${onDone ? '<button class="btn solid" data-tdone>Klar</button>' : ''}`) +
      `<div class="tg-wrap"><p class="tg-hint">${isP ? 'Projekten i Projektregistret. Arkivera det som är klart, så försvinner det från menyn, Idag och valen i Uppgifter.' : 'Taggar som inte är projekt (#NAMN i uppgifter, anteckningar och händelser). Dölj de du inte vill se i valen, eller radera taggen ur uppgifterna.'}</p>
      <div class="tg-bar"><input type="search" data-tq placeholder="Sök" value="${esc(st.q)}"><span class="tpp-seg"><button data-tsort="n" class="${st.sort === 'n' ? 'on' : ''}">Mest använda</button><button data-tsort="az" class="${st.sort === 'az' ? 'on' : ''}">A–Ö</button></span></div>
      <div class="tg-acts ${n ? 'on' : ''}"><b>${n ? n + ' markerade' : 'Markera för att ändra flera samtidigt'}</b><span class="sp"></span>
        ${selAct.length ? `<button data-ta="arch">Arkivera</button>${isP ? '' : '<button data-ta="hide">Dölj</button>'}${isP ? '' : '<button data-ta="del" class="danger">Radera tagg</button>'}` : ''}
        ${selGone.length ? '<button data-ta="restore">Återställ</button>' : ''}${n ? '<button data-ta="none" class="ghost">Avmarkera</button>' : ''}</div>
      <div class="tg-list"><label class="tg-r tg-h"><input type="checkbox" data-tall ${act.length && act.every(r => st.sel.has(r.tag)) ? 'checked' : ''}><i></i><span class="tg-n">${act.length} ${isP ? 'projekt' : 'taggar'}</span><span class="tg-c">Öppna</span><span class="tg-c dim">Övrigt</span><span></span></label>
        ${act.map(r => row(r, false)).join('') || `<div class="tg-empty">${q ? 'Inget matchar sökningen.' : 'Inget här.'}</div>`}</div>
      ${gone.length ? `<details class="tg-gone" ${st.open ? 'open' : ''}><summary>${isP ? 'Arkiverade och dolda' : 'Dolda och raderade'} <span>${gone.length}</span></summary><div class="tg-list">${gone.map(r => row(r, true)).join('')}</div></details>` : ''}</div>`;
    sc.scrollTop = top;
    if (el._fq) { const i = el.querySelector('[data-tq]'); i.focus(); i.setSelectionRange(st.q.length, st.q.length); el._fq = false; }
  };
  el.oninput = e => { if (e.target.matches('[data-tq]')) { st.q = e.target.value; el._fq = true; draw(); } };
  el.onchange = e => {
    const t = e.target;
    if (t.dataset.tsel) { t.checked ? st.sel.add(t.dataset.tsel) : st.sel.delete(t.dataset.tsel); draw(); }
    else if (t.hasAttribute('data-tall')) { const q = st.q.toLowerCase(); rowsOf(kind).filter(r => !r.arch && !r.hid && (!q || (r.name + ' ' + r.tag).toLowerCase().includes(q))).forEach(r => t.checked ? st.sel.add(r.tag) : st.sel.delete(r.tag)); draw(); }
  };
  el.addEventListener('toggle', e => { if (e.target.matches?.('.tg-gone')) st.open = e.target.open; }, true);
  el.onclick = async e => {
    const col = e.target.closest('[data-tcol]'); if (col) { e.preventDefault(); return import('./projekt.js').then(m => m.colorPop(col, col.dataset.tcol)); }
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-tdone')) { e.preventDefault(); st.sel.clear(); return onDone?.(); }
    if (b.dataset.tsort) { e.preventDefault(); st.sort = b.dataset.tsort; return draw(); }
    const a = b.dataset.ta; if (!a) return;
    e.preventDefault();
    // Behåll scrollen: KC ritar om vyn när arkivet sparas, och då hoppade sidan till toppen.
    const sc = scroller(); st.top = sc.scrollTop;
    const keep = () => { const s2 = scroller(); s2.scrollTop = st.top; };

    const all = rowsOf(kind), pick = all.filter(r => st.sel.has(r.tag)), act = pick.filter(r => !r.arch && !r.hid).map(r => r.tag), gone = pick.filter(r => r.arch || r.hid).map(r => r.tag);
    if (a === 'none') { st.sel.clear(); draw(); return; }
    if (a === 'arch') { for (const g of act) await setArchived(g, true); toast(`${act.length} arkiverade`); }
    else if (a === 'hide') { const c = structuredClone(tcfg()); c.hideProj = [...new Set([...(c.hideProj || []), ...act])]; await saveT(c); toast(`${act.length} dolda`); }
    else if (a === 'restore') {
      for (const g of gone) if (isArchived(g)) await setArchived(g, false);
      const c = structuredClone(tcfg()); c.hideProj = (c.hideProj || []).filter(g => !gone.includes(g)); await saveT(c); toast(`${gone.length} återställda`);
    } else if (a === 'del') {
      const hit = (S.data?.tasks || []).filter(t => (t.tags || []).some(g => act.includes(g)));
      if (!confirm(`Ta bort ${act.join(', ')} från ${hit.length} uppgifter? Uppgifterna finns kvar, bara taggen försvinner.`)) return;
      toast(`Tar bort taggen från ${hit.length} uppgifter …`); let ok = 0;
      for (const t of hit) {
        const title = String(t.title).split(/\s+/).filter(w => !act.includes(w.toUpperCase())).join(' ');
        try { await api('updateTask', { listId: t.listId, taskId: t.id, title }, true, t._src); t.title = title; t.tags = (t.tags || []).filter(g => !act.includes(g)); ok++; } catch {}
      }
      const c = structuredClone(tcfg()); c.hideProj = [...new Set([...(c.hideProj || []), ...act])]; await saveT(c);
      toast(`Taggen borttagen från ${ok} av ${hit.length} uppgifter`);
    }
    st.sel.clear(); draw(); keep();
    requestAnimationFrame(() => { keep(); st.top = undefined; });
  };
  draw();
}

export function render(el) {
  if (!S.data) { el.innerHTML = head('Taggar') + empty('Laddar …'); return; }
  manage(el, 'tag');
}
