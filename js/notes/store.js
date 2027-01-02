/* KC-anteckningar: data. Listan och texterna sparas i webbläsaren så att allt öppnas direkt och fungerar
   utan nät. Ändringar sparas automatiskt en stund efter att man slutat skriva; går det inte (inget nät)
   ligger de kvar som osparade och skickas nästa gång. */
import { S, api, sources, store, emit, toast } from '../core.js';

const LS = k => 'kc_kn_' + k;
const get = (k, d) => { try { const v = localStorage.getItem(LS(k)); return v == null ? d : JSON.parse(v); } catch { return d; } };
const put = (k, v) => { try { localStorage.setItem(LS(k), JSON.stringify(v)); } catch { /* fullt: släpp äldsta texterna */ pruneTexts(); try { localStorage.setItem(LS(k), JSON.stringify(v)); } catch {} } };
const del = k => { try { localStorage.removeItem(LS(k)); } catch {} };
function pruneTexts() { try { Object.keys(localStorage).filter(k => k.startsWith('kc_kn_t_')).slice(0, 30).forEach(k => { if (!get('dirty', {})[k.slice(8)]) localStorage.removeItem(k); }); } catch {} }

export const noteSources = () => sources().filter(s => !s.native && s.url);
const live = {};
/** Alla KC-anteckningar från båda kontona: { id, title, folder, modified, pinned, excerpt, _src }. */
export function kcNotes() {
  const out = [];
  noteSources().forEach(s => {
    const k = 'list_' + s.id, l = live[k] || (live[k] = { t: 0 });
    if (!l.loading && Date.now() - l.t > 60e3) {
      l.loading = true;
      api('notesList', {}, false, s.id).then(r => { put(k, r); l.err = ''; const nf = get('newfolders_' + s.id, []), kvar = nf.filter(x => !(r.folders || []).includes(x)); if (kvar.length !== nf.length) put('newfolders_' + s.id, kvar); }).catch(e => { l.err = String(e.message || e); })
        .finally(() => { l.loading = false; l.t = Date.now(); emit('render'); });
    }
    const r = get(k, null);
    (r?.notes || []).forEach(n => out.push({ ...n, _src: s.id, mode: s.id === 'privat' ? 'privat' : 'jobb' }));
  });
  // Nya som inte sparats än, och lokala ändringar som inte nått Drive.
  const dirty = get('dirty', {});
  Object.values(dirty).forEach(d => {
    const i = out.findIndex(n => n.id === d.id);
    const n = { ...(i >= 0 ? out[i] : {}), id: d.id, title: d.title, folder: d.folder ?? out[i]?.folder ?? '', modified: d.at, pinned: d.pinned ?? out[i]?.pinned, excerpt: d.excerpt || '', _src: d.src, mode: d.src === 'privat' ? 'privat' : 'jobb', unsaved: true };
    if (i >= 0) out[i] = n; else out.push(n);
  });
  return out.filter(n => !get('gone', []).includes(n.id));
}
export const kcFolders = src => (get('list_' + src, null)?.folders || []).concat(get('newfolders_' + src, [])).filter((x, i, a) => a.indexOf(x) === i);
export const listState = () => { const ss = noteSources().map(s => live['list_' + s.id] || {}); return { loading: ss.some(x => x.loading) && !noteSources().some(s => get('list_' + s.id, null)), error: ss.map(x => x.err).find(Boolean) || '' }; };
export const refreshList = () => { noteSources().forEach(s => { live['list_' + s.id] = { t: 0 }; }); emit('render'); };

/** Texten i en anteckning. Svarar direkt med det sparade och hämtar det färska i bakgrunden. */
export function noteText(src, id, onFresh) {
  const dirty = get('dirty', {})[id];
  if (dirty) return { content: dirty.content, unsaved: true };
  const c = get('t_' + id, null);
  if (!String(id).startsWith('ny-')) api('noteGet', { id }, false, src).then(r => {
    if (!c || r.modified !== c.modified) { put('t_' + id, { content: r.content, modified: r.modified }); onFresh?.(r); }
  }).catch(() => {});
  return c;
}

/** Ser till att texten finns lokalt innan något annat i anteckningen ändras (fästa, flytta från listan). */
export async function ensureText(src, id) {
  if (cachedText(id) != null) return true;
  try { const r = await api('noteGet', { id }, false, src); if (r?.content == null) return false; put('t_' + id, { content: r.content, modified: r.modified }); return true; } catch { return false; }
}

// ---------- spara ----------
const timers = {};
export const renamed = {};
const inflight = {};
/** Markerar en ändring och sparar efter en kort paus. */
export function edit(src, id, patch) {
  id = renamed[id] || id;
  const dirty = get('dirty', {});
  const t0 = get('t_' + id, null);
  const prev = dirty[id] || { id, src, base: t0 ? hash(t0.content || '') : '' };
  dirty[id] = { ...prev, ...patch, at: new Date().toISOString() };
  put('dirty', dirty);
  clearTimeout(timers[id]); timers[id] = setTimeout(() => flush(id), 1200);
}
export async function flush(id) {
  id = renamed[id] || id;
  const d = get('dirty', {})[id]; if (!d || inflight[id]) return d ? null : id;
  inflight[id] = true;
  try {
    const isNew = String(id).startsWith('ny-');
    const r = await api('noteSave', { id: isNew ? '' : id, title: d.title, content: d.content ?? get('t_' + id, null)?.content ?? '', folder: d.folder, pinned: d.pinned, baseHash: isNew ? '' : d.base }, true, d.src);
    const cur = get('dirty', {});
    const later = cur[id] && cur[id].at !== d.at;          // skrev mer medan vi sparade
    const realId = r.id;
    put('t_' + realId, { content: (later ? cur[id].content : d.content) ?? '', modified: r.modified });
    if (later) { cur[realId] = { ...cur[id], id: realId, base: hash(d.content ?? '') }; if (realId !== id) delete cur[id]; }
    else delete cur[id];
    put('dirty', cur);
    if (realId !== id) { del('t_' + id); renamed[id] = realId; emit('noteid', { from: id, to: realId }); }
    // Uppdatera listan lokalt.
    const l = get('list_' + d.src, { notes: [], folders: [] });
    const meta = { id: realId, title: d.title, folder: d.folder ?? l.notes.find(n => n.id === realId)?.folder ?? '', modified: r.modified, pinned: !!d.pinned, excerpt: excerptOf(d.content) };
    l.notes = [...l.notes.filter(n => n.id !== realId && n.id !== id), { ...(l.notes.find(n => n.id === realId) || {}), ...meta }];
    put('list_' + d.src, l);
    if (later) { inflight[id] = false; return flush(realId); }
    return realId;
  } catch (e) {
    if (/ändrats på en annan enhet/.test(e.message)) {
      // Båda versionerna sparas: den andra enhetens som den är, min som en kopia.
      const cur = get('dirty', {});
      const mine = cur[id]; delete cur[id]; put('dirty', cur);
      if (mine) { const nid = 'ny-' + Date.now().toString(36); cur[nid] = { ...mine, id: nid, title: mine.title + ' (min version)', base: '' }; put('dirty', cur); flush(nid); }
      toast('Anteckningen hade ändrats på en annan enhet. Din version sparades som en kopia.');
      del('t_' + id); emit('render');
    } else if (!/ej kopplad/.test(e.message)) {
      clearTimeout(timers[id]); timers[id] = setTimeout(() => flush(id), 15000);   // försök igen
    }
    return null;
  } finally { inflight[id] = false; }
}
export const isDirty = id => !!get('dirty', {})[renamed[id] || id];
export const flushAll = () => Object.keys(get('dirty', {})).forEach(flush);
addEventListener('online', flushAll);
addEventListener('pagehide', flushAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushAll(); });
setTimeout(flushAll, 3000);

/** Kort fingeravtryck av texten (FNV-1a), samma som i backend – avgör om någon annan ändrat. */
export function hash(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); }
export function excerptOf(md) {
  if (String(md || '').startsWith('```kclock')) return 'Låst anteckning';
  return String(md || '').replace(/```ritning[\s\S]*?```/g, '[ritning]').replace(/```kcpdf[\s\S]*?```/g, '').replace(/^## Noter i PDF:en$/m, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '[bild]').split('\n').slice(1)
    .map(l => l.replace(/^\s*([-*+]|\d+\.)\s+(\[[ xX]\]\s+)?/, '').replace(/^\|?\s*-{3,}.*$/, '').replace(/^#{1,3}\s+|^>\s?/, '').replace(/^\s*\[[ xX]\]\s*/, '')).join(' ')
    .replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/<\/?(mark|u)[^>]*>|==/g, '').replace(/[*_`~|\u200b]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}
export function newNote(src, folder = '') {
  const id = 'ny-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const dirty = get('dirty', {}); dirty[id] = { id, src, title: 'Ny anteckning', content: '', folder, base: '', at: new Date().toISOString(), fresh: true };
  put('dirty', dirty);
  return id;
}
/** Tom ny anteckning som aldrig fick text tas bort i stället för att sparas. */
export function dropIfEmpty(id) {
  id = renamed[id] || id;
  const d = get('dirty', {})[id];
  if (d && String(id).startsWith('ny-') && !String(d.content || '').trim()) { const x = get('dirty', {}); delete x[id]; put('dirty', x); clearTimeout(timers[id]); return true; }
  return false;
}
export async function remove(src, id) {
  const g = get('gone', []); put('gone', [...g, id].slice(-300));
  const x = get('dirty', {}); delete x[id]; put('dirty', x); clearTimeout(timers[id]);
  emit('render');
  if (String(id).startsWith('ny-')) return;
  try { await api('noteDelete', { id }, true, src); toast('Flyttad till papperskorgen i Drive'); } catch (e) { toast('Kunde inte ta bort – ' + e.message); put('gone', g); emit('render'); }
}
export function setPinned(n, pinned) { edit(n._src, n.id, { title: n.title, excerpt: n.excerpt || '', pinned, content: noteText(n._src, n.id)?.content ?? '' }); emit('render'); }
export function moveTo(n, folder) { edit(n._src, n.id, { title: n.title, excerpt: n.excerpt || '', folder, content: noteText(n._src, n.id)?.content ?? '' }); emit('render'); }
export async function newFolder(src, name) {
  put('newfolders_' + src, [...get('newfolders_' + src, []), name]);
  emit('render');
  try { await api('noteFolder', { name, op: 'create' }, true, src); } catch (e) { toast('Kunde inte skapa mappen – ' + e.message); }
}
/** Byt namn på eller ta bort en mapp. Drive ändras först, så att inget ser klart ut som inte är det. */
function folderLocal(src, from, to) {
  const l = get('list_' + src, null); if (l) put('list_' + src, { ...l, folders: [...new Set((l.folders || []).map(x => x === from ? to : x).filter(Boolean))], notes: l.notes.map(n => n.folder === from ? { ...n, folder: to } : n) });
  put('newfolders_' + src, get('newfolders_' + src, []).map(x => x === from ? to : x).filter(Boolean));
  const d = get('dirty', {}); Object.values(d).forEach(x => { if (x.src === src && x.folder === from) x.folder = to; }); put('dirty', d);
  refreshList();
}
export async function renameFolder(src, from, to) { await api('noteFolder', { name: from, op: 'rename', to }, true, src); folderLocal(src, from, to); }
export async function removeFolder(src, name) { await api('noteFolder', { name, op: 'delete' }, true, src); folderLocal(src, name, ''); }
export async function searchText(q) {
  const ids = new Set();
  await Promise.all(noteSources().map(s => api('notesSearch', { q }, false, s.id).then(r => (r.ids || []).forEach(i => ids.add(i))).catch(() => {})));
  return ids;
}

// ---------- bilder ----------
const IMG = new Map();
/** En fil från Drive som blob. Enhetens cache används om den finns, men får aldrig stoppa hämtningen. */
async function fileBlob(src, id) {
  let cache = null; try { cache = await caches.open('kc-bilder'); const h = await cache.match('/kc-bild/' + id); if (h) { const b = await h.blob(); if (b.size) return b; } } catch {}
  const r = await api('noteImageGet', { id }, false, src);
  if (!r.data) throw new Error('filen är tom');
  const bin = atob(r.data), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const blob = new Blob([u8], { type: r.mime });
  try { await cache?.put('/kc-bild/' + id, new Response(blob)); } catch {}
  return blob;
}
export async function imageUrl(src, id) {
  if (IMG.has(id)) return IMG.get(id);
  try { const u = URL.createObjectURL(await fileBlob(src, id)); IMG.set(id, u); return u; } catch { return ''; }
}
export const fileBytes = (src, id) => fileBlob(src, id).then(b => b.arrayBuffer());
/** Förminskar och laddar upp en bild. Returnerar bildens id. */
export async function uploadImage(src, file) {
  const img = await createImageBitmap(file);
  const s = Math.min(1, 1800 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
  const u8 = new Uint8Array(await blob.arrayBuffer()); let bin = '';
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  const data = btoa(bin);
  const r = await api('noteImagePut', { data, mime: 'image/jpeg', name: (file.name || 'bild').replace(/\.\w+$/, '') + '.jpg' }, true, src);
  try { const cache = await caches.open('kc-bilder'); await cache.put('/kc-bild/' + r.id, new Response(blob)); } catch {}
  return r.id;
}

// ---------- taggar, smarta mappar, bilagor ----------
const TAG_RE = /(^|[\s(])#(?![0-9A-Fa-f]{6}\b|[0-9A-Fa-f]{3}\b)([A-Za-zÅÄÖåäöÉéÜü][\wÅÄÖåäöÉéÜü-]*)/g;
/** #taggar i en text (utan kodblock och ritningar). */
export function tagsOf(md) {
  const t = String(md || '').replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ').replace(/\]\([^)]*\)/g, ']');
  const out = []; let m; TAG_RE.lastIndex = 0;
  while ((m = TAG_RE.exec(t))) out.push(m[2]);
  return out;
}
/** Texten vi redan har lokalt (osparad eller hämtad), utan att hämta något. */
export function cachedText(id) { const d = get('dirty', {})[id]; return d?.content ?? get('t_' + id, null)?.content ?? null; }
/** Det smarta mappar filtrerar på: taggar, checklista, bilagor, låst. Från texten om den finns lokalt, annars från listan (Kod.gs). */
export function noteInfo(n) {
  const md = cachedText(n.id);
  const tags = new Map();
  [...(n.tags || []), ...tagsOf(md ?? n.excerpt ?? '')].forEach(t => { const k = t.toLowerCase(); if (!tags.has(k)) tags.set(k, t); });
  if (md != null && !String(md).startsWith('```kclock')) return { tags, chk: /(^|\n)\s*[-*+] \[[ xX]\]/.test(md), att: /\]\(kc-(fil|ljud|bild):/.test(md) || /```ritning/.test(md), lock: false };
  return { tags, chk: !!n.chk, att: !!n.att, lock: md != null ? true : !!n.lock };
}
/** Laddar upp en bilaga eller ljudfil i _bilagor. Returnerar filens id. */
export async function uploadFile(src, file, name) {
  if (file.size > 40e6) throw new Error('filen är större än 40 MB');
  const u8 = new Uint8Array(await file.arrayBuffer()); let bin = '';
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  const r = await api('noteImagePut', { data: btoa(bin), mime: file.type || 'application/octet-stream', name: name || file.name || 'bilaga' }, true, src);
  try { const cache = await caches.open('kc-bilder'); await cache.put('/kc-bild/' + r.id, new Response(file)); } catch {}
  return r.id;
}
