/* ANTECKNINGAR – KC:s egen anteckningsapp, byggd som Apple Notes: mappar, lista och skrivyta bredvid varandra.
   KC-anteckningar ligger som Markdown på respektive kontos Drive (jobb på Bigster, privat på det privata kontot).
   Apple Notes finns kvar som ett arkiv man läser i och kan flytta in anteckningar från. */
import { S, api, on, parseRoute, emit, esc, relTime, notes as appleNotes, cleanName, modeCls, toast, MONTHS, loadNoteText, notesUrl, richText, noteByTitle, claudeUrl, projects, isArchived, visible, tagColor, go } from '../core.js';
import { pref, setPref, openTask } from '../ui.js';
import { icon } from '../icons.js';
import * as st from './store.js';
import { createEditor, printableHtml } from './editor.js';
import { titleOf } from './md.js';
import * as lk from './lock.js';
import * as tc from './tc.js';
import * as pdfn from './pdfnotes.js';
import * as mob from './mobil.js';
import { GRUPPER, gruppNamn, byggTrad, hitta, norm, visa, undermappar, filter } from './para.js';
import { KI } from '../mob/ikon.js';

// ---------- smarta mappar och taggar (som i Apple Notes) ----------
const smarts = () => S.data?.layouts?._KNSMART || [];
async function saveSmarts(list) { (S.data.layouts ||= {})._KNSMART = list; emit('render'); try { await api('setLayout', { tag: '_KNSMART', layout: list }, true); } catch { toast('Kunde inte spara den smarta mappen'); } }
function matchSmart(n, sf) {
  const i = st.noteInfo(n);
  if (sf.tags?.length) { const has = sf.tags.map(t => i.tags.has(t.toLowerCase())); if (sf.mode === 'all' ? !has.every(Boolean) : !has.some(Boolean)) return false; }
  if (+sf.edited && (Date.now() - new Date(n.modified || 0)) / 864e5 > +sf.edited) return false;
  if (sf.chk && !i.chk) return false; if (sf.att && !i.att) return false;
  if (sf.pinned && !n.pinned) return false; if (sf.lock && !i.lock) return false;
  return true;
}
/** Alla taggar: [nyckel, visningsnamn, antal], flest först. */
function allTags() {
  const m = new Map();
  st.kcNotes().filter(n => modeCls(n.mode) !== null).forEach(n => st.noteInfo(n).tags.forEach((l, k) => { const x = m.get(k) || [k, l, 0]; x[2]++; m.set(k, x); }));
  return [...m.values()].sort((a, b) => b[2] - a[2] || a[1].localeCompare(b[1], 'sv'));
}

const ACC = { jobb: 'Jobb', privat: 'Privat', apple: 'Apple Notes' };
let E = null, cur = null;           // aktiv skrivyta och vilken anteckning den visar

// ---------- mapparna enligt PARA (trädet räknas i para.js) ----------
const para = () => S.data?.layouts?._KNPARA || {};
async function savePara(f) { const lay = { ...para(), ...f }; (S.data.layouts ||= {})._KNPARA = lay; nyttTrad(); emit('render'); try { await api('setLayout', { tag: '_KNPARA', layout: lay }, true); } catch { toast('Kunde inte spara mappens utseende'); } }
let T = null;
const nyttTrad = () => { T = null; };
const taggar = n => n._src === 'apple' ? new Set((n.tags || []).map(t => t.replace(/^#/, '').toLowerCase())) : new Set(st.noteInfo(n).tags.keys());
/** Allt som ska synas: KC:s egna och Apple Notes. En anteckning som flyttats in i KC visas bara en gång. */
function allaNoter() {
  const kc = st.kcNotes().filter(n => modeCls(n.mode) !== null), imp = para().imp || {}, namn = new Set(kc.map(n => n.title));
  return [...kc, ...appleNotes().filter(n => !(imp[n.id] && namn.has(n.title))).map(n => ({ ...n, _src: 'apple', pinned: false, excerpt: String(n.excerpt || '').replace(/^.*\n/, '') }))];
}
function trad() {
  if (T) return T;
  const noter = allaNoter().map(n => Object.assign(n, { _tg: taggar(n) }));
  const t = byggTrad({
    projekt: projects().filter(p => p.cfg && visible(p)).map(p => ({ tag: p.tag, name: p.name, short: p.cfg.short, mode: p.mode, arkiv: isArchived(p.tag), omrade: /^(område|omrade|area)$/i.test(p.cfg.typ || '') })),
    mappar: st.noteSources().filter(s => modeCls(s.id === 'privat' ? 'privat' : 'jobb') !== null).flatMap(s => st.kcFolders(s.id).map(name => ({ src: s.id, name }))),
    noter: noter.map(n => ({ _src: n._src, folder: n.folder, tags: n._tg, n })), cfg: para(),
  });
  GRUPPER.forEach(([g]) => { t[g].noter = t[g].noter.map(x => x.n); t[g].lista.forEach(x => { x.noter = x.noter.map(y => y.n); }); });
  t.alla = noter; return T = t;
}
const post = f => hitta(trad(), f);
const isProj = x => !!x.tag;
/** Ligger i en platt grupp: visas som filter i listan i stället för som undermapp. */
const platt = x => !!x && filter(trad(), x.g).includes(x);
/** Ikonen säger vad det är: projekt = ruta i projektets färg, mapp = egen ikon i egen färg. */
const mappIkon = (x, s = 17) => isProj(x) ? `<i class="kn-sq" style="--c:${tagColor(x.tag)}"></i>` : KI[x.ic] ? `<svg class="kn-mi" ${x.col ? `style="--c:${esc(x.col)}"` : ''} width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${KI[x.ic]}</svg>` : `<span class="kn-mi" ${x.col ? `style="--c:${esc(x.col)}"` : ''}>${icon('folder', s)}</span>`;
const gruppIkon = (g, s = 17) => { const x = GRUPPER.find(y => y[0] === g); return `<span class="kn-mi" style="--c:${x[3]}">${icon(x[2], s)}</span>`; };

// ---------- urval ----------
/** Vald mapp: alla, para:<grupp>, proj:#TAGG, mapp:<nyckel>, tag:, smart:. Äldre val (jobb:Mapp, apple:Mapp) översätts. */
function folderPref() {
  const f = pref('kn_folder', 'alla');
  if (/^(alla$|tag:|smart:)/.test(f)) return f;
  if (f.startsWith('para:')) return GRUPPER.some(x => 'para:' + x[0] === f) ? f : 'alla';
  const x = post(f); if (x) return x.key;
  return /^(jobb|privat):$/.test(f) ? 'para:in' : 'alla';
}
function inFolder(f) {
  if (f.startsWith('tag:')) return trad().alla.filter(n => n._src !== 'apple' && n._tg.has(f.slice(4)));
  if (f.startsWith('smart:')) { const sf = smarts().find(x => x.id === f.slice(6)); return sf ? trad().alla.filter(n => n._src !== 'apple' && matchSmart(n, sf)) : []; }
  if (f.startsWith('para:')) return trad()[f.slice(5)].noter;
  return post(f)?.noter || trad().alla;
}
function folderLabel(f) {
  if (f.startsWith('tag:')) return '#' + (allTags().find(t => t[0] === f.slice(4))?.[1] || f.slice(4));
  if (f.startsWith('smart:')) return smarts().find(x => x.id === f.slice(6))?.name || 'Smart mapp';
  if (f.startsWith('para:')) return gruppNamn(f.slice(5));
  const x = post(f); return x ? (platt(x) ? gruppNamn(x.g) : x.namn) : 'Alla anteckningar';
}
/** Var en ny anteckning hamnar: { src, folder }. Mappen skapas på Drive först när något sparas i den. */
function malFor(f = folderPref()) {
  const srcs = st.noteSources(), finns = id => srcs.some(s => s.id === id), std = S.mode === 'privat' && finns('privat') ? 'privat' : finns('jobb') ? 'jobb' : srcs[0]?.id;
  if (f.startsWith('para:') && f !== 'para:in') return { src: std, folder: gruppNamn(f.slice(5)) };
  const x = /^(proj|mapp):/.test(f) && post(f); if (!x) return { src: std, folder: '' };
  const kc = x.delar.filter(([s]) => s !== 'apple' && finns(s)), d = kc.find(([s]) => s === std) || kc[0]; if (d) return { src: d[0], folder: d[1] };
  const privat = x.mode ? x.mode === 'privat' : x.noter.length > 0 && x.noter.every(n => n.mode === 'privat');
  return { src: privat && finns('privat') ? 'privat' : x.mode && finns(x.mode) ? x.mode : std, folder: x.namn };
}
/** Platser man kan flytta till på ett konto: [mappnamn, ikon, namn, grupp]. */
export function platser(src) {
  nyttTrad();
  return GRUPPER.flatMap(([g, l]) => [[g === 'in' ? '' : l, gruppIkon(g, 18), l, g, 1], ...undermappar(trad(), g).map(x => [x.delar.find(([s]) => s === src)?.[1] ?? x.namn, mappIkon(x, 18), x.namn, g, 0])]);
}

export function render(el, args) {
  const src = args[0], id = args[1] ? decodeURIComponent(args[1]) : '';
  const mobile = mob.isMobile(); nyttTrad();
  mob.init({ onLayout: () => { cur = null; emit('render'); } });
  if (!el.querySelector(':scope > .kn')) {
    el.innerHTML = `<div class="kn"><aside class="kn-side"></aside><section class="kn-list"></section><section class="kn-ed"></section></div>`;
    cur = null; E?.destroy(); E = null;
  }
  const root = el.querySelector('.kn');
  root.classList.toggle('folded', !!pref('kn_fold', false));
  if (mobile && !id && root.classList.contains('has-note')) mob.backToListPos();
  root.classList.toggle('has-note', !!id);
  root.classList.toggle('m-folders', mobile && !id && pref('kn_mview', 'list') === 'folders');
  side(root.querySelector('.kn-side'));
  list(root.querySelector('.kn-list'), src, id);
  editor(root.querySelector('.kn-ed'), src, id);
}

// ---------- mappar ----------
function side(box) {
  const f0 = folderPref(), x0 = post(f0), f = platt(x0) ? 'para:' + x0.g : f0, t = trad(), open = pref('kn_open', {}), y = box.scrollTop;
  const isOpen = g => open[g] ?? (g !== 'x' && g !== 'utan');
  const row = (key, label, n, ic, cls = '') => `<button class="kn-f ${cls} ${f === key ? 'on' : ''}" data-f="${esc(key)}">${ic}<span>${esc(label)}</span><small>${n || ''}</small></button>`;
  const post1 = x => row(x.key, x.namn, x.noter.length, mappIkon(x), 'kn-sub');
  const vrid = (g, l) => `<button class="kn-tw" data-tw="${g}" aria-expanded="${isOpen(g)}" aria-label="${isOpen(g) ? 'Fäll ihop' : 'Visa mapparna i'} ${esc(l)}">${icon('right', 13)}</button>`;
  let h = `<div class="kn-sh"><b>Mappar</b><span class="sp"></span><button class="kn-ib" data-fold title="Fäll in (⌘\\)" aria-label="Fäll in mapparna">${icon('rail', 15)}</button></div>`;
  h += `<div class="kn-fs"><div class="kn-card">${row('alla', 'Alla anteckningar', t.alla.length, `<span class="kn-mi">${icon('note', 17)}</span>`)}${row('para:in', 'Inkorg', t.in.noter.length, gruppIkon('in'))}</div>`;
  GRUPPER.slice(1).forEach(([g, l]) => {
    // Projekt som inte finns i Projekthubben (#-mappar i Apple Notes) ligger hopfällda under de riktiga projekten.
    const utan = g === 'p' ? t.p.lista.filter(x => !isProj(x) && !x.egen) : [], egna = undermappar(t, g).filter(x => !utan.includes(x)), har = egna.length + utan.length > 0;
    h += `<div class="kn-acc kn-pg"><div class="kn-card"><div class="kn-gr">${row('para:' + g, l, t[g].noter.length, gruppIkon(g), 'kn-gh')}${har ? vrid(g, l) : ''}</div>${isOpen(g) ? egna.map(post1).join('') + (utan.length ? `<button class="kn-f kn-sub kn-utan" data-tw="utan" aria-expanded="${isOpen('utan')}"><span>Inte i Projekthubben</span><small>${utan.length}</small>${icon('right', 13)}</button>${isOpen('utan') ? utan.map(post1).join('') : ''}` : '') : ''}</div></div>`;
  });
  const sm = smarts();
  h += `<div class="kn-acc"><div class="kn-ah kn-ahb"><span>Smarta mappar</span><button class="kn-ib" data-newsmart title="Ny smart mapp" aria-label="Ny smart mapp">${icon('plus', 13)}</button></div>${sm.length ? `<div class="kn-card">${sm.map(x => row('smart:' + x.id, x.name, inFolder('smart:' + x.id).length, `<span class="kn-mi">${icon('spark', 17)}</span>`)).join('')}</div>` : '<p class="kn-hint">Samla anteckningar efter taggar, datum, checklistor eller bilagor.</p>'}</div>`;
  const tg = allTags();
  if (tg.length) h += `<div class="kn-acc"><div class="kn-ah">Taggar</div><div class="kn-tags">${tg.map(([k, l, n]) => `<button class="kn-tagc ${f === 'tag:' + k ? 'on' : ''}" data-f="tag:${esc(k)}">#${esc(l)}<small>${n}</small></button>`).join('')}</div></div>`;
  const ls = st.listState();
  h += `</div>${ls.error && !/ej kopplad/.test(ls.error) ? `<p class="kn-err">${esc(/notesList|okänd|Unknown/i.test(ls.error) ? 'Backend behöver uppdateras för KC-anteckningar.' : ls.error)}</p>` : ''}`;
  box.innerHTML = h; box.scrollTop = y;
  box.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { setPref('kn_folder', b.dataset.f); setPref('kn_mview', 'list'); setPref('kn_q', ''); if (/^#\/anteckningar\/./.test(location.hash) && matchMedia('(max-width: 760px)').matches) location.hash = '#/anteckningar'; else emit('render'); });
  box.querySelectorAll('[data-tw]').forEach(b => b.onclick = () => { const g = b.dataset.tw; setPref('kn_open', { ...open, [g]: !isOpen(g) }); emit('render'); document.querySelector(`.kn-side [data-tw="${g}"]`)?.focus({ preventScroll: true }); });
  box.querySelector('[data-newsmart]').onclick = () => smartDlg();
  box.querySelector('[data-fold]').onclick = () => { setPref('kn_fold', true); emit('render'); };
}

const MFARG = ['', '#2457D6', '#0E7C9A', '#0B8457', '#5F7A12', '#B06A00', '#C4511D', '#B8357A', '#8A2FC4', '#5B4BC9', '#7A5230', '#77777E'];
/** Namn, plats, ikon och färg på en mapp som finns (nya undermappar är projekt och skapas i Projekthubben). En mapp som bara finns i Apple Notes byter plats och utseende här, aldrig i Notes. */
function mappDlg(x) {
  const kc = x.delar.filter(([s]) => s !== 'apple'), v = { g: x.g, ic: x.ic || '', col: x.col || '' };
  const d = document.createElement('dialog'); d.className = 'sheet kn-smartdlg kn-mappdlg';
  const n0 = x.namn, IK = ['', ...Object.keys(KI).filter(k => k !== 'etikett')];
  d.innerHTML = `<form method="dialog"><h3>Ändra mapp</h3>
    ${!kc.length ? `<p class="kn-mh"><b>${esc(n0)}</b> ligger i Apple Notes. Här ändrar du bara hur den visas i KC.</p>` : `<label class="kn-sf-l">Namn<input name="name" value="${esc(n0)}" maxlength="80" autocomplete="off" required></label>`}
    <div class="kn-sf-l" role="radiogroup" aria-label="Ligger i">Ligger i<div class="kn-mseg">${GRUPPER.slice(1).map(([g, l]) => `<button type="button" role="radio" data-g="${g}">${gruppIkon(g, 16)}${l}</button>`).join('')}</div></div>
    <div class="kn-sf-l">Ikon<div class="kn-mik">${IK.map((k, i) => `<button type="button" data-i="${k}" aria-label="Ikon ${i + 1}">${mappIkon({ ic: k }, 20)}</button>`).join('')}</div></div>
    <div class="kn-sf-l">Färg<div class="kn-mfg">${MFARG.map((c, i) => `<button type="button" data-c="${c}" aria-label="${c ? 'Färg ' + i : 'Utan färg'}" style="--c:${c || 'var(--ink-3)'}"></button>`).join('')}</div></div>
    <div class="kn-sf-b">${kc.length ? '<button type="button" class="btn danger" data-del>Ta bort</button>' : ''}<span class="sp"></span><button type="button" class="btn" data-x>Avbryt</button><button class="btn solid" data-ok>Spara</button></div></form>`;
  document.body.appendChild(d); d.addEventListener('close', () => d.remove());
  const q = s => d.querySelector(s), inp = q('[name=name]');
  const rita = () => { const on = (sel, k) => d.querySelectorAll(sel).forEach(b => { const p = b.dataset[k] === v[{ g: 'g', i: 'ic', c: 'col' }[k]]; b.classList.toggle('on', p); b.setAttribute(k === 'g' ? 'aria-checked' : 'aria-pressed', p); }); on('[data-g]', 'g'); on('[data-i]', 'i'); on('[data-c]', 'c'); q('.kn-mik').style.setProperty('--c', v.col || 'var(--ink)'); };
  rita(); d.showModal();
  d.addEventListener('click', e => { const b = e.target.closest('[data-g],[data-i],[data-c]'); if (!b) return; if ('g' in b.dataset) v.g = b.dataset.g; else if ('i' in b.dataset) v.ic = b.dataset.i; else v.col = b.dataset.c; rita(); });
  q('[data-x]').onclick = () => d.close();
  q('[data-del]')?.addEventListener('click', async () => {
    const n = x.noter.filter(y => y._src !== 'apple').length;
    if (!confirm(`Ta bort mappen ”${n0}”?${n ? ` ${n === 1 ? 'Anteckningen i den flyttas' : `De ${n} anteckningarna i den flyttas`} till Inkorgen.` : ''}`)) return;
    d.close(); try { for (const [s, m] of kc) await st.removeFolder(s, m); toast('Mappen är borttagen'); } catch (e) { toast('Kunde inte ta bort mappen. ' + (e.message || '')); }
  });
  q('form').onsubmit = async e => {
    e.preventDefault(); const name = (inp?.value ?? n0).replace(/[\/\\\n]/g, ' ').replace(/\s{2,}/g, ' ').trim(), k0 = x.key.slice(5), k = norm(visa(name));
    if (!k) return inp?.focus();
    if (k !== k0) {
      const krock = hitta(trad(), 'mapp:' + k) || trad().p.lista.concat(trad().x.lista).find(p => isProj(p) && (norm(p.namn) === k || norm(p.tag) === k));
      if (krock || GRUPPER.some(([, l]) => norm(l) === k) || k === 'bilagor') return toast(krock ? `${krock.namn} finns redan` : 'Välj ett annat namn');
    }
    d.close();
    try { if (kc.length && name !== n0) { for (const [s, m] of kc) await st.renameFolder(s, m, name); if (pref('kn_folder', '') === x.key) setPref('kn_folder', 'mapp:' + k); } }
    catch (err) { return toast('Kunde inte byta namn. ' + (err.message || '')); }
    const all = { ...(para().f || {}) }; if (k !== k0 && !(x.delar.some(([s]) => s === 'apple'))) delete all[k0]; all[k] = { g: v.g, ic: v.ic, col: v.col }; savePara({ f: all });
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
  let ns = inFolder(f);
  if (q) {
    const s = q.toLowerCase();
    if (q !== serverQ && q.length > 2) { serverQ = q; serverHits = null; st.searchText(q).then(ids => { if (pref('kn_q', '') === q) { serverHits = ids; emit('render'); } }); }
    ns = ns.filter(n => (n.title + ' ' + (n.excerpt || '') + ' ' + (n.folder || '') + ' #' + [...n._tg].join(' #')).toLowerCase().includes(s) || serverHits?.has(n.id));
  }
  ns = [...ns].sort((a, b) => String(b.modified || '').localeCompare(String(a.modified || '')));
  const pinned = ns.filter(n => n.pinned), vis = box._lim?.key === f + q ? box._lim.n : 150, alla = ns.filter(n => !n.pinned), rest = alla.slice(0, vis);
  const M = mob.isMobile();
  // Var den ligger (i vyer som blandar mappar), och om den bor i Apple Notes och därför bara går att läsa.
  const bo = new Map(); if (/^(alla|para:|tag:|smart:)/.test(f)) GRUPPER.forEach(([g]) => trad()[g].lista.forEach(x => x.noter.forEach(n => { if (!bo.has(n) || isProj(x)) bo.set(n, x); })));
  const grp0 = new Map(); if (bo.size || /^(alla|tag:|smart:)/.test(f)) GRUPPER.slice(1).forEach(([g, l]) => trad()[g].los.forEach(x => grp0.set(x.n, [g, l])));
  const hem = n => { const x = bo.get(n), g = !x && !f.startsWith('para:') && grp0.get(n), d = [x ? `${mappIkon(x, 12)}${esc(x.namn)}` : g ? gruppIkon(g[0], 12) + g[1] : '', n._src === 'apple' ? 'Apple Notes' : n._src === 'privat' && S.mode !== 'privat' ? 'Privat' : ''].filter(Boolean); return d.length ? `<span class="kn-fo">${d.join('<em>·</em>')}</span>` : ''; };
  const item = n => {
    const key = n._src + '/' + n.id;
    const sel = n._src === src && n.id === id;
    const ex = (n.excerpt || '').replace(/\[ritning\]/g, '✎ Ritning').replace(/\[bild\]/g, '▣ Bild');
    const a = `<a class="kn-it ${sel ? 'on' : ''} ${modeCls(n.mode) || ''}" href="#/anteckningar/${n._src}/${encodeURIComponent(n.id)}" data-key="${esc(key)}">
      <b>${n._src !== 'apple' && st.noteInfo(n).lock ? `<i class="kn-lk">${LOCK_IC}</i>` : ''}${esc(n.title || 'Ny anteckning')}</b>
      <span class="kn-meta"><time>${esc(when(n.modified))}</time><span class="kn-ex">${esc(ex || 'Ingen ytterligare text')}</span></span>
      ${hem(n)}
      ${n.unsaved ? '<i class="kn-dot" title="Inte sparad i Drive än"></i>' : ''}${n.pinned ? `<i class="kn-pin" title="Fäst">${icon(M ? 'pin' : 'flag', M ? 13 : 11)}</i>` : ''}</a>`;
    if (!M || n._src === 'apple') return a;
    return `<div class="kn-sw" data-sw="${esc(key)}"><span class="kn-swl">${icon('pin', 20)}${n.pinned ? 'Lossa' : 'Fäst'}</span>${a}<span class="kn-swr"><button type="button" data-swmove>${icon('folder', 20)}Flytta</button><button type="button" data-swdel>${icon('trash', 20)}Radera</button></span></div>`;
  };
  let body = '';
  if (pinned.length) body += `<div class="kn-g"><h4>${icon(M ? 'pin' : 'flag', 12)} Fästa</h4><div class="kn-card">${pinned.map(item).join('')}</div></div>`;
  let g = null, grp = '';
  rest.forEach(n => { const x = groupOf(n.modified); if (x !== g) { if (g !== null) grp += '</div></div>'; grp += `<div class="kn-g"><h4>${esc(x)}</h4><div class="kn-card">`; g = x; } grp += item(n); });
  if (g !== null) grp += '</div></div>';
  body += grp;
  if (alla.length > vis) body += `<button class="btn kn-fler" data-fler>Visa ${Math.min(150, alla.length - vis)} till</button>`;
  const loading = st.listState().loading;
  if (!ns.length) body = `<div class="kn-empty">${loading ? 'Hämtar anteckningar …' : q ? `Inget matchar ”${esc(q)}”.` : `<p>Inga anteckningar här än.</p><button class="btn solid" data-new>${icon('note', 14)} Ny anteckning</button>`}</div>`;
  const focused = document.activeElement?.matches?.('[data-knq]');
  const pos = focused ? document.activeElement.selectionStart : 0;
  const count = `${ns.length} ${ns.length === 1 ? 'anteckning' : 'anteckningar'}`;
  const pdfB = `<button class="kn-ib kn-pdfnew" data-newpdf title="Anteckna i en PDF (manus, schema …)" aria-label="Anteckna i en PDF"><span>PDF</span></button>`;
  const px = post(f);
  const smartB = f.startsWith('smart:') ? `<button class="kn-ib" data-editsmart title="Redigera den smarta mappen" aria-label="Redigera">${icon('edit', 15)}</button>`
    : px && isProj(px) ? `<button class="kn-ib" data-tillproj title="Öppna projektet" aria-label="Öppna projektet">${icon('out', 15)}</button>` : px ? `<button class="kn-ib" data-editmapp title="Ändra mappen" aria-label="Ändra mappen">${icon('edit', 15)}</button>` : '';
  // iPhone: navigeringsrad med Mappar till vänster, stor rubrik under som krymper in i raden. Ny anteckning = + i flikraden.
  const top = M ? `<div class="kn-nav"><button class="kn-navb" data-mfolders>${icon('left', 22)}Mappar</button><b class="kn-navt">${esc(folderLabel(f))}</b><span class="kn-nava">${smartB}${pdfB}</span></div>
    <div class="kn-big"><h1>${esc(folderLabel(f))}</h1><small>${count}</small></div>` : `<div class="kn-lh">
      <button class="kn-ib kn-showside" data-unfold title="Visa mappar" aria-label="Visa mappar">${icon('rail', 15)}</button>
      <button class="kn-ib kn-mback" data-mfolders aria-label="Mappar">${icon('left', 16)}</button>
      <div class="kn-lt"><b>${esc(folderLabel(f))}</b><small>${count}</small></div>
      ${smartB}
      ${pdfB}<button class="kn-ib kn-compose" data-new title="Ny anteckning (N)" aria-label="Ny anteckning">${icon('note', 17)}</button>
    </div>`;
  // Areas, Resources och Archive är platta. Mappar som ändå finns där (Apple Notes) går att filtrera på.
  const fg = f.startsWith('para:') ? f.slice(5) : platt(px) ? px.g : '', fl = fg ? filter(trad(), fg) : [];
  const filt = fl.length ? `<div class="kn-filt" role="group" aria-label="Filtrera"><button class="kn-tagc ${px ? '' : 'on'}" data-filt="para:${fg}">Alla</button>${fl.map(x => `<button class="kn-tagc ${x === px ? 'on' : ''}" data-filt="${esc(x.key)}">${mappIkon(x, 14)}${esc(x.namn)}<small>${x.noter.length || ''}</small></button>`).join('')}</div>` : '';
  box.innerHTML = `${top}
    <label class="kn-q">${icon('search', 14)}<input data-knq type="text" inputmode="search" enterkeyhint="search" autocomplete="off" value="${esc(q)}" placeholder="Sök" aria-label="Sök i anteckningar">${q ? `<button data-qx aria-label="Rensa">${icon('x', 12)}</button>` : ''}</label>
    ${filt}<div class="kn-items">${body}</div>`;
  box.querySelectorAll('[data-filt]').forEach(b => b.onclick = () => { setPref('kn_folder', b.dataset.filt); emit('render'); });
  const qi = box.querySelector('[data-knq]');
  if (focused) { qi.focus(); qi.setSelectionRange(pos, pos); }
  qi.oninput = () => { clearTimeout(qi._t); qi._t = setTimeout(() => { setPref('kn_q', qi.value); emit('render'); }, 160); };
  qi.onkeydown = e => { if (e.key === 'Escape') { setPref('kn_q', ''); emit('render'); } if (e.key === 'Enter') { if (mob.isMobile()) qi.blur(); else box.querySelector('.kn-it')?.click(); } };
  box.querySelector('[data-qx]')?.addEventListener('click', () => { setPref('kn_q', ''); emit('render'); });
  box.querySelectorAll('[data-new]').forEach(b => b.onclick = () => newNote());
  box.querySelector('[data-newpdf]')?.addEventListener('click', () => pdfPicker());
  box.querySelector('[data-editsmart]')?.addEventListener('click', () => smartDlg(smarts().find(x => x.id === f.slice(6))));
  box.querySelector('[data-editmapp]')?.addEventListener('click', () => mappDlg(post(f)));
  box.querySelector('[data-tillproj]')?.addEventListener('click', () => go('projekt/' + encodeURIComponent(px.tag)));
  box.querySelector('[data-fler]')?.addEventListener('click', () => { box._lim = { key: f + q, n: vis + 150 }; emit('render'); });
  const uf = box.querySelector('[data-unfold]'); if (uf) uf.onclick = () => { setPref('kn_fold', false); emit('render'); };
  box.querySelector('[data-mfolders]').onclick = () => { setPref('kn_mview', 'folders'); emit('render'); };
  if (!M) { box.querySelector('.kn-it.on')?.scrollIntoView?.({ block: 'nearest' }); return; }
  box.querySelectorAll('.kn-it').forEach(a => a.addEventListener('click', mob.keepListPos));
  box.querySelectorAll('.kn-sw').forEach(r => {
    const n = ns.find(x => x._src + '/' + x.id === r.dataset.sw); if (!n) return;
    // Texten måste finnas här innan något sparas, annars skulle anteckningen sparas tom.
    const withText = fn => async () => { if (await st.ensureText(n._src, n.id)) fn(); else toast('Kunde inte hämta anteckningen. Försök igen när du har nät.'); };
    mob.swipeRow(r, { pin: withText(() => st.setPinned(n, !n.pinned)) });
    r.querySelector('[data-swmove]').onclick = withText(() => moveDlg(n));
    r.querySelector('[data-swdel]').onclick = () => { if (confirm(`Radera ”${n.title}”? Den hamnar i papperskorgen i Drive.`)) st.remove(n._src, st.renamed[n.id] || n.id); };
  });
}

/** Ett projekts anteckningar, för projektsidan: [adress, anteckning]. */
export const projektNoter = tag => { nyttTrad(); return (post('proj:' + tag)?.noter || []).map(n => [`#/anteckningar/${n._src}/${encodeURIComponent(n.id)}`, n]); };
export function newNote() {
  if (!st.noteSources().length) return toast('Koppla ett konto först (Inställningar)');
  nyttTrad(); const f = folderPref(), { src, folder } = malFor(f);
  const id = st.newNote(src, folder);
  if (f.startsWith('tag:')) st.edit(src, id, { title: 'Ny anteckning', content: `# \n\n#${allTags().find(t => t[0] === f.slice(4))?.[1] || f.slice(4)}\n` });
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
  if (txt && lk.isLocked(txt.content)) return lockScreen(box, src, id, txt.content);
  mount(box, src, id, txt?.content || '', false);
  const fresh = st.isDirty(id) && !txt?.content && String(id).startsWith('ny-');
  if (fresh) setTimeout(() => E?.focusStart(), 30);
}

/** Skrivytan för en anteckning. Låsta anteckningar krypteras innan de sparas. */
function mount(box, src, id, md, locked) {
  if (!box.querySelector('.kn-host')) box.innerHTML = `<div class="kn-tb"></div><div class="kn-scroll"><div class="kn-date"></div><div class="kn-host"></div><div class="kn-back"></div></div>`;
  const host = box.querySelector('.kn-host'); host.innerHTML = '';
  box._locked = locked;
  let chain = Promise.resolve();
  // Klippnotes: tidskoderna snyggas till direkt när anteckningen öppnas.
  const tcPref = () => { const m = pref('kn_tc', {}); return m[st.renamed[id] || id] ?? m[id]; };
  box._tc = tc.isTcNote(titleOf(md), tcPref());
  let tidy = false;
  if (box._tc && md) { const nm = tc.normalizeMd(md); if (nm !== md) { md = nm; tidy = true; } }
  E = createEditor(host, {
    md,
    openPdf: fig => openPdf(box, src, id, fig),
    tc: () => (box._tc = tc.isTcNote(E?.el?.firstElementChild?.textContent || titleOf(md), tcPref())),
    onChange: m => {
      if (box._locked) {
        chain = chain.then(() => lk.lock(m)).then(c => st.edit(src, id, { title: titleOf(m), content: c, excerpt: 'Låst anteckning' })).catch(() => toast('Kunde inte kryptera. Lås upp anteckningen igen.'));
        paintListItem(src, st.renamed[id] || id, titleOf(m), '```kclock\n');
      } else { st.edit(src, id, { title: titleOf(m), content: m, excerpt: st.excerptOf(m) }); paintListItem(src, st.renamed[id] || id, titleOf(m), m); }
    },
    onSelection: s => paintState(box, s),
    tocOpen: () => pref('kn_toc', true), setTocOpen: v => setPref('kn_toc', v),
    onLink: title => openByTitle(title),
    titles: () => [...new Set([...st.kcNotes().map(x => x.title), ...appleNotes().map(x => x.title)])],
    image: imgId => st.imageUrl(src, imgId),
    upload: file => st.uploadImage(src, file),
    uploadFile: file => st.uploadFile(src, file),
    toast,
    pencil: () => pref('kn_pencil', 'draw'),
    annot: () => pref('kn_ann', { tool: 'marker', k: 'y' }),
  });
  toolbar(box, src, id);
  meta(box, src, id);
  if (tidy) setTimeout(() => E?.flush?.(true), 50);
  if (OPEN_PDF && OPEN_PDF === (st.renamed[id] || id)) { OPEN_PDF = null; setTimeout(() => { const f = E?.el?.querySelector('figure.kc-pdf'); if (f) openPdf(box, src, id, f); }, 60); }
}

/* ---------- PDF-noter (som Scriptation) ---------- */
let OPEN_PDF = null;
let PV = null;
function openPdf(box, src, id, fig) {
  let data = {}; try { data = JSON.parse(fig.dataset.json || '{}'); } catch {}
  if (!data.file) return toast('PDF:en saknas');
  PV?.close();
  const here = () => cur === src + '/' + (st.renamed[id] || id) || cur === src + '/' + id;
  const locked = box._locked; let md = E.getMd(), late = false;
  const save = async d => {
    if (here() && E) { md = pdfn.writeMd(E.getMd(), d); remount(box, src, id, md); return; }
    // Anteckningen är inte längre framme: spara i den ändå, aldrig i den som råkar vara öppen.
    md = pdfn.writeMd(md, d); st.edit(src, id, { title: titleOf(md), content: locked ? await lk.lock(md) : md, excerpt: locked ? 'Låst anteckning' : st.excerptOf(md) }); late = true;
  };
  PV = pdfn.open({ data, title: data.name, toast, onSave: save, onClose: () => { PV = null; if (late) emit('render'); },
    load: () => st.fileBytes(src, data.file),
    pickFile: () => choosePdf(src, 'Ny version av manuset', 'Välj den nya PDF:en. Markeringarna letas upp i den nya texten, och noter och ritningar följer sin scen.'),
    fileBytes: fid => st.fileBytes(src, fid),
    saveFile: async (blob, name) => { await st.uploadFile(src, new File([blob], name, { type: 'application/pdf' })); } });
}
// Går man någon annanstans (tillbaka, en länk) stängs läsaren och noterna sparas.
addEventListener('hashchange', () => { if (PV && !(cur && location.hash === `#/anteckningar/${cur.split('/')[0]}/${encodeURIComponent(cur.split('/').slice(1).join('/'))}`)) PV.close(); });
const guessTag = name => { const pre = String(name).toUpperCase().split(/[_\s.-]/)[0]; const p = projects().find(x => x.tag.replace('#', '') === pre || String(x.cfg?.short || '').toUpperCase() === pre); return p ? p.tag : ''; };
function pdfPicker() {
  if (!st.noteSources().length) return toast('Koppla ett konto först (Inställningar)');
  nyttTrad(); const { src, folder: fo } = malFor();
  choosePdf(src).then(f => f && create(f));
  function create(file) {
    // Samma PDF en gång till: öppna noterna som redan finns i stället för att börja om.
    const old = st.kcNotes().find(n => n._src === src && pdfn.readMd(st.cachedText(n.id))?.file === file.id);
    if (old) { OPEN_PDF = old.id; const h = `#/anteckningar/${src}/${encodeURIComponent(old.id)}`; if (location.hash === h) { cur = null; emit('render'); } else location.hash = h; return; }
    const nid = st.newNote(src, fo);
    const md = pdfn.newNoteMd(file, guessTag(file.name));
    st.edit(src, nid, { title: titleOf(md), content: md, excerpt: st.excerptOf(md) });
    OPEN_PDF = nid;
    location.hash = `#/anteckningar/${src}/${encodeURIComponent(nid)}`;
  }
}
/** Väljaren: senaste PDF:er på Drive, sök, eller från datorn (laddas upp). Ger { id, name } eller null. */
function choosePdf(src, title = 'Anteckna i en PDF', hint = 'Välj ett manus, ett schema eller en annan PDF. Noterna sparas som en anteckning och kopplas till projektet.') {
  return new Promise(resolve => {
  let picked = null;
  const d = document.createElement('dialog'); d.className = 'kn-pdfdlg';
  d.innerHTML = `<form method="dialog"><h3>${esc(title)}</h3><p class="kn-mh">${esc(hint)}</p>
    <label class="kn-q">${icon('search', 14)}<input data-pq placeholder="Sök PDF på Drive" aria-label="Sök PDF på Drive"></label>
    <div class="kn-pl" data-pl><p class="kn-pw">Hämtar senaste PDF:er …</p></div>
    <div class="kn-ma"><label class="btn">${icon('doc', 14)} ${mob.isMobile() ? 'Från Filer' : 'Från datorn'} …<input type="file" accept="application/pdf,.pdf" hidden data-pf></label><span class="sp"></span><button value="x" class="btn">Avbryt</button></div></form>`;
  // Över PDF-visaren (den ligger i ett eget lager).
  document.body.appendChild(d); d.showModal();
  d.addEventListener('close', () => { d.remove(); resolve(picked); });
  const pick = f => { picked = f; d.close(); };
  const list = d.querySelector('[data-pl]');
  const paint = fs => { const pdfs = fs.filter(f => /pdf/i.test(f.mime || '') || /\.pdf$/i.test(f.name)); list.innerHTML = pdfs.length ? pdfs.map((f, i) => `<button type="button" data-i="${i}"><span class="kc-pdfi">PDF</span><span><b>${esc(f.name)}</b><small>${f.updated || f.modified ? esc(relTime(f.updated || f.modified)) : ''}</small></span></button>`).join('') : '<p class="kn-pw">Inga PDF:er hittades.</p>'; list.querySelectorAll('[data-i]').forEach(b => b.onclick = () => pick(pdfs[+b.dataset.i])); };
  api('driveRecent', { max: 40 }, false, src).then(r => paint(r.files || [])).catch(() => { list.innerHTML = '<p class="kn-pw">Kunde inte hämta från Drive. Sök eller välj från datorn.</p>'; });
  const q = d.querySelector('[data-pq]');
  q.oninput = () => { clearTimeout(q._t); q._t = setTimeout(() => { const v = q.value.trim(); if (v.length < 2) return; list.innerHTML = '<p class="kn-pw">Söker …</p>'; api('driveSearch', { q: v + ' pdf', max: 25 }, false, src).then(r => r.files?.length ? r.files : api('driveSearch', { q: v, max: 25 }, false, src).then(x => x.files || [])).then(paint).catch(() => paint([])); }, 300); };
  d.querySelector('[data-pf]').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; toast('Laddar upp ' + f.name + ' …');
    try { const fid = await st.uploadFile(src, f); pick({ id: fid, name: f.name }); } catch (err) { d.close(); toast('Kunde inte ladda upp – ' + (err.message || err)); }
  };
  });
}
function remount(box, src, id, md) {
  const locked = box._locked;
  if (E) { E.destroy(); E = null; }
  mount(box, src, id, md, locked);
  E?.flush?.(true);
}
function download(name, text, type = 'text/plain') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
  a.download = name.replace(/[\\/:*?"<>|#]+/g, ' ').replace(/\s+/g, ' ').trim(); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/* Ljudinspelning som i Apple Notes: tryck för att starta, tryck igen för att stoppa. Sparas som ljudfil i _bilagor. */
let REC = null;
async function toggleRec(btn) {
  if (REC) { REC.mr.stop(); return; }
  if (!E) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(m => window.MediaRecorder?.isTypeSupported?.(m)) || '';
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : {}), chunks = [], t0 = Date.now();
    const fmt = ms => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
    mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    mr.onstop = () => {
      stream.getTracks().forEach(t => t.stop()); clearInterval(REC?.tick); REC = null;
      document.querySelectorAll('[data-rec]').forEach(b => { b.classList.remove('rec'); b.removeAttribute('data-t'); });
      const label = `🎙 Inspelning ${new Date().toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' })} · ${fmt(Date.now() - t0)}`;
      E?.audio(new Blob(chunks, { type: mr.mimeType || 'audio/webm' }), label);
    };
    mr.start(1000);
    REC = { mr, tick: setInterval(() => document.querySelectorAll('[data-rec]').forEach(b => b.dataset.t = fmt(Date.now() - t0)), 500) };
    document.querySelectorAll('[data-rec]').forEach(b => b.classList.add('rec'));
    toast('Spelar in … tryck på mikrofonen igen för att stoppa');
  } catch (e) { toast('Mikrofonen gick inte att starta – ' + (e.message || e)); }
}
const LOCK_IC = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
/** Låst anteckning: be om lösenordet (eller öppna direkt om det redan är upplåst den här stunden). */
async function lockScreen(box, src, id, content) {
  if (lk.unlocked()) { try { return mount(box, src, id, await lk.unlock(content), true); } catch { /* annat lösenord: fråga */ } }
  box.innerHTML = `<div class="kn-tb"></div><div class="kn-lock">${LOCK_IC.replace(/12/g, '34')}<h3>Den här anteckningen är låst</h3>
    <form><input type="password" autocomplete="current-password" placeholder="Lösenord för låsta anteckningar" aria-label="Lösenord"><button class="btn solid">Visa anteckning</button></form>
    ${lk.hint() ? `<p class="kn-lockhint">Ledtråd: ${esc(lk.hint())}</p>` : ''}</div>`;
  toolbar(box, src, id, true);
  const f = box.querySelector('.kn-lock form'), inp = f.querySelector('input');
  setTimeout(() => inp.focus(), 30);
  f.onsubmit = async e => {
    e.preventDefault();
    try { const plain = await lk.unlock(content, inp.value); box.innerHTML = ''; mount(box, src, id, plain, true); }
    catch { inp.value = ''; f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); toast('Fel lösenord'); }
  };
}
document.addEventListener('kn-locked', () => { if (document.querySelector('.kn-ed')?._locked) { E?.destroy(); E = null; cur = null; emit('render'); } });

/** Lösenordsruta: 'new' väljer lösenord (två gånger + ledtråd), 'enter' frågar efter det. */
function pwDlg(mode) {
  return new Promise(res => {
    const d = document.createElement('dialog'); d.className = 'sheet kn-pwdlg';
    d.innerHTML = `<form method="dialog"><h3>${mode === 'new' ? 'Välj lösenord för låsta anteckningar' : 'Lösenord för låsta anteckningar'}</h3>
      ${mode === 'new' ? '<p>Samma lösenord gäller alla låsta anteckningar. Använd samma som på dina andra enheter. Glömmer du det går texten inte att få tillbaka.</p>' : ''}
      <input type="password" name="a" autocomplete="${mode === 'new' ? 'new-password' : 'current-password'}" placeholder="Lösenord" required>
      ${mode === 'new' ? '<input type="password" name="b" autocomplete="new-password" placeholder="Samma lösenord igen" required><input name="h" placeholder="Ledtråd (valfri)">' : ''}
      <div class="kn-sf-b"><span class="sp"></span><button type="button" class="btn" data-x>Avbryt</button><button class="btn solid" value="ok">${mode === 'new' ? 'Lås' : 'OK'}</button></div></form>`;
    document.body.appendChild(d); d.showModal();
    const fm = d.querySelector('form');
    d.querySelector('[data-x]').onclick = () => d.close();
    fm.onsubmit = e => { if (mode === 'new' && fm.a.value !== fm.b.value) { e.preventDefault(); toast('Lösenorden är inte lika'); return; } };
    d.addEventListener('close', () => { const ok = d.returnValue === 'ok'; res(ok ? { pw: fm.a.value, hint: fm.h?.value || '' } : null); d.remove(); });
  });
}
async function toggleLock(box, src, id) {
  if (!E) return;
  const md = E.getMd();
  if (box._locked) { box._locked = false; st.edit(src, id, { title: titleOf(md), content: md, excerpt: st.excerptOf(md) }); toast('Låset är borttaget'); return toolbar(box, src, id); }
  if (!lk.unlocked()) {
    if (lk.hasPassword()) { const r = await pwDlg('enter'); if (!r) return; if (!(await lk.checkPassword(r.pw))) return toast('Fel lösenord'); }
    else { const r = await pwDlg('new'); if (!r) return; await lk.setPassword(r.pw, r.hint); }
  }
  box._locked = true;
  st.edit(src, id, { title: titleOf(md), content: await lk.lock(md), excerpt: 'Låst anteckning' });
  toast('Anteckningen är låst. Den låses igen när du lämnar KC eller väljer Lås alla nu.');
  toolbar(box, src, id); emit('render');
}

/** Smart mapp: filter på taggar, ändringsdatum, checklistor, bilagor, fästa och låsta. */
function smartDlg(sf) {
  const exists = !!sf;
  sf = sf ? structuredClone(sf) : { id: 's' + Date.now().toString(36), name: '', tags: [], mode: 'any', edited: 0 };
  const tags = allTags();
  const d = document.createElement('dialog'); d.className = 'sheet kn-smartdlg';
  d.innerHTML = `<form method="dialog"><h3>${exists ? 'Redigera smart mapp' : 'Ny smart mapp'}</h3>
    <label class="kn-sf-l">Namn<input name="name" value="${esc(sf.name)}" placeholder="t.ex. Casting" required></label>
    <div class="kn-sf-h">Taggar <select name="mode"><option value="any">någon av</option><option value="all">alla</option></select></div>
    <div class="kn-sf-tags">${tags.map(([k, l]) => `<label class="kn-tagc"><input type="checkbox" name="tag" value="${esc(l)}" ${(sf.tags || []).some(t => t.toLowerCase() === k) ? 'checked' : ''}>#${esc(l)}</label>`).join('') || '<small>Inga taggar än. Skriv #tagg i en anteckning.</small>'}</div>
    <label class="kn-sf-l">Ändrad<select name="edited"><option value="0">när som helst</option><option value="1">idag</option><option value="7">senaste 7 dagarna</option><option value="30">senaste 30 dagarna</option><option value="90">senaste 3 månaderna</option></select></label>
    <div class="kn-sf-c"><label><input type="checkbox" name="chk" ${sf.chk ? 'checked' : ''}> Har checklista</label><label><input type="checkbox" name="att" ${sf.att ? 'checked' : ''}> Har bilagor eller bilder</label><label><input type="checkbox" name="pinned" ${sf.pinned ? 'checked' : ''}> Fästa</label><label><input type="checkbox" name="lock" ${sf.lock ? 'checked' : ''}> Låsta</label></div>
    <div class="kn-sf-b">${exists ? '<button type="button" class="btn danger" data-del>Radera</button>' : ''}<span class="sp"></span><button type="button" class="btn" data-x>Avbryt</button><button class="btn solid" value="ok">Spara</button></div></form>`;
  document.body.appendChild(d);
  const fm = d.querySelector('form'); fm.mode.value = sf.mode || 'any'; fm.edited.value = String(sf.edited || 0);
  d.showModal();
  d.querySelector('[data-x]').onclick = () => d.close();
  d.querySelector('[data-del]')?.addEventListener('click', () => { if (!confirm(`Radera den smarta mappen ”${sf.name}”? Anteckningarna finns kvar.`)) return; saveSmarts(smarts().filter(x => x.id !== sf.id)); if (folderPref() === 'smart:' + sf.id) setPref('kn_folder', 'alla'); d.close(); });
  d.addEventListener('close', () => {
    if (d.returnValue === 'ok') {
      const o = { id: sf.id, name: fm.name.value.trim() || 'Smart mapp', mode: fm.mode.value, edited: +fm.edited.value, tags: [...fm.querySelectorAll('[name=tag]:checked')].map(x => x.value), chk: fm.chk.checked, att: fm.att.checked, pinned: fm.pinned.checked, lock: fm.lock.checked };
      saveSmarts(exists ? smarts().map(x => x.id === o.id ? o : x) : [...smarts(), o]);
      setPref('kn_folder', 'smart:' + o.id); emit('render');
    }
    d.remove();
  });
}

function meta(box, src, id) {
  const n = st.kcNotes().find(x => x.id === id && x._src === src);
  const d = box.querySelector('.kn-date');
  if (d) d.textContent = n?.modified ? new Date(n.modified).toLocaleString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + (n.unsaved ? ' · sparas …' : '') : '';
  const nt = box.querySelector('.kn-tb .kn-navt'); if (nt) nt.textContent = n?.title || 'Ny anteckning';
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
  const fmtPop = `<details class="kn-pop" data-aa><summary class="kn-ib" title="Format" aria-label="Format">${svg(IC.aa)}</summary>
        <div class="kn-aam"><div class="kn-shh"><b>Format</b><button type="button" data-shx aria-label="Stäng">${icon('x', 16)}</button></div>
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
        </div></details>`;
  const tblPop = `<details class="kn-pop" data-tbl><summary class="kn-ib" title="Tabell" aria-label="Tabell">${svg(IC.table)}</summary>
        <div class="kn-aam kn-tblm"><div class="kn-shh"><b>Tabell</b><button type="button" data-shx aria-label="Stäng">${icon('x', 16)}</button></div>
          <button type="button" data-tnew>Ny tabell</button><hr>
          <button type="button" data-t="row">Lägg till rad</button><button type="button" data-t="col">Lägg till kolumn</button>
          <button type="button" data-t="delrow">Ta bort rad</button><button type="button" data-t="delcol">Ta bort kolumn</button><button type="button" data-t="deltable" class="danger">Ta bort tabellen</button>
        </div></details>`;
  const desk = () => `<a class="kn-ib kn-mback" href="#/anteckningar" aria-label="Tillbaka">${icon('left', 18)}<span>${esc(folderLabel(folderPref()))}</span></a>
    <span class="sp"></span>
    <div class="kn-tools" ${waiting ? 'hidden' : ''}>
      ${fmtPop}
      <button class="kn-ib" data-blk="chk" title="Checklista (⌘⇧L)" aria-label="Checklista">${svg(IC.chk)}</button>
      ${tblPop}
      <label class="kn-ib" title="Bild" aria-label="Lägg till bild">${svg(IC.img)}<input type="file" accept="image/*" multiple hidden data-img></label>
      <label class="kn-ib" title="Bifoga fil (eller dra in den)" aria-label="Bifoga fil">${svg('<path d="M20 11.5l-7.8 7.8a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.7-7.7"/>')}<input type="file" multiple hidden data-att></label>
      <button class="kn-ib kn-rec ${REC ? 'rec' : ''}" data-rec title="Spela in ljud" aria-label="Spela in ljud">${svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>')}</button>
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
        <hr><button type="button" data-tcon>${svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M10 2h4"/>').replace(/"19"/g, '"14"')} <span>${box._tc ? 'Tidskoder: på' : 'Tidskoder: av'}</span></button>
        ${box._tc ? `<button type="button" data-tcsort>${icon('down', 14)} Sortera efter tidskod</button>
        <button type="button" data-tcavid>${icon('doc', 14)} Markörer till Avid …</button>
        <button type="button" data-tccsv>${icon('doc', 14)} Tidskoder som CSV</button>
        <label class="kn-tcstart">Tidslinjen börjar på <input data-tcstart value="${esc(pref('tc_start', '00:00:00:00'))}" inputmode="numeric" spellcheck="false"></label>` : ''}
        <hr><button type="button" data-lock>${LOCK_IC.replace(/12/g, '14')} <span>${box._locked ? 'Ta bort lås' : 'Lås anteckning'}</span></button>
        ${lk.unlocked() ? `<button type="button" data-lockall>${LOCK_IC.replace(/12/g, '14')} Lås alla nu</button>` : ''}
        <button type="button" data-move>${icon('folder', 14)} Flytta till mapp …</button>
        <button type="button" data-pdf>${icon('doc', 14)} Spara som PDF</button>
        <button type="button" data-copy>${icon('template', 14)} Kopiera som Markdown</button>
        <button type="button" data-task>${icon('check', 14)} Skapa uppgift härifrån</button>
        <button type="button" data-claude>${icon('spark', 14)} Fråga Claude om anteckningen</button>
        <button type="button" data-pencil>${svg(IC.scribble)} <span>${pencil === 'text' ? 'Pennan ritar (nu: skriver text)' : 'Pennan skriver text (nu: ' + (pencil === 'annotate' ? 'annoterar' : 'ritar') + ')'}</span></button>
        <hr><button type="button" data-del class="danger">${icon('x', 14)} Radera</button>
      </div></details>`;
  const ATT = '<path d="M20 11.5l-7.8 7.8a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.7-7.7"/>', MIC = '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>';
  /* iPhone: tillbaka och Mer överst, verktygen i en rad längst ned (ovanpå tangentbordet när man skriver).
     Det som läggs in i texten ligger samlat under +, så att allt får plats utan att raden rullar. */
  const phone = () => `<a class="kn-navb" href="#/anteckningar" aria-label="Tillbaka">${icon('left', 22)}<span>${esc(folderLabel(folderPref()))}</span></a><b class="kn-navt"></b>
    <div class="kn-nava"><details class="kn-pop kn-more" ${waiting ? 'hidden' : ''}><summary class="kn-ib" aria-label="Mer">${svg(IC.more)}</summary>
      <div class="kn-aam kn-menu">
        <div class="kn-quick">
          <button type="button" data-pin>${icon('pin', 20)}<span></span></button>
          <button type="button" data-lock>${LOCK_IC.replace(/12/g, '20')}<span>${box._locked ? 'Ta bort lås' : 'Lås'}</span></button>
          <button type="button" data-move>${icon('folder', 20)}<span>Flytta</span></button>
          <button type="button" data-del class="danger">${icon('trash', 20)}<span>Radera</span></button>
        </div>
        <div class="kn-card">
          <button type="button" data-task>${icon('check', 20)} Skapa uppgift härifrån</button>
          <button type="button" data-claude>${icon('spark', 20)} Fråga Claude</button>
          <button type="button" data-pdf>${icon('doc', 20)} Spara som PDF</button>
          <button type="button" data-copy>${icon('template', 20)} Kopiera som Markdown</button>
          ${lk.unlocked() ? `<button type="button" data-lockall>${LOCK_IC.replace(/12/g, '20')} Lås alla nu</button>` : ''}
        </div>
        <div class="kn-card kn-chkonly">
          <button type="button" data-chk="sort">${icon('down', 20)} Flytta avbockade nederst</button>
          <button type="button" data-chk="all">${icon('done', 20)} Bocka alla</button>
          <button type="button" data-chk="none">${icon('repeat', 20)} Avbocka alla</button>
        </div>
        <div class="kn-card">
          <button type="button" data-tcon>${icon('clock', 20)} <span>${box._tc ? 'Tidskoder: på' : 'Tidskoder: av'}</span></button>
          ${box._tc ? `<button type="button" data-tcsort>${icon('down', 20)} Sortera efter tidskod</button>
          <button type="button" data-tcavid>${icon('doc', 20)} Markörer till Avid …</button>
          <button type="button" data-tccsv>${icon('doc', 20)} Tidskoder som CSV</button>
          <label class="kn-tcstart">Tidslinjen börjar på <input data-tcstart value="${esc(pref('tc_start', '00:00:00:00'))}" inputmode="numeric" spellcheck="false"></label>` : ''}
        </div>
      </div></details>
      <button type="button" class="kn-klar" data-klar>Klar</button></div>
    <div class="kn-tools" ${waiting ? 'hidden' : ''}>
      ${fmtPop}
      <button class="kn-ib" data-blk="chk" aria-label="Checklista">${svg(IC.chk)}</button>
      ${tblPop}
      <details class="kn-pop" data-plus><summary class="kn-ib" aria-label="Lägg in">${svg(ATT)}</summary>
        <div class="kn-aam kn-menu"><div class="kn-shh"><b>Lägg in</b><button type="button" data-shx aria-label="Stäng">${icon('x', 16)}</button></div>
          <div class="kn-card">
            <label class="kn-mi">${svg(IC.img)} Foto eller bild<input type="file" accept="image/*" multiple hidden data-img></label>
            <label class="kn-mi">${svg(ATT)} Fil<input type="file" multiple hidden data-att></label>
            <button type="button" data-rec>${svg(MIC)} Spela in ljud</button>
          </div>
          <div class="kn-card">
            <button type="button" data-wlink>${svg('<path d="M7 4h7l4 4v12H7z"/><path d="M14 4v4h4"/><path d="M10 14h5M12.5 11.5 15 14l-2.5 2.5"/>')} Länk till anteckning</button>
            <button type="button" data-link>${svg(IC.link)} Webblänk</button>
          </div>
        </div></details>
      <button class="kn-ib" data-draw aria-label="Ny ritning">${svg(IC.pen)}</button>
      <button class="kn-ib kn-rec kn-reclive ${REC ? 'rec' : ''}" data-rec aria-label="Stoppa inspelningen">${svg(MIC)}</button>
      <button class="kn-ib kn-newb" data-newn aria-label="Ny anteckning">${svg('<path d="M12 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V12"/><path d="M10 14l.6-2.8L18 3.800a1.55 1.55 0 0 1 2.200 2.200L12.800 13.400z"/>')}</button>
    </div>`;
  const M = mob.isMobile();
  tb.innerHTML = M ? phone() : desk();
  box.classList.toggle('kn-mobtb', M);
  const n = () => { const rid = st.renamed[id] || id; return st.kcNotes().find(x => x.id === rid && x._src === src) || { id: rid, _src: src, title: 'Ny anteckning' }; };
  const pinB = tb.querySelector('[data-pin] span'); pinB.textContent = n().pinned ? 'Lossa' : 'Fäst';
  // Knapparna får inte ta fokus från texten (markeringen ska ligga kvar).
  tb.addEventListener('pointerdown', e => { if (e.target.closest(M ? 'button, summary' : 'button') && E) { E.save(); e.preventDefault(); } });
  tb.querySelectorAll('details').forEach(d => d.addEventListener('toggle', () => { if (d.open) tb.querySelectorAll('details').forEach(x => x !== d && (x.open = false)); }));
  const close = () => tb.querySelectorAll('details').forEach(d => d.open = false);
  tb.querySelectorAll('[data-shx]').forEach(b => b.onclick = close);
  if (M) {
    if (E) mob.formatPanel(tb.querySelector('[data-aa]'), E.el);
    tb.querySelector('[data-klar]').onclick = () => { close(); E?.el?.blur(); };
    tb.querySelector('[data-newn]').onclick = () => newNote();
    tb.querySelector('.kn-more').addEventListener('toggle', e => e.target.querySelector('.kn-chkonly')?.toggleAttribute('hidden', !E?.el?.querySelector('ul.chk')));
    // Trycker man på ett verktyg utan att ha markören i texten hamnar det nya sist, inte i rubriken.
    tb.querySelector('.kn-tools').addEventListener('click', e => { if (e.target.closest('[data-blk], [data-tnew], [data-draw], [data-link], [data-wlink], .kn-mi')) E?.ensureCaret(); }, true);
    tb.querySelectorAll('[data-plus] .kn-card button').forEach(b => b.addEventListener('click', close));
  }
  tb.querySelectorAll('[data-blk]').forEach(b => b.onclick = () => { E?.setBlock(b.dataset.blk); if (!M && !b.closest('.kn-row')) close(); });
  tb.querySelectorAll('[data-inl]').forEach(b => b.onclick = () => E?.inline(b.dataset.inl));
  tb.querySelectorAll('[data-ind]').forEach(b => b.onclick = () => E?.indent(+b.dataset.ind));
  tb.querySelector('[data-tnew]').onclick = () => { E?.table(); close(); };
  tb.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { E?.tableOp(b.dataset.t); close(); });
  tb.querySelector('[data-img]').onchange = e => { E?.image([...e.target.files]); e.target.value = ''; if (M) close(); };
  tb.querySelector('[data-att]').onchange = e => { E?.attach([...e.target.files]); e.target.value = ''; if (M) close(); };
  tb.querySelectorAll('[data-rec]').forEach(b => b.onclick = e => toggleRec(e.currentTarget));
  tb.querySelector('[data-lock]').onclick = () => { close(); toggleLock(box, src, id); };
  tb.querySelector('[data-tcon]').onclick = () => {
    close(); const m = { ...pref('kn_tc', {}) }; m[st.renamed[id] || id] = !box._tc; setPref('kn_tc', m);
    const md = E?.getMd() || ''; remount(box, src, id, md);
    toast(box._tc ? 'Tidskoder på – skriv t.ex. 01.02.30 eller 06.00 ca' : 'Tidskoder av');
  };
  tb.querySelector('[data-tcsort]')?.addEventListener('click', () => { close(); if (!E) return; remount(box, src, id, tc.sortMd(E.getMd())); toast('Sorterad efter tidskod'); });
  tb.querySelector('[data-tcstart]')?.addEventListener('change', e => { const v = e.target.value.trim(); if (tc.parse(v)) setPref('tc_start', v.split(/[.:]/).map(x => x.padStart(2, '0')).concat(['00', '00', '00', '00']).slice(0, 4).join(':')); else toast('Skriv starttiden som 01:00:00:00'); });
  tb.querySelector('[data-tcstart]')?.addEventListener('click', e => e.stopPropagation());
  tb.querySelector('[data-tcavid]')?.addEventListener('click', () => { close(); if (!E) return; const md = E.getMd(); if (!tc.list(md).length) return toast('Inga tidskoder i anteckningen'); download(`${n().title} – Avid-markörer.txt`, tc.avidMarkers(md, { start: pref('tc_start', '00:00:00:00'), user: 'KC' })); toast('Importera i Avid: Markers-fönstret → högerklick → Import Markers'); });
  tb.querySelector('[data-tccsv]')?.addEventListener('click', () => { close(); if (!E) return; download(`${n().title} – tidskoder.csv`, '\ufeff' + tc.csv(E.getMd()), 'text/csv'); });
  tb.querySelector('[data-lockall]')?.addEventListener('click', () => { close(); lk.lockAll(); toast('Alla låsta anteckningar är låsta'); });
  tb.querySelector('[data-draw]').onclick = () => E?.drawing();
  tb.querySelector('[data-link]').onclick = () => E?.link();
  tb.querySelector('[data-wlink]').onclick = () => E?.linkNote();
  tb.querySelectorAll('[data-hl]').forEach(b => b.onclick = () => { E?.mark(b.dataset.hl); if (!M) close(); });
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
  const pcl = tb.querySelector('[data-pencil]'); if (pcl) pcl.onclick = () => { close(); setPref('kn_pencil', pencil === 'text' ? 'draw' : 'text'); toast(pencil === 'text' ? 'Apple Pencil ritar i anteckningen' : 'Apple Pencil skriver text (Scribble)'); toolbar(box, src, id); };
  tb.querySelector('[data-del]').onclick = () => { close(); if (!confirm(`Radera ”${n().title}”? Den hamnar i papperskorgen i Drive.`)) return; E?.destroy(); E = null; cur = null; st.remove(src, st.renamed[id] || id); location.hash = '#/anteckningar'; };
}
function paintState(box, s) {
  box.querySelectorAll('.kn-tb [data-blk]').forEach(b => b.classList.toggle('on', b.dataset.blk === s.block));
  box.querySelectorAll('.kn-tb [data-inl]').forEach(b => b.classList.toggle('on', !!s[b.dataset.inl]));
  box.querySelectorAll('.kn-tb [data-t]').forEach(b => b.disabled = !s.table);
}
function moveDlg(n) {
  const ps = platser(n._src), x0 = post(n._src + ':' + (n.folder || '')), nu = platt(x0) ? gruppNamn(x0.g) : ps.find(p => p[0] === (n.folder || ''))?.[0] ?? gruppNamn(GRUPPER.map(g => g[0]).find(g => trad()[g].los.some(y => y.n.id === n.id)));
  const d = document.createElement('dialog'); d.className = 'kn-move';
  d.innerHTML = `<form method="dialog"><h3>Flytta ”${esc(n.title)}”</h3>${st.noteSources().length > 1 ? `<p class="kn-mh">${esc(ACC[n._src])}</p>` : ''}
    <div class="kn-ml">${ps.map(([, ic, l, , rot], i) => `<button value="${i}" class="${rot ? 'kn-gh' : 'kn-sub'} ${ps[i][0] === nu ? 'on' : ''}">${ic}<span>${esc(l)}</span>${ps[i][0] === nu ? icon('done', 16) : ''}</button>`).join('')}</div>
    <div class="kn-ma"><span class="sp"></span><button value="__x" class="btn">Avbryt</button></div></form>`;
  document.body.appendChild(d); d.showModal(); d.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  const till = v => { if (v !== nu) { st.moveTo(n, v); toast('Flyttad till ' + (v || 'Inkorgen')); } };
  d.addEventListener('close', () => {
    const v = d.returnValue; d.remove();
    if (ps[v]) till(ps[v][0]);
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
  const M = mob.isMobile(), when2 = n.modified ? esc(new Date(n.modified).toLocaleString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })) : '';
  box.classList.toggle('kn-mobtb', M);
  box.innerHTML = `<div class="kn-tb">${M ? `<a class="kn-navb" href="#/anteckningar" aria-label="Tillbaka">${icon('left', 22)}<span>${esc(folderLabel(folderPref()))}</span></a><b class="kn-navt">${esc(n.title)}</b><span class="kn-nava"></span><div class="kn-tools kn-txt">${priv ? '' : '<button data-import>Flytta in i KC</button>'}<a href="${esc(notesUrl(n))}">Öppna i Notes</a><a href="#/anteckning/${encodeURIComponent(n.id)}">Kopplingar</a></div></div>` : `<a class="kn-ib kn-mback" href="#/anteckningar" aria-label="Tillbaka">${icon('left', 18)}<span>${esc(folderLabel(folderPref()))}</span></a><span class="kn-arch">Apple Notes · ${esc(cleanName(n.folder))} · bara läsning</span><span class="sp"></span>
      ${priv ? '' : `<button class="btn" data-import title="Kopiera in den i KC så att du kan skriva i den här">${icon('note', 14)} Flytta in i KC</button>`}<a class="btn" href="${esc(notesUrl(n))}">Öppna i Notes</a><a class="btn" href="#/anteckning/${encodeURIComponent(n.id)}" title="Länkar, bakåtlänkar och graf">Kopplingar</a></div>`}
    <div class="kn-scroll"><div class="kn-date">${when2}${M ? ' · bara läsning' : ''}</div>
      <div class="kne-doc kne-ro"><h1>${esc(n.title)}</h1>${priv ? '<p class="empty">Privat anteckning – texten lämnar aldrig Macen. Öppna den i Notes.</p>' : `<div class="prose">${richText(lines.join('\n').replace(/^\s*\n+/, ''))}</div>${text === undefined ? '<p class="kn-wait">Hämtar hela texten …</p>' : ''}`}</div></div>`;
  box.querySelector('[data-import]')?.addEventListener('click', async () => {
    const full = S.noteText[n.id] ?? await loadNoteText(n);
    const srcs = st.noteSources(); if (!srcs.length) return toast('Koppla ett konto först');
    const src = srcs.find(s => s.id === (n.mode === 'privat' ? 'privat' : 'jobb'))?.id;
    if (!src) return toast(n.mode === 'privat' ? 'Koppla det privata kontot först – privat text ska inte till jobbkontot.' : 'Koppla jobbkontot först');
    const body = String(full || n.excerpt || '').replace(/[ \t]*￼[ \t]*/g, '').split('\n'); if (body[0]?.trim() === n.title.trim()) body.shift();
    const md = `# ${n.title}\n\n` + body.join('\n').replace(/^\s*\n+/, '').replace(/^[•◦▪]\s*/gm, '- ');
    // Samma plats i KC som den har i Notes. Originalet döljs här så länge kopian finns, så att den inte syns två gånger.
    nyttTrad(); const g = GRUPPER.map(x => x[0]).find(k => trad()[k].los.some(x => x.n.id === n.id)), h = hitta(trad(), 'apple:' + n.folder);
    const folder = h ? h.delar.find(([s]) => s === src)?.[1] ?? h.namn : g && g !== 'in' ? gruppNamn(g) : '';
    const nid = st.newNote(src, folder);
    st.edit(src, nid, { title: n.title, content: md, folder }); savePara({ imp: { ...(para().imp || {}), [n.id]: 1 } });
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
