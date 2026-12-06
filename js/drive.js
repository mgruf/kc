/* KC – Drive: senaste filer, bläddra i projektmappar, spara filer dit (namnet föreslås och godkänns innan det sparas). */
import { S, api, esc, toast, relTime, sources } from './core.js';
import { icon } from './icons.js';

export const driveSources = () => sources().filter((s, i) => i === 0 || S.raw[s.id]?.drive);

// ---------- typ → färg och etikett ----------
const KINDS = [
  [/folder/, 'Mapp', '#8A7F6E'], [/document|word|rtf|text\/plain/, 'Dokument', '#3A78D6'], [/spreadsheet|sheet|excel|csv/, 'Kalkylark', '#1E9A5A'],
  [/presentation|powerpoint|keynote/, 'Presentation', '#E0A21B'], [/pdf/, 'PDF', '#D5352B'], [/image/, 'Bild', '#9A4FD6'],
  [/video/, 'Video', '#D4497E'], [/audio/, 'Ljud', '#11A27F'], [/fdx|finaldraft|fountain/, 'Manus', '#5E584E'],
];
export function kindOf(f) {
  const m = String(f.mime || '') + ' ' + String(f.name || '').toLowerCase().replace(/.*\./, '');
  const k = KINDS.find(([re]) => re.test(m)); return k ? { label: k[1], color: k[2] } : { label: 'Fil', color: '#7B7468' };
}
export const fileGlyph = f => { const k = kindOf(f); const ext = /\.([a-z0-9]{2,4})$/i.exec(f.name || '')?.[1] || k.label.slice(0, 3); return `<i class="fglyph" style="--fc:${k.color}">${esc(/folder/.test(f.mime || '') ? '' : ext.toUpperCase().slice(0, 4))}</i>`; };

// ---------- senaste filer (alla konton, cache 5 min) ----------
let RECENT = null, RECENT_AT = 0, RECENT_P = null;
export async function recentFiles(max = 12) {
  if (RECENT && Date.now() - RECENT_AT < 300000) return RECENT.slice(0, max);
  RECENT_P ||= Promise.allSettled(driveSources().map(s => api('driveRecent', { max: 20 }, false, s.id).then(r => r.files.map(f => ({ ...f, _src: s.id })))))
    .then(rs => { RECENT = rs.flatMap(r => r.status === 'fulfilled' ? r.value : []).sort((a, b) => b.updated.localeCompare(a.updated)); RECENT_AT = Date.now(); RECENT_P = null; return RECENT; })
    .catch(e => { RECENT_P = null; throw e; });
  return (await RECENT_P).slice(0, max);
}
export const recentCached = () => RECENT;

export const fileRow = f => `<a class="frow" href="${esc(f.url)}" target="_blank" rel="noopener">${fileGlyph(f)}<span class="fr-t"><b>${esc(f.name)}</b><small>${esc([kindOf(f).label, f.path, f.updated && relTime(f.updated), sources().length > 1 && f._src === 'privat' ? 'Privat' : ''].filter(Boolean).join(' · '))}</small></span></a>`;

// ---------- sök i Drive (alla konton) ----------
export async function searchDrive(q, max = 8) {
  const rs = await Promise.allSettled(driveSources().map(s => api('driveSearch', { q, max }, false, s.id).then(r => r.files.map(f => ({ ...f, updated: f.modified, _src: s.id })))));
  return rs.flatMap(r => r.status === 'fulfilled' ? r.value : []).sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
}

// ---------- namnförslag enligt filkanon ----------
const yymmdd = (d = new Date()) => d.toISOString().slice(2, 10).replace(/-/g, '');
export function prefixOf(tag) { return String(tag || '').replace(/^#/, '').replace(/^\d{2}(?=[A-ZÅÄÖ])/, ''); }
export function suggestName(file, prefix) {
  const m = /^(.*?)(\.[A-Za-z0-9]{1,6})?$/.exec(file.name); let base = m[1], ext = m[2] || '';
  const P = prefix ? prefix + '_' : '';
  if (P && base.toUpperCase().startsWith(P.toUpperCase())) return base + ext; // följer redan kanon
  base = base.normalize('NFC').replace(/[_\s]+/g, '-').replace(/-{2,}/g, '-').replace(/^-|-$/g, '');
  const hasDate = /(^|[-_])\d{6}([-_]|$)/.test(base);
  return `${P}${base}${hasDate ? '' : '_' + yymmdd(file.lastModified ? new Date(file.lastModified) : new Date())}${ext}`;
}

// ---------- ladda upp ----------
const b64 = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });
export async function uploadFiles(files, folder, opt = {}) {
  const out = [];
  for (const f of files) {
    if (f.size > 25e6) { toast(`${f.name} är för stor (max 25 MB)`); continue; }
    const name = prompt(`Spara i ${opt.folderName || 'projektmappen'} som:`, suggestName(f, opt.prefix));
    if (!name) continue;
    toast('Sparar ' + name + ' …');
    try { const r = await api('driveUpload', { folder, name: name.trim(), mime: f.type, data: await b64(f) }, true, opt.src || 'jobb'); out.push(r.file); RECENT = null; toast('Sparad i Drive: ' + name); }
    catch (e) { toast('Kunde inte spara ' + f.name + ' – ' + e.message); }
  }
  return out;
}

// ---------- bläddra ----------
/** Ritar en bläddringsbar mapp i box. root = mappens id/url, opt = { src, prefix, rootName } */
export async function browse(box, root, opt = {}) {
  const st = { stack: [] };
  const load = async id => {
    box.querySelector('.fb-list')?.classList.add('loading');
    let r;
    try { r = await api('driveList', { folder: id }, false, opt.src || 'jobb'); }
    catch (e) { box.innerHTML = `<p class="empty">Kunde inte öppna mappen – ${esc(e.message)}${/okänd|driveList/i.test(e.message) ? '. Uppdatera Code.gs till senaste versionen.' : ''}</p>`; return; }
    st.cur = r.folder;
    const crumbs = [...st.stack, r.folder];
    const grid = r.folders.map(f => `<button class="fcard" data-fo="${esc(f.id)}" data-fn="${esc(f.name)}"><i class="fc-ic">${icon('folder', 18)}</i><b>${esc(f.name)}</b><small>${esc(relTime(f.updated))}</small></button>`).join('');
    box.innerHTML = `<div class="fb">
      <div class="fb-bar"><nav class="fb-crumbs">${crumbs.map((c, i) => i < crumbs.length - 1 ? `<button data-up="${i}">${esc(i === 0 ? (opt.rootName || c.name) : c.name)}</button><span>›</span>` : `<b>${esc(i === 0 ? (opt.rootName || c.name) : c.name)}</b>`).join('')}</nav>
        <span class="sp"></span><a class="btn" href="${esc(r.folder.url)}" target="_blank" rel="noopener">Öppna i Drive</a><label class="btn solid">Ladda upp<input type="file" multiple hidden data-up-file></label></div>
      ${grid ? `<div class="fcards">${grid}</div>` : ''}
      <div class="fb-list">${r.files.map(fileRow).join('') || (grid ? '' : '<p class="empty">Tom mapp. Släpp filer här för att spara dem.</p>')}</div>
      <div class="fb-drop">Släpp för att spara i <b>${esc(r.folder.name)}</b></div></div>`;
    box.querySelectorAll('[data-fo]').forEach(b => b.onclick = () => { st.stack.push(st.cur); load(b.dataset.fo); });
    box.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const i = +b.dataset.up; const t = st.stack[i]; st.stack = st.stack.slice(0, i); load(t.id); });
    box.querySelector('[data-up-file]').onchange = async e => { const done = await uploadFiles([...e.target.files], st.cur.id, { ...opt, folderName: st.cur.name }); if (done.length) load(st.cur.id); };
  };
  const fb = () => box.querySelector('.fb');
  box.ondragover = e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); fb()?.classList.add('over'); } };
  box.ondragleave = e => { if (!box.contains(e.relatedTarget)) fb()?.classList.remove('over'); };
  box.ondrop = async e => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); fb()?.classList.remove('over'); const done = await uploadFiles([...e.dataTransfer.files], st.cur.id, { ...opt, folderName: st.cur.name }); if (done.length) load(st.cur.id); };
  box.innerHTML = '<p class="empty">Öppnar mappen …</p>';
  await load(root);
}
