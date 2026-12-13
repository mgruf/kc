/* ANTECKNINGAR – KC:s egen anteckningsapp, byggd som Apple Notes: mappar, lista och skrivyta bredvid varandra.
   KC-anteckningar ligger som Markdown på respektive kontos Drive (jobb på Bigster, privat på det privata kontot).
   Apple Notes finns kvar som ett arkiv man läser i och kan flytta in anteckningar från. */
import { S, on, parseRoute, emit, esc, relTime, notes as appleNotes, cleanName, modeCls, toast, MONTHS, loadNoteText, notesUrl, richText, noteByTitle, claudeUrl } from '../core.js';
import { pref, setPref, openTask } from '../ui.js';
import { icon } from '../icons.js';
import * as st from './store.js';
import { createEditor, printableHtml } from './editor.js';
import { titleOf } from './md.js';

const ACC = { jobb: 'Jobb', privat: 'Privat', apple: 'Apple Notes' };
let E = null, cur = null;           // aktiv skrivyta och vilken anteckning den visar

// ---------- urval ----------
const folderPref = () => pref('kn_folder', 'alla');
function kcInFolder(f) {
  let ns = st.kcNotes();
  if (f === 'alla') return ns;
  const [src, ...rest] = f.split(':'), name = rest.join(':');
  ns = ns.filter(n => n._src === src);
  return f.endsWith(':') ? ns : ns.filter(n => (n.folder || '') === name);
}
function appleInFolder(f) {
  const ns = appleNotes();
  const name = f.slice(6);
  return name ? ns.filter(n => n.folder === name) : ns;
}
function folderLabel(f) {
  if (f === 'alla') return 'Alla anteckningar';
  const [src, ...r] = f.split(':'), name = r.join(':');
  return name ? cleanName(name) : (src === 'apple' ? 'Apple Notes' : 'Alla i ' + ACC[src]);
}

export function render(el, args) {
  const src = args[0], id = args[1] ? decodeURIComponent(args[1]) : '';
  const mobile = matchMedia('(max-width: 760px)').matches;
  if (!el.querySelector(':scope > .kn')) {
    el.innerHTML = `<div class="kn"><aside class="kn-side"></aside><section class="kn-list"></section><section class="kn-ed"></section></div>`;
    cur = null; E?.destroy(); E = null;
  }
  const root = el.querySelector('.kn');
  root.classList.toggle('folded', !!pref('kn_fold', false));
  root.classList.toggle('has-note', !!id);
  root.classList.toggle('m-folders', mobile && !id && pref('kn_mview', 'list') === 'folders');
  side(root.querySelector('.kn-side'));
  list(root.querySelector('.kn-list'), src, id);
  editor(root.querySelector('.kn-ed'), src, id);
}

// ---------- mappar ----------
function side(box) {
  const f = folderPref();
  const all = st.kcNotes();
  const row = (key, label, n, ico = 'folder', extra = '') => `<button class="kn-f ${f === key ? 'on' : ''}" data-f="${esc(key)}"${extra}>${icon(ico, 15)}<span>${esc(label)}</span><small>${n || ''}</small></button>`;
  let h = `<div class="kn-sh"><b>Mappar</b><span class="sp"></span><button class="kn-ib" data-newfolder title="Ny mapp" aria-label="Ny mapp">${icon('plus', 15)}</button><button class="kn-ib" data-fold title="Fäll in (⌘\\\\)" aria-label="Fäll in mapparna">${icon('rail', 15)}</button></div>`;
  h += `<div class="kn-fs">${row('alla', 'Alla anteckningar', all.length, 'note')}`;
  st.noteSources().forEach(s => {
    const mine = all.filter(n => n._src === s.id);
    h += `<div class="kn-acc ${modeCls(s.id === 'privat' ? 'privat' : 'jobb') || ''}"><div class="kn-ah">${esc(ACC[s.id] || s.label)}</div>${row(s.id + ':', 'Anteckningar', mine.filter(n => !n.folder).length)}${st.kcFolders(s.id).map(fn => row(s.id + ':' + fn, fn, mine.filter(n => n.folder === fn).length)).join('')}</div>`;
  });
  const ap = appleNotes();
  if (ap.length) {
    const fl = {}; ap.forEach(n => fl[n.folder] = (fl[n.folder] || 0) + 1);
    const open = pref('kn_apple_open', false);
    h += `<div class="kn-acc"><button class="kn-ah kn-tog" data-appletog aria-expanded="${open}">${icon('left', 12)}<span>Apple Notes · arkiv</span></button>${open ? row('apple:', 'Alla i Apple Notes', ap.length) + Object.keys(fl).sort((a, b) => a.localeCompare(b, 'sv')).map(k => row('apple:' + k, cleanName(k), fl[k])).join('') : ''}</div>`;
  }
  const ls = st.listState();
  h += `</div>${ls.error && !/ej kopplad/.test(ls.error) ? `<p class="kn-err">${esc(/notesList|okänd|Unknown/i.test(ls.error) ? 'Backend behöver uppdateras för KC-anteckningar.' : ls.error)}</p>` : ''}`;
  box.innerHTML = h;
  box.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { setPref('kn_folder', b.dataset.f); setPref('kn_mview', 'list'); setPref('kn_q', ''); if (/^#\/anteckningar\/./.test(location.hash) && matchMedia('(max-width: 760px)').matches) location.hash = '#/anteckningar'; else emit('render'); });
  box.querySelector('[data-fold]').onclick = () => { setPref('kn_fold', true); emit('render'); };
  box.querySelector('[data-appletog]')?.addEventListener('click', () => { setPref('kn_apple_open', !pref('kn_apple_open', false)); emit('render'); });
  box.querySelector('[data-newfolder]').onclick = () => {
    const srcs = st.noteSources(); if (!srcs.length) return toast('Koppla ett konto först');
    const fsrc = (folderPref().split(':')[0]) in ACC && folderPref() !== 'alla' && !folderPref().startsWith('apple') ? folderPref().split(':')[0] : (S.mode === 'privat' && srcs.some(s => s.id === 'privat') ? 'privat' : srcs[0].id);
    const name = prompt(`Ny mapp i ${ACC[fsrc]}:`); if (!name?.trim()) return;
    st.newFolder(fsrc, name.trim()); setPref('kn_folder', fsrc + ':' + name.trim()); emit('render');
  };
}

// ---------- listan ----------
const GROUPS = [['Idag', 0], ['Igår', 1], ['Föregående 7 dagar', 7], ['Föregående 30 dagar', 30]];
function groupOf(iso) {
  if (!iso) return 'Äldre';
  const d = new Date(iso), now = new Date(), t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.floor((t0 - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  for (const [l, n] of GROUPS) if (days <= n) return l;
  return d.getFullYear() === now.getFullYear() ? MONTHS[d.getMonth()][0].toUpperCase() + MONTHS[d.getMonth()].slice(1) : String(d.getFullYear());
}
const when = iso => { if (!iso) return ''; const d = new Date(iso), now = new Date(); if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }); const days = (now - d) / 864e5; if (days < 7) return d.toLocaleDateString('sv-SE', { weekday: 'long' }); return d.toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' }); };
let serverHits = null, serverQ = '';

function list(box, src, id) {
  const f = folderPref(), q = pref('kn_q', '');
  const apple = f.startsWith('apple');
  let ns = apple ? appleInFolder(f).map(n => ({ ...n, _src: 'apple', excerpt: String(n.excerpt || '').replace(/^.*\n/, '') })) : kcInFolder(f);
  if (q) {
    const s = q.toLowerCase();
    if (q !== serverQ && q.length > 2 && !apple) { serverQ = q; serverHits = null; st.searchText(q).then(ids => { if (pref('kn_q', '') === q) { serverHits = ids; emit('render'); } }); }
    ns = ns.filter(n => (n.title + ' ' + (n.excerpt || '') + ' ' + (n.folder || '')).toLowerCase().includes(s) || serverHits?.has(n.id));
  }
  ns = ns.filter(n => modeCls(n.mode) !== null).sort((a, b) => String(b.modified || '').localeCompare(String(a.modified || '')));
  const pinned = apple ? [] : ns.filter(n => n.pinned), rest = ns.filter(n => apple || !n.pinned);
  const item = n => {
    const key = n._src + '/' + n.id;
    const sel = n._src === src && n.id === id;
    const ex = (n.excerpt || '').replace(/\[ritning\]/g, '✎ Ritning').replace(/\[bild\]/g, '▣ Bild');
    return `<a class="kn-it ${sel ? 'on' : ''} ${modeCls(n.mode) || ''}" href="#/anteckningar/${n._src}/${encodeURIComponent(n.id)}" data-key="${esc(key)}">
      <b>${esc(n.title || 'Ny anteckning')}</b>
      <span class="kn-meta"><time>${esc(when(n.modified))}</time><span class="kn-ex">${esc(ex || 'Ingen ytterligare text')}</span></span>
      ${f === 'alla' || f.endsWith(':') ? `<span class="kn-fo">${icon('folder', 11)}${esc(n._src === 'apple' ? cleanName(n.folder) : (n.folder || 'Anteckningar'))}${f === 'alla' && st.noteSources().length > 1 ? ` · ${ACC[n._src]}` : ''}</span>` : ''}
      ${n.unsaved ? '<i class="kn-dot" title="Inte sparad i Drive än"></i>' : ''}${n.pinned ? `<i class="kn-pin" title="Fäst">${icon('flag', 11)}</i>` : ''}</a>`;
  };
  let body = '';
  if (pinned.length) body += `<div class="kn-g"><h4>${icon('flag', 12)} Fästa</h4>${pinned.map(item).join('')}</div>`;
  let g = null, grp = '';
  rest.forEach(n => { const x = groupOf(n.modified); if (x !== g) { if (g !== null) grp += '</div>'; grp += `<div class="kn-g"><h4>${esc(x)}</h4>`; g = x; } grp += item(n); });
  if (g !== null) grp += '</div>';
  body += grp;
  const loading = !apple && st.listState().loading;
  if (!ns.length) body = `<div class="kn-empty">${loading ? 'Hämtar anteckningar …' : q ? `Inget matchar ”${esc(q)}”.` : apple ? 'Inga anteckningar här.' : `<p>Inga anteckningar här än.</p><button class="btn solid" data-new>${icon('note', 14)} Ny anteckning</button>`}</div>`;
  const focused = document.activeElement?.matches?.('[data-knq]');
  const pos = focused ? document.activeElement.selectionStart : 0;
  box.innerHTML = `<div class="kn-lh">
      <button class="kn-ib kn-showside" data-unfold title="Visa mappar" aria-label="Visa mappar">${icon('rail', 15)}</button>
      <button class="kn-ib kn-mback" data-mfolders aria-label="Mappar">${icon('left', 16)}</button>
      <div class="kn-lt"><b>${esc(folderLabel(f))}</b><small>${ns.length} ${ns.length === 1 ? 'anteckning' : 'anteckningar'}</small></div>
      ${apple ? '' : `<button class="kn-ib kn-compose" data-new title="Ny anteckning (N)" aria-label="Ny anteckning">${icon('note', 17)}</button>`}
    </div>
    <label class="kn-q">${icon('search', 14)}<input data-knq value="${esc(q)}" placeholder="Sök" aria-label="Sök i anteckningar">${q ? `<button data-qx aria-label="Rensa">${icon('x', 12)}</button>` : ''}</label>
    <div class="kn-items">${body}</div>`;
  const qi = box.querySelector('[data-knq]');
  if (focused) { qi.focus(); qi.setSelectionRange(pos, pos); }
  qi.oninput = () => { clearTimeout(qi._t); qi._t = setTimeout(() => { setPref('kn_q', qi.value); emit('render'); }, 160); };
  qi.onkeydown = e => { if (e.key === 'Escape') { setPref('kn_q', ''); emit('render'); } if (e.key === 'Enter') box.querySelector('.kn-it')?.click(); };
  box.querySelector('[data-qx]')?.addEventListener('click', () => { setPref('kn_q', ''); emit('render'); });
  box.querySelectorAll('[data-new]').forEach(b => b.onclick = () => newNote());
  box.querySelector('[data-unfold]').onclick = () => { setPref('kn_fold', false); emit('render'); };
  box.querySelector('[data-mfolders]').onclick = () => { setPref('kn_mview', 'folders'); emit('render'); };
  box.querySelector('.kn-it.on')?.scrollIntoView?.({ block: 'nearest' });
}

function newNote() {
  const f = folderPref(), srcs = st.noteSources();
  if (!srcs.length) return toast('Koppla ett konto först (Inställningar)');
  let src = f !== 'alla' && !f.startsWith('apple') ? f.split(':')[0] : (S.mode === 'privat' && srcs.some(s => s.id === 'privat') ? 'privat' : srcs[0].id);
  if (!srcs.some(s => s.id === src)) src = srcs[0].id;
  const folder = f.includes(':') && !f.startsWith('apple') ? f.split(':').slice(1).join(':') : '';
  const id = st.newNote(src, folder);
  location.hash = `#/anteckningar/${src}/${encodeURIComponent(id)}`;
}

// ---------- skrivytan ----------
function editor(box, src, id) {
  const key = src && id ? src + '/' + id : '';
  if (key && key === cur && E && box.contains(E.el)) { meta(box, src, id); return; }
  // Byte av anteckning: spara den förra direkt.
  if (E) { E.flush(); E.destroy(); E = null; }
  if (cur) { const [ps, ...pi] = cur.split('/'); const pid = pi.join('/'); if (st.dropIfEmpty(pid)) emit('render'); else st.flush(pid); }
  cur = key;
  if (!key) { box.innerHTML = `<div class="kn-none">${icon('note', 28)}<p>Välj en anteckning, eller skriv en ny.</p><button class="btn" data-new2>Ny anteckning</button></div>`; box.querySelector('[data-new2]').onclick = () => newNote(); return; }
  if (src === 'apple') return appleNote(box, id);
  const n = st.kcNotes().find(x => x.id === id && x._src === src);
  const txt = st.noteText(src, id, fresh => {
    // Ny version från Drive medan anteckningen är öppen: byt bara om man inte skriver i den.
    if (cur !== key || st.isDirty(id)) return;
    if (E && document.activeElement === E.el) return;
    cur = null; emit('render');
  });
  box.innerHTML = `<div class="kn-tb"></div><div class="kn-scroll"><div class="kn-date"></div><div class="kn-host"></div><div class="kn-back"></div></div>`;
  if (!txt && !String(id).startsWith('ny-')) {
    box.querySelector('.kn-host').innerHTML = '<p class="kn-wait">Hämtar …</p>';
    toolbar(box, src, id, true);
    return;
  }
  const host = box.querySelector('.kn-host');
  E = createEditor(host, {
    md: txt?.content || '',
    onChange: md => { st.edit(src, id, { title: titleOf(md), content: md, excerpt: st.excerptOf(md) }); paintListItem(src, st.renamed[id] || id, titleOf(md), md); },
    onSelection: s => paintState(box, s),
    onLink: title => openByTitle(title),
    titles: () => [...new Set([...st.kcNotes().map(x => x.title), ...appleNotes().map(x => x.title)])],
    image: imgId => st.imageUrl(src, imgId),
    upload: file => st.uploadImage(src, file),
    toast,
    pencil: () => pref('kn_pencil', 'draw'),
    annot: () => pref('kn_ann', { tool: 'marker', k: 'y' }),
  });
  toolbar(box, src, id);
  meta(box, src, id);
  const fresh = st.isDirty(id) && !txt?.content && String(id).startsWith('ny-');
  if (fresh) setTimeout(() => E?.focusStart(), 30);
}

function meta(box, src, id) {
  const n = st.kcNotes().find(x => x.id === id && x._src === src);
  const d = box.querySelector('.kn-date');
  if (d) d.textContent = n?.modified ? new Date(n.modified).toLocaleString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + (n.unsaved ? ' · sparas …' : '') : '';
  const back = box.querySelector('.kn-back');
  if (back && n) {
    const t = (n.title || '').toLowerCase();
    const bl = st.kcNotes().filter(x => x.id !== id && String(st.noteText(x._src, x.id)?.content || x.excerpt || '').toLowerCase().includes('[[' + t + ']]'));
    back.innerHTML = bl.length ? `<h4>Länkar hit</h4>${bl.map(x => `<a href="#/anteckningar/${x._src}/${encodeURIComponent(x.id)}">${icon('link', 12)} ${esc(x.title)}</a>`).join('')}` : '';
  }
}
function paintListItem(src, id, title, md) {
  const a = document.querySelector(`.kn-it[data-key="${CSS.escape(src + '/' + id)}"]`);
  if (a) { a.querySelector('b').textContent = title; a.querySelector('.kn-ex').textContent = st.excerptOf(md).replace(/\[ritning\]/g, '✎ Ritning').replace(/\[bild\]/g, '▣ Bild') || 'Ingen ytterligare text'; a.querySelector('time').textContent = when(new Date().toISOString()); }
  else setTimeout(() => { if (document.activeElement !== E?.el) emit('render'); }, 0);
}
function openByTitle(title) {
  const t = title.toLowerCase();
  const k = st.kcNotes().find(x => x.title.toLowerCase() === t);
  if (k) return location.hash = `#/anteckningar/${k._src}/${encodeURIComponent(k.id)}`;
  const a = noteByTitle(title);
  if (a) return location.hash = `#/anteckningar/apple/${encodeURIComponent(a.id)}`;
  if (confirm(`Det finns ingen anteckning som heter ”${title}”. Skapa den?`)) {
    const src = cur?.split('/')[0] || st.noteSources()[0]?.id; if (!src || src === 'apple') return;
    const id = st.newNote(src, ''); st.edit(src, id, { title, content: `# ${title}\n` });
    location.hash = `#/anteckningar/${src}/${encodeURIComponent(id)}`;
  }
}

// ---------- verktygsraden ----------
const STYLES = [['h1', 'Rubrik', 'T'], ['h2', 'Underrubrik', 'H'], ['h3', 'Mellanrubrik', 'J'], ['p', 'Brödtext', 'B'], ['pre', 'Monospace', 'M']];
const svg = d => `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = {
  aa: '<path d="M3 18l5-12 5 12M4.8 14h6.4"/><path d="M15.5 12.5a2.7 2.7 0 0 1 5.2 1V18m0-3.2c-3.6-.5-5.7.3-5.7 1.8 0 1 .8 1.6 1.9 1.6 1.7 0 3.8-1.2 3.8-3.4"/>',
  chk: '<circle cx="6" cy="7" r="2.3"/><path d="M11 7h9"/><circle cx="6" cy="17" r="2.3"/><path d="M4.9 17l.9.9 1.6-1.9"/><path d="M11 17h9"/>',
  table: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10M15 9.5v10"/>',
  img: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 16l-4.5-4.5L7 19"/>',
  pen: '<path d="M4 20l1.2-4.4L15.6 5.2a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.4 18.8z"/><path d="M13.5 7.3l3.2 3.2"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  more: '<circle cx="12" cy="12" r="9"/><circle cx="8" cy="12" r=".6" fill="currentColor"/><circle cx="12" cy="12" r=".6" fill="currentColor"/><circle cx="16" cy="12" r=".6" fill="currentColor"/>',
  hl: '<path d="M9 15l-2 5h4l1-2"/><path d="M8.5 14.5l8.8-8.8a2 2 0 0 1 2.8 2.8l-8.8 8.8-4-1z"/><path d="M4 21h16" opacity=".5"/>',
  scribble: '<path d="M4 15c2-5 4-5 5 0s3 5 5 0 3-5 6-1"/><path d="M4 20h16"/>',
};
const ANN_MARKS = [['y', '#FFD60A'], ['g', '#7EE081'], ['p', '#FF8FC7'], ['b', '#7CC4FF']];
/* Färgmarkering som i Apple Notes. */
const HL = [['v', '#C08BFF', 'Lila'], ['p', '#FF8FC7', 'Rosa'], ['o', '#FFB35C', 'Orange'], ['g', '#7EE081', 'Mint'], ['b', '#7CC4FF', 'Blå'], ['y', '#FFD60A', 'Gul']];
const ANN_INKS = [['red', '#E5484D'], ['blue', '#2F6BFF'], ['ink', '#1C1C1E']];
function toolbar(box, src, id, waiting) {
  const tb = box.querySelector('.kn-tb');
  const pencil = pref('kn_pencil', 'draw'), ann = pref('kn_ann', { tool: 'marker', k: 'y' });
  box.classList.toggle('kn-annotating', pencil === 'annotate');
  tb.innerHTML = `<a class="kn-ib kn-mback" href="#/anteckningar" aria-label="Tillbaka">${icon('left', 18)}<span>${esc(folderLabel(folderPref()))}</span></a>
    <span class="sp"></span>
    <div class="kn-tools" ${waiting ? 'hidden' : ''}>
      <details class="kn-pop" data-aa><summary class="kn-ib" title="Format" aria-label="Format">${svg(IC.aa)}</summary>
        <div class="kn-aam">
          <div class="kn-st">${STYLES.map(([k, l, s]) => `<button type="button" data-blk="${k}" class="kn-s-${k}" title="${l} (⌘⇧${s})">${l}</button>`).join('')}</div>
          <div class="kn-row">
            <button type="button" data-inl="bold" title="Fet (⌘B)"><b>B</b></button><button type="button" data-inl="italic" title="Kursiv (⌘I)"><i>I</i></button><button type="button" data-inl="underline" title="Understruken (⌘U)"><u>U</u></button><button type="button" data-inl="strike" title="Genomstruken (⌘⇧X)"><s>S</s></button>
          </div>
          <div class="kn-row kn-hl" title="Färgmarkera markerad text">${HL.map(([k, c, l]) => `<button type="button" data-hl="${k}" style="--c:${c}" title="${l}" aria-label="${l}"><i></i></button>`).join('')}<button type="button" data-hl="" title="Ta bort färg" aria-label="Ta bort färg"><i class="none"></i></button></div>
          <div class="kn-row">
            <button type="button" data-blk="ul" title="Punktlista (⌘⇧8)">${svg('<circle cx="5" cy="7" r="1" fill="currentColor"/><circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="5" cy="17" r="1" fill="currentColor"/><path d="M9 7h11M9 12h11M9 17h11"/>')}</button>
            <button type="button" data-blk="ol" title="Numrerad lista (⌘⇧7)">${svg('<path d="M4 5.5h1.5V10M4 10h3M4 14.5c0-1 2.8-1 2.8.3 0 1-2.8 2-2.8 3.7h3M10 7h10M10 12h10M10 17h10"/>')}</button>
            <button type="button" data-blk="quote" title="Citat">${svg('<path d="M5 6v12"/><path d="M9 8h11M9 12h11M9 16h7"/>')}</button>
            <button type="button" data-ind="-1" title="Minska indrag (⌘[)">${svg('<path d="M20 6H9M20 12h-8M20 18H9M7 9l-3 3 3 3"/>')}</button>
            <button type="button" data-ind="1" title="Öka indrag (⌘])">${svg('<path d="M20 6H9M20 12h-8M20 18H9M4 9l3 3-3 3"/>')}</button>
          </div>
        </div></details>
      <button class="kn-ib" data-blk="chk" title="Checklista (⌘⇧L)" aria-label="Checklista">${svg(IC.chk)}</button>
      <details class="kn-pop" data-tbl><summary class="kn-ib" title="Tabell" aria-label="Tabell">${svg(IC.table)}</summary>
        <div class="kn-aam kn-tblm">
          <button type="button" data-tnew>Ny tabell</button><hr>
          <button type="button" data-t="row">Lägg till rad</button><button type="button" data-t="col">Lägg till kolumn</button>
          <button type="button" data-t="delrow">Ta bort rad</button><button type="button" data-t="delcol">Ta bort kolumn</button><button type="button" data-t="deltable" class="danger">Ta bort tabellen</button>
        </div></details>
      <label class="kn-ib" title="Bild" aria-label="Lägg till bild">${svg(IC.img)}<input type="file" accept="image/*" multiple hidden data-img></label>
      <button class="kn-ib" data-draw title="Ritning – rita med Apple Pencil, finger eller mus" aria-label="Ny ritning">${svg(IC.pen)}</button>
      <details class="kn-pop" data-annot><summary class="kn-ib ${pencil === 'annotate' ? 'on' : ''}" title="Annotera texten med pennan" aria-label="Annotera">${svg(IC.hl)}</summary>
        <div class="kn-aam kn-annm">
          <div class="kn-annh">Överstrykningspenna</div>
          <div class="kn-annr">${ANN_MARKS.map(([k, c]) => `<button type="button" data-ann="marker:${k}" class="${pencil === 'annotate' && ann.tool === 'marker' && ann.k === k ? 'on' : ''}" style="--c:${c}" aria-label="Överstrykning"><i></i></button>`).join('')}</div>
          <div class="kn-annh">Penna – stryk under, stryk över, ringa in</div>
          <div class="kn-annr">${ANN_INKS.map(([k, c]) => `<button type="button" data-ann="pen:${k}" class="${pencil === 'annotate' && ann.tool === 'pen' && ann.k === k ? 'on' : ''}" style="--c:${c}" aria-label="Penna"><i class="ink"></i></button>`).join('')}</div>
          <p class="kn-annp">Dra över en rad för att stryka över, under raden för att stryka under, och en ögla runt ett ord för att ringa in. Tryck på en markering för att ta bort den.</p>
          ${pencil === 'annotate' ? '<button type="button" data-annoff class="kn-annoff">Klar – tillbaka till tangentbordet (Esc)</button>' : ''}
        </div></details>
      <button class="kn-ib" data-link title="Länk (⌘K)" aria-label="Länk">${svg(IC.link)}</button>
      <button class="kn-ib kn-wlb" data-wlink title="Länka anteckning (skriv [[ eller >>)" aria-label="Länka anteckning">${svg('<path d="M7 4h7l4 4v12H7z"/><path d="M14 4v4h4"/><path d="M10 14h5M12.5 11.5 15 14l-2.5 2.5"/>')}</button>
    </div>
    <details class="kn-pop kn-more"><summary class="kn-ib" title="Mer" aria-label="Mer">${svg(IC.more)}</summary>
      <div class="kn-aam kn-menu">
        <button type="button" data-pin>${icon('flag', 14)} <span></span></button>
        <button type="button" data-chk="sort">${icon('down', 14)} Flytta avbockade nederst</button>
        <button type="button" data-chk="none">${icon('repeat', 14)} Avbocka alla</button>
        <button type="button" data-chk="all">${icon('done', 14)} Bocka alla</button>
        <hr><button type="button" data-move>${icon('folder', 14)} Flytta till mapp …</button>
        <button type="button" data-pdf>${icon('doc', 14)} Spara som PDF</button>
        <button type="button" data-copy>${icon('template', 14)} Kopiera som Markdown</button>
        <button type="button" data-task>${icon('check', 14)} Skapa uppgift härifrån</button>
        <button type="button" data-claude>${icon('spark', 14)} Fråga Claude om anteckningen</button>
        <button type="button" data-pencil>${svg(IC.scribble)} <span>${pencil === 'text' ? 'Pennan ritar (nu: skriver text)' : 'Pennan skriver text (nu: ' + (pencil === 'annotate' ? 'annoterar' : 'ritar') + ')'}</span></button>
        <hr><button type="button" data-del class="danger">${icon('x', 14)} Radera</button>
      </div></details>`;
  const n = () => { const rid = st.renamed[id] || id; return st.kcNotes().find(x => x.id === rid && x._src === src) || { id: rid, _src: src, title: 'Ny anteckning' }; };
  const pinB = tb.querySelector('[data-pin] span'); pinB.textContent = n().pinned ? 'Lossa' : 'Fäst';
  // Knapparna får inte ta fokus från texten (markeringen ska ligga kvar).
  tb.addEventListener('pointerdown', e => { if (e.target.closest('button') && E) { E.save(); e.preventDefault(); } });
  tb.querySelectorAll('details').forEach(d => d.addEventListener('toggle', () => { if (d.open) tb.querySelectorAll('details').forEach(x => x !== d && (x.open = false)); }));
  const close = () => tb.querySelectorAll('details').forEach(d => d.open = false);
  tb.querySelectorAll('[data-blk]').forEach(b => b.onclick = () => { E?.setBlock(b.dataset.blk); if (!b.closest('.kn-row')) close(); });
  tb.querySelectorAll('[data-inl]').forEach(b => b.onclick = () => E?.inline(b.dataset.inl));
  tb.querySelectorAll('[data-ind]').forEach(b => b.onclick = () => E?.indent(+b.dataset.ind));
  tb.querySelector('[data-tnew]').onclick = () => { E?.table(); close(); };
  tb.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { E?.tableOp(b.dataset.t); close(); });
  tb.querySelector('[data-img]').onchange = e => { E?.image([...e.target.files]); e.target.value = ''; };
  tb.querySelector('[data-draw]').onclick = () => E?.drawing();
  tb.querySelector('[data-link]').onclick = () => E?.link();
  tb.querySelector('[data-wlink]').onclick = () => E?.linkNote();
  tb.querySelectorAll('[data-hl]').forEach(b => b.onclick = () => { E?.mark(b.dataset.hl); close(); });
  tb.querySelectorAll('[data-chk]').forEach(b => b.onclick = () => { close(); E?.checks(b.dataset.chk); toast({ sort: 'Avbockade flyttade nederst', none: 'Alla avbockade', all: 'Alla bockade' }[b.dataset.chk]); });
  // Annotera: klick på valt verktyg igen, på ikonen när läget är på, Escape eller att börja skriva = tillbaka till tangentbordet.
  const annOff = () => { if (pref('kn_pencil', 'draw') !== 'annotate') return; setPref('kn_pencil', pref('kn_pencil_prev', 'draw')); close(); toolbar(box, src, id); toast('Tangentbordet igen'); E?.el?.focus?.(); };
  box._annOff = annOff;
  tb.querySelectorAll('[data-ann]').forEach(b => b.onclick = () => { if (b.classList.contains('on')) return annOff(); const [tool, k] = b.dataset.ann.split(':'); if (pencil !== 'annotate') setPref('kn_pencil_prev', pencil); setPref('kn_ann', { tool, k }); setPref('kn_pencil', 'annotate'); close(); toast((tool === 'marker' ? 'Pennan stryker över texten' : 'Pennan stryker under, stryker över och ringar in') + ' – Esc för tangentbordet'); toolbar(box, src, id); });
  tb.querySelector('[data-annot] > summary')?.addEventListener('click', e => { if (pencil === 'annotate') { e.preventDefault(); annOff(); } });
  if (!box._annKey) { box._annKey = true; document.addEventListener('keydown', e => { if (!box.isConnected || pref('kn_pencil', 'draw') !== 'annotate') return; if (e.key === 'Escape' || (!e.metaKey && !e.ctrlKey && !e.altKey && e.key.length === 1 && (box.contains(e.target) || e.target === document.body))) box._annOff?.(); }, true); }
  tb.querySelector('[data-annoff]')?.addEventListener('click', annOff);
  tb.querySelector('[data-pin]').onclick = () => { close(); st.setPinned(n(), !n().pinned); };
  tb.querySelector('[data-move]').onclick = () => { close(); moveDlg(n()); };
  tb.querySelector('[data-pdf]').onclick = async () => { close(); if (!E) return; printHtml(await printableHtml(E.el, n().title), n().title); };
  tb.querySelector('[data-copy]').onclick = async () => { close(); try { await navigator.clipboard.writeText(E.getMd()); toast('Kopierad som Markdown'); } catch { toast('Kunde inte kopiera'); } };
  tb.querySelector('[data-task]').onclick = () => { close(); const s = getSelection().toString().trim(); openTask(null, { title: s.slice(0, 120) || n().title }); };
  tb.querySelector('[data-claude]').onclick = () => { close(); import('../claude.js').then(c => c.open({ label: n().title, text: `Anteckning "${n().title}":\n` + (E?.getMd() || '').slice(0, 12000) })); };
  tb.querySelector('[data-pencil]').onclick = () => { close(); setPref('kn_pencil', pencil === 'text' ? 'draw' : 'text'); toast(pencil === 'text' ? 'Apple Pencil ritar i anteckningen' : 'Apple Pencil skriver text (Scribble)'); toolbar(box, src, id); };
  tb.querySelector('[data-del]').onclick = () => { close(); if (!confirm(`Radera ”${n().title}”? Den hamnar i papperskorgen i Drive.`)) return; E?.destroy(); E = null; cur = null; st.remove(src, st.renamed[id] || id); location.hash = '#/anteckningar'; };
}
function paintState(box, s) {
  box.querySelectorAll('.kn-tb [data-blk]').forEach(b => b.classList.toggle('on', b.dataset.blk === s.block));
  box.querySelectorAll('.kn-tb [data-inl]').forEach(b => b.classList.toggle('on', !!s[b.dataset.inl]));
  box.querySelectorAll('.kn-tb [data-t]').forEach(b => b.disabled = !s.table);
}
function moveDlg(n) {
  const fs = st.kcFolders(n._src);
  const d = document.createElement('dialog'); d.className = 'kn-move';
  d.innerHTML = `<form method="dialog"><h3>Flytta ”${esc(n.title)}”</h3><p class="kn-mh">${esc(ACC[n._src])}</p>
    <div class="kn-ml"><button value="" class="${!n.folder ? 'on' : ''}">${icon('folder', 14)} Anteckningar</button>${fs.map(f => `<button value="${esc(f)}" class="${n.folder === f ? 'on' : ''}">${icon('folder', 14)} ${esc(f)}</button>`).join('')}</div>
    <div class="kn-ma"><button value="__new" class="btn">Ny mapp …</button><span class="sp"></span><button value="__x" class="btn">Avbryt</button></div></form>`;
  document.body.appendChild(d); d.showModal();
  d.addEventListener('close', () => {
    let v = d.returnValue; d.remove();
    if (v === '__x' || v === undefined) return;
    if (v === '__new') { v = prompt('Namn på den nya mappen:')?.trim(); if (!v) return; st.newFolder(n._src, v); }
    if (v !== (n.folder || '')) { st.moveTo(n, v); toast('Flyttad till ' + (v || 'Anteckningar')); }
  });
}
function printHtml(html, title) {
  const h = window.webkit?.messageHandlers?.kc;
  if (h) { h.postMessage({ printHTML: html, title }); return; }
  const fr = document.createElement('iframe'); fr.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  fr.setAttribute('sandbox', 'allow-same-origin allow-modals'); fr.srcdoc = html; document.body.appendChild(fr);
  fr.onload = () => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch {} setTimeout(() => fr.remove(), 60e3); };
}

// ---------- Apple Notes (arkiv, läsläge) ----------
function appleNote(box, id) {
  const n = (S.data?.notes || []).find(x => x.id === id);
  if (!n) { box.innerHTML = `<div class="kn-none"><p>Anteckningen finns inte längre i Apple Notes.</p></div>`; return; }
  const text = S.noteText[n.id];
  if (text === undefined) loadNoteText(n).then(() => { if (cur === 'apple/' + id) { cur = null; emit('render'); } });
  const priv = n.mode === 'privat' && !n.excerpt;
  const lines = String(text || n.excerpt || '').replace(/[ \t]*￼[ \t]*/g, '').split('\n'); if (lines[0]?.trim() === n.title.trim()) lines.shift();
  box.innerHTML = `<div class="kn-tb"><a class="kn-ib kn-mback" href="#/anteckningar" aria-label="Tillbaka">${icon('left', 18)}<span>${esc(folderLabel(folderPref()))}</span></a><span class="kn-arch">Apple Notes · ${esc(cleanName(n.folder))} · bara läsning</span><span class="sp"></span>
      ${priv ? '' : `<button class="btn" data-import title="Kopiera in den i KC så att du kan skriva i den här">${icon('note', 14)} Flytta in i KC</button>`}<a class="btn" href="${esc(notesUrl(n))}">Öppna i Notes</a><a class="btn" href="#/anteckning/${encodeURIComponent(n.id)}" title="Länkar, bakåtlänkar och graf">Kopplingar</a></div>
    <div class="kn-scroll"><div class="kn-date">${n.modified ? esc(new Date(n.modified).toLocaleString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })) : ''}</div>
      <div class="kne-doc kne-ro"><h1>${esc(n.title)}</h1>${priv ? '<p class="empty">Privat anteckning – texten lämnar aldrig Macen. Öppna den i Notes.</p>' : `<div class="prose">${richText(lines.join('\n').replace(/^\s*\n+/, ''))}</div>${text === undefined ? '<p class="kn-wait">Hämtar hela texten …</p>' : ''}`}</div></div>`;
  box.querySelector('[data-import]')?.addEventListener('click', async () => {
    const full = S.noteText[n.id] ?? await loadNoteText(n);
    const srcs = st.noteSources(); if (!srcs.length) return toast('Koppla ett konto först');
    const src = srcs.find(s => s.id === (n.mode === 'privat' ? 'privat' : 'jobb'))?.id;
    if (!src) return toast(n.mode === 'privat' ? 'Koppla det privata kontot först – privat text ska inte till jobbkontot.' : 'Koppla jobbkontot först');
    const body = String(full || n.excerpt || '').replace(/[ \t]*￼[ \t]*/g, '').split('\n'); if (body[0]?.trim() === n.title.trim()) body.shift();
    const md = `# ${n.title}\n\n` + body.join('\n').replace(/^\s*\n+/, '').replace(/^[•◦▪]\s*/gm, '- ');
    const nid = st.newNote(src, cleanName(n.folder) || '');
    st.edit(src, nid, { title: n.title, content: md, folder: cleanName(n.folder) || '' });
    toast('Inflyttad i KC. Originalet ligger kvar i Notes.');
    location.hash = `#/anteckningar/${src}/${encodeURIComponent(nid)}`;
  });
}

export function context(args) {
  if (args[0] && args[0] !== 'apple' && args[1] && E) return `Anteckning:\n${E.getMd().slice(0, 3000)}`;
  return 'Mina anteckningar.';
}
on('noteid', ({ from, to }) => {
  if (!cur || !cur.endsWith('/' + from)) return;
  const src = cur.split('/')[0]; cur = src + '/' + to;
  history.replaceState(null, '', `#/anteckningar/${src}/${encodeURIComponent(to)}`);
  parseRoute();
  document.querySelectorAll(`.kn-it[data-key="${CSS.escape(src + '/' + from)}"]`).forEach(a => { a.dataset.key = src + '/' + to; a.href = `#/anteckningar/${src}/${encodeURIComponent(to)}`; });
});
