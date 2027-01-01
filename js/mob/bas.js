/* KC på telefonen: byggstenar. Ikoner, rader, knappar, blad nedifrån och klick.
   Vyerna i js/mob/ ersätter Idag, Inkorg, Kalender och Uppgifter på telefonen. iPad och Mac har kvar sina. */
import { S, emit, esc, avatarHtml, tagColor, cfgProject, projects, statuses, statusOf, ctxIcon, ctxColor, ymd, parseYmd, addDays, todayStr, isDateTag, DAYS, MONTHS, toast } from '../core.js';
import { toggleDone } from '../ui.js';
import { IC, KI, LI, FI } from './ikon.js';

const mq = typeof matchMedia === 'function' ? matchMedia('(max-width: 760px), (pointer: coarse) and (orientation: landscape) and (max-height: 500px)') : { matches: false, addEventListener() {} };
export const isMob = () => mq.matches;
const mark = () => document.documentElement.classList.toggle('mob', mq.matches);
mark(); mq.addEventListener('change', () => { mark(); emit('render'); });
if (typeof matchMedia === 'function') matchMedia('(orientation: landscape)').addEventListener('change', () => { mark(); if (mq.matches) emit('render'); });
export const isLand = () => isMob() && innerWidth > innerHeight;

// ---------- ikoner ----------
export const svg = (d, s = 24, w = 1.8, col = '') => `<svg class="mi" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${col ? ` style="--c:${col}"` : ''}>${d}</svg>`;
export const ic = (n, s = 24, w) => svg(IC[n] || '', s, w);
export const fic = (n, s = 20) => `<i class="m-fi">${svg(FI[n] || '', s)}</i>`;
/** Statusringen: formen är alltid densamma, färgen går att byta. Egna statusar får ringen med en prick. */
const RING = {
  planera: () => '<circle cx="12" cy="12" r="9" stroke-dasharray="3.4 3.67" stroke-linecap="butt"/>',
  nasta: () => '<circle cx="12" cy="12" r="9"/>',
  pagar: () => '<circle cx="12" cy="12" r="9"/><path d="M12 7a5 5 0 0 1 0 10z" fill="currentColor" stroke-width="1"/>',
  delegerad: () => '<circle cx="12" cy="12" r="9" fill="currentColor"/><path d="M8.5 12h7M12.5 8.8l3.2 3.2-3.2 3.2" stroke="var(--m-card)"/>',
  vantar: () => '<circle cx="12" cy="12" r="9"/><path d="M12 7.3V12l3 1.8"/>',
  framtid: () => '<circle cx="12" cy="12" r="9"/><path d="M8.2 12h.01M12 12h.01M15.8 12h.01" stroke-width="2.4"/>',
  '': () => '<circle cx="12" cy="12" r="9" stroke-width="1.6"/>',
};
export function ring(id, s = 22) {
  const st = statuses().find(x => x.id === id);
  return svg((RING[id || ''] || (() => '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3" fill="currentColor"/>'))(), s, 2, st ? st.col : 'var(--m-ring)');
}
export const sq = (tag, s = 11) => tag ? `<i class="m-sq" style="--c:${tagColor(tag)};width:${s}px;height:${s}px"></i>` : '';
export const cic = (c, s = 20) => svg(KI[ctxIcon(c)] || KI.etikett, s, 1.9, ctxColor(c));
export const lic = (n, col, s = 24) => svg(LI[n] || KI[n] || LI.sortera, s, 2, col);
/** Eisenhower i miniatyr: rutan som gäller är fylld. */
export const quad = (q, s = 20) => svg([[4, 4], [13, 4], [4, 13], [13, 13]].map(([x, y], i) => `<rect x="${x}" y="${y}" width="7" height="7" rx="2" ${i === q ? 'fill="currentColor"' : 'class="q0"'}/>`).join(''), s, 1.7);
export const ava = (p, s = 28) => p ? avatarHtml(p, s, false) : '';

// ---------- ord ----------
export const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
/** "I dag", "I morgon", "Torsdag", "12 januari". */
export function dagord(s) {
  const t = todayStr(), n = Math.round((parseYmd(s) - parseYmd(t)) / 864e5), d = parseYmd(s);
  if (n === 0) return 'i dag'; if (n === 1) return 'i morgon'; if (n === -1) return 'i går';
  if (n > 1 && n < 7) return DAYS[d.getDay()];
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() && Math.abs(n) > 180 ? ' ' + d.getFullYear() : ''}`;
}
/** Inne i en mening: "i dag", "på fredag", "den 12 januari". */
export const dagen_ = s => { const d = dagord(s); return /^i /.test(d) ? d : /^\d/.test(d) ? 'den ' + d : 'på ' + d; };
export const kortdag = s => { const d = parseYmd(s); return `${DAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`; };
export const langdag = s => { const d = parseYmd(s); return `${cap(DAYS[d.getDay()])} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
export const kl = iso => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`; };
const FR = { 0: '', .25: '¼', .5: '½', .75: '¾' };
/** Timmar som man säger dem: 0,25 blir "15 min", 1,5 blir "1½ tim". long ger "1½ timme". */
export function tim(h, long = false) {
  const q = Math.round(h * 4) / 4;
  if (h < 1) return Math.round(h * 60) + ' min';
  const i = Math.floor(q), f = FR[q - i];
  return `${i || ''}${f} ${long ? (q >= 2 ? 'timmar' : 'timme') : 'tim'}`;
}
export const antal = (n, en, fl) => `${n} ${n === 1 ? en : fl}`;
export const proj = t => (t?.tags || []).find(x => !isDateTag(x) && x !== '#PRIVAT') || '';
export const projNamn = tag => tag ? cfgProject(tag)?.name || projects().find(p => p.tag === tag)?.name || tag.slice(1) : '';

// ---------- delar ----------
export const sokB = `<button class="m-sokb" data-m="sok" aria-label="Sök och öppna resten">${ic('sok', 22)}</button>`;
export const topp = (titel, sub = '', right = sokB) => `<header class="m-top"><div><h1>${titel}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${right}</header>`;
export const under = (titel, sub, href, right = '') => `<header class="m-top m-und"><a class="m-back" href="#/${href}" aria-label="Tillbaka">${ic('back', 26)}</a><div><h1>${titel}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${right}</header>`;
export const seg = (opts, cur, cls = '') => `<nav class="m-seg ${cls}" style="--n:${opts.length}">${opts.map(([h, l]) => `<a href="#/${h}" ${h === cur ? 'class="on" aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
export const btn = (l, act, kind = '', attr = '') => `<button type="button" class="m-btn ${kind}" data-m="${act}" ${attr}>${l}</button>`;
export const rub = (l, right = '') => `<div class="m-rub"><h2>${l}</h2>${right}</div>`;
export const mer = (l, n, href, attr = '') => `<a class="m-mer" ${href ? `href="#/${href}"` : ''} ${attr}><span>${l}</span><em>${n}</em>${ic('chev', 18)}</a>`;
/** Ringen framför en uppgift. Ett tryck markerar den klar. */
export const bock = t => { const d = !!S.done[t.id]; return `<button type="button" class="m-bock ${d ? 'on' : ''}" data-m="bock" data-id="${esc(t.id)}" aria-label="${d ? 'Ångra klar' : 'Markera klar'}">${d ? svg('<circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M8 12.3l2.7 2.7 5.3-5.8" stroke="var(--m-card)"/>', 22, 2) : ring(statusOf(t)?.id)}</button>`; };

// ---------- klick: data-m="namn" ----------
const ACT = {};
export const akt = o => Object.assign(ACT, o);
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-m]'); if (!b || b.disabled) return;
  const f = ACT[b.dataset.m]; if (!f) return;
  e.preventDefault(); e.stopPropagation(); f(b, e);
}, true);
akt({
  bock: b => { const id = b.dataset.id, t = (S.data?.tasks || []).find(x => x.id === id); navigator.vibrate?.(8); const d = !S.done[id]; toggleDone(id); if (d && t) angra('Klar: ' + String(t.title).replace(/\s*#\S+/g, ''), () => S.done[t.id] && toggleDone(t.id)); },
  sok: () => import('./sok.js').then(m => m.oppnaSok()),
  opp: b => import('./ny.js').then(m => m.oppna(b.dataset.id)),
  blad0: b => b.closest('dialog')?.close(),
});

// ---------- blad nedifrån ----------
/** Ett blad. Stängs genom att trycka utanför, dra ned det eller med Esc. Löftet ger värdet från klar(v), annars undefined. */
export function blad(html, { cls = '', bind, full = false } = {}) {
  return new Promise(done => {
    const d = document.createElement('dialog'); let val;
    d.className = (full ? 'm-hel ' : 'm-blad ') + cls;
    d.innerHTML = full ? html : `<div class="m-blin"><i class="m-grip"></i>${html}</div>`;
    document.body.appendChild(d);
    d.klar = v => { val = v; d.close(); };
    d.addEventListener('close', () => { d.classList.add('ut'); setTimeout(() => d.remove(), 10); done(val); });
    d.addEventListener('click', e => { if (e.target === d && !full) d.close(); });
    if (!full) drag(d);
    d.showModal(); document.activeElement?.blur?.();
    bind?.(d);
  });
}
function drag(d) {
  const box = d.querySelector('.m-blin'); let y0 = null, dy = 0;
  box.addEventListener('touchstart', e => { y0 = box.scrollTop <= 0 && !e.target.closest('input, textarea, [data-drag]') ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
  box.addEventListener('touchmove', e => { if (y0 === null) return; dy = e.touches[0].clientY - y0; if (dy > 0) { box.style.transform = `translateY(${dy}px)`; box.style.transition = 'none'; } }, { passive: true });
  box.addEventListener('touchend', () => { if (y0 === null) return; box.style.transition = ''; if (dy > 90) d.close(); else box.style.transform = ''; y0 = null; });
}
/** En fråga med några svar. alt = [värde, text, sort]. */
export const fraga = (titel, text, alt) => blad(`<h2>${esc(titel)}</h2>${text ? `<p class="m-txt">${esc(text)}</p>` : ''}<div class="m-kol">${alt.map(([v, l, k = '']) => `<button type="button" class="m-btn ${k}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`,
  { bind: d => d.querySelectorAll('[data-v]').forEach(b => b.onclick = () => d.klar(b.dataset.v)) });
/** En lista att välja ur. rows = [värde, ikon, text, högertext]. */
export const valj = (titel, rows, cur, { tom = '' } = {}) => blad(`<h2>${esc(titel)}</h2><div class="m-val">${tom ? `<button type="button" data-v="" class="${cur ? '' : 'on'}"><span>${esc(tom)}</span></button>` : ''}${rows.map(([v, i, l, r = '']) => `<button type="button" data-v="${esc(v)}" class="${v === cur ? 'on' : ''}">${i}<span>${esc(l)}</span><em>${esc(r)}</em>${v === cur ? ic('bock', 20, 2.2) : ''}</button>`).join('')}</div>`,
  { bind: d => d.querySelectorAll('[data-v]').forEach(b => b.onclick = () => d.klar(b.dataset.v)) });

/** Kvitto med Ångra, ovanför flikraden (eller i den öppna rutan). */
export function angra(msg, fn) {
  document.querySelector('.m-kvitto')?.remove();
  const k = document.createElement('div'); k.className = 'm-kvitto'; k.setAttribute('role', 'status');
  k.innerHTML = `<span>${esc(msg)}</span>${fn ? '<button type="button">Ångra</button>' : ''}`;
  ([...document.querySelectorAll('dialog[open]')].pop() || document.body).appendChild(k);
  if (fn) k.querySelector('button').onclick = () => { k.remove(); fn(); };
  setTimeout(() => k.remove(), fn ? 6000 : 2600);
}
export const kvitto = msg => angra(msg);
export { S, emit, esc, toast, ymd, parseYmd, addDays, todayStr };

/** Dra rader i en lista för att ändra ordning. Handtaget har data-drag. Ger den nya ordningen av data-k. */
export function ordna(box, done) {
  box.querySelectorAll('[data-drag]').forEach(h => h.addEventListener('pointerdown', e => {
    e.preventDefault(); const row = h.closest('[data-k]'); let y = e.clientY, moved = false; row.classList.add('dras'); h.setPointerCapture(e.pointerId);
    const mv = ev => {
      let dy = ev.clientY - y; const p = row.previousElementSibling, n = row.nextElementSibling;
      if (p?.dataset.k && dy < -p.offsetHeight / 2) { y -= p.offsetHeight; p.before(row); moved = true; dy = ev.clientY - y; }
      else if (n?.dataset.k && dy > n.offsetHeight / 2) { y += n.offsetHeight; n.after(row); moved = true; dy = ev.clientY - y; }
      row.style.transform = `translateY(${dy}px)`;
    };
    const up = () => { row.classList.remove('dras'); row.style.transform = ''; h.removeEventListener('pointermove', mv); if (moved) done([...box.querySelectorAll('[data-k]')].map(x => x.dataset.k)); };
    h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up, { once: true }); h.addEventListener('pointercancel', up, { once: true });
  }));
}
