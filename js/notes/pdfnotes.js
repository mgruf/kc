/* KC-anteckningar: PDF-noter som i Scriptation. Man öppnar ett manus eller en annan PDF från Drive (eller datorn),
   markerar text, sätter noter och ritar med Apple Pencil. Själva PDF:en ändras aldrig. Noterna sparas i en vanlig
   KC-anteckning: ett ```kcpdf-block med koordinaterna och en läsbar lista "Noter i PDF:en", så att de går att söka på
   och kopplas till projektet med #TAGG. Scener hittas i manusets scenrubriker ("12 INT. KÖK – DAG").
   Steg 2: markera direkt i läsläget, ångra/gör om, zoom, scen- och sidnavigering, sökträffar på sidan,
   överstrykning/understrykning, överstrykningspenna, sudda genom att dra, exportera PDF med noterna,
   och flytta noterna till en ny manusversion (texten letas upp i den nya PDF:en). */

const V = '4.10.38';
let lib = null;
async function pdfjs() {
  if (lib) return lib;
  lib = await import(/* @vite-ignore */ `https://cdn.jsdelivr.net/npm/pdfjs-dist@${V}/build/pdf.min.mjs`);
  lib.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${V}/build/pdf.worker.min.mjs`;
  return lib;
}
let plib = null;
const pdflib = async () => (plib ||= await import(/* @vite-ignore */ 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.esm.min.js'));

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r4 = n => Math.round(n * 10000) / 10000;
const uid = () => Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5);
const hover = () => matchMedia('(hover: hover)').matches;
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
  const i = out.indexOf(LIST_H);
  out = (i >= 0 ? out.slice(0, i).trimEnd() : out.trimEnd()) + '\n\n' + listMd(data);
  return out;
}
export function newNoteMd(file, tag) {
  const base = file.name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ');
  return writeMd(`# ${base}\n\n${tag ? tag + ' ' : ''}#pdf\n\n`, { v: 1, file: file.id, name: file.name, ann: [] });
}

// ---------- text och scener ----------
const SC1 = /^\s*(\d{1,4}[A-Za-z]{0,2})[.\s]+\s*(INT|EXT|I\/E|INT\/EXT|EXT\/INT)\b/i;
const SC2 = /^\s*(INT|EXT|I\/E|INT\/EXT|EXT\/INT)\b.*?\s(\d{1,4}[A-Za-z]{0,2})\s*$/i;
/** Text, scener och en teckenkarta (för att hitta citat i en ny version). */
async function analyze(page, L) {
  const tc = await page.getTextContent(), vp = page.getViewport({ scale: 1 });
  const items = tc.items.filter(it => it.str != null);
  // Normaliserad text: små bokstäver, ett mellanslag. map[i] = [item, tecken] för varje tecken i norm.
  let norm = '', map = [];
  const push = (ch, ii, ci) => { if (ch === ' ' && (!norm || norm.endsWith(' '))) return; norm += ch; map.push([ii, ci]); };
  items.forEach((it, ii) => { for (let ci = 0; ci < it.str.length; ci++) push(/\s/.test(it.str[ci]) ? ' ' : it.str[ci].toLowerCase(), ii, ci); if (it.hasEOL || !/\s$/.test(it.str)) push(' ', ii, it.str.length); });
  const rows = new Map();
  items.forEach(it => { if (!it.str?.trim()) return; const y = Math.round(it.transform[5]); const k = [...rows.keys()].find(z => Math.abs(z - y) < 3) ?? y; const r = rows.get(k) || []; r.push(it); rows.set(k, r); });
  const scenes = [];
  rows.forEach(items2 => {
    const line = items2.sort((a, b) => a.transform[4] - b.transform[4]).map(i => i.str).join(' ');
    const m = SC1.exec(line) || SC2.exec(line);
    if (m) { const tx = L.Util.transform(vp.transform, items2[0].transform); scenes.push({ y: r4(tx[5] / vp.height - 0.012), sc: (SC1.test(line) ? m[1] : m[2]).toUpperCase(), h: line.trim().slice(0, 80) }); }
  });
  return { scenes: scenes.sort((a, b) => a.y - b.y), text: items.map(i => i.str).join(' '), norm, map, items, vpT: vp.transform, W: vp.width, H: vp.height };
}
/** Rutor (normaliserade) för tecknen [a, b) i normtexten. */
function rectsFor(info, a, b, L) {
  const per = new Map();
  for (let i = a; i < b; i++) { const [ii, ci] = info.map[i]; const it = info.items[ii]; if (!it || ci >= it.str.length) continue; const r = per.get(ii) || [Infinity, -Infinity]; r[0] = Math.min(r[0], ci); r[1] = Math.max(r[1], ci + 1); per.set(ii, r); }
  const out = [];
  per.forEach(([c0, c1], ii) => {
    const it = info.items[ii], tx = L.Util.transform(info.vpT, it.transform), fh = Math.hypot(tx[2], tx[3]), len = it.str.length || 1;
    const x = tx[4] + it.width * (c0 / len), w = it.width * ((c1 - c0) / len), top = tx[5] - fh * 0.86;
    out.push([r4(x / info.W), r4(top / info.H), r4(w / info.W), r4(fh * 1.08 / info.H)]);
  });
  return mergeRows(out);
}
function mergeRows(rects) {
  const rows = [];
  rects.sort((a, b) => a[1] - b[1] || a[0] - b[0]).forEach(q => { const z = rows.find(w => Math.abs(w[1] - q[1]) < 0.004 && q[0] <= w[0] + w[2] + 0.012); if (z) { const e = Math.max(z[0] + z[2], q[0] + q[2]); z[0] = Math.min(z[0], q[0]); z[2] = r4(e - z[0]); z[3] = Math.max(z[3], q[3]); } else rows.push([...q]); });
  return rows;
}
const normQ = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

// ---------- visaren ----------
/** Öppnar PDF:en i helskärm.
    o = { url | bytes, data, title, onSave(data), onClose(data), toast, pickFile() → {id,name}, fileBytes(id) → ArrayBuffer, saveFile(blob, name) } */
export async function open(o) {
  const data = { v: 1, ann: [], ...o.data }; data.ann ||= [];
  const ov = document.createElement('div'); ov.className = 'kpv'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'PDF-noter');
  const T = { tool: 'read', k: 'y', s: 'hl', ink: 'r', iw: '2', m: false, side: wide(), tab: 'notes', filt: 'all', q: '', z: +(localStorage.getItem('kc_pvz') || 1), hit: -1 };
  ov.innerHTML = `<header class="pv-top">
      <button class="pv-b pv-done" data-close>Klar</button>
      <div class="pv-title"><b data-ttl>${esc(o.title || data.name || 'PDF')}</b><small data-info>Hämtar …</small></div>
      <div class="pv-hist"><button data-undo title="Ångra (⌘Z)" aria-label="Ångra" disabled>${ic('undo')}</button><button data-redo title="Gör om (⇧⌘Z)" aria-label="Gör om" disabled>${ic('redo')}</button></div>
      <div class="pv-tools" role="toolbar" aria-label="Verktyg">
        <button data-tool="read" class="on" title="Läs – markera text för att få val">${ic('read')}<span>Läs</span></button>
        <button data-tool="hl" title="Markera text">${ic('hl')}<span>Markera</span></button>
        <button data-tool="note" title="Sätt en not">${ic('note')}<span>Not</span></button>
        <button data-tool="ink" title="Rita (Apple Pencil ritar alltid)">${ic('ink')}<span>Penna</span></button>
        <button data-tool="erase" title="Sudda – tryck eller dra över">${ic('erase')}<span>Sudd</span></button>
      </div>
      <div class="pv-cols" data-cols></div>
      <label class="pv-q">${ic('search')}<input data-q placeholder="Sök i PDF:en" aria-label="Sök i PDF:en"><span class="pv-qn" data-qn></span><button data-qp aria-label="Föregående träff" hidden>${ic('up')}</button><button data-qnx aria-label="Nästa träff" hidden>${ic('down')}</button></label>
      <div class="pv-more"><button class="pv-b" data-more title="Mer" aria-label="Mer">${ic('more')}</button><div class="pv-menu" data-menu hidden>
        <button data-act="export">${ic('export')}Exportera PDF med noter</button>
        ${o.saveFile ? `<button data-act="drive">${ic('drive')}Spara PDF med noter på Drive</button>` : ''}
        ${o.pickFile ? `<button data-act="version">${ic('swap')}Flytta noterna till ny version …</button>` : ''}
        <hr><div class="pv-zoomr"><span>Zoom</span><button data-zm="-1" aria-label="Zooma ut">−</button><b data-zv>100 %</b><button data-zm="1" aria-label="Zooma in">+</button><button data-zm="0">Anpassa</button></div>
      </div></div>
      <button class="pv-b pv-sideb" data-side title="Noter, scener och sidor">${ic('list')}<span data-n>0</span></button>
    </header>
    <div class="pv-main"><div class="pv-pages" data-pages></div><aside class="pv-side" data-sidebar></aside></div>
    <button class="pv-pill" data-pill hidden></button>
    <div class="pv-sel" data-selmenu hidden></div>
    <div class="pv-pop" data-pop hidden></div>`;
  document.body.appendChild(ov); document.documentElement.classList.add('pv-open');
  const $ = s => ov.querySelector(s), pagesEl = $('[data-pages]'), side = $('[data-sidebar]'), pop = $('[data-pop]'), selm = $('[data-selmenu]'), pill = $('[data-pill]');
  ov.classList.toggle('side', T.side);
  const toast = m => o.toast?.(m);

  // ---------- spara, ångra ----------
  let saveT = null;
  const hist = [], fut = [];
  const histBtns = () => { $('[data-undo]').disabled = !hist.length; $('[data-redo]').disabled = !fut.length; };
  const snap = () => { hist.push(JSON.stringify(data.ann)); if (hist.length > 80) hist.shift(); fut.length = 0; histBtns(); };
  const changed = () => { clearTimeout(saveT); saveT = setTimeout(() => o.onSave?.(data), 1200); paintSide(); $('[data-n]').textContent = data.ann.length; };
  const undo = () => { if (!hist.length) return; fut.push(JSON.stringify(data.ann)); data.ann = JSON.parse(hist.pop()); pop.hidden = true; repaintAll(); changed(); histBtns(); toast('Ångrat'); };
  const redo = () => { if (!fut.length) return; hist.push(JSON.stringify(data.ann)); data.ann = JSON.parse(fut.pop()); repaintAll(); changed(); histBtns(); };
  $('[data-undo]').onclick = undo; $('[data-redo]').onclick = redo;

  const close = () => { clearTimeout(saveT); ov.remove(); document.documentElement.classList.remove('pv-open'); document.removeEventListener('keydown', onKey, true); o.onClose?.(data); };
  $('[data-close]').onclick = close;
  const typing = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
  const onKey = e => {
    if (e.key === 'Escape') { if (!$('[data-menu]').hidden) { $('[data-menu]').hidden = true; return; } if (!selm.hidden) { selm.hidden = true; getSelection().removeAllRanges(); return; } if (!pop.hidden) { pop.hidden = true; return; } e.preventDefault(); close(); return; }
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z' && !typing()) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); $('[data-q]').focus(); return; }
    if (mod && (e.key === '+' || e.key === '=')) { e.preventDefault(); zoom(T.z * 1.15); return; }
    if (mod && e.key === '-') { e.preventDefault(); zoom(T.z / 1.15); return; }
    if (mod && e.key === '0') { e.preventDefault(); zoom(1); return; }
    if (typing() || mod) return;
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
  const setTool = t => {
    T.tool = t; ov.dataset.tool = t; selm.hidden = true;
    ov.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x.dataset.tool === t)); paintCols();
    toast({ read: 'Läs: markera text för att få val, tryck på noter', hl: 'Markera: dra över texten', note: 'Not: tryck där noten ska sitta', ink: 'Penna: rita med fingret, musen eller pennan', erase: 'Sudd: tryck eller dra över det som ska bort' }[t]);
  };
  ov.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
  ov.dataset.tool = 'read';
  $('[data-side]').onclick = () => { T.side = !T.side; ov.classList.toggle('side', T.side); };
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
  let doc = null, pages = [], bytes = null, L = null, io = null;
  async function load(buf) {
    L = await pdfjs();
    bytes = new Uint8Array(buf);
    doc = await L.getDocument({ data: bytes.slice() }).promise;
    io?.disconnect(); pagesEl.innerHTML = ''; pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i), vp = pg.getViewport({ scale: 1 });
      const el = document.createElement('div'); el.className = 'pv-page'; el.dataset.p = i;
      el.style.aspectRatio = `${vp.width} / ${vp.height}`;
      el.innerHTML = `<canvas></canvas><div class="textLayer"></div><svg class="pv-ann" viewBox="0 0 ${vp.width} ${vp.height}" preserveAspectRatio="none"></svg><span class="pv-pn">${i}</span>`;
      pagesEl.appendChild(el);
      pages.push({ i, pg, w: vp.width, h: vp.height, view: pg.view, rot: pg.rotate || 0, el, done: 0, scenes: [], text: '', info: null });
    }
    $('[data-info]').textContent = `${doc.numPages} sidor`;
    io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) render(pages[+e.target.dataset.p - 1]); }), { root: pagesEl, rootMargin: '600px 0px' });
    pages.forEach(p => io.observe(p.el));
    const ready = (async () => { for (const p of pages) { try { const a = await analyze(p.pg, L); p.info = a; p.scenes = a.scenes; p.text = a.text; } catch {} } paintSide(); })();
    paintSide(); applyZoom();
    return ready;
  }

  const render = async p => {
    const width = p.el.clientWidth; if (!width || p.done === width) return; p.done = width;
    const scale = width / p.w, vp = p.pg.getViewport({ scale });
    // Skärpa efter skärmen, men taket håller minnet nere när man zoomar mycket.
    const d = Math.max(1, Math.min(window.devicePixelRatio || 1, 2.5, 4200 / vp.width));
    const cv = p.el.querySelector('canvas'); cv.width = Math.floor(vp.width * d); cv.height = Math.floor(vp.height * d);
    await p.pg.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: d !== 1 ? [d, 0, 0, d, 0, 0] : null }).promise.catch(() => {});
    const tl = p.el.querySelector('.textLayer'); tl.innerHTML = '';
    tl.style.setProperty('--scale-factor', scale); tl.style.setProperty('--total-scale-factor', scale);
    try { await new L.TextLayer({ textContentSource: p.pg.streamTextContent(), container: tl, viewport: vp }).render(); } catch {}
    paintAnn(p); markHits(p);
  };
  const visible = () => { const h = pagesEl.getBoundingClientRect(); return pages.filter(p => { const r = p.el.getBoundingClientRect(); return r.bottom > h.top - 600 && r.top < h.bottom + 600; }); };
  new ResizeObserver(() => { pages.forEach(p => { if (p.done && p.el.clientWidth !== p.done) p.done = 0; }); visible().forEach(render); }).observe(pagesEl);

  // ---------- zoom ----------
  let zt = null;
  function applyZoom() { pagesEl.style.setProperty('--pvz', T.z); $('[data-zv]').textContent = Math.round(T.z * 100) + ' %'; }
  function zoom(z, cx) {
    z = Math.max(0.5, Math.min(4, z)); if (Math.abs(z - T.z) < 0.001) return;
    const r = pagesEl.getBoundingClientRect(), ax = cx ?? (r.width / 2), fx = (pagesEl.scrollLeft + ax) / Math.max(1, pagesEl.scrollWidth), fy = (pagesEl.scrollTop + r.height / 2) / Math.max(1, pagesEl.scrollHeight);
    T.z = z; localStorage.setItem('kc_pvz', z); applyZoom();
    pagesEl.scrollTop = fy * pagesEl.scrollHeight - r.height / 2; pagesEl.scrollLeft = fx * pagesEl.scrollWidth - ax;
    clearTimeout(zt); zt = setTimeout(() => { pages.forEach(p => p.done = p.done && -1); visible().forEach(render); }, 160);
  }
  pagesEl.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); zoom(T.z * Math.exp(-e.deltaY / 220), e.clientX - pagesEl.getBoundingClientRect().left); }, { passive: false });
  // Nyp med två fingrar (iPhone/iPad).
  let pinch = null;
  pagesEl.addEventListener('touchstart', e => { if (e.touches.length === 2 && !ink) { const [a, b] = e.touches; pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: T.z, x: (a.clientX + b.clientX) / 2 - pagesEl.getBoundingClientRect().left }; } }, { passive: true });
  pagesEl.addEventListener('touchmove', e => { if (ink) { e.preventDefault(); return; } if (pinch && e.touches.length === 2) { e.preventDefault(); const [a, b] = e.touches; zoom(pinch.z * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch.d, pinch.x); } }, { passive: false });
  pagesEl.addEventListener('touchend', e => { if (e.touches.length < 2) pinch = null; });

  // ---------- var man är: sida och scen ----------
  const sceneAt = (p, y) => { let sc = ''; for (const q of pages) { if (q.i > p.i) break; for (const s of q.scenes) { if (q.i < p.i || s.y <= y + 0.01) sc = s.sc; } } return sc; };
  let pillT = null;
  const curPage = () => { const top = pagesEl.getBoundingClientRect().top + 60; return pages.find(p => p.el.getBoundingClientRect().bottom > top) || pages[0]; };
  pagesEl.addEventListener('scroll', () => {
    if (!pop.hidden && !pop.contains(document.activeElement)) pop.hidden = true;
    selm.hidden = true;
    const p = curPage(); if (!p) return;
    const r = p.el.getBoundingClientRect(), y = Math.max(0, (pagesEl.getBoundingClientRect().top + 60 - r.top) / r.height), sc = sceneAt(p, y);
    pill.innerHTML = `s. <b>${p.i}</b> / ${pages.length}${sc ? ` · sc <b>${esc(sc)}</b>` : ''}`; pill.hidden = false; pill.classList.add('on');
    clearTimeout(pillT); pillT = setTimeout(() => pill.classList.remove('on'), 1600);
  }, { passive: true });
  pill.onclick = () => { T.side = true; T.tab = 'scenes'; ov.classList.add('side'); paintSide(); };
  const goTo = (pi, y = 0) => { const p = pages[pi - 1]; if (!p) return; const h = pagesEl.getBoundingClientRect(), r = p.el.getBoundingClientRect(); pagesEl.scrollTo({ top: pagesEl.scrollTop + r.top - h.top + y * r.height - 70, behavior: 'smooth' }); };

  // ---------- annoteringar ----------
  function paintAnn(p) {
    const svg = p.el.querySelector('.pv-ann'), W = p.w, H = p.h;
    svg.innerHTML = data.ann.filter(a => a.p === p.i).map(a => {
      if (a.t === 'hl') {
        const s = a.s || 'hl', c = col(a.k);
        const body = a.r.map(([x, y, w, h]) => s === 'u' ? `<rect x="${x * W}" y="${(y + h * 0.9) * H}" width="${w * W}" height="${Math.max(1, h * 0.09 * H)}" fill="${c}" class="ln"/>` : s === 's' ? `<rect x="${x * W}" y="${(y + h * 0.48) * H}" width="${w * W}" height="${Math.max(1, h * 0.09 * H)}" fill="${c}" class="ln"/><rect x="${x * W}" y="${y * H}" width="${w * W}" height="${h * H}" fill="transparent"/>` : `<rect x="${x * W}" y="${y * H}" width="${w * W}" height="${h * H}" rx="1.5" fill="${c}"/>`).join('');
        return `<g data-a="${a.id}" class="pv-hl ${s}${a.lost ? ' lost' : ''}">${a.n ? `<title>${esc(a.n)}</title>` : ''}${body}${a.n ? `<circle cx="${(a.r[0][0] + a.r[0][2]) * W + 4}" cy="${a.r[0][1] * H}" r="3.5" fill="${c}" stroke="#fff" stroke-width="1"/>` : ''}</g>`;
      }
      if (a.t === 'note') return `<g data-a="${a.id}" class="pv-nt${a.lost ? ' lost' : ''}" transform="translate(${a.x * W - 9} ${a.y * H - 9})">${a.n ? `<title>${esc(a.n)}</title>` : ''}<rect width="18" height="18" rx="4" fill="${col(a.k || 'y')}" stroke="rgba(0,0,0,.18)" stroke-width=".6"/><path d="M5 6.5h8M5 9.5h8M5 12.5h5" stroke="rgba(0,0,0,.55)" stroke-width="1.2" stroke-linecap="round"/></g>`;
      if (a.t === 'ink') return `<path data-a="${a.id}" class="pv-ink${a.m ? ' mk' : ''}" d="${pathD(a.d, W, H)}" stroke="${col(a.k)}" stroke-width="${(a.w || 0.0025) * W}" fill="none" stroke-linecap="${a.m ? 'butt' : 'round'}" stroke-linejoin="round"/>`;
      return '';
    }).join('');
  }
  const repaint = pi => { const p = pages[pi - 1]; if (p) paintAnn(p); };
  const repaintAll = () => pages.forEach(p => p.done && paintAnn(p));
  const add = a => { snap(); a.id ||= uid(); a.at = new Date().toISOString(); data.ann.push(a); repaint(a.p); changed(); return a; };
  const remove = (id, quiet) => { const a = data.ann.find(x => x.id === id); if (!a) return; if (!quiet) snap(); data.ann = data.ann.filter(x => x !== a); repaint(a.p); changed(); pop.hidden = true; if (!quiet) toast('Borttagen – ⌘Z ångrar'); };

  // ---------- markera text ----------
  const selInfo = () => {
    const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return null;
    const r = s.getRangeAt(0), pe = (r.startContainer.parentElement || r.startContainer).closest?.('.pv-page'); if (!pe || !ov.contains(pe)) return null;
    const p = pages[+pe.dataset.p - 1], box = pe.getBoundingClientRect();
    const rows = mergeRows([...r.getClientRects()].filter(x => x.width > 1 && x.height > 2)
      .map(x => [r4((x.left - box.left) / box.width), r4((x.top - box.top) / box.height), r4(x.width / box.width), r4(x.height / box.height)]));
    if (!rows.length) return null;
    return { p, rows, q: s.toString().replace(/\s+/g, ' ').trim(), rect: r.getBoundingClientRect() };
  };
  const hlFrom = (si, k, s, note) => { getSelection().removeAllRanges(); selm.hidden = true; return add({ t: 'hl', s: s === 'hl' ? undefined : s, p: si.p.i, k, r: si.rows, y: si.rows[0][1], q: si.q, sc: sceneAt(si.p, si.rows[0][1]), ...(note ? { n: '' } : {}) }); };
  const onSelEnd = () => setTimeout(() => {
    const si = selInfo(); if (!si) { selm.hidden = true; return; }
    if (T.tool === 'hl') { const a = hlFrom(si, T.k, T.s); if (hover()) showPop(a, true); return; }
    if (T.tool !== 'read') return;
    // Läsläget: liten meny vid markeringen, som i Scriptation.
    selm.innerHTML = COLORS.map(([k, v, l]) => `<button data-sk="${k}" class="dot" style="--c:${v}" title="Markera ${l.toLowerCase()}" aria-label="Markera ${l.toLowerCase()}"></button>`).join('') +
      `<i></i><button data-ss="u" title="Understryk">${ic('st-u')}</button><button data-ss="s" title="Stryk över">${ic('st-s')}</button><i></i><button data-sn>${ic('note')}<span>Not</span></button><button data-sc>${ic('copy')}<span>Kopiera</span></button>`;
    selm.hidden = false;
    const host = ov.getBoundingClientRect(), mw = selm.offsetWidth;
    selm.style.left = Math.max(8, Math.min(host.width - mw - 8, si.rect.left - host.left + si.rect.width / 2 - mw / 2)) + 'px';
    let top = si.rect.top - host.top - selm.offsetHeight - 10; if (top < 56) top = si.rect.bottom - host.top + 10; selm.style.top = top + 'px';
    selm._si = si;
  }, 10);
  pagesEl.addEventListener('pointerup', onSelEnd);
  document.addEventListener('selectionchange', () => { if (!ov.isConnected) return; if (T.tool === 'read' && !hover()) { clearTimeout(selm._t); selm._t = setTimeout(onSelEnd, 350); } });
  selm.addEventListener('pointerdown', e => e.preventDefault());
  selm.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const si = selm._si; if (!si) return;
    if (b.dataset.sk) hlFrom(si, b.dataset.sk, 'hl');
    else if (b.dataset.ss) hlFrom(si, b.dataset.ss === 's' ? 'o' : 'b', b.dataset.ss);
    else if (b.hasAttribute('data-sn')) showPop(hlFrom(si, 'y', 'hl', true), true);
    else if (b.hasAttribute('data-sc')) { navigator.clipboard?.writeText(si.q).then(() => toast('Kopierat')); getSelection().removeAllRanges(); selm.hidden = true; }
  });

  // ---------- not, penna och sudd ----------
  let ink = null;
  const hitAt = (x, y) => document.elementsFromPoint(x, y).map(n => n.closest?.('[data-a]')).find(n => n && ov.contains(n));
  pagesEl.addEventListener('pointerdown', e => {
    const pe = e.target.closest('.pv-page'); if (!pe) return;
    if (e.pointerType === 'touch' && pinch) return;
    const p = pages[+pe.dataset.p - 1], box = pe.getBoundingClientRect();
    const pt = ev => [r4((ev.clientX - box.left) / box.width), r4((ev.clientY - box.top) / box.height)];
    const hit = e.target.closest('[data-a]');
    if (T.tool === 'erase') {
      e.preventDefault(); pe.setPointerCapture(e.pointerId);
      let first = true; const gone = new Set();
      const rub = ev => { const h = hitAt(ev.clientX, ev.clientY); if (h && !gone.has(h.dataset.a)) { if (first) { snap(); first = false; } gone.add(h.dataset.a); remove(h.dataset.a, true); } };
      rub(e);
      const up = () => { pe.removeEventListener('pointermove', rub); pe.removeEventListener('pointerup', up); pe.removeEventListener('pointercancel', up); if (gone.size) toast(`${gone.size} borttagna – ⌘Z ångrar`); };
      pe.addEventListener('pointermove', rub); pe.addEventListener('pointerup', up); pe.addEventListener('pointercancel', up);
      return;
    }
    if (hit && T.tool !== 'ink' && e.pointerType !== 'pen') { e.preventDefault(); showPop(data.ann.find(a => a.id === hit.dataset.a)); return; }
    if (T.tool === 'note') { e.preventDefault(); const [x, y] = pt(e); showPop(add({ t: 'note', p: p.i, x, y, k: 'y', n: '', sc: sceneAt(p, y) }), true); return; }
    if (T.tool === 'ink' || e.pointerType === 'pen') {
      e.preventDefault(); pe.setPointerCapture(e.pointerId); selm.hidden = true;
      const marker = T.m, w = marker ? 0.012 : (WIDTHS.find(x => x[0] === T.iw) || WIDTHS[1])[1], k = T.ink;
      ink = { p, pts: [pt(e)], path: document.createElementNS('http://www.w3.org/2000/svg', 'path') };
      const svg = pe.querySelector('.pv-ann'); ink.path.setAttribute('class', 'pv-ink' + (marker ? ' mk' : '')); ink.path.setAttribute('stroke', col(k)); ink.path.setAttribute('stroke-width', w * p.w); ink.path.setAttribute('fill', 'none'); ink.path.setAttribute('stroke-linecap', marker ? 'butt' : 'round'); ink.path.setAttribute('stroke-linejoin', 'round'); svg.appendChild(ink.path);
      const mv = ev => { (ev.getCoalescedEvents?.() || [ev]).forEach(c => ink.pts.push(pt(c))); ink.path.setAttribute('d', pathD(ink.pts, p.w, p.h)); };
      const up = () => { pe.removeEventListener('pointermove', mv); pe.removeEventListener('pointerup', up); pe.removeEventListener('pointercancel', up);
        let d = ink.pts.filter((q, i, a) => !i || Math.hypot(q[0] - a[i - 1][0], q[1] - a[i - 1][1]) > 0.0015);
        // Överstrykningspennan rätar ut nästan raka drag, som en riktig markeringspenna.
        if (marker && d.length > 1) { const ys = d.map(q => q[1]); if (Math.max(...ys) - Math.min(...ys) < 0.012) { const ym = r4(ys.reduce((s, v) => s + v, 0) / ys.length); d = [[d[0][0], ym], [d[d.length - 1][0], ym]]; } }
        if (d.length > 1) add({ t: 'ink', p: p.i, k, m: marker ? 1 : undefined, d, w, y: Math.min(...d.map(q => q[1])), sc: sceneAt(p, d[0][1]) }); else repaint(p.i);
        ink = null; };
      pe.addEventListener('pointermove', mv); pe.addEventListener('pointerup', up); pe.addEventListener('pointercancel', up);
    }
  });

  // ---------- ruta för en not ----------
  function showPop(a, fresh) {
    if (!a) return; selm.hidden = true;
    const p = pages[a.p - 1]; if (!p) return;
    const el = p.el.getBoundingClientRect(), host = ov.getBoundingClientRect();
    const ax = a.t === 'hl' ? a.r[0][0] : a.t === 'note' ? a.x : a.d[0][0], ay = a.t === 'hl' ? a.r[a.r.length - 1][1] + a.r[a.r.length - 1][3] : a.t === 'note' ? a.y + 0.012 : Math.max(...a.d.map(q => q[1]));
    pop._a = a;
    pop.innerHTML = `<div class="pv-ph"><b>${kindLabel(a)}</b><small>s. ${a.p}${a.sc ? ' · sc ' + esc(a.sc) : ''}</small>${a.lost ? '<em>Hittades inte i nya versionen</em>' : ''}</div>
      ${a.q ? `<blockquote style="--c:${col(a.k || 'y')}">${esc(a.q.slice(0, 280))}</blockquote>` : ''}
      <textarea rows="3" placeholder="${a.t === 'note' ? 'Skriv noten …' : 'Lägg till en kommentar (valfritt)'}">${esc(a.n || '')}</textarea>
      <div class="pv-pa">${a.t === 'hl' ? `<span class="pv-seg sm">${STYLES.map(([s, l]) => `<button data-ps="${s}" class="${(a.s || 'hl') === s ? 'on' : ''}" title="${l}" aria-label="${l}">${ic('st-' + s)}</button>`).join('')}</span>` : ''}${(a.t === 'ink' ? INKS : COLORS).map(([k, v]) => `<button data-pk="${k}" class="${(a.k || 'y') === k ? 'on' : ''}" style="--c:${v}" aria-label="Färg"></button>`).join('')}<span></span>${a.q ? `<button data-pcopy class="pv-lnk" title="Kopiera texten">${ic('copy')}</button>` : ''}<button data-pdel class="pv-del">Ta bort</button><button data-pok class="pv-ok">Klar</button></div>`;
    pop.hidden = false;
    const pw = Math.min(330, host.width - 24);
    pop.style.width = pw + 'px';
    pop.style.left = Math.max(12, Math.min(host.width - pw - 12, el.left - host.left + ax * el.width)) + 'px';
    let top = el.top - host.top + ay * el.height + 8; if (top + 240 > host.height) top = Math.max(60, el.top - host.top + (a.t === 'hl' ? a.r[0][1] : ay) * el.height - 260); pop.style.top = top + 'px';
    const ta = pop.querySelector('textarea'); let typed = false;
    ta.oninput = () => { if (!typed) { snap(); typed = true; } a.n = ta.value; changed(); repaint(a.p); };
    ta.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); pop.querySelector('[data-pok]').click(); } };
    pop.querySelectorAll('[data-pk]').forEach(b => b.onclick = () => { snap(); a.k = b.dataset.pk; repaint(a.p); changed(); pop.querySelectorAll('[data-pk]').forEach(x => x.classList.toggle('on', x === b)); });
    pop.querySelectorAll('[data-ps]').forEach(b => b.onclick = () => { snap(); a.s = b.dataset.ps === 'hl' ? undefined : b.dataset.ps; repaint(a.p); changed(); pop.querySelectorAll('[data-ps]').forEach(x => x.classList.toggle('on', x === b)); });
    pop.querySelector('[data-pcopy]')?.addEventListener('click', () => navigator.clipboard?.writeText(a.q).then(() => toast('Kopierat')));
    pop.querySelector('[data-pdel]').onclick = () => remove(a.id);
    pop.querySelector('[data-pok]').onclick = () => { pop.hidden = true; if (a.t === 'note' && !a.n?.trim()) { remove(a.id, true); hist.pop(); histBtns(); } };
    if (fresh && (a.t === 'note' || a.n === '' || hover())) setTimeout(() => ta.focus({ preventScroll: true }), 30);
  }

  // ---------- sidopanel: noter, scener, sidor ----------
  function paintSide() {
    const q = T.q.toLowerCase();
    const tabs = `<div class="pv-tabs" role="tablist">${[['notes', `Noter ${data.ann.length}`], ['scenes', 'Scener'], ['pages', 'Sidor']].map(([k, l]) => `<button data-tab="${k}" class="${T.tab === k ? 'on' : ''}" role="tab">${l}</button>`).join('')}</div>`;
    let body = '';
    if (q) {
      const hits = pages.filter(p => p.text.toLowerCase().includes(q));
      body += `<div class="pv-sh">Sökträffar · ${hits.length} sidor</div>${hits.map(p => `<button class="pv-si" data-go="${p.i}"><b>s. ${p.i}</b><span>${hl(snip(p.text, q), q)}</span></button>`).join('') || '<p class="pv-se">Inget hittat.</p>'}`;
    }
    if (T.tab === 'notes') {
      const f = T.filt, ann = sortAnn(data.ann).filter(a => f === 'all' || (f === 'lost' ? a.lost : f === 'n' ? !!a.n : a.t === f));
      const chips = [['all', 'Alla'], ['hl', 'Markeringar'], ['note', 'Noter'], ['ink', 'Ritningar'], ['n', 'Med kommentar'], ...(data.ann.some(a => a.lost) ? [['lost', 'Hittades inte']] : [])];
      body += `<div class="pv-chips">${chips.map(([k, l]) => `<button data-filt="${k}" class="${f === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
      let last = null;
      body += ann.map(a => { const g = a.sc ? 'Scen ' + a.sc : 'Sida ' + a.p; const h = g !== last ? `<div class="pv-sh">${esc(g)}</div>` : ''; last = g;
        return h + `<button class="pv-si${a.lost ? ' lost' : ''}" data-go="${a.p}" data-id="${a.id}"><i style="--c:${col(a.k || 'y')}" class="pv-k ${a.t} ${a.s || ''}"></i><b>s. ${a.p} · ${kindLabel(a)}</b><span>${esc(a.n || a.q || kindLabel(a))}</span>${a.n && a.q ? `<small>”${esc(a.q.slice(0, 90))}”</small>` : ''}</button>`; }).join('')
        || `<p class="pv-se">${data.ann.length ? 'Inget med det filtret.' : 'Markera text i läsläget, sätt en not eller rita. Allt hamnar här och i anteckningen.'}</p>`;
    } else if (T.tab === 'scenes') {
      const sc = pages.flatMap(p => p.scenes.map(s => ({ ...s, p: p.i })));
      const cnt = {}; data.ann.forEach(a => { if (a.sc) cnt[a.sc] = (cnt[a.sc] || 0) + 1; });
      body += sc.length ? sc.map(s => `<button class="pv-si sc" data-go="${s.p}" data-y="${s.y}"><b>${esc(s.sc)}</b><span>${esc(s.h.replace(/^\s*\d+[A-Za-z]{0,2}[.\s]+/, ''))}</span><small>s. ${s.p}${cnt[s.sc] ? ` · ${cnt[s.sc]} noter` : ''}</small></button>`).join('')
        : `<p class="pv-se">${pages.some(p => p.info) ? 'Hittade inga scenrubriker (som "12 INT. KÖK – DAG").' : 'Letar efter scener …'}</p>`;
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
      if (a) setTimeout(() => showPop(a), 500);
      if (!wide()) { T.side = false; ov.classList.remove('side'); }
    });
  }
  const snip = (t, q) => { const i = t.toLowerCase().indexOf(q); return (i > 30 ? '…' : '') + t.slice(Math.max(0, i - 30), i + q.length + 50) + '…'; };
  const hl = (t, q) => { const i = t.toLowerCase().indexOf(q); return i < 0 ? esc(t) : esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + q.length)) + '</mark>' + esc(t.slice(i + q.length)); };

  // ---------- sök: träffar på sidan, nästa/föregående ----------
  let hits = [];
  function markHits(p) {
    p.el.querySelectorAll('.textLayer .pv-hit').forEach(s => s.classList.remove('pv-hit', 'cur'));
    if (!T.q) return; const q = T.q.toLowerCase();
    p.el.querySelectorAll('.textLayer span').forEach(s => { if (!s.children.length && s.textContent.toLowerCase().includes(q)) s.classList.add('pv-hit'); });
  }
  const qi = $('[data-q]'), qn = $('[data-qn]');
  const countHits = () => { const q = T.q.toLowerCase(); hits = []; if (!q) return; pages.forEach(p => { const t = p.text.toLowerCase(); let i = t.indexOf(q), n = 0; while (i >= 0) { hits.push({ p: p.i, n: n++ }); i = t.indexOf(q, i + q.length); } }); };
  const showHit = async d => {
    if (!hits.length) return; T.hit = (T.hit + d + hits.length) % hits.length; const h = hits[T.hit];
    qn.textContent = `${T.hit + 1}/${hits.length}`;
    const p = pages[h.p - 1]; goTo(h.p, 0);
    await new Promise(r => setTimeout(r, 380)); await render(p); markHits(p);
    ov.querySelectorAll('.pv-hit.cur').forEach(s => s.classList.remove('cur'));
    const sp = [...p.el.querySelectorAll('.pv-hit')][h.n] || p.el.querySelector('.pv-hit');
    if (sp) { sp.classList.add('cur'); sp.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  };
  qi.oninput = () => { clearTimeout(qi._t); qi._t = setTimeout(() => {
    T.q = qi.value.trim(); T.hit = -1; countHits();
    qn.textContent = T.q ? (hits.length ? `${hits.length}` : '0') : ''; $('[data-qp]').hidden = $('[data-qnx]').hidden = !hits.length;
    if (T.q && !T.side && wide()) { T.side = true; ov.classList.add('side'); }
    pages.forEach(p => p.done && markHits(p)); paintSide(); }, 200); };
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
      const [x0, , , y1] = src.view, W = src.w, H = src.h;
      const X = nx => x0 + nx * W, Y = ny => y1 - ny * H, c = rgb(col(a.k || 'y'));
      if (a.t === 'hl') a.r.forEach(([x, y, w, h]) => {
        if (a.s === 'u') pg.drawRectangle({ x: X(x), y: Y(y + h * 0.99), width: w * W, height: Math.max(0.8, h * 0.09 * H), color: c });
        else if (a.s === 's') pg.drawRectangle({ x: X(x), y: Y(y + h * 0.57), width: w * W, height: Math.max(0.8, h * 0.09 * H), color: c });
        else pg.drawRectangle({ x: X(x), y: Y(y + h), width: w * W, height: h * H, color: c, opacity: 0.38, blendMode: P.BlendMode.Multiply });
      });
      if (a.t === 'ink') pg.drawSvgPath(pathD(a.d, W, H), { x: x0, y: y1, borderColor: rgb(col(a.k)), borderWidth: (a.w || 0.0025) * W, borderOpacity: a.m ? 0.4 : 1, borderLineCap: a.m ? P.LineCapStyle.Butt : P.LineCapStyle.Round });
      if (num.has(a.id)) {
        const nx = a.t === 'note' ? a.x : a.t === 'hl' ? 0.955 : a.d[0][0], ny = a.t === 'note' ? a.y : a.t === 'hl' ? a.r[0][1] + a.r[0][3] / 2 : a.d[0][1];
        pg.drawCircle({ x: X(nx), y: Y(ny), size: 7, color: rgb(a.t === 'note' ? col(a.k || 'y') : '#1C1C1E'), borderColor: P.rgb(1, 1, 1), borderWidth: 0.8 });
        const t = String(num.get(a.id)), tw = bold.widthOfTextAtSize(t, 7.5);
        pg.drawText(t, { x: X(nx) - tw / 2, y: Y(ny) - 2.6, size: 7.5, font: bold, color: a.t === 'note' ? P.rgb(0, 0, 0) : P.rgb(1, 1, 1) });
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
    const file = new File([blob], outName(), { type: 'application/pdf' });
    if (!hover() && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: outName() }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = outName(); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast('PDF:en med noter är nedladdad');
  }

  // ---------- flytta noterna till en ny version ----------
  async function newVersion() {
    let file; try { file = await o.pickFile(); } catch { return; } if (!file) return;
    toast('Hämtar ' + file.name + ' …');
    const oldPages = pages.map(p => ({ i: p.i, scenes: p.scenes, info: p.info }));
    // Se till att den gamla versionen är genomläst (scener behövs för att placera noter och ritningar).
    let buf; try { buf = await o.fileBytes(file.id); } catch (e) { return toast('Kunde inte hämta – ' + (e.message || e)); }
    snap();
    const before = data.ann.map(a => ({ ...a }));
    pop.hidden = true;
    try { await load(buf); } catch (e) { return toast('Kunde inte öppna den nya PDF:en – ' + (e.message || e)); }
    toast('Letar upp noterna i den nya versionen …');
    for (const p of pages) if (!p.info) { try { const a = await analyze(p.pg, L); p.info = a; p.scenes = a.scenes; p.text = a.text; } catch {} }
    const scNew = {}; pages.forEach(p => p.scenes.forEach(s => { scNew[s.sc] ||= { p: p.i, y: s.y }; }));
    const scOld = {}; oldPages.forEach(p => p.scenes.forEach(s => { scOld[s.sc] ||= { p: p.i, y: s.y }; }));
    const place = (pp, yy) => { while (yy > 1 && pp < pages.length) { yy -= 1; pp++; } while (yy < 0 && pp > 1) { yy += 1; pp--; } return [pp, r4(Math.max(0, Math.min(0.98, yy)))]; };
    let found = 0, moved = 0, lost = 0;
    data.ann = before.map(a0 => {
      const a = { ...a0 }; delete a.lost;
      if (a.t === 'hl' && a.q) {
        const q = normQ(a.q); let best = null;
        pages.forEach(p => { const t = p.info?.norm || ''; let i = t.indexOf(q); while (i >= 0) { const sc = sceneAtNew(p.i, i); const cost = Math.abs(p.i - a.p) + (a.sc && sc !== a.sc ? 50 : 0); if (!best || cost < best.cost) best = { p, i, cost }; i = t.indexOf(q, i + 1); } });
        if (!best && q.length > 24) { const part = q.slice(0, 24); pages.forEach(p => { const t = p.info?.norm || ''; const i = t.indexOf(part); if (i >= 0 && (!best || Math.abs(p.i - a.p) < best.cost)) best = { p, i, cost: Math.abs(p.i - a.p), part: true }; }); }
        if (best) { const r = rectsFor(best.p.info, best.i, best.i + (best.part ? 24 : q.length), L); if (r.length) { a.p = best.p.i; a.r = r; a.y = r[0][1]; a.sc = sceneOf(best.p.i, r[0][1]) || a.sc; found++; return a; } }
        lost++; a.lost = 1; return a;
      }
      // Noter och ritningar följer sin scen.
      const so = a.sc && scOld[a.sc], sn = a.sc && scNew[a.sc];
      if (so && sn) {
        const dy = (a.p + (a.t === 'note' ? a.y : a.y ?? 0)) - (so.p + so.y);
        const [np, ny] = place(sn.p, sn.y + dy);
        if (a.t === 'ink') { const d = ny - (a.y ?? 0); a.d = a.d.map(([x, y]) => [x, r4(y + d)]); }
        a.p = np; a.y = ny; moved++; return a;
      }
      if (a.p > pages.length) { a.p = pages.length; }
      if (a.sc) { a.lost = 1; lost++; } else moved++;
      return a;
    });
    function sceneAtNew(pi, ci) { const p = pages[pi - 1], m = p.info?.map[ci]; if (!m) return ''; const it = p.info.items[m[0]]; const tx = L.Util.transform(p.info.vpT, it.transform); return sceneOf(pi, tx[5] / p.info.H); }
    function sceneOf(pi, y) { return sceneAt(pages[pi - 1], y); }
    (data.prev ||= []).push({ file: data.file, name: data.name, at: new Date().toISOString().slice(0, 10) });
    data.file = file.id; data.name = file.name;
    $('[data-ttl]').textContent = file.name.replace(/\.pdf$/i, '');
    repaintAll(); changed(); o.onSave?.(data);
    T.filt = lost ? 'lost' : 'all'; T.tab = 'notes'; T.side = true; ov.classList.add('side'); paintSide();
    toast(`${found + moved} av ${before.length} noter flyttade till ${file.name}${lost ? ` · ${lost} hittades inte (visas i listan)` : ''} · ⌘Z ångrar`);
    hist[hist.length - 1] = JSON.stringify(before);
  }

  $('[data-n]').textContent = data.ann.length;
  paintCols(); histBtns();
  try { await load(o.bytes || await (await fetch(o.url)).arrayBuffer()); }
  catch (e) { $('[data-info]').textContent = 'Kunde inte öppna PDF:en – ' + (e.message || e); }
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
