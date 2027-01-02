/* KC-anteckningar: PDF-noter som i Scriptation. Man öppnar ett manus eller en annan PDF från Drive (eller datorn),
   markerar text, sätter noter och ritar med Apple Pencil. Själva PDF:en ändras aldrig. Noterna sparas i en vanlig
   KC-anteckning: ett ```kcpdf-block med koordinaterna och en läsbar lista "Noter i PDF:en", så att de går att söka på
   och kopplas till projektet med #TAGG. Scener hittas i manusets scenrubriker ("12 INT. KÖK – DAG").
   Markeringen är KC:s egen (inte webbläsarens): texten och lägena kommer ur pdftext.js, så att mus, finger och
   penna fungerar likadant och så att manus från Final Draft, där varje bokstav ligger för sig, går att markera,
   söka och hitta scener i. Ett finger: dra i läget Markera, eller håll in i läsläget. Två fingrar zoomar och rullar. */

import { pageText, rects, hit, wordAt, findAll, scenesOf, numberScenes, locate } from './pdftext.js';

// Biblioteken ligger i KC (js/vendor), så att PDF:er öppnas även när ett CDN är nere eller blockerat.
let lib = null;
async function pdfjs() {
  if (lib) return lib;
  const L = await import('../vendor/pdfjs-4.10.38/pdf.min.js');
  L.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs-4.10.38/pdf.worker.min.js', import.meta.url).href;
  return lib = L;
}
let plib = null;
const pdflib = async () => (plib ||= await import('../vendor/pdf-lib-1.17.1/pdf-lib.min.js'));

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r4 = n => Math.round(n * 10000) / 10000;
const uid = () => Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5);
const hover = () => matchMedia('(hover: hover)').matches;
const phone = () => matchMedia('(max-width: 760px)').matches;
const APP = /KCApp\//.test(navigator.userAgent);
const wide = () => matchMedia('(min-width: 900px)').matches;

export const COLORS = [['y', '#FFD60A', 'Gul'], ['g', '#30D158', 'Grön'], ['b', '#64D2FF', 'Blå'], ['p', '#FF6FB5', 'Rosa'], ['o', '#FF9F0A', 'Orange']];
export const INKS = [['r', '#FF3B30'], ['k', '#1C1C1E'], ['b', '#2F6BFF'], ['g', '#00B386'], ['y', '#FFD60A']];
const col = k => (COLORS.find(c => c[0] === k) || INKS.find(c => c[0] === k) || COLORS[0])[1];
const WIDTHS = [['1', 0.0016, 'Tunn'], ['2', 0.003, 'Mellan'], ['3', 0.006, 'Tjock']];
const STYLES = [['hl', 'Markera'], ['u', 'Understryk'], ['s', 'Stryk över']];

// ---------- anteckningen: kcpdf-block + läsbar lista ----------
const BLOCK = /```kcpdf\n([\s\S]*?)\n```/;
export function readMd(md) { const m = BLOCK.exec(md || ''); if (!m) return null; try { return JSON.parse(m[1]); } catch { return null; } }
export const LIST_H = '## Noter i PDF:en';
const kindLabel = a => a.t === 'hl' ? ({ u: 'Understruket', s: 'Överstruket' }[a.s] || 'Markering') : a.t === 'note' ? 'Not' : a.m ? 'Överstrykningspenna' : 'Ritning';
const sortAnn = ann => [...ann].sort((a, b) => a.p - b.p || (a.y ?? 0) - (b.y ?? 0));
export function listMd(data) {
  const ann = sortAnn(data.ann || []);
  if (!ann.length) return `${LIST_H}\n\nInga noter än. Öppna PDF:en och markera, skriv eller rita.\n`;
  return `${LIST_H}\n\n` + ann.map(a => {
    const where = `s. ${a.p}${a.sc ? ' · sc ' + a.sc : ''}`;
    const q = a.q ? ` ”${a.q.replace(/\s+/g, ' ').slice(0, 160)}”` : '';
    const n = a.n ? ` – ${a.n.replace(/\s+/g, ' ')}` : '';
    return `- **${where}** ${kindLabel(a)}${a.lost ? ' (hittades inte i nya versionen)' : ''}${q}${n}`;
  }).join('\n') + '\n';
}
export function writeMd(md, data) {
  const json = JSON.stringify({ ...data, ann: (data.ann || []).map(a => ({ ...a })) });
  let out = BLOCK.test(md) ? md.replace(BLOCK, () => '```kcpdf\n' + json + '\n```') : `${md.trimEnd()}\n\n\`\`\`kcpdf\n${json}\n\`\`\`\n`;
  // Byt bara ut den egna listan. Det man själv har skrivit under den står kvar.
  const own = /(?:^|\n)## Noter i PDF:en[ \t]*\n(?:[ \t]*\n|- \*\*s\. \d+[^\n]*(?:\n|$)|Inga noter än\. Öppna PDF:en[^\n]*(?:\n|$))*/;
  const m = own.exec(out);
  if (m) { const rest = out.slice(m.index + m[0].length).replace(/^\n+/, ''); return out.slice(0, m.index).trimEnd() + '\n\n' + listMd(data) + (rest.trim() ? '\n' + rest : ''); }
  return out.trimEnd() + '\n\n' + listMd(data);
}
export function newNoteMd(file, tag) {
  const base = file.name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ');
  return writeMd(`# ${base}\n\n${tag ? tag + ' ' : ''}#pdf\n\n`, { v: 1, file: file.id, name: file.name, ann: [] });
}

// ---------- visaren ----------
/** Öppnar PDF:en i helskärm.
    o = { load() → ArrayBuffer, data, title, onSave(data), onClose(), toast, pickFile() → {id,name}, fileBytes(id) → ArrayBuffer, saveFile(blob, name) }
    onSave anropas bara när något har ändrats. */
export function open(o) {
  const data = { v: 1, ann: [], ...o.data }; data.ann ||= [];
  const ov = document.createElement('div'); ov.className = 'kpv'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'PDF-noter');
  const T = { tool: 'read', k: 'y', s: 'hl', ink: 'r', iw: '2', m: false, side: wide(), tab: 'notes', filt: 'all', q: '', z: Math.max(0.5, Math.min(4, +(localStorage.getItem('kc_pvz') || 1) || 1)), hit: -1 };
  ov.innerHTML = `<header class="pv-top">
      <button class="pv-b pv-done" data-close>Klar</button>
      <div class="pv-title"><b data-ttl>${esc(o.title || data.name || 'PDF')}</b><small data-info>Hämtar …</small></div>
      <div class="pv-hist"><button data-undo title="Ångra (⌘Z)" aria-label="Ångra" disabled>${ic('undo')}</button><button data-redo title="Gör om (⇧⌘Z)" aria-label="Gör om" disabled>${ic('redo')}</button></div>
      <div class="pv-tools" role="toolbar" aria-label="Verktyg">
        <button data-tool="read" class="on" title="Läs och markera (R)">${ic('read')}<span>Läs</span></button>
        <button data-tool="hl" title="Markera (M)">${ic('hl')}<span>Markera</span></button>
        <button data-tool="note" title="Sätt en not (N)">${ic('note')}<span>Not</span></button>
        <button data-tool="ink" title="Rita (P). Apple Pencil ritar alltid.">${ic('ink')}<span>Penna</span></button>
        <button data-tool="erase" title="Sudda (E)">${ic('erase')}<span>Sudd</span></button>
      </div>
      <div class="pv-cols" data-cols></div>
      <label class="pv-q">${ic('search')}<input data-q placeholder="Sök i PDF:en" aria-label="Sök i PDF:en"><span class="pv-qn" data-qn></span><button data-qp aria-label="Föregående träff" hidden>${ic('up')}</button><button data-qnx aria-label="Nästa träff" hidden>${ic('down')}</button></label>
      <button class="pv-b pv-find" data-find title="Sök" aria-label="Sök">${ic('search')}</button>
      <div class="pv-more"><button class="pv-b" data-more title="Mer" aria-label="Mer">${ic('more')}</button><div class="pv-menu" data-menu hidden>
        <button data-act="export">${ic('export')}Exportera PDF med noter</button>
        ${o.saveFile ? `<button data-act="drive">${ic('drive')}Spara PDF med noter på Drive</button>` : ''}
        ${o.pickFile ? `<button data-act="version">${ic('swap')}Flytta noterna till ny version …</button>` : ''}
        <hr><div class="pv-zoomr"><span>Zoom</span><button data-zm="-1" aria-label="Zooma ut">−</button><b data-zv>100 %</b><button data-zm="1" aria-label="Zooma in">+</button><button data-zm="0">Anpassa</button></div>
      </div></div>
      <button class="pv-b pv-sideb" data-side title="Noter, scener och sidor">${ic('list')}<span data-n>0</span></button>
    </header>
    <div class="pv-main"><div class="pv-pages" data-pages></div><div class="pv-wait" data-wait></div><aside class="pv-side" data-sidebar></aside></div>
    <button class="pv-pill" data-pill hidden></button>
    <div class="pv-sel" data-selmenu hidden></div>
    <div class="pv-pop" data-pop hidden></div>`;
  document.body.appendChild(ov); document.documentElement.classList.add('pv-open');
  const $ = s => ov.querySelector(s), pagesEl = $('[data-pages]'), side = $('[data-sidebar]'), pop = $('[data-pop]'), selm = $('[data-selmenu]'), pill = $('[data-pill]');
  ov.classList.toggle('pv-oppen', T.side);
  const toast = m => o.toast?.(m);

  // ---------- spara, ångra ----------
  let saveT = null, dirty = false, gone = false;
  const save = () => { clearTimeout(saveT); if (!dirty) return; dirty = false; o.onSave?.(data); };
  const hist = [], fut = [];
  const histBtns = () => { $('[data-undo]').disabled = !hist.length; $('[data-redo]').disabled = !fut.length; };
  const snap = () => { hist.push(JSON.stringify(data.ann)); if (hist.length > 80) hist.shift(); fut.length = 0; histBtns(); };
  const changed = () => { dirty = true; clearTimeout(saveT); saveT = setTimeout(save, 1200); paintSide(); $('[data-n]').textContent = data.ann.length; };
  // Ett steg är noterna (text), eller hela läget när manuset byttes mot en ny version.
  const full = () => ({ ann: JSON.stringify(data.ann), file: data.file, name: data.name, prev: JSON.stringify(data.prev || []), bytes });
  const step = async (from, to) => {
    const x = from.pop(); if (!x) return; closePop(); clearSel();
    if (typeof x === 'string') { to.push(JSON.stringify(data.ann)); data.ann = JSON.parse(x); }
    else {
      to.push(full()); Object.assign(data, { ann: JSON.parse(x.ann), file: x.file, name: x.name, prev: JSON.parse(x.prev) }); if (!data.prev.length) delete data.prev;
      $('[data-ttl]').textContent = (x.name || 'PDF').replace(/\.pdf$/i, '');
      try { await load(x.bytes); } catch (e) { toast('Kunde inte öppna den förra versionen: ' + (e.message || e)); }
    }
    repaintAll(); changed(); histBtns();
  };
  const undo = () => step(hist, fut), redo = () => step(fut, hist);
  $('[data-undo]').onclick = undo; $('[data-redo]').onclick = redo;

  const close = () => {
    if (gone) return; closePop(); gone = true; save();
    ov.remove(); document.documentElement.classList.remove('pv-open'); document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('visibilitychange', onHide); removeEventListener('pagehide', save); window.visualViewport?.removeEventListener('resize', onKb);
    io?.disconnect(); ro?.disconnect(); task?.destroy?.().catch?.(() => {}); o.onClose?.();
  };
  const onHide = () => { if (document.hidden) save(); };
  document.addEventListener('visibilitychange', onHide); addEventListener('pagehide', save);
  // Tangentbordets höjd på iPhone, så att notrutan ligger ovanför det.
  const onKb = () => { const v = window.visualViewport, h = v ? innerHeight - v.height - v.offsetTop : 0; ov.style.setProperty('--pvkb', (h > 80 ? h : 0) + 'px'); };
  window.visualViewport?.addEventListener('resize', onKb);
  $('[data-close]').onclick = close;
  const typing = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
  const onKey = e => {
    if (e.key === 'Escape') { if (document.querySelector('dialog[open]')) return; if (!$('[data-menu]').hidden) { $('[data-menu]').hidden = true; return; } e.preventDefault(); e.stopPropagation(); if (sel) return clearSel(); if (!pop.hidden) return closePop(); if (ov.classList.contains('find')) return ov.classList.remove('find'); close(); return; }
    if (document.querySelector('dialog[open]')) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z' && !typing()) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); find(); return; }
    if (mod && e.key.toLowerCase() === 'c' && sel && !typing()) { e.preventDefault(); copy(selText()); return; }
    if (mod && (e.key === '+' || e.key === '=')) { e.preventDefault(); zoom(T.z * 1.15); return; }
    if (mod && e.key === '-') { e.preventDefault(); zoom(T.z / 1.15); return; }
    if (mod && e.key === '0') { e.preventDefault(); zoom(1); return; }
    if (typing() || mod) return;
    if (sel && e.key === 'Enter') { e.preventDefault(); hlFrom(T.k, T.s); return; }
    const k = { r: 'read', l: 'read', m: 'hl', h: 'hl', n: 'note', p: 'ink', e: 'erase' }[e.key.toLowerCase()];
    if (k) { e.preventDefault(); setTool(k); }
    if ((e.key === 'Backspace' || e.key === 'Delete') && !pop.hidden && pop._a) { e.preventDefault(); remove(pop._a.id); }
  };
  document.addEventListener('keydown', onKey, true);

  // ---------- verktyg och färger ----------
  const paintCols = () => {
    const c = $('[data-cols]');
    c.innerHTML = T.tool === 'hl' ? `<span class="pv-seg">${STYLES.map(([s, l]) => `<button data-st="${s}" class="${T.s === s ? 'on' : ''}" title="${l}" aria-label="${l}">${ic('st-' + s)}</button>`).join('')}</span>` + COLORS.map(([k, v, l]) => `<button data-k="${k}" class="dot ${T.k === k ? 'on' : ''}" style="--c:${v}" title="${l}" aria-label="${l}"></button>`).join('')
      : T.tool === 'ink' ? `<span class="pv-seg"><button data-pm="0" class="${!T.m ? 'on' : ''}" title="Penna">${ic('ink')}</button><button data-pm="1" class="${T.m ? 'on' : ''}" title="Överstrykningspenna">${ic('marker')}</button></span><span class="pv-seg">${WIDTHS.map(([w, , l]) => `<button data-w="${w}" class="${T.iw === w ? 'on' : ''}" title="${l}" aria-label="${l}"><i style="--w:${+w * 1.6 + 1}px"></i></button>`).join('')}</span>` + INKS.map(([k, v]) => `<button data-ink="${k}" class="dot ${T.ink === k ? 'on' : ''}" style="--c:${v}" aria-label="Färg"></button>`).join('') : '';
    c.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { T.k = b.dataset.k; paintCols(); });
    c.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { T.s = b.dataset.st; paintCols(); });
    c.querySelectorAll('[data-ink]').forEach(b => b.onclick = () => { T.ink = b.dataset.ink; paintCols(); });
    c.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { T.iw = b.dataset.w; paintCols(); });
    c.querySelectorAll('[data-pm]').forEach(b => b.onclick = () => { T.m = b.dataset.pm === '1'; if (T.m && T.ink === 'r') T.ink = 'y'; paintCols(); });
  };
  const HINT = { read: () => hover() ? 'Dra över text för att markera' : 'Håll in på ett ord för att markera', hl: () => hover() ? 'Dra över texten' : 'Dra i sidled över texten', note: () => 'Tryck där noten ska sitta', ink: () => hover() ? 'Rita med musen eller pennan' : 'Rita med ett finger, rulla med två', erase: () => 'Tryck eller dra över det som ska bort' };
  let infoT = null, pillT = null;
  const info = (m, ms) => { clearTimeout(infoT); if (m && ms && phone()) { pill.textContent = m; pill.hidden = false; pill.classList.add('on'); clearTimeout(pillT); pillT = setTimeout(() => pill.classList.remove('on'), 2600); return; }
    $('[data-info]').textContent = m || (pages.length ? `${pages.length} ${pages.length === 1 ? 'sida' : 'sidor'}` : ''); if (ms) infoT = setTimeout(() => info(), ms); };
  const setTool = t => {
    T.tool = t; ov.dataset.tool = t; closePop();
    if (t === 'hl' && sel) hlFrom(T.k, T.s); else clearSel();
    ov.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x.dataset.tool === t)); paintCols();
    if (pages.length) info(HINT[t](), 4000);
  };
  ov.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
  ov.dataset.tool = 'read';
  $('[data-side]').onclick = () => { T.side = !T.side; ov.classList.toggle('pv-oppen', T.side); };
  const find = () => { ov.classList.add('find'); $('[data-q]').focus(); };
  $('[data-find]').onclick = () => { if (ov.classList.contains('find')) { ov.classList.remove('find'); $('[data-q]').value = ''; $('[data-q]').oninput(); } else find(); };
  const copy = t => { const done = () => toast('Kopierat'); (navigator.clipboard?.writeText(t) || Promise.reject()).then(done, () => { const x = document.createElement('textarea'); x.value = t; ov.appendChild(x); x.select(); document.execCommand('copy'); x.remove(); done(); }); };
  const menu = $('[data-menu]');
  $('[data-more]').onclick = e => { e.stopPropagation(); menu.hidden = !menu.hidden; };
  ov.addEventListener('click', e => { if (!menu.hidden && !e.target.closest('.pv-more')) menu.hidden = true; });
  menu.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.zm != null) { const d = +b.dataset.zm; return zoom(d === 0 ? 1 : d > 0 ? T.z * 1.15 : T.z / 1.15); }
    menu.hidden = true;
    if (b.dataset.act === 'export') exportPdf(false);
    if (b.dataset.act === 'drive') exportPdf(true);
    if (b.dataset.act === 'version') newVersion();
  });

  // ---------- dokumentet ----------
  let pages = [], bytes = null, L = null, io = null, task = null, run = 0;
  const wait = $('[data-wait]');
  const waiting = (m, retry) => { wait.hidden = !m; wait.innerHTML = m ? `<div>${retry ? '' : '<i class="pv-spin"></i>'}<p>${esc(m)}</p>${retry ? '<button class="pv-ok" data-retry>Försök igen</button>' : ''}</div>` : ''; if (retry) wait.querySelector('[data-retry]').onclick = retry; };
  async function load(buf) {
    L = await pdfjs();
    const next = new Uint8Array(buf), t = L.getDocument({ data: next.slice() });
    const d = await t.promise, me = ++run;
    const pgs = await Promise.all(Array.from({ length: d.numPages }, (_, i) => d.getPage(i + 1)));
    if (gone || me !== run) { t.destroy(); return; }
    // Först nu byts den gamla ut, så att ett fel inte lämnar en tom läsare.
    io?.disconnect(); task?.destroy?.().catch?.(() => {}); task = t; bytes = next;
    pagesEl.innerHTML = '';
    pages = pgs.map((pg, k) => {
      const vp = pg.getViewport({ scale: 1 }), i = k + 1;
      const el = document.createElement('div'); el.className = 'pv-page'; el.dataset.p = i;
      el.style.aspectRatio = `${vp.width} / ${vp.height}`;
      const box = `viewBox="0 0 ${vp.width} ${vp.height}" preserveAspectRatio="none"`;
      el.innerHTML = `<canvas></canvas><svg class="pv-selv" ${box}></svg><svg class="pv-ann pv-hls" ${box}></svg><svg class="pv-ann pv-top2" ${box}></svg><span class="pv-pn">${i}</span>`;
      pagesEl.appendChild(el);
      return { i, pg, vp, w: vp.width, h: vp.height, rot: pg.rotate || 0, el, done: 0, near: false, scenes: [], t: null };
    });
    info(); applyZoom();
    // Sidor långt bort släpps: iPhone har ett tak för hur mycket bildminne en sida får använda, sedan blir allt vitt.
    io = new IntersectionObserver(es => es.forEach(e => { const p = pages[+e.target.dataset.p - 1]; if (!p) return; p.near = e.isIntersecting; if (p.near) render(p); else free(p); }), { root: pagesEl, rootMargin: '900px 0px' });
    pages.forEach(p => io.observe(p.el));
    paintSide();
    await readAll(me);
  }
  const readPage = p => p.reading ||= p.pg.getTextContent().then(tc => { p.t = pageText(tc.items, p.vp.transform, p.w, p.h); p.scenes = scenesOf(p.t); }).catch(() => { p.t = pageText([], p.vp.transform, p.w, p.h); });
  let read = false;
  async function readAll(me) {
    read = false;
    for (const p of pages) { await readPage(p); if (gone || me !== run) return; }
    numberScenes(pages); read = true;
    data.ann.forEach(a => { if (!a.sc && !a.lost) { const sc = sceneAt(pages[a.p - 1], a.y ?? 0); if (sc) a.sc = sc; } });
    if (T.q) search(); else paintSide();
  }
  const free = p => { p.task?.cancel?.(); p.task = null; const c = p.el.querySelector('canvas'); c.width = c.height = 0; p.done = 0; };
  const render = async p => {
    const width = p.el.clientWidth; if (!width || !p.near || p.done === width) return; p.done = width;
    paintAnn(p); paintSel(p); readPage(p);
    const vp = p.pg.getViewport({ scale: width / p.w });
    const d = Math.max(0.5, Math.min(window.devicePixelRatio || 1, 2.5, 3600 / vp.width, Math.sqrt(12e6 / (vp.width * vp.height))));
    p.task?.cancel?.();
    const cv = document.createElement('canvas'); cv.width = Math.floor(vp.width * d); cv.height = Math.floor(vp.height * d);
    const t = p.task = p.pg.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: d !== 1 ? [d, 0, 0, d, 0, 0] : null });
    try { await t.promise; } catch (e) { if (p.task === t) { p.task = null; p.done = 0; } cv.width = cv.height = 0; return; }
    if (p.task !== t) { cv.width = cv.height = 0; return; }
    p.task = null; const old = p.el.querySelector('canvas'); old.replaceWith(cv); old.width = old.height = 0;
  };
  const visible = () => pages.filter(p => p.near);
  const ro = new ResizeObserver(() => visible().forEach(render)); ro.observe(pagesEl);

  // ---------- zoom ----------
  let zt = null;
  function applyZoom() { pagesEl.style.setProperty('--pvz', T.z); $('[data-zv]').textContent = Math.round(T.z * 100) + ' %'; }
  function zoom(z, cx, cy) {
    z = Math.max(0.5, Math.min(4, z)); if (Math.abs(z - T.z) < 0.001) return;
    const r = pagesEl.getBoundingClientRect(), ax = cx ?? r.width / 2, ay = cy ?? r.height / 2;
    // Håll punkten under fingrarna stilla: räkna från sidan den ligger på.
    const p = pages.find(x => x.el.getBoundingClientRect().bottom > r.top + ay) || pages[0]; if (!p) { T.z = z; return applyZoom(); }
    const b = p.el.getBoundingClientRect(), fx = (r.left + ax - b.left) / b.width, fy = (r.top + ay - b.top) / b.height;
    T.z = z; applyZoom();
    const n = p.el.getBoundingClientRect();
    pagesEl.scrollTop += n.top + fy * n.height - r.top - ay; pagesEl.scrollLeft += n.left + fx * n.width - r.left - ax;
    clearTimeout(zt); zt = setTimeout(() => { localStorage.setItem('kc_pvz', T.z); visible().forEach(render); }, 160);
  }
  const at = e => { const r = pagesEl.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  pagesEl.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); zoom(T.z * Math.exp(-e.deltaY / 220), ...at(e)); }, { passive: false });
  // Mac i KC-appen: nyp på styrplattan kommer som gesture-händelser.
  let gz = 1;
  pagesEl.addEventListener('gesturestart', e => { e.preventDefault(); gz = T.z; }); pagesEl.addEventListener('gesturechange', e => { e.preventDefault(); if (!pinch) zoom(gz * e.scale, ...at(e)); });
  // Två fingrar: zooma och rulla, i alla lägen.
  let pinch = null;
  const two = e => { const [a, b] = e.touches, r = pagesEl.getBoundingClientRect(); return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top }; };
  pagesEl.addEventListener('touchstart', e => {
    if (e.touches.length === 2) { cancelAct(); pinch = { ...two(e), z: T.z }; e.preventDefault(); return; }
    if (e.touches[0].touchType === 'stylus') e.preventDefault();      // pennan ska rita, inte rulla
  }, { passive: false });
  pagesEl.addEventListener('touchmove', e => {
    if (pinch && e.touches.length === 2) { e.preventDefault(); const n = two(e); zoom(pinch.z * n.d / pinch.d, n.x, n.y); pagesEl.scrollLeft += pinch.x - n.x; pagesEl.scrollTop += pinch.y - n.y; pinch.x = n.x; pinch.y = n.y; return; }
    if (act) e.preventDefault();
  }, { passive: false });
  const unpinch = e => { if (e.touches.length < 2 && pinch) { pinch = null; quiet = performance.now(); } };
  pagesEl.addEventListener('touchend', unpinch); pagesEl.addEventListener('touchcancel', unpinch);

  // ---------- var man är: sida och scen ----------
  const sceneAt = (p, y) => { let sc = ''; if (!p) return sc; for (const q of pages) { if (q.i > p.i) break; for (const s of q.scenes) { if (q.i < p.i || s.y <= y + 0.01) sc = s.sc; } } return sc; };
  const curPage = () => { const top = pagesEl.getBoundingClientRect().top + 60; return pages.find(p => p.el.getBoundingClientRect().bottom > top) || pages[0]; };
  pagesEl.addEventListener('scroll', () => {
    if (!pop.hidden && !pop.contains(document.activeElement) && performance.now() > keep) closePop();
    if (sel && !act) { clearTimeout(selm._t); selm.hidden = true; selm._t = setTimeout(showMenu, 250); }
    const p = curPage(); if (!p) return;
    const r = p.el.getBoundingClientRect(), y = Math.max(0, (pagesEl.getBoundingClientRect().top + 60 - r.top) / r.height), sc = sceneAt(p, y);
    pill.innerHTML = `s. <b>${p.i}</b> / ${pages.length}${sc ? ` · sc <b>${esc(sc)}</b>` : ''}`; pill.hidden = false; pill.classList.add('on');
    clearTimeout(pillT); pillT = setTimeout(() => pill.classList.remove('on'), 1600);
  }, { passive: true });
  pill.onclick = () => { T.side = true; T.tab = 'scenes'; ov.classList.add('pv-oppen'); paintSide(); };
  const goTo = (pi, y = 0) => { keep = performance.now() + 900; goTo2(pi, y); };
  const goTo2 = (pi, y) => { const p = pages[pi - 1]; if (!p) return; const h = pagesEl.getBoundingClientRect(), r = p.el.getBoundingClientRect(); pagesEl.scrollTo({ top: pagesEl.scrollTop + r.top - h.top + y * r.height - 70, behavior: 'smooth' }); };

  // ---------- annoteringar ----------
  function paintAnn(p) {
    // Överstrykningar ligger i ett eget lager som multipliceras med sidan, så att texten under förblir svart.
    const W = p.w, H = p.h, under = a => a.t === 'hl' && !a.s || a.t === 'ink' && a.m, draw = a => {
      if (a.t === 'hl') {
        const s = a.s || 'hl', c = col(a.k);
        const body = a.r.map(([x, y, w, h]) => s === 'u' ? `<rect x="${x * W}" y="${(y + h * 0.9) * H}" width="${w * W}" height="${Math.max(1, h * 0.09 * H)}" style="fill:${c}" class="ln"/>` : s === 's' ? `<rect x="${x * W}" y="${(y + h * 0.48) * H}" width="${w * W}" height="${Math.max(1, h * 0.09 * H)}" fill="${c}" class="ln"/><rect x="${x * W}" y="${y * H}" width="${w * W}" height="${h * H}" fill="transparent"/>` : `<rect x="${x * W}" y="${y * H}" width="${w * W}" height="${h * H}" rx="1.5" fill="${c}"/>`).join('');
        return `<g data-a="${a.id}" class="pv-hl ${s}${a.lost ? ' lost' : ''}">${a.n ? `<title>${esc(a.n)}</title>` : ''}${body}${a.n ? `<circle cx="${(a.r[0][0] + a.r[0][2]) * W + 4}" cy="${a.r[0][1] * H}" r="3.5" style="fill:${c}" stroke="#fff" stroke-width="1"/>` : ''}</g>`;
      }
      if (a.t === 'note') return `<g data-a="${a.id}" class="pv-nt${a.lost ? ' lost' : ''}" transform="translate(${a.x * W - 9} ${a.y * H - 9})">${a.n ? `<title>${esc(a.n)}</title>` : ''}<rect width="18" height="18" rx="4" fill="${col(a.k || 'y')}" stroke="rgba(0,0,0,.18)" stroke-width=".6"/><path d="M5 6.5h8M5 9.5h8M5 12.5h5" stroke="rgba(0,0,0,.55)" stroke-width="1.2" stroke-linecap="round"/></g>`;
      if (a.t === 'ink') return `<path data-a="${a.id}" class="pv-ink${a.m ? ' mk' : ''}" d="${pathD(a.d, W, H)}" stroke="${col(a.k)}" stroke-width="${(a.w || 0.0025) * W}" fill="none" stroke-linecap="${a.m ? 'butt' : 'round'}" stroke-linejoin="round"/>`;
      return '';
    };
    const mine = data.ann.filter(a => a.p === p.i);
    p.el.querySelector('.pv-hls').innerHTML = mine.filter(under).map(draw).join('');
    p.el.querySelector('.pv-top2').innerHTML = mine.filter(a => !under(a)).map(draw).join('');
  }
  const repaint = pi => { const p = pages[pi - 1]; if (p) paintAnn(p); };
  const repaintAll = () => visible().forEach(paintAnn);
  const add = a => { snap(); a.id ||= uid(); a.at = new Date().toISOString(); data.ann.push(a); repaint(a.p); changed(); return a; };
  const remove = (id, quiet) => { const a = data.ann.find(x => x.id === id); if (!a) return; if (!quiet) snap(); data.ann = data.ann.filter(x => x !== a); repaint(a.p); changed(); pop.hidden = true; pop._a = null; if (!quiet) info('Borttagen. Ångra med pilen uppe', 3000); };

  // ---------- markera text ----------
  // sel = { a: [sida, plats], b: [sida, plats] }, där platsen ligger mellan två tecken i sidans text.
  let sel = null, act = null, quiet = -1e4, keep = 0;
  const ordered = s => (s.a[0] - s.b[0] || s.a[1] - s.b[1]) <= 0 ? [s.a, s.b] : [s.b, s.a];
  const parts = s => { if (!s) return []; const [a, b] = ordered(s), out = []; for (let i = a[0]; i <= b[0]; i++) { const p = pages[i - 1]; if (!p?.t) continue; const f = i === a[0] ? a[1] : 0, t = i === b[0] ? b[1] : p.t.chars.length, r = rects(p.t, f, t); if (r.length) out.push({ p, f, t, r }); } return out; };
  const textOf = s => parts(s).map(x => x.p.t.text.slice(x.f, x.t).trim()).join(' ');
  const selText = () => textOf(sel);
  const fill = (rs, p, c, cl) => rs.map(([x, y, w, h]) => `<rect class="${cl}" x="${x * p.w}" y="${y * p.h}" width="${w * p.w}" height="${h * p.h}"${c ? ` style="fill:${c}"` : ''}/>`).join('');
  function paintSel(p) {
    const ps = parts(sel), me = ps.find(x => x.p === p), px = p.w / Math.max(1, p.el.clientWidth);
    let h = '';
    if (T.q && p.t) findAll(p.t, T.q).forEach(([a, b], n) => { h += fill(rects(p.t, a, b), p, '', 'pv-hit' + (hits[T.hit]?.p === p.i && hits[T.hit]?.n === n ? ' cur' : '')); });
    if (me) {
      h += fill(me.r, p, T.tool === 'hl' ? col(T.k) : '', 'pv-sr');
      const grip = ([x, y], k) => `<g class="pv-gr" data-grip="${k}"><circle cx="${x * p.w}" cy="${y * p.h}" r="${20 * px}" fill="transparent"/><circle cx="${x * p.w}" cy="${y * p.h}" r="${5.5 * px}"/></g>`;
      if (T.tool === 'read' && act?.kind !== 'sel') { const f = me.r[0], l = me.r[me.r.length - 1]; if (ps[0] === me) h += grip([f[0], f[1]], 0); if (ps[ps.length - 1] === me) h += grip([l[0] + l[2], l[1] + l[3]], 1); }
    }
    p.el.querySelector('.pv-selv').innerHTML = h;
  }
  const paintSels = () => visible().forEach(paintSel);
  function clearSel() { clearTimeout(selm._t); selm.hidden = true; if (sel) { sel = null; paintSels(); } }
  /** Platsen i texten under en punkt på skärmen. */
  const spot = (x, y) => {
    let p = null, d = Infinity;
    for (const q of visible()) { const r = q.el.getBoundingClientRect(), k = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0; if (k < d) { d = k; p = q; } }
    if (!p?.t) return null;
    const r = p.el.getBoundingClientRect(), h = hit(p.t, (x - r.left) / r.width, (y - r.top) / r.height);
    return h && { p, i: h.i, far: Math.max(h.dist * r.height, h.dx * r.width) };
  };
  const words = s => { const [a, b] = ordered(s); const A = pages[a[0] - 1].t, B = pages[b[0] - 1].t; return { a: [a[0], A.text[a[1]] === ' ' ? a[1] + 1 : wordAt(A, a[1])[0]], b: [b[0], b[1] && B.text[b[1] - 1] === ' ' ? b[1] - 1 : wordAt(B, Math.max(0, b[1] - 1))[1]] }; };
  function hlFrom(k, s, note) {
    const ps = parts(sel); if (!ps.length) return clearSel(); snap();
    const made = ps.map((x, n) => { const a = { t: 'hl', s: s === 'hl' ? undefined : s, p: x.p.i, k, r: x.r, y: x.r[0][1], q: x.p.t.text.slice(x.f, x.t).replace(/\s+/g, ' ').trim(), sc: sceneAt(x.p, x.r[0][1]), ...(note && !n ? { n: '' } : {}), id: uid() + n, at: new Date().toISOString() }; data.ann.push(a); repaint(a.p); return a; });
    clearSel(); changed(); return made[0];
  }
  /** Läsläget: en liten meny vid markeringen. */
  function showMenu() {
    const ps = parts(sel); if (!ps.length || act) return;
    if (!selm._ok) { selm._ok = true; selm.innerHTML = COLORS.map(([k, v, l]) => `<button data-sk="${k}" class="dot" style="--c:${v}" title="Markera ${l.toLowerCase()}" aria-label="Markera ${l.toLowerCase()}"></button>`).join('') +
      `<i></i><button data-ss="u" title="Understryk" aria-label="Understryk">${ic('st-u')}</button><button data-ss="s" title="Stryk över" aria-label="Stryk över">${ic('st-s')}</button><i></i><button data-sn title="Markera och skriv en not">${ic('note')}<span>Not</span></button><button data-sc title="Kopiera" aria-label="Kopiera">${ic('copy')}<span>Kopiera</span></button>`; }
    const host = ov.getBoundingClientRect(), box = pagesEl.getBoundingClientRect(), R = (x, q) => { const r = x.p.el.getBoundingClientRect(); return { l: r.left + q[0] * r.width, t: r.top + q[1] * r.height, r: r.left + (q[0] + q[2]) * r.width, b: r.top + (q[1] + q[3]) * r.height }; };
    const f = R(ps[0], ps[0].r[0]), lp = ps[ps.length - 1], l = R(lp, lp.r[lp.r.length - 1]);
    if (l.b < box.top || f.t > box.bottom) { selm.hidden = true; return; }
    selm.hidden = false;
    const mw = selm.offsetWidth, mh = selm.offsetHeight, low = (phone() ? $('.pv-tools').getBoundingClientRect().top : host.bottom) - 8;
    selm.style.left = Math.max(8, Math.min(host.width - mw - 8, (f.l + f.r) / 2 - host.left - mw / 2)) + 'px';
    let top = f.t - mh - 16; if (top < box.top + 4) top = l.b + 18; if (top + mh > low) top = Math.max(box.top + 8, Math.min(low - mh, (box.top + box.bottom) / 2));
    selm.style.top = top - host.top + 'px';
  }
  selm.addEventListener('pointerdown', e => e.preventDefault());
  selm.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !sel) return;
    if (b.dataset.sk) { T.k = b.dataset.sk; hlFrom(T.k, 'hl'); }
    else if (b.dataset.ss) hlFrom(b.dataset.ss === 's' ? 'o' : 'b', b.dataset.ss);
    else if (b.hasAttribute('data-sn')) showPop(hlFrom(T.k, 'hl', true), true);
    else if (b.hasAttribute('data-sc')) { copy(selText()); clearSel(); }
  });

  // ---------- mus, finger och penna ----------
  const hitAt = (x, y, tol = 0) => { for (const [dx, dy] of tol ? [[0, 0], [0, -tol], [0, tol], [-tol, 0], [tol, 0]] : [[0, 0]]) { const n = document.elementsFromPoint(x + dx, y + dy).map(q => q.closest?.('[data-a]')).find(q => q && ov.contains(q)); if (n) return n; } return null; };
  const annAt = (x, y, tol) => { const h = hitAt(x, y, tol); return h && data.ann.find(a => a.id === h.dataset.a); };
  const inPage = (pe, e) => { const b = pe.getBoundingClientRect(); return [r4((e.clientX - b.left) / b.width), r4((e.clientY - b.top) / b.height)]; };
  let hold = null, edge = 0;
  const cancelHold = () => { clearTimeout(hold?.t); hold = null; };
  function cancelAct() { cancelHold(); cancelAnimationFrame(edge); edge = 0; if (!act) return; const a = act; act = null; if (a.kind === 'ink') repaint(a.p.i); if (a.kind === 'sel') { sel = a.was; paintSels(); if (sel) showMenu(); } }
  // Dra mot kanten: sidan rullar med.
  const creep = () => { edge = 0; if (act?.kind !== 'sel') return; const r = pagesEl.getBoundingClientRect(), low = phone() ? $('.pv-tools').getBoundingClientRect().top : r.bottom, d = act.y < r.top + 36 ? act.y - r.top - 36 : act.y > low - 36 ? act.y - low + 36 : 0; if (d) { pagesEl.scrollTop += d / 4; extend(act.x, act.y); edge = requestAnimationFrame(creep); } };
  function extend(x, y) { act.x = x; act.y = y; const q = spot(x, y); if (!q) return; const s = { a: act.from, b: [q.p.i, q.i] }; sel = act.snap ? words(act.base ? widen(act.base, s.b) : s) : s; paintSels(); if (!edge) edge = requestAnimationFrame(creep); }
  const widen = (base, b) => { const [f, t] = ordered(base), c = (x, y) => x[0] - y[0] || x[1] - y[1]; return c(b, f) < 0 ? { a: b, b: t } : c(b, t) > 0 ? { a: f, b } : { a: f, b: t }; };
  const startSel = (e, from, o2 = {}) => { closePop(); selm.hidden = true; act = { kind: 'sel', id: e.pointerId, from, was: o2.was || null, x: e.clientX, y: e.clientY, ...o2 }; };
  pagesEl.addEventListener('pointerdown', e => {
    if (act || pinch || e.button > 0) return;
    const pe = e.target.closest('.pv-page'), pen = e.pointerType === 'pen', touch = e.pointerType === 'touch';
    const g = e.target.closest('[data-grip]');
    if (g && sel) { const [a, b] = ordered(sel); e.preventDefault(); startSel(e, g.dataset.grip === '0' ? b : a, { was: sel }); return; }
    if (!pe) { if (!touch) { clearSel(); closePop(); } return; }
    const p = pages[+pe.dataset.p - 1];
    if (T.tool === 'erase') {
      e.preventDefault(); clearSel(); act = { kind: 'erase', id: e.pointerId, gone: new Set() }; rub(e); return;
    }
    if (T.tool === 'ink' || (pen && T.tool !== 'hl' && T.tool !== 'note')) {
      e.preventDefault(); clearSel(); closePop();
      const marker = T.m, w = marker ? 0.012 : (WIDTHS.find(x => x[0] === T.iw) || WIDTHS[1])[1], path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      for (const [k, v] of Object.entries({ class: 'pv-ink' + (marker ? ' mk' : ''), stroke: col(T.ink), 'stroke-width': w * p.w, fill: 'none', 'stroke-linecap': marker ? 'butt' : 'round', 'stroke-linejoin': 'round' })) path.setAttribute(k, v);
      pe.querySelector(marker ? '.pv-hls' : '.pv-top2').appendChild(path);
      act = { kind: 'ink', id: e.pointerId, p, pe, path, pts: [inPage(pe, e)], marker, w, k: T.ink }; return;
    }
    if (T.tool === 'note') return;                                    // sätts vid klick
    const start = { x: e.clientX, y: e.clientY };
    if (touch) {
      // Håll in: markera ordet och dra vidare. I läget Markera räcker det att dra i sidled.
      hold = { ...start, id: e.pointerId, t: setTimeout(async () => { const h = hold; if (!h) return; await readPage(p); if (hold !== h) return; const q = spot(h.x, h.y); hold = null; if (!q || q.far > 40) return; const [a, b] = wordAt(q.p.t, q.i); startSel(e, [q.p.i, a], { snap: true, base: { a: [q.p.i, a], b: [q.p.i, b] }, was: null }); sel = act.base; paintSels(); }, 340) };
      return;
    }
    e.preventDefault(); document.activeElement?.blur?.();
    const q = spot(e.clientX, e.clientY), had = !!sel; clearSel();
    if (q && q.far < 60) { startSel(e, [q.p.i, q.i]); act.click = true; act.had = had; }
    else closePop();
  });
  const rub = e => { const h = hitAt(e.clientX, e.clientY, 6); if (h && !act.gone.has(h.dataset.a)) { if (!act.gone.size) snap(); act.gone.add(h.dataset.a); remove(h.dataset.a, true); } };
  const onMove = e => {
    if (hold && e.pointerId === hold.id) {
      const dx = e.clientX - hold.x, dy = e.clientY - hold.y;
      if (T.tool === 'hl' && Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy)) { const q = spot(hold.x, hold.y); cancelHold(); if (q && q.far < 60) { startSel(e, [q.p.i, q.i], { snap: true }); extend(e.clientX, e.clientY); } return; }
      if (Math.hypot(dx, dy) > 9) cancelHold();
      return;
    }
    if (!act || e.pointerId !== act.id) return;
    if (act.kind === 'erase') return rub(e);
    if (act.kind === 'ink') { const ev = e.getCoalescedEvents?.() || []; (ev.length ? ev : [e]).forEach(c => act.pts.push(inPage(act.pe, c))); act.path.setAttribute('d', pathD(act.pts, act.p.w, act.p.h)); return; }
    if (act.click) { if (Math.hypot(e.clientX - act.x, e.clientY - act.y) < 4) return; act.click = false; }
    extend(e.clientX, e.clientY);
  };
  const onUp = e => {
    cancelHold(); if (!act || e.pointerId !== act.id) return;
    const a = act; act = null; cancelAnimationFrame(edge); edge = 0;
    if (a.kind === 'erase') { quiet = performance.now(); if (a.gone.size) info(`${a.gone.size} borttagna. Ångra med pilen uppe`, 3000); return; }
    if (a.kind === 'ink') {
      quiet = performance.now();
      let d = a.pts.filter((q, i, l) => !i || Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) > 0.0015);
      // Överstrykningspennan rätar ut nästan raka drag, som en riktig markeringspenna.
      if (a.marker && d.length > 1) { const ys = d.map(q => q[1]); if (Math.max(...ys) - Math.min(...ys) < 0.012) { const ym = r4(ys.reduce((s, v) => s + v, 0) / ys.length); d = [[d[0][0], ym], [d[d.length - 1][0], ym]]; } }
      if (d.length > 1) { const y = Math.min(...d.map(q => q[1])); add({ t: 'ink', p: a.p.i, k: a.k, m: a.marker ? 1 : undefined, d, w: a.w, y, sc: sceneAt(a.p, y) }); } else repaint(a.p.i);
      return;
    }
    if (a.click) return;                                              // ett vanligt klick, se nedan
    quiet = performance.now();
    if (!parts(sel).length) return clearSel();
    if (T.tool === 'hl') { const n = hlFrom(T.k, T.s); if (hover()) showPop(n, true); return; }
    paintSels(); showMenu();
  };
  ov.addEventListener('pointermove', onMove); ov.addEventListener('pointerup', onUp); ov.addEventListener('pointercancel', e => { if (hold?.id === e.pointerId) cancelHold(); if (act?.id === e.pointerId) cancelAct(); });
  // Tryck: öppna noten under, eller sätt en ny. Görs i click så att tangentbordet får öppnas på iPhone.
  let lastTap = -1e4;
  pagesEl.addEventListener('click', e => {
    if (performance.now() - quiet < 350) return;
    const pe = e.target.closest('.pv-page'), touch = e.pointerType ? e.pointerType !== 'mouse' : !hover(), open0 = !pop.hidden;
    if (T.tool === 'ink' || T.tool === 'erase') return;
    const a = annAt(e.clientX, e.clientY, touch ? 9 : 0);
    if (a) { clearSel(); return showPop(a); }
    closePop();
    if (!pe) return clearSel();
    if (T.tool === 'note') { const p = pages[+pe.dataset.p - 1], [x, y] = inPage(pe, e); showPop(add({ t: 'note', p: p.i, x, y, k: 'y', n: '', sc: sceneAt(p, y) }), true); return; }
    if (touch && !sel && !open0) { const n = performance.now(); if (n - lastTap < 320) { lastTap = 0; zoom(T.z > 1.15 ? 1 : 1.7, ...at(e)); } else lastTap = n; }
    clearSel();
  });
  pagesEl.addEventListener('dblclick', e => { if (!hover() || !/read|hl/.test(T.tool)) return; const q = spot(e.clientX, e.clientY); if (!q || q.far > 20) return; const [a, b] = wordAt(q.p.t, q.i); sel = { a: [q.p.i, a], b: [q.p.i, b] }; if (T.tool === 'hl') { const n = hlFrom(T.k, T.s); showPop(n, true); } else { paintSels(); showMenu(); } });

  // ---------- ruta för en not ----------
  function showPop(a, fresh) {
    if (!a) return; closePop(); clearSel();
    const p = pages[a.p - 1]; if (!p) return;
    const el = p.el.getBoundingClientRect(), host = ov.getBoundingClientRect();
    const ax = a.t === 'hl' ? a.r[0][0] : a.t === 'note' ? a.x : a.d[0][0], ay = a.t === 'hl' ? a.r[a.r.length - 1][1] + a.r[a.r.length - 1][3] : a.t === 'note' ? a.y + 0.012 : Math.max(...a.d.map(q => q[1]));
    pop._a = a; pop._fresh = !!fresh;
    pop.innerHTML = `<div class="pv-ph"><b>${kindLabel(a)}</b><small>s. ${a.p}${a.sc ? ' · sc ' + esc(a.sc) : ''}</small>${a.lost ? '<em>Hittades inte i nya versionen</em>' : ''}</div>
      ${a.q ? `<blockquote style="--c:${col(a.k || 'y')}">${esc(a.q.slice(0, 280))}</blockquote>` : ''}
      <textarea rows="3" placeholder="${a.t === 'note' ? 'Skriv noten …' : 'Lägg till en kommentar (valfritt)'}">${esc(a.n || '')}</textarea>
      <div class="pv-pa">${a.t === 'hl' ? `<span class="pv-seg sm">${STYLES.map(([s, l]) => `<button data-ps="${s}" class="${(a.s || 'hl') === s ? 'on' : ''}" title="${l}" aria-label="${l}">${ic('st-' + s)}</button>`).join('')}</span>` : ''}${(a.t === 'ink' ? INKS : COLORS).map(([k, v]) => `<button data-pk="${k}" class="${(a.k || 'y') === k ? 'on' : ''}" style="--c:${v}" aria-label="Färg"></button>`).join('')}<span></span>${a.q ? `<button data-pcopy class="pv-lnk" title="Kopiera texten">${ic('copy')}</button>` : ''}<button data-pdel class="pv-del">Ta bort</button><button data-pok class="pv-ok">Klar</button></div>`;
    pop.hidden = false;
    if (phone()) {
      // Ett blad nedifrån, ovanför tangentbordet. Stället noten gäller rullas upp så att det syns.
      pop.removeAttribute('style'); const b = pagesEl.getBoundingClientRect(), y = el.top + ay * el.height; if (y > b.top + b.height * 0.36 || y < b.top + 20) { keep = performance.now() + 700; pagesEl.scrollBy({ top: y - b.top - b.height * 0.25, behavior: 'smooth' }); }
    } else {
    const pw = Math.min(330, host.width - 24);
    pop.style.width = pw + 'px';
    pop.style.left = Math.max(12, Math.min(host.width - pw - 12, el.left - host.left + ax * el.width)) + 'px';
    let top = el.top - host.top + ay * el.height + 8; if (top + pop.offsetHeight + 8 > host.height) top = Math.max(60, el.top - host.top + (a.t === 'hl' ? a.r[0][1] : ay) * el.height - pop.offsetHeight - 10); pop.style.top = top + 'px';
    }
    const ta = pop.querySelector('textarea'); let typed = false;
    ta.oninput = () => { if (!typed) { snap(); typed = true; } a.n = ta.value; changed(); repaint(a.p); };
    ta.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); pop.querySelector('[data-pok]').click(); } };
    pop.querySelectorAll('[data-pk]').forEach(b => b.onclick = () => { snap(); a.k = b.dataset.pk; repaint(a.p); changed(); pop.querySelectorAll('[data-pk]').forEach(x => x.classList.toggle('on', x === b)); });
    pop.querySelectorAll('[data-ps]').forEach(b => b.onclick = () => { snap(); a.s = b.dataset.ps === 'hl' ? undefined : b.dataset.ps; repaint(a.p); changed(); pop.querySelectorAll('[data-ps]').forEach(x => x.classList.toggle('on', x === b)); });
    pop.querySelector('[data-pcopy]')?.addEventListener('click', () => copy(a.q));
    pop.querySelector('[data-pdel]').onclick = () => remove(a.id);
    pop.querySelector('[data-pok]').onclick = closePop;
    if (fresh && (a.t === 'note' || a.n === '' || hover())) { ta.focus({ preventScroll: true }); setTimeout(() => { if (!pop.hidden && pop._a === a) ta.focus({ preventScroll: true }); }, 30); }
  }
  /** Stänger rutan. En ny not utan text försvinner igen. */
  function closePop() {
    if (pop.hidden) return; pop.hidden = true; const a = pop._a; pop._a = null;
    if (pop.contains(document.activeElement)) document.activeElement.blur();
    if (a?.t === 'note' && pop._fresh && !a.n?.trim()) { remove(a.id, true); hist.pop(); histBtns(); }
  }

  // ---------- sidopanel: noter, scener, sidor ----------
  function paintSide() {
    const q = T.q.toLowerCase();
    const tabs = `<div class="pv-tabs" role="tablist">${[['notes', `Noter ${data.ann.length}`], ['scenes', 'Scener'], ['pages', 'Sidor']].map(([k, l]) => `<button data-tab="${k}" class="${T.tab === k ? 'on' : ''}" role="tab">${l}</button>`).join('')}</div>`;
    let body = '';
    if (q) {
      const n = hits.length;
      body += `<div class="pv-sh">${read ? '' : 'Söker … '}${n} ${n === 1 ? 'träff' : 'träffar'}</div>${hits.slice(0, 200).map((h, i) => `<button class="pv-si" data-hit="${i}"><b>s. ${h.p}${h.sc ? ` · sc ${esc(h.sc)}` : ''}</b><span>${h.ctx}</span></button>`).join('')}`;
      side.innerHTML = body;
      side.querySelectorAll('[data-hit]').forEach(b => b.onclick = () => { T.hit = +b.dataset.hit - 1; showHit(1); if (!wide()) { T.side = false; ov.classList.remove('pv-oppen'); } });
      return;
    }
    if (T.tab === 'notes') {
      const f = T.filt, ann = sortAnn(data.ann).filter(a => f === 'all' || (f === 'lost' ? a.lost : f === 'n' ? !!a.n : a.t === f));
      const chips = [['all', 'Alla'], ['hl', 'Markeringar'], ['note', 'Noter'], ['ink', 'Ritningar'], ['n', 'Med kommentar'], ...(data.ann.some(a => a.lost) ? [['lost', 'Hittades inte']] : [])];
      body += `<div class="pv-chips">${chips.map(([k, l]) => `<button data-filt="${k}" class="${f === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
      let last = null;
      body += ann.map(a => { const g = a.sc ? 'Scen ' + a.sc : 'Sida ' + a.p; const h = g !== last ? `<div class="pv-sh">${esc(g)}</div>` : ''; last = g;
        return h + `<button class="pv-si${a.lost ? ' lost' : ''}" data-go="${a.p}" data-id="${a.id}"><i style="--c:${col(a.k || 'y')}" class="pv-k ${a.t} ${a.s || ''}"></i><b>s. ${a.p} · ${kindLabel(a)}</b><span>${esc(a.n || a.q || kindLabel(a))}</span>${a.n && a.q ? `<small>”${esc(a.q.slice(0, 90))}”</small>` : ''}</button>`; }).join('')
        || `<p class="pv-se">${data.ann.length ? 'Inget med det filtret.' : 'Markera text, sätt en not eller rita. Allt hamnar här och i anteckningen.'}</p>`;
    } else if (T.tab === 'scenes') {
      const sc = pages.flatMap(p => p.scenes.map(s => ({ ...s, p: p.i })));
      const cnt = {}; data.ann.forEach(a => { if (a.sc) cnt[a.sc] = (cnt[a.sc] || 0) + 1; });
      body += sc.length ? sc.map(s => `<button class="pv-si sc" data-go="${s.p}" data-y="${s.y}"><b>${esc(s.sc)}</b><span>${esc(s.h)}</span><small>s. ${s.p}${cnt[s.sc] ? ` · ${cnt[s.sc]} ${cnt[s.sc] === 1 ? 'not' : 'noter'}` : ''}</small></button>`).join('')
        : `<p class="pv-se">${read ? 'Hittade inga scenrubriker (som "12 INT. KÖK – DAG").' : 'Letar efter scener …'}</p>`;
    } else {
      const cnt = {}; data.ann.forEach(a => { cnt[a.p] = (cnt[a.p] || 0) + 1; });
      body += `<div class="pv-pgrid">${pages.map(p => `<button data-go="${p.i}" class="${cnt[p.i] ? 'has' : ''}"><b>${p.i}</b>${cnt[p.i] ? `<small>${cnt[p.i]}</small>` : ''}</button>`).join('')}</div>`;
    }
    side.innerHTML = tabs + body;
    side.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { T.tab = b.dataset.tab; paintSide(); });
    side.querySelectorAll('[data-filt]').forEach(b => b.onclick = () => { T.filt = b.dataset.filt; paintSide(); });
    side.querySelectorAll('[data-go]').forEach(b => b.onclick = () => {
      const a = data.ann.find(x => x.id === b.dataset.id);
      goTo(+b.dataset.go, a ? Math.max(0, (a.y ?? 0) - 0.08) : +(b.dataset.y || 0));
      if (a) setTimeout(() => { if (!gone) showPop(a); }, phone() ? 350 : 500);
      if (!wide()) { T.side = false; ov.classList.remove('pv-oppen'); }
    });
  }
  // ---------- sök ----------
  let hits = [];
  const qi = $('[data-q]'), qn = $('[data-qn]');
  function search() {
    hits = []; T.hit = -1;
    if (T.q) pages.forEach(p => { if (p.t) findAll(p.t, T.q).forEach(([a, b], n) => { const s = p.t.text, f = Math.max(0, a - 34), y = rects(p.t, a, b)[0]?.[1] || 0; hits.push({ p: p.i, n, y, sc: sceneAt(p, y), ctx: (f ? '…' : '') + esc(s.slice(f, a)) + '<mark>' + esc(s.slice(a, b)) + '</mark>' + esc(s.slice(b, b + 60)) + '…' }); }); });
    qn.textContent = T.q ? String(hits.length) : ''; $('[data-qp]').hidden = $('[data-qnx]').hidden = !hits.length;
    paintSels(); paintSide();
  }
  const showHit = d => {
    if (!hits.length) return; T.hit = T.hit < 0 && d < 0 ? hits.length - 1 : (T.hit + d + hits.length) % hits.length; const h = hits[T.hit];
    qn.textContent = `${T.hit + 1}/${hits.length}`; paintSels();
    goTo(h.p, Math.max(0, h.y - 0.12)); setTimeout(paintSels, 500);
  };
  qi.oninput = () => { clearTimeout(qi._t); qi._t = setTimeout(() => { T.q = qi.value.trim(); if (T.q && !T.side && wide()) { T.side = true; ov.classList.add('pv-oppen'); } search(); }, 200); };
  qi.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); showHit(e.shiftKey ? -1 : 1); } };
  $('[data-qp]').onclick = e => { e.preventDefault(); showHit(-1); };
  $('[data-qnx]').onclick = e => { e.preventDefault(); showHit(1); };

  // ---------- exportera PDF med noterna ----------
  async function buildPdf() {
    const P = await pdflib();
    const out = await P.PDFDocument.load(bytes.slice(), { ignoreEncryption: true });
    const font = await out.embedFont(P.StandardFonts.Helvetica), bold = await out.embedFont(P.StandardFonts.HelveticaBold);
    const rgb = h => { const n = parseInt(h.slice(1), 16); return P.rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };
    const safe = s => String(s || '').replace(/[‘’]/g, "'").replace(/[“”„]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
    const list = sortAnn(data.ann), num = new Map(); let k = 0;
    list.forEach(a => { if (a.n || a.t === 'note') num.set(a.id, ++k); });
    const opg = out.getPages();
    for (const a of list) {
      const pg = opg[a.p - 1], src = pages[a.p - 1]; if (!pg || !src) continue;
      const W = src.w, H = src.h, P2 = (nx, ny) => src.vp.convertToPdfPoint(nx * W, ny * H), c = rgb(col(a.k || 'y'));
      const box = (x, y, w, h) => { const [ax, ay] = P2(x, y), [bx, by] = P2(x + w, y + h); return { x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(ax - bx), height: Math.abs(ay - by) }; };
      if (a.t === 'hl') a.r.forEach(([x, y, w, h]) => {
        if (a.s === 'u') pg.drawRectangle({ ...box(x, y + h * 0.9, w, Math.max(0.8 / H, h * 0.09)), color: c });
        else if (a.s === 's') pg.drawRectangle({ ...box(x, y + h * 0.48, w, Math.max(0.8 / H, h * 0.09)), color: c });
        else pg.drawRectangle({ ...box(x, y, w, h), color: c, opacity: 0.38, blendMode: P.BlendMode.Multiply });
      });
      if (a.t === 'ink') pg.drawSvgPath(pathD(a.d.map(q => { const [x, y] = P2(...q); return [x, -y]; }), 1, 1), { x: 0, y: 0, borderColor: rgb(col(a.k)), borderWidth: (a.w || 0.0025) * W, borderOpacity: a.m ? 0.4 : 1, borderLineCap: a.m ? P.LineCapStyle.Butt : P.LineCapStyle.Round });
      if (num.has(a.id)) {
        const nx0 = a.t === 'note' ? a.x : a.t === 'hl' ? 0.955 : a.d[0][0], ny = a.t === 'note' ? a.y : a.t === 'hl' ? a.r[0][1] + a.r[0][3] / 2 : a.d[0][1];
        const [cx, cy] = P2(nx0, ny);
        pg.drawCircle({ x: cx, y: cy, size: 7, color: rgb(a.t === 'note' ? col(a.k || 'y') : '#1C1C1E'), borderColor: P.rgb(1, 1, 1), borderWidth: 0.8 });
        const t = String(num.get(a.id)), tw = bold.widthOfTextAtSize(t, 7.5);
        pg.drawText(t, { x: cx - tw / 2, y: cy - 2.6, size: 7.5, font: bold, color: a.t === 'note' ? P.rgb(0, 0, 0) : P.rgb(1, 1, 1) });
      }
    }
    // Sammanställning sist: alla noter i ordning, numrerade som på sidorna.
    const size = opg[0]?.getSize() || { width: 595, height: 842 }, M = 56, lh = 14;
    let pg = null, y = 0;
    const newPage = () => { pg = out.addPage([size.width, size.height]); y = size.height - M; };
    const wrap = (s, f, sz, w) => { const words = safe(s).split(/\s+/), lines = []; let cur = ''; words.forEach(wd => { const t = cur ? cur + ' ' + wd : wd; if (f.widthOfTextAtSize(t, sz) > w && cur) { lines.push(cur); cur = wd; } else cur = t; }); if (cur) lines.push(cur); return lines; };
    const line = (s, f, sz, x, c = P.rgb(0.1, 0.1, 0.12)) => { if (y < M) newPage(); pg.drawText(s, { x, y, size: sz, font: f, color: c }); y -= sz + 4; };
    newPage();
    line(safe('Noter: ' + (data.name || o.title || 'PDF')), bold, 15, M); y -= 4;
    line(safe(`${list.length} noter · exporterat ${new Date().toLocaleDateString('sv-SE')} från KC`), font, 9.5, M, P.rgb(0.45, 0.45, 0.5)); y -= 10;
    for (const a of list) {
      if (y < M + 40) newPage();
      const n = num.get(a.id), head = `${n ? n + '. ' : ''}s. ${a.p}${a.sc ? ' · sc ' + a.sc : ''} · ${kindLabel(a)}`;
      pg.drawRectangle({ x: M, y: y - 1, width: 6, height: 9, color: rgb(col(a.k || 'y')) });
      line(safe(head), bold, 10, M + 12);
      if (a.q) wrap('"' + a.q + '"', font, 9.5, size.width - 2 * M - 12).slice(0, 6).forEach(l => line(l, font, 9.5, M + 12, P.rgb(0.4, 0.4, 0.45)));
      if (a.n) wrap(a.n, font, 10.5, size.width - 2 * M - 12).forEach(l => line(l, font, 10.5, M + 12));
      y -= lh * 0.5;
    }
    return new Blob([await out.save()], { type: 'application/pdf' });
  }
  const outName = () => String(data.name || o.title || 'PDF').replace(/\.pdf$/i, '') + ' – noter.pdf';
  async function exportPdf(toDrive) {
    if (!data.ann.length) return toast('Inga noter att exportera än');
    toast('Skapar PDF med noter …');
    let blob; try { blob = await buildPdf(); } catch (e) { return toast('Kunde inte skapa PDF:en – ' + (e.message || e)); }
    if (toDrive) { try { await o.saveFile(blob, outName()); toast('Sparad på Drive: ' + outName()); } catch (e) { toast('Kunde inte spara på Drive – ' + (e.message || e)); } return; }
    const file = new File([blob], outName(), { type: 'application/pdf' }), share = !!navigator.canShare?.({ files: [file] });
    const dl = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = outName(); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60e3); };
    if (!APP && hover()) { dl(); toast('PDF:en med noter är nedladdad'); return; }
    // iPhone och KC-appen: delningsbladet kräver ett eget tryck, och vanlig nedladdning finns inte i appen.
    const d = document.createElement('dialog'); d.className = 'kn-pdfdlg';
    d.innerHTML = `<form method="dialog"><h3>PDF:en med noter är klar</h3><p class="kn-mh">${esc(outName())}</p><div class="kn-ma">${share ? '<button type="button" class="btn solid" data-sh>Dela eller spara …</button>' : APP ? '' : '<button type="button" class="btn solid" data-dl>Ladda ned</button>'}${o.saveFile ? '<button type="button" class="btn" data-dr>Spara på Drive</button>' : ''}<span class="sp"></span><button class="btn">Stäng</button></div></form>`;
    document.body.appendChild(d); d.showModal(); d.addEventListener('close', () => d.remove());
    d.querySelector('[data-sh]')?.addEventListener('click', async () => { try { await navigator.share({ files: [file], title: outName() }); d.close(); } catch (e) { if (e.name !== 'AbortError') toast('Kunde inte dela: ' + (e.message || e)); } });
    d.querySelector('[data-dl]')?.addEventListener('click', () => { dl(); d.close(); });
    d.querySelector('[data-dr]')?.addEventListener('click', async e => { const b = e.target; b.disabled = true; b.textContent = 'Sparar …'; try { await o.saveFile(blob, outName()); toast('Sparad på Drive: ' + outName()); d.close(); } catch (x) { b.disabled = false; b.textContent = 'Spara på Drive'; toast('Kunde inte spara på Drive: ' + (x.message || x)); } });
  }

  // ---------- flytta noterna till en ny version ----------
  async function newVersion() {
    let file; try { file = await o.pickFile(); } catch { return; } if (!file || gone) return;
    closePop(); clearSel(); waiting('Hämtar ' + file.name + ' …');
    const was = full(), old = pages, before = data.ann.map(a => ({ ...a }));
    try {
      for (const p of old) await readPage(p);
      await load(await o.fileBytes(file.id));
    } catch (e) { waiting(''); return toast('Kunde inte öppna den nya PDF:en: ' + (e.message || e)); }
    waiting(''); if (gone) return;
    hist.push(was); fut.length = 0;
    // Scener paras ihop på numret, eller på rubriken när manuset saknar egna nummer.
    const scenes = ps => ps.flatMap(p => p.scenes.map(s => ({ p: p.i, y: s.y, sc: s.sc, h: s.h.toLowerCase(), auto: s.auto })));
    const sOld = scenes(old), sNew = scenes(pages);
    const pair = sc => { const so = sOld.find(s => s.sc === sc); return so ? [so, sNew.find(s => so.auto || s.auto ? s.h === so.h : s.sc === sc)] : []; };
    const place = (pp, yy) => { while (yy > 1 && pp < pages.length) { yy -= 1; pp++; } while (yy < 0 && pp > 1) { yy += 1; pp--; } return [pp, r4(Math.max(0, Math.min(0.98, yy)))]; };
    let lost = 0;
    data.ann = before.map(a0 => {
      const a = { ...a0 }; delete a.lost;
      const [so, sn] = a.sc ? pair(a.sc) : [], want = so && sn ? sn.p + sn.y + (a.p + (a.y ?? 0)) - (so.p + so.y) : undefined;
      if (a.t === 'hl' && a.q) {
        const b = locate(pages, { ...a, sc: sn ? sn.sc : a.sc }, sceneAt, want);
        if (b) { a.p = b.p.i; a.r = b.r; a.y = b.r[0][1]; a.sc = sceneAt(b.p, a.y) || a.sc; return a; }
        lost++; a.lost = 1; a.p = Math.min(a.p, pages.length); return a;
      }
      // Noter och ritningar följer sin scen.
      if (so && sn) {
        const [np, ny] = place(Math.floor(want), want % 1);
        if (a.t === 'ink') { const d = ny - (a.y ?? 0); a.d = a.d.map(([x, y]) => [x, r4(y + d)]); }
        a.p = np; a.y = ny; a.sc = sn.sc; return a;
      }
      a.p = Math.min(a.p, pages.length); if (a.sc) { a.lost = 1; lost++; }
      return a;
    });
    (data.prev ||= []).push({ file: data.file, name: data.name, at: new Date().toISOString().slice(0, 10) });
    data.file = file.id; data.name = file.name;
    $('[data-ttl]').textContent = file.name.replace(/\.pdf$/i, '');
    T.filt = lost ? 'lost' : 'all'; T.tab = 'notes'; if (wide()) { T.side = true; ov.classList.add('pv-oppen'); }
    repaintAll(); changed(); histBtns(); save();
    toast(`${before.length - lost} av ${before.length} noter flyttade${lost ? `. ${lost} hittades inte och visas i listan` : ''}`);
  }

  $('[data-n]').textContent = data.ann.length;
  paintCols(); histBtns();
  const start = async () => {
    waiting('Hämtar PDF:en från Drive …'); info(' ');
    try { const b = await o.load(); if (gone) return; waiting('Öppnar …'); const l = load(b); l.catch(() => {}); const t = setInterval(() => { if (pages.length || gone) { clearInterval(t); waiting(''); } }, 60); try { await l; } finally { clearInterval(t); } waiting(''); }
    catch (e) { if (!gone) waiting(e.name === 'PasswordException' ? 'PDF:en är låst med lösenord och går inte att öppna i KC.' : 'Kunde inte öppna PDF:en: ' + (e.message || e), start); }
  };
  start();
  return { close };
}

const pathD = (d, W, H) => d.map((pt, i) => (i ? 'L' : 'M') + (pt[0] * W).toFixed(1) + ' ' + (pt[1] * H).toFixed(1)).join('');

function ic(n) {
  const d = {
    read: '<path d="M4 5.5C6.5 4 9.5 4 12 5.5 14.5 4 17.5 4 20 5.5V19c-2.5-1.5-5.5-1.5-8 0-2.5-1.5-5.5-1.5-8 0z"/><path d="M12 5.5V19"/>',
    hl: '<path d="m9 15 7.5-7.5a2.1 2.1 0 0 0-3-3L6 12l-1 4z"/><path d="M4 20h16" stroke-width="2.4" stroke="#FFD60A"/>',
    note: '<path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5M8 9h8M8 12.5h5"/>',
    ink: '<path d="M4 20c3-1 4-5 7-6s3 3 6 1 3-6 3-6"/><path d="m15 4 5 5"/>',
    marker: '<path d="m10 14 8-8 2 2-8 8z"/><path d="m10 14-3 1-2 4h5l1-3"/><path d="M3 21h9" stroke="#FFD60A" stroke-width="2.6"/>',
    erase: '<path d="m7 20 13-13-4-4L3 16l4 4h13"/><path d="m9.5 9.5 5 5"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
    export: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>',
    drive: '<path d="M8 4h8l5 9-4 7H7l-4-7z"/><path d="M8 4l9 16M16 4 7 20M3 13h18"/>',
    swap: '<path d="M7 4 3 8l4 4"/><path d="M3 8h14"/><path d="m17 20 4-4-4-4"/><path d="M21 16H7"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    up: '<path d="m6 15 6-6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
    'st-hl': '<rect x="4" y="7" width="16" height="10" rx="2" fill="#FFD60A" stroke="none" opacity=".7"/><path d="M8 14.5 12 8l4 6.5M9.4 12.3h5.2"/>',
    'st-u': '<path d="M8 5v6a4 4 0 0 0 8 0V5"/><path d="M5 20h14" stroke-width="2.2"/>',
    'st-s': '<path d="M16 6.5c-.8-1-2.2-1.5-4-1.5-2.5 0-4 1.2-4 3 0 4 8 2.5 8 7 0 1.8-1.6 3-4 3-1.9 0-3.4-.6-4.2-1.7"/><path d="M4 12h16" stroke-width="2.2"/>',
  }[n];
  return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
}
