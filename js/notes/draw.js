/* KC-anteckningar: ritning och handskrift (Apple Pencil, finger, mus).
   En ritning är JSON: { v: 1, h: höjd, s: [ { t: verktyg, c: färg, w: bredd, p: [x, y, tryck, x, y, tryck, …] } ] }
   Koordinaterna är i en logisk bredd på 1000, så att ritningen skalar med anteckningens bredd. */

export const W = 1000;
const coal = e => { const l = e.getCoalescedEvents?.(); return l && l.length ? l : [e]; };
const scroller = el => { let n = el.parentElement; while (n && n !== document.body) { const o = getComputedStyle(n).overflowY; if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n; n = n.parentElement; } return document.scrollingElement; };
export const TOOLS = [
  { k: 'pen', name: 'Penna', w: [2.2, 3.6, 6] },
  { k: 'marker', name: 'Märkpenna', w: [14, 22, 34] },
  { k: 'pencil', name: 'Blyerts', w: [1.6, 2.6, 4] },
  { k: 'eraser', name: 'Sudd', w: [14, 26, 44] },
];
export const COLORS = ['#1C1C1E', '#2F6FDE', '#D64545', '#2E9E5B', '#E8B10E', '#8E5BD6'];
const INK = '#1C1C1E';
const dark = () => matchMedia('(prefers-color-scheme: dark)').matches;
const shade = c => (dark() && c.toUpperCase() === INK ? '#F2F2F2' : c);

export function parse(json) {
  try { const d = JSON.parse(json); if (d && Array.isArray(d.s)) return { v: 1, h: Math.max(160, Number(d.h) || 300), s: d.s }; } catch {}
  return { v: 1, h: 300, s: [] };
}
export const serialize = d => JSON.stringify({ v: 1, h: Math.round(d.h), s: d.s });

/** Ritar en linje med tryckkänslig bredd och mjuka kurvor. */
function stroke(ctx, st, k) {
  const p = st.p; if (p.length < 3) return;
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = shade(st.c);
  ctx.lineCap = ctx.lineJoin = 'round';
  if (st.t === 'marker') { ctx.globalAlpha = 0.32; if (!dark()) ctx.globalCompositeOperation = 'multiply'; ctx.lineCap = 'butt'; }
  if (st.t === 'pencil') ctx.globalAlpha = 0.78;
  const n = p.length / 3;
  if (n === 1) { ctx.beginPath(); ctx.arc(p[0] * k, p[1] * k, st.w * k * 0.5, 0, Math.PI * 2); ctx.fill(); ctx.restore(); return; }
  if (st.t === 'marker') {
    ctx.lineWidth = st.w * k; ctx.beginPath(); ctx.moveTo(p[0] * k, p[1] * k);
    for (let i = 1; i < n - 1; i++) { const mx = (p[i * 3] + p[i * 3 + 3]) / 2, my = (p[i * 3 + 1] + p[i * 3 + 4]) / 2; ctx.quadraticCurveTo(p[i * 3] * k, p[i * 3 + 1] * k, mx * k, my * k); }
    ctx.lineTo(p[(n - 1) * 3] * k, p[(n - 1) * 3 + 1] * k); ctx.stroke(); ctx.restore(); return;
  }
  // Penna och blyerts: varje del med egen bredd efter trycket.
  let px = p[0], py = p[1];
  for (let i = 1; i < n; i++) {
    const x = p[i * 3], y = p[i * 3 + 1], pr = p[i * 3 + 2] || 0.5;
    const mx = (px + x) / 2, my = (py + y) / 2;
    ctx.lineWidth = Math.max(0.6, st.w * (st.t === 'pencil' ? 0.6 + pr * 0.7 : 0.45 + pr * 1.1)) * k;
    ctx.beginPath(); ctx.moveTo(px * k, py * k); ctx.quadraticCurveTo(px * k, py * k, mx * k, my * k); ctx.lineTo(x * k, y * k); ctx.stroke();
    px = x; py = y;
  }
  ctx.restore();
}
export function render(canvas, d, cssW) {
  const dpr = Math.min(3, window.devicePixelRatio || 1), k = cssW / W, cssH = d.h * k;
  canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px';
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) { canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr); }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, cssW, cssH);
  d.s.forEach(st => stroke(ctx, st, k));
}
/** Visar en ritning (utan redigering) i ett figure-element. */
export function show(fig) {
  const d = parse(fig.dataset.json);
  let c = fig.querySelector('canvas'); if (!c) { c = document.createElement('canvas'); fig.appendChild(c); }
  const draw = () => render(c, d, fig.clientWidth || 600);
  draw();
  if (!fig._ro) { fig._ro = new ResizeObserver(() => draw()); fig._ro.observe(fig); }
}

/** Redigerbar ritning direkt i anteckningen. onChange(json) anropas efter varje drag. */
export class Sketch {
  constructor(fig, { onChange, onDone } = {}) {
    this.fig = fig; this.d = parse(fig.dataset.json); this.onChange = onChange; this.onDone = onDone;
    this.tool = localStorage.getItem('kc_draw_tool') || 'pen';
    this.color = localStorage.getItem('kc_draw_color') || INK;
    this.size = Number(localStorage.getItem('kc_draw_size') || 1);
    this.undo = []; this.redo = []; this.cur = null; this.penSeen = !!window.__kcPen;
    fig.classList.add('editing'); fig.innerHTML = '';
    this.c = document.createElement('canvas'); fig.appendChild(this.c);
    this.grow = document.createElement('div'); this.grow.className = 'kd-grow'; this.grow.title = 'Dra för att ändra höjden'; fig.appendChild(this.grow);
    this.tray = document.createElement('div'); this.tray.className = 'kd-tray'; fig.appendChild(this.tray);
    this.paintTray(); this.draw();
    this.ro = new ResizeObserver(() => this.draw()); this.ro.observe(fig);
    const c = this.c;
    c.style.touchAction = 'none';
    c.addEventListener('pointerdown', e => this.down(e));
    c.addEventListener('pointermove', e => this.move(e));
    c.addEventListener('pointerup', e => this.up(e)); c.addEventListener('pointercancel', e => this.up(e));
    this.grow.addEventListener('pointerdown', e => {
      e.preventDefault(); const y0 = e.clientY, h0 = this.d.h, k = W / this.c.clientWidth;
      const mv = ev => { this.d.h = Math.max(160, h0 + (ev.clientY - y0) * k); this.draw(); };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); this.changed(); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
  }
  k() { return W / (this.c.clientWidth || 1); }
  draw() { render(this.c, this.d, this.fig.clientWidth || 600); }
  pt(e) { const r = this.c.getBoundingClientRect(), k = this.k(); return [Math.round((e.clientX - r.left) * k * 10) / 10, Math.round((e.clientY - r.top) * k * 10) / 10, Math.round((e.pressure || 0.5) * 100) / 100]; }
  down(e) {
    if (e.pointerType === 'pen') this.penSeen = window.__kcPen = true;
    // Med Apple Pencil ritar bara pennan; fingret rullar sidan och handflatan ignoreras.
    if (e.pointerType === 'touch' && this.penSeen) { const sc = scroller(this.fig); this.scroll = { id: e.pointerId, y: e.clientY, top: sc.scrollTop, sc }; return; }
    if (e.button > 0) return;
    e.preventDefault(); try { this.c.setPointerCapture(e.pointerId); } catch {}
    const t = TOOLS.find(x => x.k === this.tool);
    if (this.tool === 'eraser') { this.erasing = { removed: [] }; this.erase(this.pt(e)); return; }
    this.cur = { t: this.tool, c: this.color, w: t.w[this.size], p: this.pt(e) };
    this.d.s.push(this.cur); this.redo = [];
  }
  move(e) {
    if (this.scroll && e.pointerId === this.scroll.id) { this.scroll.sc.scrollTop = this.scroll.top - (e.clientY - this.scroll.y); return; }
    if (this.erasing) { coal(e).forEach(x => this.erase(this.pt(x))); return; }
    if (!this.cur) return;
    e.preventDefault();
    coal(e).forEach(x => { const q = this.pt(x), p = this.cur.p, n = p.length; if (Math.hypot(q[0] - p[n - 3], q[1] - p[n - 2]) >= 0.8) p.push(...q); });
    // Växer nedåt när man skriver nära kanten.
    const yMax = this.cur.p[this.cur.p.length - 2];
    if (yMax > this.d.h - 60) this.d.h = yMax + 220;
    this.draw();
  }
  up(e) {
    if (this.scroll && e?.pointerId === this.scroll.id) { this.scroll = null; return; }
    if (this.erasing) { if (this.erasing.removed.length) this.undo.push({ type: 'erase', strokes: this.erasing.removed }); this.erasing = null; this.changed(); return; }
    if (!this.cur) return;
    this.undo.push({ type: 'add', stroke: this.cur }); this.cur = null; this.draw(); this.changed();
  }
  erase(q) {
    const r = TOOLS[3].w[this.size] / 2;
    const hit = st => { for (let i = 0; i < st.p.length; i += 3) if (Math.hypot(st.p[i] - q[0], st.p[i + 1] - q[1]) < r + st.w / 2) return true; return false; };
    const keep = [];
    this.d.s.forEach(st => { if (hit(st)) this.erasing.removed.push(st); else keep.push(st); });
    if (keep.length !== this.d.s.length) { this.d.s = keep; this.draw(); }
  }
  doUndo() {
    const a = this.undo.pop(); if (!a) return;
    if (a.type === 'add') this.d.s = this.d.s.filter(s => s !== a.stroke); else this.d.s.push(...a.strokes);
    this.redo.push(a); this.draw(); this.changed();
  }
  doRedo() {
    const a = this.redo.pop(); if (!a) return;
    if (a.type === 'add') this.d.s.push(a.stroke); else this.d.s = this.d.s.filter(s => !a.strokes.includes(s));
    this.undo.push(a); this.draw(); this.changed();
  }
  changed() { this.fig.dataset.json = serialize(this.d); this.paintTray(); this.onChange?.(this.fig.dataset.json); }
  paintTray() {
    const ic = { pen: '<path d="M4 20l1.2-4.4L15.6 5.2a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.4 18.8z"/><path d="M13.5 7.3l3.2 3.2"/>',
      marker: '<path d="M6 21h12"/><path d="M8.5 17.5l-1-4L16 5l3 3-8.5 8.5z"/>', pencil: '<path d="M4 20l2-6L16 4l4 4L10 18z"/><path d="M6 14l4 4"/>',
      eraser: '<path d="M7 19h12"/><path d="M5.5 14.5l8-8a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L13 17H8.5z"/>' };
    const svg = d => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    this.tray.innerHTML = `<div class="kd-g">${TOOLS.map(t => `<button type="button" class="${t.k === this.tool ? 'on' : ''}" data-tool="${t.k}" title="${t.name}" aria-label="${t.name}">${svg(ic[t.k])}</button>`).join('')}</div>
      <div class="kd-g kd-sz">${[0, 1, 2].map(i => `<button type="button" class="${i === this.size ? 'on' : ''}" data-size="${i}" aria-label="Storlek ${i + 1}"><i style="width:${4 + i * 4}px;height:${4 + i * 4}px"></i></button>`).join('')}</div>
      <div class="kd-g kd-col">${COLORS.map(c => `<button type="button" class="${c === this.color ? 'on' : ''}" data-color="${c}" style="--c:${c}" aria-label="Färg"><i></i></button>`).join('')}</div>
      <div class="kd-g"><button type="button" data-undo ${this.undo.length ? '' : 'disabled'} aria-label="Ångra">${svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>')}</button><button type="button" data-redo ${this.redo.length ? '' : 'disabled'} aria-label="Gör om">${svg('<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>')}</button></div>
      <button type="button" class="kd-done" data-done>Klar</button>`;
    this.tray.onclick = e => {
      const b = e.target.closest('button'); if (!b) return; e.preventDefault(); e.stopPropagation();
      if (b.dataset.tool) { this.tool = b.dataset.tool; localStorage.setItem('kc_draw_tool', this.tool); }
      if (b.dataset.size) { this.size = +b.dataset.size; localStorage.setItem('kc_draw_size', this.size); }
      if (b.dataset.color) { this.color = b.dataset.color; localStorage.setItem('kc_draw_color', this.color); if (this.tool === 'eraser') this.tool = 'pen'; }
      if (b.hasAttribute('data-undo')) return this.doUndo();
      if (b.hasAttribute('data-redo')) return this.doRedo();
      if (b.hasAttribute('data-done')) return this.close();
      this.paintTray();
    };
  }
  close() {
    this.ro.disconnect(); this.fig.classList.remove('editing'); this.fig.innerHTML = '';
    if (!this.d.s.length) { const f = this.fig; this.onDone?.(null); f.remove(); return; }
    // Klipp bort tom yta under sista strecket.
    let y = 0; this.d.s.forEach(st => { for (let i = 1; i < st.p.length; i += 3) y = Math.max(y, st.p[i] + st.w); });
    this.d.h = Math.max(160, Math.min(this.d.h, y + 40));
    this.fig.dataset.json = serialize(this.d); show(this.fig); this.onDone?.(this.fig.dataset.json);
  }
}
