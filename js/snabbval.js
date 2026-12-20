/* KC – Snabbval: ett blad med det man vill göra direkt. Öppnas med kc://ny (genvägen med + i iPhone-dockan),
   #/ny i webbläsaren, eller genom att hålla in + i flikraden. */
import { $, toast, go, store } from './core.js';
import { icon } from './icons.js';
import { openAdd, openEvent } from './ui.js';

// Egna glyfer som inte finns i icons.js.
const G = {
  wave: '<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  clip: '<rect x="6" y="4.5" width="12" height="16" rx="2"/><path d="M9.5 4.5V3.5h5v1M9 11h6M9 14.5h4"/>',
  pdf: '<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M8.5 13.5h7M8.5 16.5h5M14 3.5V8h4"/>',
  up: '<path d="m7 14 5-5 5 5"/>', down: '<path d="m7 10 5 5 5-5"/>',
  drive: '<path d="M8.5 4h7l5.5 9.5-3.5 6h-11L3 13.5z"/><path d="M8.5 4 12 10M15.5 4 9 15.5M21 13.5H10"/>',
};
const svg = (n, s = 20) => G[n] ? `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${G[n]}</svg>` : icon(n, s);

// Röstläget i Claude och ChatGPT nås bara via Genvägar (deras egna åtgärder), så KC kör en genväg med det namnet.
const runShortcut = name => open('shortcuts://run-shortcut?name=' + encodeURIComponent(name));
function open(url) {
  // I appen öppnas allt som inte är KC utanför (UIApplication.open), så universella länkar startar rätt app.
  const w = window.open(url, '_blank', 'noopener'); if (!w && !/^https?:/.test(url)) location.href = url;
}

// Väntar på att en knapp dyker upp (vyn ritas efter navigeringen) och trycker på den.
function clickWhen(sel, ms = 4000) {
  const t0 = Date.now(); const tick = () => { const b = document.querySelector(sel); if (b) return b.click(); if (Date.now() - t0 < ms) setTimeout(tick, 120); }; setTimeout(tick, 150);
}
const nextHalf = () => { const n = new Date(), m = Math.ceil((n.getHours() * 60 + n.getMinutes() + 15) / 30) * 30; return m >= 23 * 60 ? '09:00' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
function readLaterFromClipboard() {
  // Måste anropas direkt i trycket, annars nekar iOS urklippet.
  const p = navigator.clipboard?.readText?.(); if (!p) return toast('Urklippet går inte att läsa här');
  p.then(txt => {
    const u = /https?:\/\/\S+/i.exec(txt || '')?.[0];
    if (!u) return toast('Ingen länk i urklippet');
    return import('./navet.js').then(n => n.saveLink(u.replace(/[).,]+$/, ''), 'lasa', null, ''));
  }).catch(e => toast('Kunde inte läsa urklippet – ' + e.message));
}

/** Åtgärderna i ordning. stor = de tre rutorna överst. */
export const ACTIONS = [
  { id: 'uppgift', t: 'Ny uppgift', ic: 'check', c: '#3A78D6', stor: 1, run: () => openAdd('task') },
  { id: 'anteckning', t: 'Ny anteckning', ic: 'note', c: '#E0A100', stor: 1, run: () => openAdd('note') },
  { id: 'handelse', t: 'Ny händelse', ic: 'calendar', c: '#E5484D', stor: 1, run: () => openAdd('event') },
  { grp: 'Fånga' },
  { id: 'rost', t: 'Röstanteckning', s: 'Spelar in direkt i en ny anteckning', ic: 'mic', c: '#E5484D', run: () => { openAdd('note'); clickWhen('.kne [data-rec], [data-rec]'); } },
  { id: 'las', t: 'Läs senare', s: 'Sparar länken i urklippet i läslistan', ic: 'clip', c: '#11A27F', run: readLaterFromClipboard },
  { id: 'pdf', t: 'Anteckna i manus-PDF', s: 'Välj PDF från Drive och skriv noter', ic: 'pdf', c: '#5E584E', run: () => { go('anteckningar'); clickWhen('[data-newpdf]'); } },
  { grp: 'Planera' },
  { id: 'block', t: 'Blocka tid', s: 'Fokustid i kalendern från nästa halvtimme', ic: 'clock', c: '#3A78D6', run: () => openEvent(null, null, { title: 'Fokustid', time: nextHalf() }) },
  { id: 'planera', t: 'Planera dagen', s: 'Claude föreslår dagens ordning', ic: 'sun', c: '#E8833A', run: () => import('./ritual.js').then(m => m.planDay()) },
  { grp: 'Claude' },
  { id: 'claude-prata', t: 'Prata med Claude', s: 'Röstläge', ic: 'wave', c: '#D97757', run: () => runShortcut('Prata med Claude') },
  { id: 'claude-skriv', t: 'Skriv till Claude', s: 'Ny chatt', ic: 'spark', c: '#D97757', run: () => open('https://claude.ai/new') },
  { id: 'kc-claude', t: 'Fråga KC', s: 'Claude med din kalender, uppgifter och mejl', ic: 'spark', c: '#8A63D2', run: () => import('./search.js').then(m => m.openPalette('', 'claude')) },
  { grp: 'ChatGPT' },
  { id: 'gpt-prata', t: 'Prata med ChatGPT', s: 'Röstläge', ic: 'wave', c: '#2B2B2B', run: () => runShortcut('Prata med ChatGPT') },
  { id: 'gpt-skriv', t: 'Skriv till ChatGPT', s: 'Ny chatt', ic: 'chat', c: '#2B2B2B', run: () => open('https://chatgpt.com/') },
  { grp: 'Hitta' },
  { id: 'sok', t: 'Sök i KC', s: 'Uppgifter, anteckningar, mejl, personer', ic: 'search', c: '#6B7280', run: () => import('./search.js').then(m => m.openPalette()) },
  { id: 'drive', t: 'Sök i Google Drive', ic: 'drive', c: '#1E9A5A', run: () => import('./search.js').then(m => { m.openPalette('typ:drive '); const i = $('#pInput'); i?.dispatchEvent(new Event('input')); }) },
];

// Ordning och dolda val sparas per enhet (Redigera i bladets huvud).
const cfg = () => ({ order: [], hidden: [], ...store.get('pref_snabbval', {}) });
const saveCfg = c => store.set('pref_snabbval', c);
let EDIT = false;

/** Grupperna med valen i sparad ordning. Första gruppen (namn null) är de stora rutorna. */
function groups() {
  const c = cfg(), out = [{ name: null, items: [] }];
  for (const a of ACTIONS) { if (a.grp) out.push({ name: a.grp, items: [] }); else if (a.stor) out[0].items.push(a); else out[out.length - 1].items.push(a); }
  const rank = a => { const i = c.order.indexOf(a.id); return i < 0 ? 1e3 + ACTIONS.indexOf(a) : i; };
  out.forEach(g => g.items.sort((x, y) => rank(x) - rank(y)));
  return out;
}

function draw(d) {
  const c = cfg(), hid = a => c.hidden.includes(a.id), gs = groups();
  const tile = a => `<button class="qs-tile" data-q="${a.id}" style="--qc:${a.c}"><i class="qs-ic">${svg(a.ic, 24)}</i><span>${a.t}</span></button>`;
  const row = a => `<button class="qs-row" data-q="${a.id}" style="--qc:${a.c}"><i class="qs-ic">${svg(a.ic, 19)}</i><span class="qs-t"><b>${a.t}</b>${a.s ? `<small>${a.s}</small>` : ''}</span></button>`;
  const erow = (a, i, n) => `<div class="qs-row qs-erow ${hid(a) ? 'off' : ''}" style="--qc:${a.c}"><i class="qs-ic">${svg(a.ic, 19)}</i><span class="qs-t"><b>${a.t}</b></span>
    <button class="qs-mv" data-up="${a.id}" ${i ? '' : 'disabled'} aria-label="Flytta upp">${svg('up', 18)}</button><button class="qs-mv" data-down="${a.id}" ${i < n - 1 ? '' : 'disabled'} aria-label="Flytta ner">${svg('down', 18)}</button>
    <button class="qs-sw ${hid(a) ? '' : 'on'}" data-hide="${a.id}" role="switch" aria-checked="${!hid(a)}" aria-label="Visa ${a.t}"><i></i></button></div>`;
  const head = `<div class="qs-head"><b>${EDIT ? 'Redigera' : 'Snabbval'}</b><span class="qs-hb">${EDIT ? '<button class="qs-done" data-qedit>Klar</button>' : `<button class="qs-edit" data-qedit>Redigera</button><button class="qs-x" data-qclose aria-label="Stäng">${icon('x', 18)}</button>`}</span></div>`;
  if (EDIT) {
    d.innerHTML = head + `<p class="qs-hint">Välj vilka val som visas och i vilken ordning. Sparas på den här enheten.</p>` +
      gs.map(g => `<div class="qs-list">${`<div class="qs-grp">${g.name || 'Rutor överst'}</div>`}${g.items.map((a, i) => erow(a, i, g.items.length)).join('')}</div>`).join('');
    return;
  }
  const tiles = gs[0].items.filter(a => !hid(a));
  d.innerHTML = head + (tiles.length ? `<div class="qs-tiles" style="--n:${Math.min(tiles.length, 3)}">${tiles.map(tile).join('')}</div>` : '') +
    `<div class="qs-list">${gs.slice(1).map(g => { const v = g.items.filter(a => !hid(a)); return v.length ? `<div class="qs-grp">${g.name}</div>` + v.map(row).join('') : ''; }).join('')}</div>`;
}

function move(id, dir) {
  const c = cfg(), g = groups().find(x => x.items.some(a => a.id === id)); if (!g) return;
  const ids = g.items.map(a => a.id), i = ids.indexOf(id), j = i + dir; if (j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  c.order = [...c.order.filter(x => !ids.includes(x)), ...ids]; saveCfg(c);
}

function dlg() {
  let d = $('#quickDlg'); if (d) return d;
  d = document.createElement('dialog'); d.id = 'quickDlg'; d.className = 'qsheet'; d.setAttribute('aria-label', 'Snabbval');
  document.body.append(d);
  d.addEventListener('close', () => { EDIT = false; });
  d.addEventListener('click', e => {
    if (e.target === d || e.target.closest('[data-qclose]')) return d.close();
    if (e.target.closest('[data-qedit]')) { EDIT = !EDIT; return draw(d); }
    const up = e.target.closest('[data-up]'), dn = e.target.closest('[data-down]'), hd = e.target.closest('[data-hide]');
    if (up || dn) { move((up || dn).dataset.up || (up || dn).dataset.down, up ? -1 : 1); return draw(d); }
    if (hd) { const c = cfg(), id = hd.dataset.hide; c.hidden = c.hidden.includes(id) ? c.hidden.filter(x => x !== id) : [...c.hidden, id]; saveCfg(c); return draw(d); }
    const b = e.target.closest('[data-q]'); if (!b) return;
    const a = ACTIONS.find(x => x.id === b.dataset.q); d.close();
    try { a?.run(); } catch (err) { toast('Gick inte att öppna – ' + err.message); }
  });
  return d;
}

export function openQuick() { const d = dlg(); if (!d.open) { EDIT = false; draw(d); d.showModal(); document.activeElement?.blur?.(); } }

/** Håll in + i flikraden (iPhone) så öppnas Snabbval i stället för Ny uppgift. */
export function bindHold(btn) {
  if (!btn) return;
  let t = 0, held = false;
  btn.addEventListener('pointerdown', () => { held = false; t = setTimeout(() => { held = true; navigator.vibrate?.(10); openQuick(); }, 420); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, () => clearTimeout(t)));
  btn.addEventListener('contextmenu', e => e.preventDefault());
  // Klicket som kommer efter ett långt tryck ska inte också öppna Ny uppgift.
  btn.addEventListener('click', e => { if (held) { held = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}
