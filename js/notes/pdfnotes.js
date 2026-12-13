/* KC-anteckningar: PDF-noter som i Scriptation. Man öppnar ett manus eller en annan PDF från Drive (eller datorn),
   markerar text, sätter noter och ritar med Apple Pencil. Själva PDF:en ändras aldrig. Noterna sparas i en vanlig
   KC-anteckning: ett ```kcpdf-block med koordinaterna och en läsbar lista "Noter i PDF:en", så att de går att söka på
   och kopplas till projektet med #TAGG. Scener hittas i manusets scenrubriker ("12 INT. KÖK – DAG"). */

const V = '4.10.38';
let lib = null;
async function pdfjs() {
  if (lib) return lib;
  lib = await import(/* @vite-ignore */ `https://cdn.jsdelivr.net/npm/pdfjs-dist@${V}/build/pdf.min.mjs`);
  lib.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${V}/build/pdf.worker.min.mjs`;
  return lib;
}
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r4 = n => Math.round(n * 10000) / 10000;
const uid = () => Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5);

export const COLORS = [['y', '#FFD60A', 'Gul'], ['g', '#30D158', 'Grön'], ['b', '#64D2FF', 'Blå'], ['p', '#FF6FB5', 'Rosa'], ['o', '#FF9F0A', 'Orange']];
export const INKS = [['r', '#FF3B30'], ['k', '#1C1C1E'], ['b', '#2F6BFF'], ['g', '#00B386']];
const col = k => (COLORS.find(c => c[0] === k) || INKS.find(c => c[0] === k) || COLORS[0])[1];

// ---------- anteckningen: kcpdf-block + läsbar lista ----------
const BLOCK = /```kcpdf\n([\s\S]*?)\n```/;
export function readMd(md) { const m = BLOCK.exec(md || ''); if (!m) return null; try { return JSON.parse(m[1]); } catch { return null; } }
export const LIST_H = '## Noter i PDF:en';
const kindLabel = { hl: 'Markering', note: 'Not', ink: 'Ritning' };
export function listMd(data) {
  const ann = [...(data.ann || [])].sort((a, b) => a.p - b.p || (a.y ?? 0) - (b.y ?? 0));
  if (!ann.length) return `${LIST_H}\n\nInga noter än. Öppna PDF:en och markera, skriv eller rita.\n`;
  return `${LIST_H}\n\n` + ann.map(a => {
    const where = `s. ${a.p}${a.sc ? ' · sc ' + a.sc : ''}`;
    const q = a.q ? ` ”${a.q.replace(/\s+/g, ' ').slice(0, 160)}”` : '';
    const n = a.n ? ` – ${a.n.replace(/\s+/g, ' ')}` : '';
    return `- **${where}** ${kindLabel[a.t] || ''}${q}${n}`;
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

// ---------- scener ----------
const SC1 = /^\s*(\d{1,4}[A-Za-z]{0,2})[.\s]+\s*(INT|EXT|I\/E|INT\/EXT|EXT\/INT)\b/i;
const SC2 = /^\s*(INT|EXT|I\/E|INT\/EXT|EXT\/INT)\b.*?\s(\d{1,4}[A-Za-z]{0,2})\s*$/i;
async function scenesOf(page) {
  const tc = await page.getTextContent(), vp = page.getViewport({ scale: 1 });
  const rows = new Map();
  tc.items.forEach(it => { if (!it.str?.trim()) return; const y = Math.round(it.transform[5]); const k = [...rows.keys()].find(z => Math.abs(z - y) < 3) ?? y; const r = rows.get(k) || []; r.push(it); rows.set(k, r); });
  const out = [];
  rows.forEach((items, y) => {
    const line = items.sort((a, b) => a.transform[4] - b.transform[4]).map(i => i.str).join(' ');
    const m = SC1.exec(line) || SC2.exec(line);
    if (m) out.push({ y: r4(1 - y / vp.height), sc: (SC1.test(line) ? m[1] : m[2]).toUpperCase() });
  });
  return { scenes: out.sort((a, b) => a.y - b.y), text: tc.items.map(i => i.str).join(' ') };
}

// ---------- visaren ----------
/** Öppnar PDF:en i helskärm. o = { url (blob/http), data, title, onSave(data), onClose(data), toast } */
export async function open(o) {
  const data = { v: 1, ann: [], ...o.data }; data.ann ||= [];
  const ov = document.createElement('div'); ov.className = 'kpv'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'PDF-noter');
  const T = { tool: 'read', k: 'y', ink: 'r', side: matchMedia('(min-width: 900px)').matches, q: '' };
  ov.innerHTML = `<header class="pv-top">
      <button class="pv-b pv-done" data-close>Klar</button>
      <div class="pv-title"><b>${esc(o.title || data.name || 'PDF')}</b><small data-info>Hämtar …</small></div>
      <div class="pv-tools" role="toolbar" aria-label="Verktyg">
        <button data-tool="read" class="on" title="Läs och bläddra">${ic('read')}<span>Läs</span></button>
        <button data-tool="hl" title="Markera text">${ic('hl')}<span>Markera</span></button>
        <button data-tool="note" title="Sätt en not">${ic('note')}<span>Not</span></button>
        <button data-tool="ink" title="Rita (Apple Pencil ritar alltid)">${ic('ink')}<span>Penna</span></button>
        <button data-tool="erase" title="Sudda – tryck på en not">${ic('erase')}<span>Sudd</span></button>
      </div>
      <div class="pv-cols" data-cols></div>
      <label class="pv-q">${ic('search')}<input data-q placeholder="Sök i PDF:en" aria-label="Sök i PDF:en"></label>
      <button class="pv-b pv-sideb" data-side title="Visa noterna">${ic('list')}<span data-n>0</span></button>
    </header>
    <div class="pv-main"><div class="pv-pages" data-pages></div><aside class="pv-side" data-sidebar></aside></div>
    <div class="pv-pop" data-pop hidden></div>`;
  document.body.appendChild(ov); document.documentElement.classList.add('pv-open');
  const $ = s => ov.querySelector(s), pagesEl = $('[data-pages]'), side = $('[data-sidebar]'), pop = $('[data-pop]');
  ov.classList.toggle('side', T.side);

  let saveT = null;
  const changed = () => { clearTimeout(saveT); saveT = setTimeout(() => o.onSave?.(data), 1200); paintSide(); $('[data-n]').textContent = data.ann.length; };
  const close = () => { clearTimeout(saveT); ov.remove(); document.documentElement.classList.remove('pv-open'); document.removeEventListener('keydown', onKey, true); o.onClose?.(data); };
  $('[data-close]').onclick = close;
  const onKey = e => { if (e.key === 'Escape') { if (!pop.hidden) { pop.hidden = true; return; } e.preventDefault(); close(); } };
  document.addEventListener('keydown', onKey, true);

  // Verktyg och färger
  const paintCols = () => {
    const c = $('[data-cols]');
    c.innerHTML = T.tool === 'hl' ? COLORS.map(([k, v, l]) => `<button data-k="${k}" class="${T.k === k ? 'on' : ''}" style="--c:${v}" title="${l}" aria-label="${l}"></button>`).join('')
      : T.tool === 'ink' ? INKS.map(([k, v]) => `<button data-ink="${k}" class="${T.ink === k ? 'on' : ''}" style="--c:${v}" aria-label="Färg"></button>`).join('') : '';
    c.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { T.k = b.dataset.k; paintCols(); });
    c.querySelectorAll('[data-ink]').forEach(b => b.onclick = () => { T.ink = b.dataset.ink; paintCols(); });
  };
  ov.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => {
    T.tool = b.dataset.tool; ov.dataset.tool = T.tool;
    ov.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x === b)); paintCols();
    o.toast?.({ read: 'Läs: bläddra och tryck på noter', hl: 'Markera: dra över texten', note: 'Not: tryck där noten ska sitta', ink: 'Penna: rita med fingret, musen eller pennan', erase: 'Sudd: tryck på det som ska bort' }[T.tool]);
  });
  ov.dataset.tool = 'read';
  $('[data-side]').onclick = () => { T.side = !T.side; ov.classList.toggle('side', T.side); };

  // Ladda PDF:en
  let doc;
  try {
    const L = await pdfjs();
    const buf = o.bytes || await (await fetch(o.url)).arrayBuffer();
    doc = await L.getDocument({ data: new Uint8Array(buf) }).promise;
  } catch (e) { $('[data-info]').textContent = 'Kunde inte öppna PDF:en – ' + (e.message || e); return { close }; }
  const L = lib;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i), vp = pg.getViewport({ scale: 1 });
    const el = document.createElement('div'); el.className = 'pv-page'; el.dataset.p = i;
    el.style.aspectRatio = `${vp.width} / ${vp.height}`;
    el.innerHTML = `<canvas></canvas><div class="textLayer"></div><svg class="pv-ann" viewBox="0 0 ${vp.width} ${vp.height}" preserveAspectRatio="none"></svg><span class="pv-pn">${i}</span>`;
    pagesEl.appendChild(el);
    pages.push({ i, pg, w: vp.width, h: vp.height, el, done: 0, scenes: [], text: '' });
  }
  $('[data-info]').textContent = `${doc.numPages} sidor`;
  // Scener och text för sök (i bakgrunden).
  (async () => { for (const p of pages) { try { Object.assign(p, await scenesOf(p.pg)); } catch {} } paintSide(); })();

  const render = async p => {
    const width = p.el.clientWidth; if (!width || p.done === width) return; p.done = width;
    const scale = width / p.w, dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const vp = p.pg.getViewport({ scale });
    const cv = p.el.querySelector('canvas'); cv.width = Math.floor(vp.width * dpr); cv.height = Math.floor(vp.height * dpr);
    await p.pg.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise.catch(() => {});
    const tl = p.el.querySelector('.textLayer'); tl.innerHTML = '';
    tl.style.setProperty('--scale-factor', scale); tl.style.setProperty('--total-scale-factor', scale);
    try { await new L.TextLayer({ textContentSource: p.pg.streamTextContent(), container: tl, viewport: vp }).render(); } catch {}
    paintAnn(p);
  };
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) render(pages[+e.target.dataset.p - 1]); }), { root: pagesEl, rootMargin: '600px 0px' });
  pages.forEach(p => io.observe(p.el));
  new ResizeObserver(() => pages.forEach(p => { if (p.done && p.el.clientWidth !== p.done) { const r = p.el.getBoundingClientRect(); if (r.bottom > -800 && r.top < innerHeight + 800) render(p); else p.done = 0; } })).observe(pagesEl);

  const sceneAt = (p, y) => {
    let sc = ''; for (const q of pages) { if (q.i > p.i) break; for (const s of q.scenes) { if (q.i < p.i || s.y <= y + 0.01) sc = s.sc; } }
    return sc;
  };

  // ---------- annoteringar ----------
  function paintAnn(p) {
    const svg = p.el.querySelector('.pv-ann'), W = p.w, H = p.h;
    svg.innerHTML = data.ann.filter(a => a.p === p.i).map(a => {
      if (a.t === 'hl') return `<g data-a="${a.id}" class="pv-hl">${a.r.map(([x, y, w, h]) => `<rect x="${x * W}" y="${y * H}" width="${w * W}" height="${h * H}" rx="1.5" fill="${col(a.k)}"/>`).join('')}${a.n ? `<circle cx="${(a.r[0][0] + a.r[0][2]) * W + 4}" cy="${a.r[0][1] * H}" r="3.5" fill="${col(a.k)}" stroke="#fff" stroke-width="1"/>` : ''}</g>`;
      if (a.t === 'note') return `<g data-a="${a.id}" class="pv-nt" transform="translate(${a.x * W - 9} ${a.y * H - 9})"><rect width="18" height="18" rx="4" fill="${col(a.k || 'y')}" stroke="rgba(0,0,0,.18)" stroke-width=".6"/><path d="M5 6.5h8M5 9.5h8M5 12.5h5" stroke="rgba(0,0,0,.55)" stroke-width="1.2" stroke-linecap="round"/></g>`;
      if (a.t === 'ink') return `<path data-a="${a.id}" class="pv-ink" d="${a.d.map((pt, i) => (i ? 'L' : 'M') + (pt[0] * W).toFixed(1) + ' ' + (pt[1] * H).toFixed(1)).join('')}" stroke="${col(a.k)}" stroke-width="${(a.w || 0.0025) * W}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
      return '';
    }).join('');
  }
  const repaint = pi => paintAnn(pages[pi - 1]);
  const add = a => { a.id ||= uid(); a.at = new Date().toISOString(); data.ann.push(a); repaint(a.p); changed(); return a; };
  const remove = id => { const a = data.ann.find(x => x.id === id); if (!a) return; data.ann = data.ann.filter(x => x !== a); repaint(a.p); changed(); pop.hidden = true; o.toast?.('Borttagen'); };

  // Markera: dra över text i textlagret.
  pagesEl.addEventListener('pointerup', () => setTimeout(() => {
    if (T.tool !== 'hl') return;
    const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return;
    const r = s.getRangeAt(0), pe = (r.startContainer.parentElement || r.startContainer).closest?.('.pv-page'); if (!pe) return;
    const p = pages[+pe.dataset.p - 1], box = pe.getBoundingClientRect();
    const rects = [...r.getClientRects()].filter(x => x.width > 1 && x.height > 2)
      .map(x => [r4((x.left - box.left) / box.width), r4((x.top - box.top) / box.height), r4(x.width / box.width), r4(x.height / box.height)]);
    // Slå ihop rutor på samma rad.
    const rows = []; rects.sort((a, b) => a[1] - b[1] || a[0] - b[0]).forEach(q => { const z = rows.find(w => Math.abs(w[1] - q[1]) < 0.004 && q[0] <= w[0] + w[2] + 0.01); if (z) { const e = Math.max(z[0] + z[2], q[0] + q[2]); z[0] = Math.min(z[0], q[0]); z[2] = r4(e - z[0]); z[3] = Math.max(z[3], q[3]); } else rows.push([...q]); });
    const q = s.toString().trim(); s.removeAllRanges();
    if (!rows.length) return;
    const a = add({ t: 'hl', p: p.i, k: T.k, r: rows, y: rows[0][1], q, sc: sceneAt(p, rows[0][1]) });
    showPop(a, true);
  }, 10));

  // Not, penna och sudd på sidan.
  let ink = null;
  pagesEl.addEventListener('pointerdown', e => {
    const pe = e.target.closest('.pv-page'); if (!pe) return;
    const p = pages[+pe.dataset.p - 1], box = pe.getBoundingClientRect();
    const pt = ev => [r4((ev.clientX - box.left) / box.width), r4((ev.clientY - box.top) / box.height)];
    const hit = e.target.closest('[data-a]');
    if (T.tool === 'erase') { if (hit) { e.preventDefault(); remove(hit.dataset.a); } return; }
    if (hit && T.tool !== 'ink' && e.pointerType !== 'pen') { e.preventDefault(); showPop(data.ann.find(a => a.id === hit.dataset.a)); return; }
    if (T.tool === 'note') { e.preventDefault(); const [x, y] = pt(e); showPop(add({ t: 'note', p: p.i, x, y, k: 'y', n: '', sc: sceneAt(p, y) }), true); return; }
    if (T.tool === 'ink' || e.pointerType === 'pen') {
      e.preventDefault(); pe.setPointerCapture(e.pointerId);
      ink = { p, pts: [pt(e)], path: document.createElementNS('http://www.w3.org/2000/svg', 'path') };
      const svg = pe.querySelector('.pv-ann'); ink.path.setAttribute('stroke', col(T.ink)); ink.path.setAttribute('stroke-width', 0.0025 * p.w); ink.path.setAttribute('fill', 'none'); ink.path.setAttribute('stroke-linecap', 'round'); ink.path.setAttribute('stroke-linejoin', 'round'); svg.appendChild(ink.path);
      const mv = ev => { (ev.getCoalescedEvents?.() || [ev]).forEach(c => ink.pts.push(pt(c))); ink.path.setAttribute('d', ink.pts.map((q, i) => (i ? 'L' : 'M') + q[0] * p.w + ' ' + q[1] * p.h).join('')); };
      const up = () => { pe.removeEventListener('pointermove', mv); pe.removeEventListener('pointerup', up); pe.removeEventListener('pointercancel', up);
        const d = ink.pts.filter((q, i, a) => !i || Math.hypot(q[0] - a[i - 1][0], q[1] - a[i - 1][1]) > 0.0015);
        if (d.length > 1) add({ t: 'ink', p: p.i, k: T.ink, d, w: 0.0025, y: Math.min(...d.map(q => q[1])), sc: sceneAt(p, d[0][1]) }); else repaint(p.i);
        ink = null; };
      pe.addEventListener('pointermove', mv); pe.addEventListener('pointerup', up); pe.addEventListener('pointercancel', up);
    }
  });
  // Pennan ska inte scrolla sidan när man ritar.
  pagesEl.addEventListener('touchmove', e => { if (ink) e.preventDefault(); }, { passive: false });

  // Ruta för att skriva en not, byta färg eller ta bort.
  function showPop(a, fresh) {
    if (!a) return;
    const p = pages[a.p - 1], el = p.el.getBoundingClientRect(), host = ov.getBoundingClientRect();
    const ax = a.t === 'hl' ? a.r[0][0] : a.t === 'note' ? a.x : a.d[0][0], ay = a.t === 'hl' ? a.r[a.r.length - 1][1] + a.r[a.r.length - 1][3] : a.t === 'note' ? a.y + 0.012 : Math.max(...a.d.map(q => q[1]));
    pop.innerHTML = `<div class="pv-ph"><b>${{ hl: 'Markering', note: 'Not', ink: 'Ritning' }[a.t]}</b><small>s. ${a.p}${a.sc ? ' · sc ' + esc(a.sc) : ''}</small></div>
      ${a.q ? `<blockquote>${esc(a.q.slice(0, 280))}</blockquote>` : ''}
      <textarea rows="3" placeholder="${a.t === 'note' ? 'Skriv noten …' : 'Lägg till en kommentar (valfritt)'}">${esc(a.n || '')}</textarea>
      <div class="pv-pa">${a.t === 'ink' ? '' : COLORS.map(([k, v, l]) => `<button data-pk="${k}" class="${(a.k || 'y') === k ? 'on' : ''}" style="--c:${v}" aria-label="${l}"></button>`).join('')}<span></span><button data-pdel class="pv-del">Ta bort</button><button data-pok class="pv-ok">Klar</button></div>`;
    pop.hidden = false;
    const pw = Math.min(320, host.width - 24);
    pop.style.width = pw + 'px';
    pop.style.left = Math.max(12, Math.min(host.width - pw - 12, el.left - host.left + ax * el.width)) + 'px';
    let top = el.top - host.top + ay * el.height + 8; if (top + 230 > host.height) top = Math.max(60, top - 260); pop.style.top = top + 'px';
    const ta = pop.querySelector('textarea');
    ta.oninput = () => { a.n = ta.value; changed(); };
    pop.querySelectorAll('[data-pk]').forEach(b => b.onclick = () => { a.k = b.dataset.pk; repaint(a.p); changed(); pop.querySelectorAll('[data-pk]').forEach(x => x.classList.toggle('on', x === b)); });
    pop.querySelector('[data-pdel]').onclick = () => remove(a.id);
    pop.querySelector('[data-pok]').onclick = () => { pop.hidden = true; if (a.t === 'note' && !a.n?.trim()) remove(a.id); };
    if (fresh && (a.t === 'note' || matchMedia('(hover: hover)').matches)) setTimeout(() => ta.focus({ preventScroll: true }), 30);
  }
  pagesEl.addEventListener('scroll', () => { if (!pop.hidden && !pop.contains(document.activeElement)) pop.hidden = true; }, { passive: true });

  // Sidopanel: alla noter i ordning, per scen.
  function paintSide() {
    const ann = [...data.ann].sort((a, b) => a.p - b.p || (a.y ?? 0) - (b.y ?? 0));
    const q = T.q.toLowerCase();
    const hits = q ? pages.filter(p => p.text.toLowerCase().includes(q)) : [];
    side.innerHTML = `${q ? `<div class="pv-sh">Sökträffar · ${hits.length} sidor</div>${hits.map(p => `<button class="pv-si" data-go="${p.i}"><b>s. ${p.i}</b><span>${esc(snip(p.text, q))}</span></button>`).join('') || '<p class="pv-se">Inget hittat.</p>'}` : ''}
      <div class="pv-sh">Noter · ${ann.length}</div>
      ${ann.map(a => `<button class="pv-si" data-go="${a.p}" data-id="${a.id}"><i style="--c:${col(a.k || 'y')}" class="pv-k ${a.t}"></i><b>s. ${a.p}${a.sc ? ' · sc ' + esc(a.sc) : ''}</b><span>${esc(a.n || a.q || kindLabel[a.t])}</span>${a.n && a.q ? `<small>”${esc(a.q.slice(0, 90))}”</small>` : ''}</button>`).join('') || '<p class="pv-se">Markera text, sätt en not eller rita. Allt hamnar här och i anteckningen.</p>'}`;
    side.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const p = pages[+b.dataset.go - 1]; p.el.scrollIntoView({ behavior: 'smooth', block: 'start' }); const a = data.ann.find(x => x.id === b.dataset.id); if (a) setTimeout(() => showPop(a), 450); if (!matchMedia('(min-width: 900px)').matches) { T.side = false; ov.classList.remove('side'); } });
  }
  const snip = (t, q) => { const i = t.toLowerCase().indexOf(q); return (i > 30 ? '…' : '') + t.slice(Math.max(0, i - 30), i + q.length + 50) + '…'; };
  const qi = $('[data-q]');
  qi.oninput = () => { clearTimeout(qi._t); qi._t = setTimeout(() => { T.q = qi.value.trim(); if (T.q && !T.side) { T.side = true; ov.classList.add('side'); } paintSide(); }, 200); };
  qi.onkeydown = e => { if (e.key === 'Enter') side.querySelector('[data-go]')?.click(); };
  $('[data-n]').textContent = data.ann.length;
  paintSide(); paintCols();
  return { close };
}

function ic(n) {
  const d = {
    read: '<path d="M4 5.5C6.5 4 9.5 4 12 5.5 14.5 4 17.5 4 20 5.5V19c-2.5-1.5-5.5-1.5-8 0-2.5-1.5-5.5-1.5-8 0z"/><path d="M12 5.5V19"/>',
    hl: '<path d="m9 15 7.5-7.5a2.1 2.1 0 0 0-3-3L6 12l-1 4z"/><path d="M4 20h16" stroke-width="2.4" stroke="#FFD60A"/>',
    note: '<path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5M8 9h8M8 12.5h5"/>',
    ink: '<path d="M4 20c3-1 4-5 7-6s3 3 6 1 3-6 3-6"/><path d="m15 4 5 5"/>',
    erase: '<path d="m7 20 13-13-4-4L3 16l4 4h13"/><path d="m9.5 9.5 5 5"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  }[n];
  return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
}
