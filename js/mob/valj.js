/* KC på telefonen: välj flera uppgifter. Håll in en rad, eller tryck på Välj.
   Listan man stod i fryses medan man väljer: raderna ligger still även när en ändring egentligen flyttar dem någon annanstans. */
import { S, emit, on, esc, deadlineOf, statusOf, ctxOf } from '../core.js';
import { MS, KNAPPAR, gor } from '../flera.js';
import { svg, ic, fic, sq, ring, btn, cap, kortdag, dagord, akt, proj } from './bas.js';
import { find, personOf, cleanTitle } from './data.js';

let V = null, LISTA = [];   // V = { hash, ids }
const rot = document.documentElement;
on('nyttid', (fran, till) => { if (V) V.ids = V.ids.map(x => x === fran ? till : x); });
/** Sidan berättar vilka uppgifter den gäller, även de som inte får plats på skärmen. Ger knappen Välj. */
export const valjKnapp = l => { LISTA = l.map(t => t.id); return l.length > 1 ? btn('Välj', 'v-in', 'liten') : ''; };
export const nollstall = () => { LISTA = []; };
function slut() { V = null; MS.clear(); rot.classList.remove('mob-valj'); }
addEventListener('hashchange', () => { if (V && V.hash !== location.hash) { slut(); emit('render'); } });
/** Sant när man håller på att välja i den här listan. */
export const valjer = () => { if (V && V.hash !== location.hash) slut(); return !!V; };

function in_(id, y) {
  const dom = [...document.querySelectorAll('#view [data-m="opp"][data-id]')].map(b => b.dataset.id);
  const ids = [...new Set(!LISTA.length || id && !LISTA.includes(id) ? dom : LISTA)].filter(x => { const t = find(x); return t && !S.done[x] && !String(x).startsWith('tmp'); });
  if (!ids.length) return;
  V = { hash: location.hash, ids }; MS.clear(); if (id && ids.includes(id)) MS.add(id); rot.classList.add('mob-valj'); emit('render');
  const r = id && document.querySelector(`.v-r[data-id="${CSS.escape(id)}"]`); if (r) scrollBy(0, r.getBoundingClientRect().top - y); else scrollTo(0, 0);
}

const TOM = svg('<circle cx="12" cy="12" r="9.2" stroke-width="1.6"/>', 24), VALD = svg('<circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M8 12.3l2.7 2.7 5.3-5.8" stroke="var(--m-card)"/>', 24, 2);
/** Allt som går att ändra står på raden, så att man ser vad som hände. */
function rad(t) {
  const on = MS.has(t.id), p = personOf(t), d = deadlineOf(t), st = statusOf(t);
  const u = [st?.name, ctxOf(t).join(', '), p?.name, t.due && cap(Math.abs(new Date(t.due) - Date.now()) < 2 * 864e5 ? dagord(t.due) : kortdag(t.due)), d && 'deadline ' + kortdag(d)].filter(Boolean).join(', ');
  return `<button type="button" class="m-u v-r ${on ? 'on' : ''}" data-m="v-rad" data-id="${esc(t.id)}" aria-pressed="${on}"><i class="v-o">${on ? VALD : TOM}</i>${sq(proj(t)) || '<i class="m-sq tom"></i>'}<span><b>${esc(cleanTitle(t.title))}</b><small>${esc(u) || 'Inget ifyllt'}</small></span>${ring(st?.id, 20)}</button>`;
}
export function valjSida(el) {
  const l = V.ids.map(find).filter(t => t && !S.done[t.id]), n = l.filter(t => MS.has(t.id)).length, alla = n === l.length;
  if (!l.length) { slut(); return false; }
  el.innerHTML = `<div class="mob v-s"><header class="v-h">${btn('Färdig', 'v-ut', 'liten')}<h1 aria-live="polite">${n ? `${n} ${n === 1 ? 'vald' : 'valda'}` : 'Välj uppgifter'}</h1>${btn(alla ? 'Ingen' : 'Alla', 'v-alla', 'liten')}</header>
    <div class="m-us">${l.map(rad).join('')}</div>
    <div class="v-bar" role="toolbar" aria-label="Ändra de valda">${[...KNAPPAR.map(([k, i, n]) => [k, fic(i, 23), n]), ['mer', svg('<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="2.8"/>', 23), 'Mer'], ['klar', ic('bock', 23, 2.1), 'Bocka av']].map(([k, i, t]) => `<button type="button" data-m="v-gor" data-k="${k}" ${n ? '' : 'disabled'}>${i}<span>${t}</span></button>`).join('')}</div></div>`;
  return true;
}
akt({
  'v-in': () => in_(),
  'v-ut': () => { slut(); emit('render'); },
  'v-rad': b => { const id = b.dataset.id; MS.has(id) ? MS.delete(id) : MS.add(id); emit('render'); },
  'v-alla': b => { const ids = V.ids.filter(x => find(x) && !S.done[x]); if (ids.every(x => MS.has(x))) MS.clear(); else ids.forEach(x => MS.add(x)); emit('render'); },
  'v-gor': b => gor(b.dataset.k),
});

// ---------- håll in en rad ----------
let T = null, x0 = 0, y0 = 0, nyss = 0;
const av = () => { clearTimeout(T); T = null; };
document.addEventListener('touchstart', e => {
  av(); if (V || e.touches.length > 1 || S.route.view !== 'uppgifter' || !rot.classList.contains('mob')) return;
  const b = e.target.closest?.('#view [data-m="opp"][data-id]'); if (!b) return;
  x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
  T = setTimeout(() => { T = null; if (!b.isConnected) return; nyss = Date.now(); navigator.vibrate?.(12); in_(b.dataset.id, (b.closest('.m-u') || b).getBoundingClientRect().top); }, 450);
}, { passive: true });
document.addEventListener('touchmove', e => { if (T && Math.hypot(e.touches[0].clientX - x0, e.touches[0].clientY - y0) > 9) av(); }, { passive: true });
document.addEventListener('touchend', () => { av(); if (nyss) nyss = Date.now(); }, { passive: true }); document.addEventListener('touchcancel', av, { passive: true });
// När fingret släpps efter ett långt tryck ska klicket inte räknas en gång till.
addEventListener('click', e => { if (nyss && Date.now() - nyss < 400) { e.stopPropagation(); e.preventDefault(); } nyss = 0; }, true);
document.addEventListener('contextmenu', e => { if (rot.classList.contains('mob') && e.target.closest?.('#view [data-m="opp"], .v-r')) e.preventDefault(); });
