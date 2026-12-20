/* KC – Snabbval: ett blad med det man vill göra direkt. Öppnas med kc://ny (genvägen med + i iPhone-dockan),
   #/ny i webbläsaren, eller genom att hålla in + i flikraden. */
import { $, toast } from './core.js';
import { icon } from './icons.js';
import { openAdd } from './ui.js';

// Egna glyfer som inte finns i icons.js.
const G = {
  wave: '<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/>',
  drive: '<path d="M8.5 4h7l5.5 9.5-3.5 6h-11L3 13.5z"/><path d="M8.5 4 12 10M15.5 4 9 15.5M21 13.5H10"/>',
};
const svg = (n, s = 20) => G[n] ? `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${G[n]}</svg>` : icon(n, s);

// Röstläget i Claude och ChatGPT nås bara via Genvägar (deras egna åtgärder), så KC kör en genväg med det namnet.
const runShortcut = name => open('shortcuts://run-shortcut?name=' + encodeURIComponent(name));
function open(url) {
  // I appen öppnas allt som inte är KC utanför (UIApplication.open), så universella länkar startar rätt app.
  const w = window.open(url, '_blank', 'noopener'); if (!w && !/^https?:/.test(url)) location.href = url;
}

/** Åtgärderna i ordning. stor = de tre rutorna överst. */
export const ACTIONS = [
  { id: 'uppgift', t: 'Ny uppgift', ic: 'check', c: '#3A78D6', stor: 1, run: () => openAdd('task') },
  { id: 'anteckning', t: 'Ny anteckning', ic: 'note', c: '#E0A100', stor: 1, run: () => openAdd('note') },
  { id: 'handelse', t: 'Ny händelse', ic: 'calendar', c: '#E5484D', stor: 1, run: () => openAdd('event') },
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

function dlg() {
  let d = $('#quickDlg'); if (d) return d;
  d = document.createElement('dialog'); d.id = 'quickDlg'; d.className = 'qsheet'; d.setAttribute('aria-label', 'Snabbval');
  const tile = a => `<button class="qs-tile" data-q="${a.id}" style="--qc:${a.c}"><i class="qs-ic">${svg(a.ic, 24)}</i><span>${a.t}</span></button>`;
  const row = a => `<button class="qs-row" data-q="${a.id}" style="--qc:${a.c}"><i class="qs-ic">${svg(a.ic, 19)}</i><span class="qs-t"><b>${a.t}</b>${a.s ? `<small>${a.s}</small>` : ''}</span></button>`;
  d.innerHTML = `<div class="qs-head"><b>Snabbval</b><button class="qs-x" data-qclose aria-label="Stäng">${icon('x', 18)}</button></div>
    <div class="qs-tiles">${ACTIONS.filter(a => a.stor).map(tile).join('')}</div>
    <div class="qs-list">${ACTIONS.filter(a => !a.stor).map(a => a.grp ? `<div class="qs-grp">${a.grp}</div>` : row(a)).join('')}</div>`;
  document.body.append(d);
  d.addEventListener('click', e => {
    if (e.target === d || e.target.closest('[data-qclose]')) return d.close();
    const b = e.target.closest('[data-q]'); if (!b) return;
    const a = ACTIONS.find(x => x.id === b.dataset.q); d.close();
    try { a?.run(); } catch (err) { toast('Gick inte att öppna – ' + err.message); }
  });
  return d;
}

export function openQuick() { const d = dlg(); if (!d.open) { d.showModal(); document.activeElement?.blur?.(); } }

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
