/* Kortkommandon (dec 2026): alla tangenter på ett ställe och ändringsbara i Inställningar → Kortkommandon.
   Egna val sparas på enheten (store-nyckel keys) och går före standarden. */
import { store, esc, toast } from './core.js';

export const KEYS = [
  { id: 'palette', grp: 'Allmänt', label: 'Sök, fånga och fråga Claude', def: 'mod+k', anywhere: true },
  { id: 'side', grp: 'Allmänt', label: 'Visa eller dölj sidomenyn', def: 'mod+\\', anywhere: true },
  { id: 'side2', grp: 'Allmänt', label: 'Visa eller dölj sidomenyn (alternativ)', def: '§' },
  { id: 'search2', grp: 'Allmänt', label: 'Sök (alternativ)', def: '/' },
  { id: 'new', grp: 'Allmänt', label: 'Ny uppgift, händelse eller anteckning (efter vy)', def: 'n' },
  { id: 'claude', grp: 'Allmänt', label: 'Öppna Claude', def: 'c' },
  { id: 'refresh', grp: 'Allmänt', label: 'Uppdatera', def: 'r' },
  { id: 'mode.jobb', grp: 'Allmänt', label: 'Jobbläge', def: 'j' },
  { id: 'mode.privat', grp: 'Allmänt', label: 'Privatläge', def: 'p' },
  { id: 'dim', grp: 'Allmänt', label: 'Dölj eller tona det andra läget', def: 'd' },
  { id: 'nav.idag', grp: 'Gå till', label: 'Idag', def: '1' },
  { id: 'nav.kalender', grp: 'Gå till', label: 'Kalender', def: '2' },
  { id: 'nav.uppgifter', grp: 'Gå till', label: 'Uppgifter', def: '3' },
  { id: 'nav.anteckningar', grp: 'Gå till', label: 'Anteckningar', def: '4' },
  { id: 'nav.personer', grp: 'Gå till', label: 'Personer', def: '5' },
  { id: 'nav.projekt', grp: 'Gå till', label: 'Projekt', def: '6' },
  { id: 'nav.horisont', grp: 'Gå till', label: 'Horisont', def: '7' },
  { id: 'nav.inkorg', grp: 'Gå till', label: 'Inkorg', def: '8' },
  { id: 'k.setnext', grp: 'Kalender', view: 'kalender', label: 'Nästa kalender-set', def: 's' },
  { id: 'k.setprev', grp: 'Kalender', view: 'kalender', label: 'Föregående kalender-set', def: 'shift+s' },
  ...[1, 2, 3, 4, 5, 6].map(n => ({ id: 'k.set' + n, grp: 'Kalender', view: 'kalender', label: `Kalender-set ${n} i raden`, def: 'alt+' + n })),
  { id: 'k.day', grp: 'Kalender', view: 'kalender', label: 'Dagvy', def: 'g' },
  { id: 'k.week', grp: 'Kalender', view: 'kalender', label: 'Veckovy', def: 'v' },
  { id: 'k.month', grp: 'Kalender', view: 'kalender', label: 'Månadsvy', def: 'm' },
  { id: 'k.year', grp: 'Kalender', view: 'kalender', label: 'Årsvy', def: 'y' },
  { id: 'k.agenda', grp: 'Kalender', view: 'kalender', label: 'Lista', def: 'a' },
  { id: 'k.side', grp: 'Kalender', view: 'kalender', label: 'Visa eller dölj sidospalten', def: 'l' },
  { id: 'k.today', grp: 'Kalender', view: 'kalender', label: 'Gå till idag', def: 't' },
  { id: 'k.prev', grp: 'Kalender', view: 'kalender', label: 'Föregående period', def: 'ArrowLeft' },
  { id: 'k.next', grp: 'Kalender', view: 'kalender', label: 'Nästa period', def: 'ArrowRight' },
  { id: 'k.block', grp: 'Kalender', view: 'kalender', label: 'Blocka tid', def: 'b' },
  { id: 'k.find', grp: 'Kalender', view: 'kalender', label: 'Hitta en ledig tid', def: 'f' },
  { id: 'k.weekend', grp: 'Kalender', view: 'kalender', label: 'Visa eller dölj helgen', def: 'h' },
  { id: 'k.quick', grp: 'Kalender', view: 'kalender', label: 'Snabbskriv händelse', def: 'q' },
];

const own = () => store.get('keys', {});
export const bindingOf = id => own()[id] ?? KEYS.find(k => k.id === id)?.def ?? '';

/** Tangenttryckningen som text: "mod+k", "shift+s", "alt+1", "ArrowLeft", "g". */
export function comboOf(e) {
  let k = e.key;
  if (e.altKey && /^Digit\d$/.test(e.code)) k = e.code.slice(5);           // ⌥1 ger annars "¡"
  else if (e.altKey && /^Key[A-Z]$/.test(e.code)) k = e.code.slice(3);
  if (e.code === 'IntlBackslash' || e.code === 'Backquote') k = '§';
  if (e.code === 'Backslash') k = '\\';
  if (['Shift', 'Meta', 'Control', 'Alt'].includes(k)) return '';
  if (k.length === 1) k = k.toLowerCase();
  return [(e.metaKey || e.ctrlKey) && 'mod', e.altKey && 'alt', e.shiftKey && k.length > 1 === false && /[a-zåäö]/.test(k) && 'shift', k].filter(Boolean).join('+');
}

/** Vilken åtgärd tangenten gör i den här vyn (vyns egna går före de allmänna). */
export function actionFor(combo, view) {
  if (!combo) return null;
  const hits = KEYS.filter(k => bindingOf(k.id) === combo && (!k.view || k.view === view));
  return (hits.find(k => k.view) || hits[0]) || null;
}

const PRETTY = { mod: '⌘', alt: '⌥', shift: '⇧', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Enter: '↵', Escape: 'Esc', ' ': 'Mellanslag' };
export const pretty = c => c ? c.split('+').map(p => PRETTY[p] || p.toUpperCase()).join('') : '–';

export function openKeys() {
  document.querySelector('#keysDlg')?.remove();
  const d = document.createElement('dialog'); d.id = 'keysDlg'; d.className = 'sheet keys-dlg'; document.body.appendChild(d);
  let rec = null;
  const draw = () => {
    const o = own(), grps = [...new Set(KEYS.map(k => k.grp))];
    const clash = c => KEYS.filter(k => bindingOf(k.id) === c).length > 1;
    d.innerHTML = `<form method="dialog"><header class="kse-h"><h2>Kortkommandon</h2><span class="sp"></span><button class="kse-done">Klar</button></header>
      <p class="kp-hint">Klicka på en tangent och tryck den nya. Backsteg tar bort, Esc avbryter. Kalenderns tangenter gäller bara i Kalender.</p>
      ${grps.map(g => `<div class="ky-g"><div class="kp-h">${esc(g)}</div>${KEYS.filter(k => k.grp === g).map(k => { const b = bindingOf(k.id); return `<div class="ky-r"><span>${esc(k.label)}</span>
        <button type="button" class="ky-k ${rec === k.id ? 'rec' : ''} ${b && clash(b) ? 'clash' : ''}" data-ky="${k.id}" title="${b && clash(b) ? 'Samma tangent används till något annat' : 'Klicka för att ändra'}">${rec === k.id ? 'Tryck tangent …' : esc(pretty(b))}</button>
        ${k.id in o ? `<button type="button" class="ky-reset" data-kyreset="${k.id}" title="Tillbaka till ${esc(pretty(k.def))}">↺</button>` : '<span class="ky-reset"></span>'}</div>`; }).join('')}</div>`).join('')}
      <div class="row"><button type="button" class="btn" data-kyall>Återställ alla</button><span class="sp"></span><button class="btn solid">Klar</button></div></form>`;
  };
  d.addEventListener('click', e => {
    const b = e.target.closest('[data-ky],[data-kyreset],[data-kyall]'); if (!b) return;
    e.preventDefault();
    if (b.dataset.ky) { rec = rec === b.dataset.ky ? null : b.dataset.ky; return draw(); }
    if (b.dataset.kyreset) { const o = own(); delete o[b.dataset.kyreset]; store.set('keys', o); return draw(); }
    if (b.hasAttribute('data-kyall')) { store.set('keys', {}); toast('Alla kortkommandon återställda'); return draw(); }
  });
  d.addEventListener('keydown', e => {
    if (!rec) return;
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { rec = null; return draw(); }
    const o = own();
    if (e.key === 'Backspace' || e.key === 'Delete') o[rec] = '';
    else { const c = comboOf(e); if (!c) return; o[rec] = c; }
    store.set('keys', o); rec = null; draw();
  });
  draw(); d.showModal();
}
