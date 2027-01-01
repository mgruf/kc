/* KC på telefonen: söksidan. Ett fält för allt i KC, Drive och mejl, och under det vägen till allt som inte har en egen flik. */
import { S, go, store } from '../core.js';
import { navHtml } from '../meny.js';
import { sokAllt, nySok } from '../search.js';
import { ic, akt, esc, rub, svg, sq, ava } from './bas.js';
import { KI } from './ikon.js';

const FLIK = new Set(['idag', 'inkorg', 'kalender', 'uppgifter', 'anteckningar']);
const TYP = { Uppgift: 'upp', Händelse: 'vecka', Anteckning: 'ant', Person: 'folk', Projekt: 'proj', Plan: 'proj', Produktion: 'proj', Mejl: 'med', Drive: 'ant', Fil: 'ant', Sida: 'lista', Samling: 'lista', Fånga: 'plus', Claude: 'claude', Kommando: 'kug' };
let Q = '', FOKUS = false, RADER = [];
/** fokus = öppnad med svepet, då ska man kunna skriva direkt. */
export function oppnaSok(fokus = false) { Q = ''; FOKUS = fokus; nySok(); if (S.route.view === 'mer') return document.querySelector('.s-f input')?.focus(); go('mer'); }
export const context = () => 'Sök och alla vyer i KC.';

const rad = (x, i) => `<button type="button" class="s-r" data-m="s-val" data-i="${i}">${x.p ? ava(x.p, 30) : `<i class="s-i">${x.k === 'Projekt' ? sq(x.s, 16) : ic(TYP[x.k] || 'lista', 21)}</i>`}<span><b>${esc(x.t)}</b><small>${esc([x.k === 'Fånga' ? 'Ny uppgift' : x.k === 'Claude' ? 'Fråga Claude' : x.k, !/Fånga|Claude/.test(x.k) && x.s].filter(Boolean).join(', ').replaceAll(' · ', ', '))}</small></span></button>`;
function traffar(box) {
  const q = Q.trim(); if (!q) { box.innerHTML = resten(); return; }
  const r = sokAllt(q, () => { if (box.isConnected && Q.trim() === q) traffar(box); });
  // Det man redan har först, sedan att lägga till eller fråga.
  const eg = r.rader.filter(x => !/Fånga|Claude|Drive|Mejl/.test(x.k)), gor = r.rader.filter(x => /Fånga|Claude/.test(x.k)), ute = r.rader.filter(x => /Drive|Mejl/.test(x.k));
  RADER = [...eg, ...gor, ...ute]; let n = 0; const g = l => l.map(x => rad(x, n++)).join('');
  box.innerHTML = `${eg.length ? `<div class="m-kort s-k">${g(eg)}</div>` : '<p class="m-txt">Inget i KC matchar.</p>'}${gor.length ? `<div class="m-kort s-k">${g(gor)}</div>` : ''}${ute.length ? rub('I Drive och mejl') + `<div class="m-kort s-k">${g(ute)}</div>` : ''}${r.letar ? '<p class="m-txt">Söker i Drive och mejl …</p>' : ''}`;
}
akt({
  's-val': b => { const x = RADER[+b.dataset.i]; if (!x) return; const h = location.hash; x.go(); setTimeout(() => { if (location.hash === h || /Drive|Mejl|Fil|Fånga|Claude/.test(x.k)) return; const r = store.get('recent', []).filter(y => y.hash !== location.hash); r.unshift({ k: x.k, t: x.t, s: x.s, hash: location.hash }); store.set('recent', r.slice(0, 6)); }, 50); },
  's-tom': b => { Q = ''; const i = b.closest('.s-f').querySelector('input'); i.value = ''; i.dispatchEvent(new Event('input')); i.focus(); },
});

/** Menyn från datorn som lista, utan det som redan har en flik. "Anpassa menyn" gäller alltså även här. */
function resten() {
  const t = document.createElement('template'); t.innerHTML = navHtml(); const gr = []; let g = { l: '', add: '', a: [] }; gr.push(g);
  [...t.content.children].forEach(n => { if (n.classList.contains('grp')) { g = { l: n.querySelector('span')?.textContent || '', add: n.querySelector('button')?.outerHTML || '', a: [] }; return gr.push(g); } if (n.tagName === 'A' && !FLIK.has(n.dataset.nid)) g.a.push(n); });
  const r = a => { const col = (a.getAttribute('style') || '').match(/--ic:\s*([^;]+)/)?.[1] || ''; return `<a class="s-r" href="${esc(a.getAttribute('href'))}"${a.target ? ' target="_blank" rel="noopener"' : ''}><i class="s-i" ${col ? `style="--c:${esc(col)}"` : ''}>${a.querySelector('.ic')?.innerHTML || ''}</i><span><b>${esc(a.querySelector('.lb')?.textContent || '')}</b></span><em>${esc(a.querySelector('.cnt')?.textContent.trim() || '')}</em>${ic('chev', 18)}</a>`; };
  const senast = store.get('recent', []).slice(0, 3); const fast = (i, l, attr) => `<button type="button" class="s-r" ${attr}><i class="s-i">${i}</i><span><b>${l}</b></span>${ic('chev', 18)}</button>`;
  const forst = gr.filter(x => x.a.length && !x.add), rest = gr.filter(x => x.add);
  return `${senast.length ? rub('Senast') + `<div class="m-kort s-k">${senast.map(x => `<a class="s-r" href="${esc(x.hash)}"><i class="s-i">${ic(TYP[x.k] || 'lista', 21)}</i><span><b>${esc(x.t)}</b></span>${ic('chev', 18)}</a>`).join('')}</div>` : ''}
    <div class="m-kort s-k">${forst.flatMap(x => x.a).map(r).join('')}</div>
    <div class="m-kort s-k">${fast(ic('kug', 21), 'Inställningar', 'data-opensetup')}${fast(ic('lista', 21), 'Anpassa menyn', 'data-navedit')}${fast(svg(KI.hjarta, 21), 'Ny vana', 'data-m="vana-ny"')}</div>
    <div class="s-lage"><span>Visa</span><div class="mode" role="group" aria-label="Läge"><button data-mode="jobb" class="${S.mode === 'jobb' ? 'on' : ''}">Jobb</button><button data-mode="privat" class="${S.mode === 'privat' ? 'on' : ''}">Privat</button></div><button type="button" class="m-btn liten" data-dimtoggle>${S.mode === 'jobb' ? 'Privat' : 'Jobb'}: ${S.other === 'dolj' ? 'dolt' : 'tonat'}</button></div>
    ${rest.map(x => `<div class="m-rub"><h2>${esc(x.l)}</h2><span class="s-add">${x.add}</span></div>${x.a.length ? `<div class="m-kort s-k">${x.a.map(r).join('')}</div>` : ''}`).join('')}
    <p class="m-txt">Dra nedåt från mitten av skärmen i vilken flik som helst för att komma hit.</p>`;
}
export function render(el) {
  const gammal = el.querySelector('.s-f input'), skriver = gammal && document.activeElement === gammal;
  if (skriver || (gammal && Q)) return traffar(el.querySelector('.s-b'));   // en hämtning i bakgrunden får inte störa skrivandet
  el.innerHTML = `<div class="mob"><header class="m-top"><div><h1>Sök</h1></div></header><label class="s-f">${ic('sok', 21)}<input type="search" value="${esc(Q)}" placeholder="Sök eller fråga Claude" aria-label="Sök i allt" autocomplete="off" autocapitalize="off" enterkeyhint="search"><button type="button" data-m="s-tom" aria-label="Töm" ${Q ? '' : 'hidden'}>${ic('kryss', 16, 2.2)}</button></label><div class="s-b"></div></div>`;
  const i = el.querySelector('input'), b = el.querySelector('.s-b'); let T;
  i.addEventListener('input', () => { Q = i.value; i.nextElementSibling.hidden = !Q; clearTimeout(T); T = setTimeout(() => traffar(b), 90); });
  i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); i.blur(); } });
  traffar(b); if (FOKUS) { FOKUS = false; i.focus(); }
}
