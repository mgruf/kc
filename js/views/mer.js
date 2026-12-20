/* KC – Mer: egen sida bakom Mer-fliken på iPhone (i stället för ett ark ovanpå).
   Samma innehåll som sidomenyn på Mac (navHtml, så "Anpassa menyn" gäller här också), men det som redan
   finns i flikraden visas inte igen. Vyerna blir rutor som filterrutorna i Inkorg och Uppgifter,
   projekt och samlingar grupperade listor, och Inställningar ligger sist. */
import { S, esc } from '../core.js';
import { navHtml } from '../meny.js';
import { icon } from '../icons.js';

const IN_TABS = new Set(['idag', 'inkorg', 'kalender', 'uppgifter', 'anteckningar']);

export function context() { return 'Mer: alla vyer, projekt och samlingar.'; }

export function render(el) {
  const t = document.createElement('template'); t.innerHTML = navHtml();
  const groups = []; let g = { label: '', list: false, add: '', items: [] }; groups.push(g);
  [...t.content.children].forEach(n => {
    if (n.classList.contains('grp')) {
      const b = n.querySelector('button');
      g = { label: n.querySelector('span')?.textContent || '', list: (n.dataset.nid || '').startsWith('b:'), add: b ? b.outerHTML : '', items: [] }; groups.push(g); return;
    }
    if (n.tagName !== 'A' || IN_TABS.has(n.dataset.nid)) return;
    g.items.push(n);
  });
  // Rubriker utan egna rader (t.ex. Arbeta när allt redan finns i flikraden) slås ihop med nästa grupp.
  const tiles = [], lists = [];
  groups.forEach(x => { if (!x.items.length && !x.add) return; (x.list || x.items.some(a => a.classList.contains('coll')) ? lists : tiles).push(x); });
  const tile = a => {
    const col = (a.getAttribute('style') || '').match(/--ic:\s*([^;]+)/)?.[1] || 'var(--ink-3)';
    const n = a.querySelector('.cnt')?.textContent.trim() || '';
    return `<a class="ik2-tile mer-tile" href="${esc(a.getAttribute('href'))}" style="--rc:${esc(col)}"><span class="tpdt-ic">${a.querySelector('.ic')?.innerHTML || ''}</span>${n && /^\d+$/.test(n) ? `<b class="num">${n}</b>` : ''}<span class="ik2-tk">${esc(a.querySelector('.lb')?.textContent || '')}</span></a>`;
  };
  const row = a => {
    const ic = a.querySelector('.ic')?.innerHTML || '', col = (a.getAttribute('style') || '').match(/--ic:\s*([^;]+)/)?.[1] || '';
    const cnt = a.querySelector('.cnt'), dot = a.querySelector('.dot');
    return `<a class="mer-row ${a.classList.contains('on') ? 'on' : ''}" href="${esc(a.getAttribute('href'))}"${a.target ? ' target="_blank" rel="noopener"' : ''}><span class="mer-ic"${col ? ` style="color:${esc(col)}"` : ''}>${ic}</span><span class="mer-lb">${esc(a.querySelector('.lb')?.textContent || '')}</span>${dot ? '<span class="dot"></span>' : ''}${cnt ? `<span class="mer-cnt">${cnt.innerHTML}</span>` : ''}<span class="mer-chev">${icon('right', 14)}</span></a>`;
  };
  el.innerHTML = `<div class="mer">
    <div class="vhead mer-head"><h1>Mer</h1><button class="qb icon" data-opensetup aria-label="Inställningar" title="Inställningar">${icon('gear', 18)}</button></div>
    <div class="mer-top">
      <div class="mode" role="group" aria-label="Läge"><button data-mode="jobb" class="${S.mode === 'jobb' ? 'on' : ''}">Jobb</button><button data-mode="privat" class="${S.mode === 'privat' ? 'on' : ''}">Privat</button></div>
      <button class="other" data-dimtoggle title="Hur det andra läget visas">${S.other === 'dolj' ? 'Dolt' : 'Tonat'}</button>
    </div>
    <button class="mer-search" data-tbsearch>${icon('search', 16)}<span>Sök, fånga eller fråga</span></button>
    ${tiles.map(x => `<section class="mer-sec">${x.label ? `<div class="v3-lab">${esc(x.label)}</div>` : ''}<div class="mer-tiles">${x.items.map(tile).join('')}</div></section>`).join('')}
    ${lists.map(x => `<section class="mer-sec"><div class="mer-sh"><div class="v3-lab">${esc(x.label)}</div>${x.add}</div>${x.items.length ? `<div class="mer-box">${x.items.map(row).join('')}</div>` : ''}</section>`).join('')}
    <section class="mer-sec"><div class="mer-box">
      <button class="mer-row" data-opensetup><span class="mer-ic">${icon('gear', 17)}</span><span class="mer-lb">Inställningar</span><span class="mer-sub">Utseende, Idag, notiser, koppling</span><span class="mer-chev">${icon('right', 14)}</span></button>
      <button class="mer-row" data-navedit><span class="mer-ic">${icon('edit', 16)}</span><span class="mer-lb">Anpassa menyn</span><span class="mer-chev">${icon('right', 14)}</span></button>
    </div></section>
  </div>`;
}
