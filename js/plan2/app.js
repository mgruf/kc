/* KC – Planeraren (ny yta för produktionsplanen, steg 1).
   Mål: lika snabb och tydlig som Tom's Planner. Dra för att skapa, flytta och ändra längd direkt i tidslinjen,
   byt namn i stapeln, färg med ett klick. Under dragningen räknas hela planen om, så att det som hänger på
   stapeln glider med innan du släpper. Ytan ritar bara om det som ändrats (inga omritningar av hela rutnätet).
   Samma planark och regelmotor som den gamla vyn (plan.html), som finns kvar för resurser, mallar och budget. */
import { toD, toS, addDays, schedule, calKey, workdaysBetween, duplicateTasks, removeTasks, newRow, uniqueId, baseName, STATUS_LABEL } from '../plan-engine.js';
import { KC, readPlan, savePlan, sheetVersion, draft, demoPlan, normalize } from './io.js';
import { openTaskForm } from './uppgift.js';

// ---------- små hjälpare ----------
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const DAY = 864e5;
const MON = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const fmt = s => { if (!s) return '–'; const d = toD(s); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const fmtS = s => { if (!s) return '–'; const d = toD(s); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
const days = (a, b) => Math.round((toD(b) - toD(a)) / DAY);
const today = toS(new Date());
const isMs = t => !!(t.ms || t.type === 'milestone');
const label = t => (t.film ? 'F' + t.film + ' ' : '') + t.name;
const mac = /Mac|iPhone|iPad/.test(navigator.platform || '');
const MOD = mac ? '⌘' : 'Ctrl+';
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem('kc_plan2.' + k)); localStorage.setItem('kc_plan2.' + k, JSON.stringify(v)); } catch (e) { return null; } };
const nowHM = () => { const n = new Date(); return String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0'); };
const DEPT = { 'Utveckling': 'utv', 'Förproduktion': 'prep', 'Inspelning': 'shoot', 'Klipp': 'klipp', 'Ljud': 'ljud', 'Musik': 'musik', 'Bild': 'bild', 'Leverans': 'lev' };
const DEFAULT_SECTIONS = ['Utveckling', 'Förproduktion', 'Inspelning', 'Klipp', 'Ljud', 'Musik', 'Bild', 'Leverans'];
const COLORS = [['', 'Avdelningens'], ['red', 'Röd'], ['orange', 'Orange'], ['yellow', 'Gul'], ['green', 'Grön'], ['teal', 'Turkos'], ['blue', 'Blå'], ['purple', 'Lila'], ['pink', 'Rosa'], ['grey', 'Grå']];
const ZOOMS = [['day', 'Dag', 34], ['week', 'Vecka', 14], ['month', 'Månad', 5], ['quarter', 'Kvartal', 2]];
const LANE = 30, ROWPAD = 0, SEC_H = 34, HEAD_H = 46; // staplarna fyller rutan: ett spår = en radhöjd
const colorCss = c => !c ? '' : c[0] === '#' ? c : c.startsWith('d:') ? `var(--d-${c.slice(2)})` : `var(--x-${c})`;

// ---------- tillstånd ----------
let plan = null, sched = null, raw = {}, version = 0, mode = 'loading'; // 'sheet' | 'demo' | 'loading' | 'error'
let dirty = false, saving = false, saveT = null, saveMsg = '', loadedAt = 0, draftOffer = null;
const ui = Object.assign({ px: 5, film: 'all', collapsed: [] }, store('ui') || {});
let sel = new Set();
const undoStack = [], redoStack = [];
let L = null;          // senaste layout: { start, W, rows:[{kind,id,y,h,section}], pos:{id:{x,w,y,h,lane}}, H }
let drag = null;
const els = new Map(); // task-id -> element
const measure = document.createElement('canvas').getContext('2d');
const textW = s => { measure.font = '600 12px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, sans-serif'; return measure.measureText(s).width; };

const FREE = p => !!((p || plan).settings && (p || plan).settings.free);
// Fritt läge (Beroenden av i gamla vyn): varje fas ligger på sina egna datum (fs/fe).
function planSchedule(p) {
  if (!FREE(p)) return schedule(p);
  const missing = p.tasks.filter(t => t.type !== 'fixed' && !t.fs);
  if (missing.length) { const r0 = schedule(Object.assign({}, p, { settings: Object.assign({}, p.settings, { free: false }) })); missing.forEach(t => { const d = r0.dates[t.id]; if (d) { t.fs = d.start; t.fe = d.end; } }); }
  const q = Object.assign({}, p, { tasks: p.tasks.map(t => t.type === 'fixed' || !t.fs ? t : Object.assign({}, t, { type: 'fixed', start: t.fs, end: t.fe || t.fs, ms: isMs(t) || undefined, deps: [], notBefore: undefined, with: undefined, mustFinishBefore: undefined })) });
  return schedule(q);
}
function sections(p) {
  p = p || plan;
  if (!Array.isArray(p.sections) || !p.sections.length) p.sections = DEFAULT_SECTIONS.map(name => ({ name }));
  const have = new Set(p.sections.map(s => s.name));
  (p.rows || []).forEach(r => { if (r.section && !have.has(r.section)) { p.sections.push({ name: r.section }); have.add(r.section); } });
  (p.tasks || []).forEach(t => { if (t.group && !have.has(t.group)) { p.sections.push({ name: t.group }); have.add(t.group); } });
  return p.sections.map(s => s.name);
}
function secColor(g) {
  const s = (plan.sections || []).find(x => x.name === g);
  if (s && s.color) return colorCss(s.color);
  return DEPT[g] ? `var(--d-${DEPT[g]})` : 'var(--d-ovr)';
}
// ljusa egna färger får mörk text
const isPale = c => { const m = /^#([0-9a-f]{6})$/i.exec(c || ''); if (!m) return false; const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return 0.299 * r + 0.587 * g + 0.114 * b > 165; };
const barColor = t => t.color ? colorCss(t.color) : secColor(t.group);
const taskById = id => plan.tasks.find(t => t.id === id);
const rowById = id => plan.rows.find(r => r.id === id);
const visible = t => ui.film === 'all' || !t.film || String(t.film) === String(ui.film);
const workdays = (s, a, b, cal) => Math.max(1, workdaysBetween(s.cal, a, b, cal || 'w5') + (s.cal.isWork(a, cal || 'w5') ? 1 : 0));

// ---------- historik ----------
const snap = () => JSON.stringify(plan);
function commit(fn, msg) {
  const before = snap();
  const r = fn();
  if (snap() === before) { render(); return r; }
  undoStack.push(before); if (undoStack.length > 100) undoStack.shift(); redoStack.length = 0;
  changed(); if (msg) toast(msg);
  return r;
}
function changed() { dirty = true; sched = planSchedule(plan); render(); draft.set(KC.tag, plan); scheduleSave(); }
function undo() { if (!undoStack.length) return; redoStack.push(snap()); plan = JSON.parse(undoStack.pop()); cleanSel(); changed(); toast('Ångrat'); }
function redo() { if (!redoStack.length) return; undoStack.push(snap()); plan = JSON.parse(redoStack.pop()); cleanSel(); changed(); toast('Gjort om'); }
function cleanSel() { sel = new Set([...sel].filter(id => taskById(id))); }

// ---------- redigeringar (rena: tar en plan och dess schema) ----------
/** Flytta eller ändra längd på en fas. mode: 'move' | 'end' | 'start'. dd = kalenderdagar. Returnerar ev. förklaring. */
function applyEdit(p, s, id, mode, dd) {
  const t = p.tasks.find(x => x.id === id); const r = s.dates[id]; if (!t || !r || !dd) return '';
  if (t.locked && mode === 'move') return `${label(t)} är en låst hållpunkt. Ändra datumet i panelen om beslutet ändras.`;
  const c = r.cal || calKey(t);
  if (FREE(p) && t.type !== 'fixed') {
    const fs = t.fs || r.start, fe = t.fe || r.end;
    if (mode === 'move' || isMs(t)) { t.fs = addDays(fs, dd); t.fe = isMs(t) ? t.fs : addDays(fe, dd); }
    else if (mode === 'end') { t.fe = addDays(fe, dd); if (t.fe < t.fs) t.fe = t.fs; }
    else { t.fs = addDays(fs, dd); if (t.fs > t.fe) t.fs = t.fe; }
    return '';
  }
  if (t.type === 'fixed') {
    if (mode === 'move' || t.ms) { t.start = addDays(t.start, dd); t.end = t.ms ? t.start : addDays(t.end || t.start, dd); }
    else if (mode === 'end') { t.end = addDays(t.end || t.start, dd); if (t.end < t.start) t.end = t.start; }
    else { t.start = addDays(t.start, dd); if (t.start > t.end) t.start = t.end; }
    return '';
  }
  if (t.type === 'milestone') {
    // En framräknad milstolpe som dras får ett fast datum. Det den väntade på blir mjuka beroenden:
    // de flyttar ingenting men ger en varning om de inte hinner klart.
    const at = addDays(r.start, dd);
    t.type = 'fixed'; t.ms = true; t.start = t.end = at;
    const soft = (t.soft || []).concat((t.deps || []).filter(d => !(t.soft || []).some(x => x.id === d.id)));
    if (soft.length) t.soft = soft; t.deps = [];
    return `${label(t)} ligger nu fast ${fmt(at)}. Du får en varning om det den väntade på inte hinner klart.`;
  }
  const setLen = n => { if (t.hours) t.hours = n * (t.crew || 1) * (c.startsWith('s4') ? 10 : 8); else t.dur = n; };
  if (mode === 'end') {
    let e = addDays(r.end, dd); if (e < r.start) e = r.start;
    setLen(workdays(s, r.start, e, c)); return '';
  }
  const want = s.cal.firstWork(addDays(r.start, dd), c);
  if (mode === 'start') {
    if (want > r.end) return '';
    setLen(workdays(s, want, r.end, c));
  }
  if (want <= (r.depStart || r.start)) {
    delete t.notBefore;
    if (want < (r.depStart || r.start) && (t.deps || []).length) return `Tidigast ${fmt(r.depStart)}, eftersom fasen väntar på ${t.deps.map(d => { const x = p.tasks.find(y => y.id === d.id); return x ? label(x) : d.id; }).join(', ')}.`;
  } else t.notBefore = want;
  return '';
}
function shiftMany(p, s, ids, dd) {
  let note = '';
  ids.forEach(id => { const n = applyEdit(p, s, id, 'move', dd); if (n && !note) note = n; });
  return note;
}
/** Sätt start och slut från panelen. */
function setDates(t, start, end) {
  const r = sched.dates[t.id]; if (!r || !start) return;
  if (!end || end < start) end = start;
  if (isMs(t)) end = start;
  if (FREE() && t.type !== 'fixed') { t.fs = start; t.fe = end; return; }
  if (t.type === 'fixed') { t.start = start; t.end = end; return; }
  if (t.type === 'milestone') { t.type = 'fixed'; t.start = t.end = start; t.deps = []; return; }
  const c = r.cal || calKey(t);
  const n = workdays(sched, start, end, c);
  if (t.hours) t.hours = n * (t.crew || 1) * (c.startsWith('s4') ? 10 : 8); else t.dur = n;
  if (start > (r.depStart || '')) t.notBefore = start; else delete t.notBefore;
}
function newTask(rowId, start, n) {
  const r = rowById(rowId); if (!r) return null;
  const id = uniqueId(plan, 'fas');
  const t = { id, name: 'Ny fas', group: r.section, row: rowId, deps: [] };
  if (FREE()) { t.dur = n; t.fs = start; t.fe = addDays(start, Math.max(0, n - 1)); }
  else { t.dur = Math.max(1, n); t.notBefore = start; }
  plan.tasks.push(t);
  return id;
}

// ---------- layout ----------
function layout(p, s) {
  const px = ui.px;
  const dates = Object.values(s.dates).filter(d => d && d.start);
  let lo = dates.reduce((m, d) => d.start < m ? d.start : m, p.settings.projectStart || today);
  let hi = dates.reduce((m, d) => d.end > m ? d.end : m, lo);
  if (today < lo && days(today, lo) < 400) lo = today;
  if (today > hi && days(hi, today) < 400) hi = today;
  lo = addDays(lo, -45); hi = addDays(hi, 120);
  const d0 = toD(lo); const start = toS(new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1)));
  const N = days(start, hi);
  // Dölj helger: lördag och söndag får ingen bredd. off[i] = antal synliga dagar före dag i.
  const hw = !!ui.hideWe, dw0 = toD(start).getUTCDay();
  const off = new Array(N + 2), vis = [];
  for (let i = 0, k = 0; i <= N + 1; i++) { off[i] = k; const w = (dw0 + i) % 7; if (!hw || (w !== 0 && w !== 6)) { k++; vis.push(i); } }
  const X = d => { const i = days(start, d); return (i < 0 ? i : i > N + 1 ? off[N + 1] + (i - N - 1) : off[i]) * px; };
  const at = x => { const k = Math.max(0, Math.min(vis.length - 1, Math.floor(x / px))); return addDays(start, vis[k]); };
  // flytta ett datum k synliga dagar (en helgdag räknas från måndagen efter)
  const shift = (d, k) => { const i = days(start, d); const j = i < 0 || i > N ? null : off[i]; if (j == null || !k) return addDays(d, k); const t = Math.max(0, Math.min(vis.length - 1, j + k)); return addDays(start, vis[t]); };
  const rows = [], pos = {};
  let y = 0;
  const secs = sections(p);
  secs.forEach(sec => {
    const secRows = p.rows.filter(r => (r.section || 'Övrigt') === sec);
    const secTasks = p.tasks.filter(t => visible(t) && secRows.some(r => r.id === t.row));
    if (!secRows.length && !secTasks.length) return;
    const collapsed = ui.collapsed.includes(sec);
    let sa = null, sb = null; secTasks.forEach(t => { const d = s.dates[t.id]; if (!d) return; if (!sa || d.start < sa) sa = d.start; if (!sb || d.end > sb) sb = d.end; });
    rows.push({ kind: 'sec', id: sec, y, h: SEC_H, section: sec, collapsed, count: secTasks.length, sa, sb });
    if (collapsed) {
      secTasks.forEach(t => { const d = s.dates[t.id]; if (d) pos[t.id] = { x: X(d.start), w: isMs(t) ? 0 : X(addDays(d.end, 1)) - X(d.start), y: y + 9, h: SEC_H - 18, hidden: true }; });
      y += SEC_H; return;
    }
    y += SEC_H;
    secRows.forEach(r => {
      const ts = p.tasks.filter(t => t.row === r.id && visible(t) && s.dates[t.id]).sort((a, b) => s.dates[a.id].start < s.dates[b.id].start ? -1 : s.dates[a.id].start > s.dates[b.id].start ? 1 : 0);
      const ends = []; // per spår: x där spåret är ledigt igen (inklusive etiketter som hamnar utanför)
      ts.forEach(t => {
        const d = s.dates[t.id];
        const ms = isMs(t);
        const x = X(d.start), w = ms ? 0 : Math.max(3, X(addDays(d.end, 1)) - x);
        const tw = textW(label(t));
        const out = ms || tw + 16 > w;
        const vis = ms ? x + px / 2 + 10 + tw + 12 : out ? x + w + 6 + tw + 10 : x + w;
        const from = ms ? x + Math.max(2, px / 2) : x; // en milstolpe direkt efter en stapel får ligga på samma spår
        let lane = ends.findIndex(e => e <= from);
        if (lane < 0) { lane = ends.length; ends.push(vis); } else ends[lane] = vis;
        pos[t.id] = { x, w, lane, out, ms, rowId: r.id };
      });
      const lanes = Math.max(1, ends.length);
      const h = lanes * LANE + ROWPAD * 2;
      ts.forEach(t => { const q = pos[t.id]; q.y = y + ROWPAD + q.lane * LANE; q.h = LANE - 1; });
      rows.push({ kind: 'row', id: r.id, y, h, section: sec, lanes });
      y += h;
    });
    rows.push({ kind: 'add', id: 'add:' + sec, y, h: 26, section: sec });
    y += 26;
  });
  let m0 = start; if (px < 20) while (toD(m0).getUTCDay() !== 1) m0 = addDays(m0, 1);
  let sat = start; while (toD(sat).getUTCDay() !== 6) sat = addDays(sat, 1);
  return { start, N, W: off[N] * px, X, at, shift, hw, px, rows, pos, H: y, m0: X(m0), sat: X(sat) };
}

// ---------- ritning ----------
let gridKey = '';
function render() {
  if (!plan) return;
  L = layout(plan, sched);
  renderTop();
  renderGrid();
  renderSide();
  renderBars(L, false);
  renderPanel();
}
function renderTop() {
  const t = $('#title'); if (t.textContent !== plan.meta.title) t.textContent = plan.meta.title || 'Produktionsplan';
  const films = [...new Set(plan.tasks.map(t => t.film).filter(Boolean))].sort((a, b) => a - b);
  const fw = $('#films'); fw.hidden = films.length < 2;
  const fh = ['all'].concat(films).map(f => `<button type="button" data-film="${f}" aria-pressed="${String(ui.film) === String(f)}">${f === 'all' ? 'Alla' : 'F' + f}</button>`).join('');
  if (fw.innerHTML !== fh) fw.innerHTML = fh;
  document.querySelectorAll('#zoom button').forEach(b => b.setAttribute('aria-pressed', String(Math.abs(+b.dataset.px - ui.px) < .01)));
  $('#btnWe').setAttribute('aria-pressed', String(!!ui.hideWe)); $('#btnWe').textContent = ui.hideWe ? 'Visa helger' : 'Dölj helger';
  $('#btnUndo').disabled = !undoStack.length; $('#btnRedo').disabled = !redoStack.length;
  renderStatus();
}
function renderStatus() {
  const el = $('#status');
  let h = '';
  if (mode === 'demo') h = `<span class="dot demo"></span>Exempelplan. Ändringar sparas bara i den här webbläsaren.`;
  else if (mode === 'loading') h = `<span class="dot"></span>Hämtar planen…`;
  else if (mode === 'error') h = `<span class="dot bad"></span>${esc(saveMsg)}`;
  else if (saving) h = `<span class="dot busy"></span>Sparar…`;
  else if (saveMsg) h = `<span class="dot bad"></span>${esc(saveMsg)}`;
  else if (dirty) h = `<span class="dot busy"></span>Sparar strax…`;
  else h = `<span class="dot ok"></span>Sparat i arket ${loadedAt ? nowHMFrom(loadedAt) : ''}`;
  if (draftOffer && !dirty) h += ` · Osparade ändringar från ${esc(draftOffer.stamp)} finns kvar <button class="link" data-act="draft-use">Återställ</button> <button class="link" data-act="draft-drop">Släng</button>`;
  if (el.innerHTML !== h) el.innerHTML = h;
}
const nowHMFrom = t => { const n = new Date(t); return String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0'); };

function renderGrid() {
  const key = [L.start, L.N, L.px, L.H, L.hw, (plan.settings.breaks || []).map(b => b.from + b.to + b.on).join()].join('|');
  const canvas = $('#canvas');
  canvas.style.width = L.W + 'px'; canvas.style.height = Math.max(L.H, 200) + 'px';
  $('#scale').style.width = L.W + 'px';
  // radband (sektioner tonas, valda rader markeras) ritas varje gång, de är få
  // sektionsraden: ett block i sektionens färg från första start till sista slut i sektionen
  const span = r => { if (r.kind !== 'sec' || !r.sa) return ''; const x = L.X(r.sa), w = Math.max(L.px, L.X(addDays(r.sb, 1)) - x);
    return `<div class="secspan" title="${esc(r.id)}: ${fmt(r.sa)} – ${fmt(r.sb)}" style="left:${x}px;width:${w}px;--c:${secColor(r.id)}"><span>${esc(r.id)}</span></div>`; };
  $('#bands').innerHTML = L.rows.map(r => `<div class="band ${r.kind}"${r.kind === 'row' ? ` data-row="${esc(r.id)}"` : ''} style="top:${r.y}px;height:${r.h}px">${span(r)}</div>`).join('');
  if (key === gridKey) return; gridKey = key;
  const px = L.px, X = L.X;
  // skala: månader överst, veckor eller dagar under
  let top = '', bot = '', bg = '';
  let d = L.start; const end = addDays(L.start, L.N);
  const yearMode = px < 3;
  while (d < end) {
    const dd = toD(d); const y = dd.getUTCFullYear(), m = dd.getUTCMonth();
    const next = toS(new Date(Date.UTC(y, m + 1, 1)));
    const x = X(d), w = X(next) - x;
    if (yearMode) { if (m === 0 || d === L.start) { const ny = toS(new Date(Date.UTC(y + 1, 0, 1))); top += `<div class="m" style="left:${x}px;width:${X(ny) - x}px">${y}</div>`; } bot += `<div class="w" style="left:${x}px;width:${w}px">${MON[m]}</div>`; }
    else if (w > 0) top += `<div class="m" style="left:${x}px;width:${w}px">${MON[m]} ${y}</div>`;
    bg += `<div class="vl${m === 0 ? ' yr' : ''}" style="left:${x}px"></div>`;
    d = next;
  }
  if (!yearMode) {
    // första måndagen
    let s = L.start; while (toD(s).getUTCDay() !== 1) s = addDays(s, 1);
    if (px >= 20) {
      for (let x0 = L.start; x0 < end; x0 = addDays(x0, 1)) { const dw = toD(x0).getUTCDay(); if (L.hw && (dw === 0 || dw === 6)) continue; const hd = sched.cal.hol[x0]; bot += `<div class="w d${dw === 0 || dw === 6 ? ' we' : ''}${hd ? ' hd' : ''}"${hd ? ` title="${esc(hd)}"` : ''} style="left:${X(x0)}px;width:${px}px">${toD(x0).getUTCDate()}</div>`; }
    } else {
      for (; s < end; s = addDays(s, 7)) if (X(addDays(s, 7)) - X(s) >= 22) bot += `<div class="w" style="left:${X(s)}px;width:${X(addDays(s, 7)) - X(s)}px">v${isoWeek(s)}</div>`;
    }
    // rutnät hela vägen ner: en linje per vecka (per dag i dagsläget), helger tonade
    for (let s2 = L.start; s2 < end; s2 = addDays(s2, 1)) {
      const dw = toD(s2).getUTCDay();
      if (px >= 6 && dw === 6 && !L.hw) bg += `<div class="we" style="left:${X(s2)}px;width:${2 * px}px"></div>`;
      if (L.hw && (dw === 0 || dw === 6)) continue;
      if (dw === 1 && L.hw && px >= 3) bg += `<div class="vl wkj" style="left:${X(s2)}px" title="Helg dold"></div>`;
      else if (dw === 1 && px >= 3 && toD(s2).getUTCDate() !== 1) bg += `<div class="vl wk" style="left:${X(s2)}px"></div>`;
      else if (px >= 20 && toD(s2).getUTCDate() !== 1) bg += `<div class="vl dy" style="left:${X(s2)}px"></div>`;
    }
  }
  // röda dagar och uppehåll
  const C = sched.cal;
  // röda dagar på vardagar: färgade i rutnätet och som en röd ton ovanpå staplarna (ingen jobbar där)
  let ov = '';
  if (px >= 2) Object.keys(C.hol).forEach(h => { if (h >= L.start && h < end && toD(h).getUTCDay() % 6 !== 0) { bg += `<div class="hol" style="left:${X(h)}px;width:${Math.max(px, 2)}px"></div>`; ov += `<div class="hol" title="${esc(C.hol[h])}" style="left:${X(h)}px;width:${Math.max(px, 2)}px">${px >= 20 ? `<span>${esc(C.hol[h])}</span>` : ''}</div>`; } });
  $('#ov').innerHTML = ov;
  (plan.settings.breaks || []).filter(b => b.on && b.from && b.to).forEach(b => { bg += `<div class="brk" title="${esc(b.name)}" style="left:${X(b.from)}px;width:${X(addDays(b.to, 1)) - X(b.from)}px"><span>${esc(b.name)}</span></div>`; });
  if (today >= L.start && today < end) bg += `<div class="today" style="left:${X(today) + px / 2}px"></div>`;
  $('#scale').innerHTML = `<div class="r1">${top}</div><div class="r2">${bot}</div>`;
  $('#bg').innerHTML = bg;
}
function isoWeek(s) { const d = toD(s); const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const n = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - n + 3); const f = new Date(Date.UTC(t.getUTCFullYear(), 0, 4)); return 1 + Math.round(((t - f) / DAY - 3 + ((f.getUTCDay() + 6) % 7)) / 7); }

// ---------- kolumner bredvid radnamnet: start, slut, arbetsdagar, veckor ----------
const COLS = [['start', 'Start', 74], ['end', 'Slut', 74], ['days', 'Dagar', 50], ['weeks', 'Veckor', 54]];
const narrow = () => matchMedia('(max-width: 760px)').matches;
// på mobilen får bara dagar och veckor plats bredvid radnamnet
const colsOn = () => COLS.filter(c => (ui.cols || ['start', 'end', 'days', 'weeks']).includes(c[0]) && !(narrow() && (c[0] === 'start' || c[0] === 'end')));
const colsPicked = k => (ui.cols || ['start', 'end', 'days', 'weeks']).includes(k);
const nameW = () => (narrow() ? 120 : 200);
/** Spännvidd för en grupp faser: första start, sista slut, arbetsdagar där någon fas pågår (fasens egen kalender: mån–fre, inspelning mån–tors; utan röda dagar och uppehåll). */
function spanOf(ts) {
  let a = null, b = null, s4 = true; const set = new Set();
  ts.forEach(t => { const d = sched.dates[t.id]; if (!d) return; if (!a || d.start < a) a = d.start; if (!b || d.end > b) b = d.end;
    if (isMs(t)) return; if ((t.cal || 'w5') !== 's4') s4 = false; const ck = calKey(t); let x = toD(d.start).getTime(); const e = toD(d.end).getTime();
    for (let g = 0; x <= e && g < 2000; g++, x += DAY) { const k = toS(new Date(x)); if (sched.cal.isWork(k, ck)) set.add(k); } });
  return a ? { a, b, n: set.size, wd: s4 && set.size ? 4 : 5 } : null;
}
const fmtCell = s => { const d = toD(s); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`; };
const wk = (n, per = 5) => { const v = Math.round(n / per * 10) / 10; return String(v).replace('.', ','); };
function colCells(ts) {
  const cs = colsOn(); if (!cs.length) return '';
  const sp = spanOf(ts);
  return `<span class="cols">${cs.map(([k, , w]) => { let v = '';
    if (sp) v = k === 'start' ? fmtCell(sp.a) : k === 'end' ? (sp.b === sp.a ? '' : fmtCell(sp.b)) : k === 'days' ? (sp.n || '') : (sp.n ? wk(sp.n, sp.wd) : '');
    return `<span class="c c-${k}" style="width:${w}px">${v}</span>`; }).join('')}</span>`;
}
function sideWidth() { return nameW() + colsOn().reduce((a, c) => a + c[2], 0) + (colsOn().length ? 8 : 0); }
matchMedia('(max-width: 760px)').addEventListener('change', () => { if (plan) render(); });
function renderCorner() {
  const cs = colsOn();
  const h = `<div class="ch"><span class="nmh">Rad</span>${cs.length ? `<span class="cols">${cs.map(([k, n, w]) => `<span class="c" style="width:${w}px">${n}</span>`).join('')}</span>` : ''}</div>`;
  const c = $('#corner'); if (c.innerHTML !== h) c.innerHTML = h;
  const w = sideWidth() + 'px'; if (document.documentElement.style.getPropertyValue('--side-w') !== w) document.documentElement.style.setProperty('--side-w', w);
}
function renderSide() {
  if (document.activeElement && document.activeElement.closest && document.activeElement.closest('#side input')) return;
  renderCorner();
  const secTasks = sec => plan.tasks.filter(t => visible(t) && (rowById(t.row) || {}).section === sec);
  const h = L.rows.map(r => {
    if (r.kind === 'sec') return `<div class="sr sec${r.collapsed ? ' coll' : ''}" data-sec="${esc(r.id)}" style="top:${r.y}px;height:${r.h}px"><button class="tw" type="button" data-act="toggle" aria-label="Fäll ihop eller ut"></button><i style="background:${secColor(r.id)}"></i><span class="nm">${esc(r.id)}</span><span class="ct">${r.count || ''}</span>${colCells(secTasks(r.id))}</div>`;
    if (r.kind === 'add') return `<div class="sr add" data-sec="${esc(r.section)}" style="top:${r.y}px;height:${r.h}px"><button type="button" data-act="addrow">+ Ny rad</button></div>`;
    const row = rowById(r.id);
    return `<div class="sr row${row.bold ? ' bold' : ''}" data-row="${esc(r.id)}" style="top:${r.y}px;height:${r.h}px"><span class="grip" title="Dra för att flytta raden" aria-hidden="true"></span><span class="nm" title="Dubbelklicka för att byta namn">${esc(row.name)}</span>${colCells(plan.tasks.filter(t => t.row === r.id && visible(t)))}</div>`;
  }).join('');
  const side = $('#side');
  side.style.height = Math.max(L.H, 200) + 'px';
  if (side.innerHTML !== h) side.innerHTML = h;
}

/** Placera staplarna. Bara ändrade egenskaper skrivs till DOM. skip = id:n som följer muspekaren. */
// Namnet i en stapel som börjar till vänster om fönstret flyttas in, så att det alltid syns.
let stickT = 0;
function stickLabels() {
  if (!L) return;
  const left = sc().scrollLeft;
  els.forEach((el, id) => {
    const q = L.pos[id]; if (!q || q.ms || q.out) { if (el._pl) { el.firstChild.style.paddingLeft = ''; el._pl = 0; } return; }
    const pl = q.x < left && q.x + q.w > left + 60 ? Math.min(left - q.x, q.w - 60) + 8 : 0;
    if (pl !== (el._pl || 0)) { el.firstChild.style.paddingLeft = pl ? pl + 'px' : ''; el._pl = pl; }
  });
}
function renderBars(Lx, anim, skip) {
  const layer = $('#bars');
  layer.classList.toggle('anim', !!anim);
  const seen = new Set();
  plan.tasks.forEach(t => {
    const q = Lx.pos[t.id];
    if (!q) return;
    seen.add(t.id);
    let el = els.get(t.id);
    if (!el) { el = document.createElement('div'); el.dataset.id = t.id; el.innerHTML = '<span class="lb"></span><span class="hd hl"></span><span class="hd hr"></span>'; layer.appendChild(el); els.set(t.id, el); }
    const cls = 'bar' + (q.ms ? ' ms' : '') + (q.out ? ' out' : '') + (q.hidden ? ' sum' : '') + (sel.has(t.id) ? ' sel' : '') + (t.locked ? ' locked' : '') + (t.light ? ' light' : '') + (isPale(t.color) ? ' pale' : '') + (t.status ? ' st-' + t.status : '') + (sched.dates[t.id] && sched.dates[t.id].lock ? ' warn-' + sched.dates[t.id].lock : '');
    if (el.className !== cls) el.className = cls;
    const c = barColor(t); if (el._c !== c) { el.style.setProperty('--c', c); el._c = c; }
    if (skip && skip.has(t.id)) return;
    const x = q.ms ? q.x + Lx.px / 2 : q.x;
    const tr = `translate(${x}px,${q.y}px)`;
    if (el._tr !== tr) { el.style.transform = tr; el._tr = tr; }
    const w = q.ms ? '' : q.w + 'px'; if (el._w !== w) { el.style.width = w; el._w = w; }
    // rutnätet syns genom färgen, så att stapeln ser ut som ifyllda rutor
    const gp = Lx.px >= 20 ? Lx.px : Lx.px >= 3 ? Lx.px * (Lx.hw ? 5 : 7) : 0;
    const go = gp ? (((Lx.m0 - q.x) % gp) + gp) % gp : 0;
    // helgerna mörkare inne i stapeln (lördag–söndag), från veckozoom och inåt
    const wp = Lx.px >= 6 && !Lx.hw ? Lx.px * 7 : 0; const wo = wp ? (((Lx.sat - q.x) % wp) + wp) % wp : 0;
    const gk = gp + '|' + go + '|' + wp + '|' + wo; if (el._g !== gk) { el.style.setProperty('--gp', gp + 'px'); el.style.setProperty('--go', go + 'px'); el.style.setProperty('--wp', wp + 'px'); el.style.setProperty('--wo', wo + 'px'); el.style.setProperty('--wd', (wp ? 2 * Lx.px : 0) + 'px'); el._g = gk; }
    const lb = label(t) + (t.locked ? '' : ''); if (el._lb !== lb) { el.firstChild.textContent = lb; el._lb = lb; }
    const d = sched.dates[t.id];
    const tip = `${label(t)}\n${isMs(t) ? fmt(d.start) : fmtS(d.start) + ' – ' + fmt(d.end) + (d.dur ? ` · ${d.dur} arbetsdagar` : '')}${t.note ? '\n' + t.note : ''}`;
    if (el.title !== tip) el.title = tip;
  });
  els.forEach((el, id) => { if (!seen.has(id)) { el.remove(); els.delete(id); } });
  if (!skip) stickLabels();
}

// ---------- panel för markerad fas ----------
let panelFor = '';
function renderPanel() {
  const p = $('#panel');
  if (!sel.size) { p.hidden = true; panelFor = ''; return; }
  if (p.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  const ids = [...sel];
  if (ids.length > 1) {
    p.hidden = false; panelFor = ids.join();
    p.innerHTML = `<header><b>${ids.length} faser markerade</b><button class="x" type="button" data-act="close" aria-label="Stäng">×</button></header>
      <div class="fld"><label>Färg</label>${swatches('')}</div>
      <p class="hint">Dra någon av dem för att flytta alla. Piltangenterna flyttar en dag, med Shift en vecka.</p>
      <footer><button class="btn" type="button" data-act="task" title="Lägg som uppgift i din Inbox">+ Uppgift</button><button class="btn" type="button" data-act="dup">Duplicera</button><button class="btn danger" type="button" data-act="del">Ta bort</button></footer>`;
    return;
  }
  const t = taskById(ids[0]); if (!t) { p.hidden = true; return; }
  const d = sched.dates[t.id] || {};
  const ms = isMs(t);
  const deps = (t.deps || []).map(x => taskById(x.id)).filter(Boolean);
  const waiters = plan.tasks.filter(x => (x.deps || []).some(y => y.id === t.id));
  const kind = t.locked ? 'Låst hållpunkt' : t.type === 'fixed' || FREE() ? 'Fasta datum' : deps.length ? 'Följer det den väntar på' : 'Ligger där du lagt den';
  p.hidden = false; panelFor = t.id;
  p.innerHTML = `<header><i style="background:${barColor(t)}"></i><input class="pname" data-f="name" value="${esc(t.name)}" aria-label="Namn"><button class="x" type="button" data-act="close" aria-label="Stäng">×</button></header>
    <div class="two"><div class="fld"><label>${ms ? 'Datum' : 'Start'}</label><input type="date" data-f="start" value="${d.start || ''}"></div>${ms ? '' : `<div class="fld"><label>Slut</label><input type="date" data-f="end" value="${d.end || ''}"></div>`}</div>
    ${ms ? '' : `<div class="fld inl"><label>Arbetsdagar</label><input type="number" min="1" data-f="dur" value="${d.dur || t.dur || ''}"><select data-f="cal" aria-label="Arbetsvecka"><option value="w5"${t.cal === 's4' ? '' : ' selected'}>Mån–fre</option><option value="s4"${t.cal === 's4' ? ' selected' : ''}>Mån–tors</option></select></div>`}
    <div class="fld"><label>Färg</label>${swatches(t.color || '')}</div>
    <div class="two"><div class="fld"><label>Rad</label><select data-f="row">${plan.rows.map(r => `<option value="${esc(r.id)}"${r.id === t.row ? ' selected' : ''}>${esc(r.section)} · ${esc(r.name)}</option>`).join('')}</select></div>
      <div class="fld"><label>Status</label><select data-f="status"><option value="">Ingen</option>${Object.entries(STATUS_LABEL).map(([k, v]) => `<option value="${k}"${t.status === k ? ' selected' : ''}>${v}</option>`).join('')}</select></div></div>
    <div class="fld"><label>Anteckning</label><textarea data-f="note" rows="2">${esc(t.note || '')}</textarea></div>
    <div class="meta">
      <div><span>Typ</span>${kind}${t.type === 'fixed' && !t.locked ? ` <button class="link" data-act="lock">Lås</button>` : t.locked ? ` <button class="link" data-act="unlock">Lås upp</button>` : ''}${ms ? '' : ` <button class="link" data-act="ms">Gör till milstolpe</button>`}</div>
      ${deps.length ? `<div><span>Väntar på</span>${deps.map(x => `<button class="link" data-goto="${esc(x.id)}">${esc(label(x))}</button>`).join(', ')}</div>` : ''}
      ${waiters.length ? `<div><span>Följs av</span>${waiters.map(x => `<button class="link" data-goto="${esc(x.id)}">${esc(label(x))}</button>`).join(', ')}</div>` : ''}
      ${d.lock ? `<div class="warn"><span>Marginal</span>${d.slack < 0 ? `ligger ${-d.slack} arbetsdagar efter` : `bara ${d.slack} arbetsdagar`}</div>` : ''}
    </div>
    <footer><button class="btn" type="button" data-act="task" title="Lägg som uppgift i din Inbox">+ Uppgift</button><button class="btn" type="button" data-act="dup">Duplicera</button><button class="btn danger" type="button" data-act="del">Ta bort</button></footer>`;
}
// egna färger: de senast valda sparas per enhet och visas efter standardfärgerna
const ownColors = () => { const used = new Set(plan ? plan.tasks.map(t => t.color).filter(c => c && c[0] === '#') : []); (store('colors') || []).forEach(c => used.add(c)); return [...used].slice(0, 8); };
const swatches = cur => {
  const own = ownColors(); if (cur && cur[0] === '#' && !own.includes(cur)) own.unshift(cur);
  const hex = cur && cur[0] === '#' ? cur : '#3B6FD8';
  return `<span class="sw">${COLORS.map(([k, n]) => `<button type="button" data-color="${k}" title="${n}" aria-pressed="${cur === k}" style="--c:${k ? colorCss(k) : 'var(--line)'}">${k ? '' : '∅'}</button>`).join('')}${own.map(c => `<button type="button" data-color="${c}" title="Egen färg ${c}" aria-pressed="${cur === c}" style="--c:${c}"></button>`).join('')}<label class="pick" title="Egen färg"><input type="color" data-pick="1" value="${hex}" aria-label="Välj egen färg"><span>+</span></label></span>`;
};
function pickColor(v) {
  if (!/^#[0-9a-f]{6}$/i.test(v)) return; v = v.toUpperCase();
  store('colors', [v, ...(store('colors') || []).filter(c => c !== v)].slice(0, 8));
  commit(() => [...sel].forEach(id => { const t = taskById(id); if (t) t.color = v; }));
}

function onPanelInput(e) {
  if (e.target.dataset.pick) { if (e.type === 'change') pickColor(e.target.value); return; }
  const f = e.target.dataset.f; if (!f) return;
  const t = taskById(panelFor); if (!t) return;
  const v = e.target.value;
  const live = e.type === 'input' && (f === 'name' || f === 'note');
  if (live) { // namn och anteckning syns direkt i stapeln, historiken får en post när fältet lämnas
    if (!onPanelInput._b) onPanelInput._b = snap();
    t[f] = v; if (f === 'note' && !v) delete t.note; renderBars(L, false); return;
  }
  if (e.type !== 'change') return;
  const before = onPanelInput._b; onPanelInput._b = null;
  const apply = () => {
    if (f === 'name') t.name = v.trim() || 'Fas';
    else if (f === 'note') { if (v.trim()) t.note = v; else delete t.note; }
    else if (f === 'start') { const d = sched.dates[t.id]; const len = d ? days(d.start, d.end) : 0; setDates(t, v, isMs(t) ? v : addDays(v, len)); }
    else if (f === 'end') setDates(t, sched.dates[t.id].start, v);
    else if (f === 'dur') { const n = Math.max(1, parseInt(v, 10) || 1); if (t.type === 'fixed' || FREE()) { const d = sched.dates[t.id]; setDates(t, d.start, sched.cal.endOf(d.start, n, d.cal || calKey(t))); } else { if (t.hours) delete t.hours, delete t.crew; t.dur = n; } }
    else if (f === 'row') { const r = rowById(v); if (r) { t.row = v; t.group = r.section; } }
    else if (f === 'cal') { if (v === 's4') t.cal = 's4'; else delete t.cal; }
    else if (f === 'status') { if (v) t.status = v; else delete t.status; }
  };
  if (before) { undoStack.push(before); redoStack.length = 0; apply(); changed(); }
  else commit(apply);
}
function onPanelClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  const ids = [...sel];
  if (b.dataset.color !== undefined) { commit(() => ids.forEach(id => { const t = taskById(id); if (b.dataset.color) t.color = b.dataset.color; else delete t.color; })); return; }
  if (b.dataset.goto) { select([b.dataset.goto]); reveal(b.dataset.goto); return; }
  const act = b.dataset.act;
  const t = taskById(ids[0]);
  if (act === 'close') { sel.clear(); render(); }
  else if (act === 'del') delSel();
  else if (act === 'dup') dupSel();
  else if (act === 'task') taskSel();
  else if (act === 'lock') commit(() => { t.locked = true; }, `${label(t)} är låst. Den flyttas inte när du drar.`);
  else if (act === 'unlock') commit(() => { delete t.locked; });
  else if (act === 'ms') commit(() => { const d = sched.dates[t.id]; t.ms = true; t.type = 'fixed'; t.start = t.end = d.end; delete t.dur; delete t.hours; delete t.fs; delete t.fe; });
}

// ---------- markering och åtgärder ----------
function select(ids, opt) {
  opt = opt || {};
  if (opt.toggle) ids.forEach(id => sel.has(id) ? sel.delete(id) : sel.add(id));
  else sel = new Set(ids);
  render();
}
function reveal(id) {
  const q = L.pos[id]; if (!q) return;
  const sc = $('#sc'); const nw = $('#side').offsetWidth;
  const vx = q.x - sc.scrollLeft, vy = q.y - sc.scrollTop;
  if (vx < 40 || vx > sc.clientWidth - nw - 120) sc.scrollTo({ left: q.x - (sc.clientWidth - nw) * .3, behavior: 'smooth' });
  if (vy < 0 || vy > sc.clientHeight - HEAD_H - 40) sc.scrollTo({ top: q.y - 120, behavior: 'smooth' });
}
function delSel() {
  const ids = [...sel]; if (!ids.length) return;
  const n = ids.length;
  commit(() => { removeTasks(plan, ids); }, `Tog bort ${n === 1 ? label(taskById(ids[0]) || { name: 'fasen' }) : n + ' faser'}. Ångra med ${MOD}Z.`);
  sel.clear(); render();
}
/** Markerade faser → uppgifter i din Inbox (Google Tasks). Planen ändras inte. */
function taskSel() {
  if (mode !== 'sheet') { toast(mode === 'demo' ? 'Det här är en exempelplan. Öppna ett projekt för att lägga uppgifter.' : 'Planen är inte hämtad från arket, så uppgiften kan inte läggas till nu.'); return; }
  const items = [...sel].map(taskById).filter(Boolean).map(t => { const d = sched.dates[t.id] || {}; return { name: label(t), section: t.group || '', start: d.start, end: d.end }; })
    .filter(x => x.start).sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : 0);
  if (items.length) openTaskForm(items, { today, toast });
}
function dupSel() {
  const ids = [...sel]; if (!ids.length) return;
  const out = commit(() => duplicateTasks(plan, ids));
  if (out && out.length) select(out);
}
function nudge(dd) {
  const ids = [...sel]; if (!ids.length) return;
  let note = '';
  commit(() => { note = shiftMany(plan, sched, ids, dd); });
  if (note) toast(note, 5000);
}
function addRow(section, afterId, focus) {
  const id = commit(() => newRow(plan, 'Ny rad', section || sections()[0], afterId));
  if (focus !== false) setTimeout(() => renameRow(id), 30);
  return id;
}
function renameRow(id) {
  const el = document.querySelector(`#side .sr.row[data-row="${CSS.escape(id)}"] .nm`); if (!el) return;
  const r = rowById(id);
  const inp = document.createElement('input'); inp.className = 'rn'; inp.value = r.name; el.replaceWith(inp); inp.focus(); inp.select();
  let done = false;
  const fin = ok => { if (done) return; done = true; const v = inp.value.trim(); inp.blur(); if (ok && v && v !== r.name) commit(() => { r.name = v; }); else render(); };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); fin(true); } if (e.key === 'Escape') { e.preventDefault(); fin(false); } e.stopPropagation(); });
  inp.addEventListener('blur', () => fin(true));
}
function renameSec(name) {
  const el = document.querySelector(`#side .sr.sec[data-sec="${CSS.escape(name)}"] .nm`); if (!el) return;
  const inp = document.createElement('input'); inp.className = 'rn'; inp.value = name; el.replaceWith(inp); inp.focus(); inp.select();
  inp.addEventListener('click', e => e.stopPropagation());
  let done = false;
  const fin = ok => { if (done) return; done = true; const v = inp.value.trim(); inp.blur();
    if (!ok || !v || v === name || plan.sections.some(s => s.name === v)) { render(); return; }
    commit(() => { plan.sections.forEach(s => { if (s.name === name) s.name = v; }); plan.rows.forEach(r => { if (r.section === name) r.section = v; }); plan.tasks.forEach(t => { if (t.group === name) t.group = v; }); ui.collapsed = ui.collapsed.map(c => c === name ? v : c); }); };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); fin(true); } if (e.key === 'Escape') { e.preventDefault(); fin(false); } e.stopPropagation(); });
  inp.addEventListener('blur', () => fin(true));
}
/** Byt namn direkt i stapeln. */
function renameBar(id, fresh) {
  const t = taskById(id); const q = L.pos[id]; if (!t || !q) return;
  const inp = document.createElement('input'); inp.className = 'barname'; inp.value = t.name;
  const x = q.ms ? q.x + L.px / 2 + 10 : q.x;
  inp.style.transform = `translate(${x}px,${q.y}px)`; inp.style.width = Math.max(160, q.ms ? 0 : q.w) + 'px';
  $('#bars').appendChild(inp); inp.focus(); inp.select();
  let done = false;
  const fin = ok => {
    if (done) return; done = true; const v = inp.value.trim(); inp.remove();
    if (ok && v && v !== t.name) { if (fresh) { t.name = v; changed(); } else commit(() => { t.name = v; }); }
    else if (fresh && !ok) { undo(); }
  };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); fin(true); } if (e.key === 'Escape') { e.preventDefault(); fin(false); } e.stopPropagation(); });
  inp.addEventListener('blur', () => fin(true));
  inp.addEventListener('pointerdown', e => e.stopPropagation());
}

// ---------- dra ----------
const sc = () => $('#sc');
function pointToLayer(e) { const r = $('#bars').getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
function rowAtY(y) { return L.rows.find(r => r.kind === 'row' && y >= r.y && y < r.y + r.h); }
function dateAtX(x) { return L.at(x); }
function tip(e, text) { const t = $('#tip'); t.hidden = false; t.textContent = text; const w = t.offsetWidth; t.style.transform = `translate(${Math.min(e.clientX + 14, innerWidth - w - 8)}px,${e.clientY + 18}px)`; }
function hideTip() { $('#tip').hidden = true; }
function rangeText(s, a, b, cal) { return a === b ? fmt(a) : `${fmtS(a)} – ${fmt(b)} · ${workdays(s, a, b, cal)} arbetsdagar`; }

function onDown(e) {
  if (e.button !== 0) return;
  hideMenu();
  if (e.target.closest('input, textarea, select, button')) return;
  const bar = e.target.closest('#bars .bar');
  const p = pointToLayer(e);
  if (bar) {
    const id = bar.dataset.id; const t = taskById(id); if (!t) return;
    const hd = e.target.closest('.hd');
    const m = hd ? (hd.classList.contains('hl') ? 'start' : 'end') : 'move';
    const additive = e.shiftKey || e.metaKey || e.ctrlKey;
    if (!sel.has(id) && !additive) { sel = new Set([id]); }
    const ids = m === 'move' && sel.has(id) && sel.size > 1 ? [...sel] : [id];
    drag = { kind: 'bar', id, ids, mode: m, x0: e.clientX, y0: e.clientY, p0: p, moved: false, additive, dd: 0, row: L.pos[id] && L.pos[id].rowId, base: snap() };
    bar.setPointerCapture(e.pointerId); e.preventDefault(); return;
  }
  const grip = e.target.closest('#side .grip');
  if (grip) {
    const row = grip.parentElement.dataset.row;
    drag = { kind: 'row', row, y0: e.clientY, moved: false };
    grip.setPointerCapture(e.pointerId); e.preventDefault(); return;
  }
  if (e.target.closest('#bars') || e.target.closest('#bg') || e.target.id === 'canvas') {
    const r = rowAtY(p.y);
    if (!r) { if (sel.size) { sel.clear(); render(); } return; }
    drag = { kind: 'draw', row: r.id, x0: p.x, p0: p, moved: false };
    $('#bars').setPointerCapture(e.pointerId); e.preventDefault();
  }
}
let raf = 0, lastMove = null;
function onMove(e) {
  if (!drag) return;
  lastMove = e;
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; moveStep(lastMove); });
}
function moveStep(e) {
  if (!drag) return;
  const p = pointToLayer(e);
  if (drag.kind === 'bar') {
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.moved && Math.abs(dx) < 4 && Math.abs(dy) < 5) return;
    if (!drag.moved) { drag.moved = true; document.body.classList.add('dragging'); drag.ids.forEach(id => els.get(id) && els.get(id).classList.add('lift')); }
    const r0 = sched.dates[drag.id]; const base = drag.mode === 'end' ? r0.end : r0.start;
    const dd = days(base, L.shift(base, Math.round(dx / L.px)));
    // byte av rad: bara en fas i taget
    let target = null;
    if (drag.mode === 'move' && drag.ids.length === 1 && Math.abs(dy) > 12) { const r = rowAtY(p.y); if (r && r.id !== drag.row) target = r.id; }
    document.querySelectorAll('#bands .band.drop').forEach(b => b.classList.remove('drop'));
    if (target) { const b = document.querySelector(`#bands .band[data-row="${CSS.escape(target)}"]`); if (b) b.classList.add('drop'); }
    // förhandsvisning: räkna om hela planen med ändringen, låt det som hänger med glida dit det hamnar
    if (dd !== drag.dd || target !== drag.target) {
      drag.dd = dd; drag.target = target;
      const pv = JSON.parse(drag.base);
      const s0 = sched;
      let note = '';
      if (dd) note = drag.ids.length > 1 ? shiftMany(pv, s0, drag.ids, dd) : applyEdit(pv, s0, drag.id, drag.mode, dd);
      if (target) { const t = pv.tasks.find(x => x.id === drag.id); const r = pv.rows.find(x => x.id === target); t.row = target; if (r) t.group = r.section; }
      const sp = planSchedule(pv);
      drag.preview = { p: pv, s: sp, note };
      const Lp = layout(pv, sp);
      const keep = plan; plan = pv; const keepS = sched; sched = sp;
      renderBars(Lp, true, drag.mode === 'move' && !target ? new Set(drag.ids) : null);
      plan = keep; sched = keepS;
      drag.Lp = Lp;
      const moved = Object.keys(sp.dates).filter(id => !drag.ids.includes(id) && s0.dates[id] && sp.dates[id] && s0.dates[id].start !== sp.dates[id].start).length;
      const r = sp.dates[drag.id];
      drag.tipText = (note ? note : drag.ids.length > 1 ? `${drag.ids.length} faser ${dd > 0 ? '+' : ''}${dd} dagar` : rangeText(sp, r.start, r.end, r.cal)) + (target ? ` · rad ${(pv.rows.find(x => x.id === target) || {}).name}` : '') + (moved ? ` · ${moved} ${moved === 1 ? 'fas' : 'faser'} till följer med` : '');
    }
    // det man drar följer musen mjukt (oavsett vad regelmotorn säger), resten har redan glidit på plats
    if (drag.mode === 'move' && !drag.target) drag.ids.forEach(id => { const el = els.get(id); const q = L.pos[id]; if (!el || !q) return; const x = (q.ms ? q.x + L.px / 2 : q.x) + dx; el.style.transform = `translate(${x}px,${q.y + (drag.ids.length === 1 ? Math.max(-8, Math.min(8, dy)) : 0)}px)`; el._tr = ''; });
    tip(e, drag.tipText || '');
  } else if (drag.kind === 'draw') {
    const dx = p.x - drag.x0; if (!drag.moved && Math.abs(dx) < 5) return;
    drag.moved = true;
    const a = dateAtX(Math.min(drag.x0, p.x)), b = dateAtX(Math.max(drag.x0, p.x));
    let g = $('#ghost'); g.hidden = false;
    const r = L.rows.find(x => x.id === drag.row);
    g.style.transform = `translate(${L.X(a)}px,${r.y + ROWPAD}px)`; g.style.width = Math.max(L.px, L.X(addDays(b, 1)) - L.X(a)) + 'px';
    drag.a = a; drag.b = b;
    tip(e, `Ny fas ${rangeText(sched, a, b, 'w5')}`);
  } else if (drag.kind === 'row') {
    const dy = e.clientY - drag.y0; if (!drag.moved && Math.abs(dy) < 5) return;
    drag.moved = true;
    const sp = $('#side').getBoundingClientRect(); const y = e.clientY - sp.top;
    // släpp före den rad man pekar på, eller sist i en sektion
    const r = L.rows.find(x => x.kind !== 'sec' && y >= x.y && y < x.y + x.h) || L.rows.find(x => x.kind === 'sec' && y >= x.y && y < x.y + x.h);
    drag.target = r || null;
    const line = $('#dropline'); line.hidden = !r; if (r) line.style.top = (r.kind === 'sec' ? r.y + r.h : r.y) + 'px';
    tip(e, r ? (r.kind === 'row' ? `Före ${rowById(r.id).name}` : r.kind === 'add' ? `Sist i ${r.section}` : `Först i ${r.section}`) : 'Flytta raden');
  }
}
function onUp(e) {
  if (!drag) return;
  if (raf) { cancelAnimationFrame(raf); raf = 0; moveStep(e); }
  const d = drag; drag = null; hideTip(); document.body.classList.remove('dragging');
  document.querySelectorAll('.lift').forEach(x => x.classList.remove('lift'));
  document.querySelectorAll('#bands .band.drop').forEach(b => b.classList.remove('drop'));
  $('#ghost').hidden = true; $('#dropline').hidden = true;
  if (d.kind === 'bar') {
    if (!d.moved) {
      if (d.additive) select([d.id], { toggle: true }); else select([d.id]);
      return;
    }
    if (d.cancel || !d.preview || (!d.dd && !d.target)) { render(); return; }
    if (d.preview.note && d.dd && JSON.stringify(d.preview.p) === d.base) { render(); toast(d.preview.note, 5000); return; }
    undoStack.push(d.base); redoStack.length = 0;
    plan = d.preview.p; sched = d.preview.s;
    dirty = true; draft.set(KC.tag, plan); scheduleSave();
    $('#bars').classList.add('anim'); render(); setTimeout(() => $('#bars').classList.remove('anim'), 220);
    if (d.preview.note) toast(d.preview.note, 5000);
  } else if (d.kind === 'draw') {
    if (!d.moved) { if (sel.size) { sel.clear(); render(); } return; }
    const n = workdays(sched, d.a, d.b, 'w5');
    const id = commit(() => newTask(d.row, sched.cal.firstWork(d.a, 'w5'), n));
    sel = new Set([id]); render(); renameBar(id);
  } else if (d.kind === 'row') {
    if (!d.moved || !d.target) return;
    const r = rowById(d.row); const tg = d.target;
    commit(() => {
      plan.rows.splice(plan.rows.indexOf(r), 1);
      if (tg.kind === 'row') { const tr = rowById(tg.id); r.section = tr.section; plan.rows.splice(plan.rows.indexOf(tr), 0, r); }
      else if (tg.kind === 'sec') { r.section = tg.section; const i = plan.rows.findIndex(x => x.section === tg.section); if (i >= 0) plan.rows.splice(i, 0, r); else plan.rows.push(r); }
      else { r.section = tg.section; let i = -1; plan.rows.forEach((x, j) => { if (x.section === tg.section) i = j; }); plan.rows.splice(i + 1, 0, r); }
      plan.tasks.forEach(t => { if (t.row === r.id) t.group = r.section; });
    });
  }
}
function cancelDrag() { if (!drag) return; if (drag.kind === 'bar') { drag.cancel = true; } onUp(lastMove || { clientX: 0, clientY: 0 }); render(); }

// ---------- zoom ----------
function setZoom(px, anchorClientX) {
  px = Math.max(1, Math.min(48, px));
  const s = sc(); const nw = $('#side').offsetWidth;
  const ax = anchorClientX == null ? s.clientWidth / 2 : anchorClientX - s.getBoundingClientRect().left - nw;
  const xa = s.scrollLeft + ax; const dAt = L.at(xa); const frac = (xa % ui.px) / ui.px;
  ui.px = px; store('ui', ui);
  render();
  s.scrollLeft = L.X(dAt) + frac * px - ax;
}
function scrollToDate(d, smooth) {
  const s = sc(); const nw = $('#side').offsetWidth;
  s.scrollTo({ left: Math.max(0, L.X(d) - (s.clientWidth - nw) * .25), behavior: smooth ? 'smooth' : 'auto' });
}

// ---------- meny (högerklick) ----------
function showMenu(e, items) {
  const m = $('#menu');
  m.innerHTML = items.map(it => it === '-' ? '<hr>' : it.html ? it.html : `<button type="button" data-k="${it.k}"${it.danger ? ' class="danger"' : ''}>${esc(it.label)}${it.kbd ? `<kbd>${it.kbd}</kbd>` : ''}</button>`).join('');
  m.hidden = false;
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.min(e.clientX, innerWidth - w - 8) + 'px'; m.style.top = Math.min(e.clientY, innerHeight - h - 8) + 'px';
  m._items = items; m._ctx = e;
}
function hideMenu() { $('#menu').hidden = true; }
function onContext(e) {
  const bar = e.target.closest('#bars .bar');
  const p = pointToLayer(e);
  if (bar) {
    e.preventDefault();
    const id = bar.dataset.id; if (!sel.has(id)) select([id]);
    const t = taskById(id);
    showMenu(e, [{ k: 'rename', label: 'Byt namn', kbd: '↩' }, { html: `<div class="mrow">${swatches(t.color || '')}</div>` }, '-',
      { k: 'task', label: sel.size > 1 ? `Lägg ${sel.size} som uppgifter …` : 'Lägg som uppgift …' }, { k: 'dup', label: 'Duplicera', kbd: MOD + 'D' }, isMs(t) ? null : { k: 'ms', label: 'Gör till milstolpe' }, t.locked ? { k: 'unlock', label: 'Lås upp' } : t.type === 'fixed' ? { k: 'lock', label: 'Lås som hållpunkt' } : null, '-',
      { k: 'del', label: sel.size > 1 ? `Ta bort ${sel.size} faser` : 'Ta bort', kbd: '⌫', danger: true }].filter(Boolean));
    return;
  }
  const nm = e.target.closest('#side .sr.row');
  if (nm) { e.preventDefault(); const rid = nm.dataset.row; showMenu(e, [{ k: 'rrename', label: 'Byt namn' }, { k: 'rbold', label: rowById(rid).bold ? 'Vanlig text' : 'Fet text' }, { k: 'rnew', label: 'Ny rad under' }, '-', { k: 'rdel', label: plan.tasks.some(t => t.row === rid) ? 'Ta bort raden och dess faser' : 'Ta bort raden', danger: true }]); $('#menu')._row = rid; return; }
  if (e.target.closest('#bars') || e.target.closest('#bg')) {
    const r = rowAtY(p.y); if (!r) return; e.preventDefault();
    showMenu(e, [{ k: 'lnew', label: 'Ny fas här' }, { k: 'lms', label: 'Ny milstolpe här' }, { k: 'rnew', label: 'Ny rad under' }]);
    $('#menu')._row = r.id; $('#menu')._date = dateAtX(p.x);
  }
}
function onMenu(e) {
  const b = e.target.closest('button'); if (!b) return;
  const m = $('#menu'); hideMenu();
  if (b.dataset.color !== undefined) { commit(() => [...sel].forEach(id => { const t = taskById(id); if (b.dataset.color) t.color = b.dataset.color; else delete t.color; })); return; }
  const k = b.dataset.k; const t = taskById([...sel][0]);
  if (k === 'rename' && t) renameBar(t.id);
  else if (k === 'dup') dupSel();
  else if (k === 'task') taskSel();
  else if (k === 'del') delSel();
  else if (k === 'ms' && t) commit(() => { const d = sched.dates[t.id]; t.ms = true; t.type = 'fixed'; t.start = t.end = d.end; delete t.dur; delete t.hours; delete t.fs; delete t.fe; });
  else if (k === 'lock' && t) commit(() => { t.locked = true; });
  else if (k === 'unlock' && t) commit(() => { delete t.locked; });
  else if (k === 'rrename') renameRow(m._row);
  else if (k === 'rbold') commit(() => { const r = rowById(m._row); if (r.bold) delete r.bold; else r.bold = true; });
  else if (k === 'rnew') { const r = rowById(m._row); addRow(r.section, r.id); }
  else if (k === 'rdel') { const rid = m._row; const ids = plan.tasks.filter(x => x.row === rid).map(x => x.id); commit(() => { if (ids.length) removeTasks(plan, ids); plan.rows = plan.rows.filter(r => r.id !== rid); }, `Tog bort raden. Ångra med ${MOD}Z.`); }
  else if (k === 'lnew') { const id = commit(() => newTask(m._row, sched.cal.firstWork(m._date, 'w5'), 5)); sel = new Set([id]); render(); renameBar(id, false); }
  else if (k === 'lms') { const r = rowById(m._row); const id = commit(() => { const nid = uniqueId(plan, 'ms'); plan.tasks.push({ id: nid, name: 'Milstolpe', group: r.section, row: r.id, type: 'fixed', ms: true, start: m._date, end: m._date, deps: [] }); return nid; }); sel = new Set([id]); render(); renameBar(id); }
}

// ---------- tangentbord ----------
function onKey(e) {
  const k = e.key.toLowerCase(); const cmd = e.metaKey || e.ctrlKey;
  if (k === 'escape' && drag) { cancelDrag(); return; }
  if (!$('#menu').hidden && k === 'escape') { hideMenu(); return; }
  if (/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) { if (k === 'escape') document.activeElement.blur(); return; }
  if (cmd && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
  if (cmd && ((k === 'z' && e.shiftKey) || k === 'y')) { e.preventDefault(); redo(); return; }
  if (cmd && k === 'a') { e.preventDefault(); select(plan.tasks.filter(visible).map(t => t.id)); return; }
  if (cmd && (k === '+' || k === '=')) { e.preventDefault(); setZoom(ui.px * 1.4); return; }
  if (cmd && k === '-') { e.preventDefault(); setZoom(ui.px / 1.4); return; }
  if (k === 't' && !cmd) { scrollToDate(today, true); return; }
  if (!sel.size) return;
  if (cmd && k === 'd') { e.preventDefault(); dupSel(); }
  else if (k === 'delete' || k === 'backspace') { e.preventDefault(); delSel(); }
  else if (k === 'arrowleft' || k === 'arrowright') { e.preventDefault(); nudge((k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 7 : 1)); }
  else if (k === 'enter') { e.preventDefault(); if (sel.size === 1) renameBar([...sel][0]); }
  else if (k === 'escape') { sel.clear(); render(); }
}

// ---------- spara ----------
function scheduleSave() {
  if (mode === 'demo') { renderStatus(); return; }
  if (mode !== 'sheet') return;
  clearTimeout(saveT); saveT = setTimeout(save, 1800); renderStatus();
}
async function save() {
  if (mode !== 'sheet' || !dirty) return;
  if (saving) { scheduleSave(); return; }
  if (drag) { scheduleSave(); return; }
  saving = true; saveMsg = ''; renderStatus();
  plan.meta.updated = today;
  const sentPlan = snap();
  try {
    const r = await savePlan(KC.tag, plan, sched, raw, statusRows());
    raw = r.raw; if (r.version) version = r.version;
    if (r.conflicts) saveMsg = `${r.conflicts} rad${r.conflicts === 1 ? '' : 'er'} hade ändrats i arket av någon annan och sparades inte. Hämta om planen (⋯) och gör om de ändringarna.`;
    else if (r.miss.length) saveMsg = `Kunde inte spara ${r.miss.join(', ')}.`;
    if (snap() === sentPlan) { dirty = !!(r.conflicts || r.miss.length); if (!dirty) { draft.clear(KC.tag); loadedAt = Date.now(); } }
    else scheduleSave();
    try { parent.postMessage({ kcPlan: dirty ? 'unsaved' : 'saved', tag: KC.tag }, location.origin); } catch (e) {}
  } catch (err) {
    saveMsg = 'Kunde inte nå arket. Ändringarna finns kvar här och sparas när det går.';
    clearTimeout(saveT); saveT = setTimeout(save, 20000);
  } finally { saving = false; renderStatus(); }
}
// Fliken Status: kommande hållpunkter och varningar (läses av KC:s Idag). Samma kolumner som gamla vyn.
function statusRows() {
  const lim = addDays(today, 120), proj = plan.meta.title || KC.tag;
  const rows = [['Typ', 'Nivå', 'Datum', 'Projekt', 'Moment', 'ID', 'Text', 'Mottagare', 'Ansvarig', 'Uppdaterad']];
  const rec = t => (t.to || []).map(id => ((plan.recipients || []).find(x => x.id === id) || { name: id }).name).join(', ');
  const dl = [];
  plan.tasks.forEach(t => { const d = sched.dates[t.id]; if (!d) return;
    const push = (date, txt) => { if (date >= today && date <= lim) dl.push(['deadline', '', date, proj, label(t), t.id, txt, rec(t), t.owner || '', today]); };
    if (t.read) { push(d.start, `${rec(t) || 'Mottagaren'} får materialet, ${t.dlvAt || 'dagens början'}`); push(d.end, `Feedback senast, ${t.fbAt || 'dagens slut'}`); }
    else if (isMs(t)) push(d.start, t.locked ? 'Låst hållpunkt' : (t.to || []).length ? 'Leverans till ' + rec(t) : 'Milstolpe');
  });
  dl.sort((a, b) => a[2] < b[2] ? -1 : 1).forEach(r => rows.push(r));
  (sched.flags || []).forEach(f => { const t = taskById(f.id); if (!t) return; const by = taskById(f.by);
    const txt = f.slack < 0 ? `${-f.slack} arbetsdagar för sent i förhållande till ${by ? label(by) : f.by}` : `bara ${f.slack} arbetsdagars marginal till ${by ? label(by) : f.by}`;
    rows.push(['varning', f.level === 'bad' ? 'röd' : 'gul', (sched.dates[f.id] || {}).start || '', proj, label(t), f.id, txt, rec(t), t.owner || '', today]); });
  return rows;
}

// ---------- start ----------
function toast(msg, ms) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, ms || 3200); }
function setPlan(p, how) {
  plan = p; sched = planSchedule(plan); sections(plan);
  const first = !L;
  render();
  if (first) { const d = Object.values(sched.dates); const lo = d.reduce((m, x) => x.start < m ? x.start : m, '9999'); scrollToDate(today > lo && today < addDays(lo, 1500) ? addDays(today, -14) : lo); }
}
async function load(user) {
  if (!KC.tag || !KC.sources.length || KC.demo) {
    mode = 'demo';
    const d = draft.get(''); setPlan(d && d.plan ? normalize(d.plan) : demoPlan());
    if (!KC.demo && KC.tag && !KC.sources.length) toast('KC är inte kopplat till någon källa. Du ser en exempelplan.', 6000);
    return;
  }
  try {
    const r = await readPlan(KC.tag, user ? null : c => { if (!plan) { raw = c.raw; mode = 'sheet'; setPlan(c.plan); } });
    if (dirty && !user) { raw = r.raw; version = r.version; return; } // ändrat på den cachade kopian: spara över den färska läsningen
    raw = r.raw; version = r.version; mode = 'sheet'; dirty = false; loadedAt = Date.now(); saveMsg = '';
    undoStack.length = 0; redoStack.length = 0; cleanSelAfter(r.plan);
    setPlan(r.plan);
    const d = draft.get(KC.tag);
    if (d && d.plan && JSON.stringify(normalize(clone(d.plan)).tasks) !== JSON.stringify(r.plan.tasks) && Date.now() - d.at < 30 * 864e5) { draftOffer = { stamp: new Date(d.at).toLocaleString('sv-SE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), plan: d.plan }; renderStatus(); }
    if (user) toast(`Hämtade ${r.plan.tasks.length} faser på ${r.plan.rows.length} rader.`);
  } catch (err) {
    if (plan) { saveMsg = 'Kunde inte hämta planen från arket. Du ser senast hämtade kopia.'; renderStatus(); return; }
    mode = 'error'; saveMsg = err && err.code === 'kc_nosource' ? 'KC är inte kopplat till någon källa.' : `Kunde inte hämta planen${err && err.message ? ': ' + err.message : ''}.`;
    setPlan(demoPlan()); mode = 'error'; renderStatus();
  }
}
function cleanSelAfter(p) { sel = new Set([...sel].filter(id => p.tasks.some(t => t.id === id))); }

function wire() {
  const s = sc();
  s.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', () => cancelDrag());
  s.addEventListener('contextmenu', onContext);
  s.addEventListener('scroll', () => { if (stickT) return; stickT = requestAnimationFrame(() => { stickT = 0; stickLabels(); }); }, { passive: true });
  s.addEventListener('dblclick', e => {
    const bar = e.target.closest('#bars .bar');
    if (bar) { renameBar(bar.dataset.id); return; }
    const nm = e.target.closest('#side .sr.row .nm'); if (nm) { renameRow(nm.parentElement.dataset.row); return; }
    const sn = e.target.closest('#side .sr.sec .nm'); if (sn) { renameSec(sn.parentElement.dataset.sec); return; }
    if (e.target.closest('#bars') || e.target.closest('#bg')) { const p = pointToLayer(e); const r = rowAtY(p.y); if (!r) return; const id = commit(() => newTask(r.id, sched.cal.firstWork(dateAtX(p.x), 'w5'), 5)); sel = new Set([id]); render(); renameBar(id); }
  });
  $('#side').addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) { const sec = e.target.closest('.sr.sec'); if (sec) toggleSec(sec.dataset.sec); return; }
    const sr = b.closest('.sr');
    if (b.dataset.act === 'toggle') toggleSec(sr.dataset.sec);
    if (b.dataset.act === 'addrow') addRow(sr.dataset.sec, null);
  });
  s.addEventListener('wheel', e => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); setZoom(ui.px * Math.exp(-e.deltaY * 0.01), e.clientX); }, { passive: false });
  $('#zoom').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setZoom(+b.dataset.px); });
  $('#films').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; ui.film = b.dataset.film; store('ui', ui); sel.clear(); render(); });
  $('#btnToday').addEventListener('click', () => scrollToDate(today, true));
  $('#btnWe').addEventListener('click', () => { const s0 = sc(); const nw = $('#side').offsetWidth; const d = L.at(s0.scrollLeft + (s0.clientWidth - nw) / 2); ui.hideWe = !ui.hideWe; store('ui', ui); gridKey = ''; render(); s0.scrollLeft = L.X(d) - (s0.clientWidth - nw) / 2; });
  $('#btnUndo').addEventListener('click', undo); $('#btnRedo').addEventListener('click', redo);
  $('#btnNew').addEventListener('click', e => { const r = e.currentTarget.getBoundingClientRect(); showNew({ clientX: r.left, clientY: r.bottom + 6 }); });
  $('#btnMore').addEventListener('click', e => { const r = e.currentTarget.getBoundingClientRect(); showMore({ clientX: r.right - 260, clientY: r.bottom + 6 }); });
  $('#menu').addEventListener('change', e => { if (e.target.dataset.pick) { pickColor(e.target.value); hideMenu(); } });
  $('#menu').addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.dataset.x) { onExtra(b.dataset.x); hideMenu(); return; } onMenu(e); });
  $('#panel').addEventListener('input', onPanelInput); $('#panel').addEventListener('change', onPanelInput); $('#panel').addEventListener('click', onPanelClick);
  $('#status').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !draftOffer) return; if (b.dataset.act === 'draft-use') { const p = normalize(clone(draftOffer.plan)); draftOffer = null; commit(() => { plan.tasks = p.tasks; plan.rows = p.rows; plan.sections = p.sections; plan.settings = p.settings; }, 'Återställt. Sparar till arket…'); } else { draftOffer = null; draft.clear(KC.tag); renderStatus(); } });
  document.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', e => { if (!$('#menu').hidden && !e.target.closest('#menu') && !e.target.closest('#btnNew') && !e.target.closest('#btnMore')) hideMenu(); });
  window.addEventListener('beforeunload', e => { if (dirty && mode === 'sheet') { draft.set(KC.tag, plan); e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('resize', () => render());
  // har någon annan sparat? Utan osparat här hämtas den nya versionen tyst.
  setInterval(async () => {
    if (document.hidden || saving || dirty || drag || mode !== 'sheet') return;
    try { const v = await sheetVersion(KC.tag); if (v && version && v > version) await load(false); } catch (e) {}
  }, 60000);
}
function toggleSec(name) { ui.collapsed = ui.collapsed.includes(name) ? ui.collapsed.filter(x => x !== name) : ui.collapsed.concat(name); store('ui', ui); render(); }
function showNew(e) {
  showMenu(e, [{ html: '<button type="button" data-x="newtask">Ny fas<kbd>dra i en rad</kbd></button>' }, { html: '<button type="button" data-x="newms">Ny milstolpe</button>' }, { html: '<button type="button" data-x="newrow">Ny rad</button>' }, { html: '<button type="button" data-x="newsec">Ny sektion</button>' }]);
}
function showMore(e) {
  showMore._e = e;
  const theme = store('theme') || localStorage.getItem('kc_plan.theme') || '"auto"';
  showMenu(e, [
    mode === 'sheet' ? { html: '<button type="button" data-x="reload">Hämta om från arket</button>' } : null,
    raw && mode === 'sheet' ? { html: '<button type="button" data-x="sheet">Öppna arket i Google Sheets</button>' } : null,
    { html: '<button type="button" data-x="old">Gamla vyn <kbd>resurser, mallar, budget, export</kbd></button>' }, '-',
    { html: `<div class="mlabel">Kolumner</div><div class="mrow chips">${COLS.map(([k, n]) => `<button type="button" data-x="col:${k}" aria-pressed="${colsPicked(k)}">${n}</button>`).join('')}</div>` }, '-',
    { html: `<div class="mrow seg" role="group" aria-label="Utseende">${[['auto', 'Auto'], ['light', 'Ljust'], ['dark', 'Mörkt']].map(([k, n]) => `<button type="button" data-x="theme:${k}" aria-pressed="${JSON.parse(theme) === k}">${n}</button>`).join('')}</div>` }, '-',
    { html: `<div class="mhelp"><b>Snabbt</b><br>Dra i en tom rad: ny fas · Dubbelklick: byt namn · Dra i kanten: längd · ${MOD}scroll eller nyp: zooma · T: idag · Pilar: knuffa · ${MOD}D: duplicera · ${MOD}Z: ångra</div>` },
  ].filter(Boolean));
}
let sheetUrl = '';
function onExtra(x) {
  if (x === 'reload') { if (dirty) { toast('Du har osparade ändringar. De sparas först.'); save(); return; } load(true); }
  else if (x === 'sheet') { const u = sheetUrl || ((lsGetSnap() || {}).url); if (u) window.open(u, '_blank', 'noopener'); else toast('Hittar inte arkets adress.'); }
  else if (x === 'old') { localStorage.setItem('kc_plan2.use', '0'); location.href = 'plan.html' + location.search + location.hash; }
  else if (x.startsWith('col:')) { const k = x.slice(4); const on = COLS.map(c => c[0]).filter(colsPicked); ui.cols = on.includes(k) ? on.filter(c => c !== k) : on.concat(k); store('ui', ui); render(); setTimeout(() => showMore(showMore._e), 0); return; }
  else if (x.startsWith('theme:')) { const v = x.slice(6); localStorage.setItem('kc_plan.theme', JSON.stringify(v)); applyTheme(v); }
  else if (x === 'newtask' || x === 'newms') {
    const t0 = taskById([...sel][0]); const rid = (t0 && t0.row) || (plan.rows[0] || {}).id || addRow(null, null, false);
    const start = sched.cal.firstWork(t0 ? addDays(sched.dates[t0.id].end, 1) : today, 'w5');
    const id = commit(() => { if (x === 'newms') { const nid = uniqueId(plan, 'ms'); const r = rowById(rid); plan.tasks.push({ id: nid, name: 'Milstolpe', group: r.section, row: rid, type: 'fixed', ms: true, start, end: start, deps: [] }); return nid; } return newTask(rid, start, 10); });
    sel = new Set([id]); render(); reveal(id); setTimeout(() => renameBar(id), 260);
  }
  else if (x === 'newrow') { const t0 = taskById([...sel][0]); const r = t0 && rowById(t0.row); addRow(r ? r.section : sections()[sections().length - 1], r ? r.id : null); }
  else if (x === 'newsec') { let name = 'Ny sektion', n = 2; sections(); while (plan.sections.some(s => s.name === name)) name = 'Ny sektion ' + n++; commit(() => { plan.sections.push({ name }); newRow(plan, 'Ny rad', name); }); setTimeout(() => renameSec(name), 30); }
}
const lsGetSnap = () => { try { return JSON.parse(localStorage.getItem('kc_plansnap_' + JSON.stringify({ tag: KC.tag })) || 'null'); } catch (e) { return null; } };
function applyTheme(v) { const r = document.documentElement; if (v === 'light' || v === 'dark') r.dataset.theme = v; else delete r.dataset.theme; }

(function start() {
  try { applyTheme(JSON.parse(localStorage.getItem('kc_plan.theme') || '"auto"')); } catch (e) {}
  if (window.parent !== window) document.body.classList.add('embedded');
  localStorage.setItem('kc_plan2.use', '1');
  $('#zoom').innerHTML = ZOOMS.map(([k, n, px]) => `<button type="button" data-px="${px}">${n}</button>`).join('');
  // (radhuvudet ritas av renderCorner)
  wire();
  load(false).then(() => { const s = lsGetSnap(); if (s && s.url) sheetUrl = s.url; });
})();
