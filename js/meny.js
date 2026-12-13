/* KC – menyn (sidolisten) styrs inifrån KC: ordning, namn, ikoner, rubriker, dolda poster och egna länkar.
   Sparas som layouten _NAV i Apps Script och följer därför med mellan Mac, iPhone och webbläsaren.
   Högerklick på en post i menyn: byt namn, dölj, anpassa. Allt annat görs i rutan "Anpassa menyn". */
import { S, api, emit, esc, toast, go, sources, fireCount, activeProjects, visible, tagColor, cleanName } from './core.js';
import { icon } from './icons.js';
import { inboxCount } from './views/inkorg.js';
import { lasCount } from './navet.js';

// ---------- det som finns att visa ----------
// Varje post: standardnamn, ikon, färg, adress och när den är markerad. cnt() ger siffran till höger.
const ITEMS = {
  idag: { label: 'Idag', ic: 'sun', col: '#FF9F0A', href: 'idag', views: ['idag'] },
  inkorg: { label: 'Inkorg', ic: 'inbox', col: '#00A3C4', href: 'inkorg', views: ['inkorg'] },
  kalender: { label: 'Kalender', ic: 'calendar', col: '#FF5B45', href: 'kalender', views: ['kalender'] },
  uppgifter: { label: 'Uppgifter', ic: 'check', col: '#2F6BFF', href: 'uppgifter', views: ['uppgifter'] },
  anteckningar: { label: 'Anteckningar', ic: 'note', col: '#FFB800', href: 'anteckningar', views: ['anteckningar', 'anteckning'] },
  las: { label: 'Konsumera', ic: 'book', col: '#FF2D78', href: 'las', views: ['las'] },
  personer: { label: 'Personer', ic: 'people', col: '#B14BF4', href: 'personer', views: ['personer', 'person'] },
  horisont: { label: 'Horisont', ic: 'horizon', col: '#00B386', href: 'horisont', views: ['horisont'] },
  vecka: { label: 'Veckan', ic: 'week', col: '#5856D6', href: 'vecka', views: ['vecka'] },
  hjarnan: { label: 'Andra hjärnan', ic: 'brain', col: '#E8833A', href: 'hjarnan', views: ['hjarnan'] },
  plan: { label: 'Produktionsplan', ic: 'plan', col: '#5DB300', href: 'plan', views: ['plan'] },
  ekonomi: { label: 'Ekonomi', ic: 'chart', col: '#2E8B57', href: 'ekonomi', views: ['ekonomi'], only: () => sources().some(x => x.id === 'privat'), note: 'Syns bara när privatkontot är kopplat' },
  allaprojekt: { label: 'Alla projekt', ic: 'folder', col: '#8A8A92', href: 'projekt', views: [] },
  taggar: { label: 'Taggar', ic: 'tag', col: '#8A8A92', href: 'taggar', views: ['taggar'] },
  register: { label: 'Projektregister', ic: 'table', col: '', href: 'samling/Projekt', views: [], cls: 'coll' },
  mallar: { label: 'Mallar', ic: 'template', col: '#8A8A90', href: 'mall', views: ['mall'], cls: 'coll' },
};
// Block fylls i automatiskt (projekten och samlingarna). De kan flyttas, döpas om och döljas som helhet.
const BLOCKS = {
  'b:projekt': { label: 'Projekt', note: 'Dina aktiva projekt och livsområden, fylls i automatiskt' },
  'b:samlingar': { label: 'Samlingar', note: 'Dina samlingar (databaser), fylls i automatiskt' },
};
const HEADS = { 'h:arbeta': 'Arbeta', 'h:overblick': 'Överblick' };
const DEFAULT = ['idag', 'inkorg', 'h:arbeta', 'kalender', 'uppgifter', 'anteckningar', 'las', 'personer', 'h:overblick', 'horisont', 'vecka', 'hjarnan', 'plan', 'ekonomi', 'b:projekt', 'allaprojekt', 'taggar', 'b:samlingar', 'register', 'mallar'];
export const ICONS = ['sun', 'inbox', 'calendar', 'check', 'note', 'book', 'people', 'horizon', 'week', 'brain', 'plan', 'chart', 'folder', 'table', 'template', 'mail', 'link', 'doc', 'film', 'flag', 'target', 'tag', 'gift', 'cart', 'headphones', 'rss', 'spark', 'clock', 'flame'];
export const COLORS = ['', '#E5484D', '#E8833A', '#D9A21B', '#30A46C', '#12A594', '#3A78D6', '#5B5BD6', '#8E5CD9', '#D97757', '#A0703C', '#6E6E73'];

const kindOf = id => ITEMS[id] ? 'item' : BLOCKS[id] ? 'block' : id.startsWith('h:') ? 'head' : id.startsWith('l:') ? 'link' : null;
const baseLabel = id => ITEMS[id]?.label || BLOCKS[id]?.label || HEADS[id] || '';

// ---------- inställningen ----------
const raw = () => ((S.data?.layouts || {})._NAV || {}).list;
/** Menyn som lista: sparad ordning, okända poster bort, nya inbyggda poster in efter sin standardgranne. */
export function navList(src) {
  const saved = Array.isArray(src) ? src : raw();
  if (!Array.isArray(saved) || !saved.length) return DEFAULT.map(id => ({ id }));
  const out = saved.filter(x => x && x.id && kindOf(x.id)).map(x => ({ ...x }));
  const have = new Set(out.map(x => x.id));
  DEFAULT.forEach((id, i) => {
    if (have.has(id) || HEADS[id]) return;
    let at = out.length;
    for (let j = i - 1; j >= 0; j--) { const k = out.findIndex(x => x.id === DEFAULT[j]); if (k >= 0) { at = k + 1; break; } }
    out.splice(at, 0, { id }); have.add(id);
  });
  return out;
}
let saveT = null;
/** Sparar menyn: syns direkt, skrivs till Apps Script en halv sekund senare. */
export function saveNav(list) {
  const clean = list.map(x => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== '' && v != null && v !== false)));
  if (!S.data) return;
  (S.data.layouts ||= {})._NAV = { list: clean, v: 1 };
  emit('render');
  clearTimeout(saveT);
  saveT = setTimeout(() => api('setLayout', { tag: '_NAV', layout: { list: clean, v: 1 } }, true).catch(() => toast('Kunde inte spara menyn')), 500);
}
export function resetNav() {
  if (!S.data) return;
  (S.data.layouts ||= {})._NAV = { list: [], v: 1 }; emit('render');
  api('setLayout', { tag: '_NAV', layout: { list: [], v: 1 } }, true).catch(() => toast('Kunde inte spara menyn'));
}
/** Namnet som visas för en vy, t.ex. i verktygsraden (följer det du döpt om den till). */
export function viewLabel(view) {
  const id = Object.keys(ITEMS).find(k => ITEMS[k].views.includes(view) && ITEMS[k].views[0] === view);
  if (!id) return '';
  const x = navList().find(e => e.id === id);
  return x?.label || ITEMS[id].label;
}

// ---------- ritas i sidolisten ----------
function link(nid, href, label, ic, on, extra = '', col = '', cls = '', ext = false) {
  return `<a href="${ext ? esc(href) : '#/' + href}" data-nid="${esc(nid)}" class="${on ? 'on' : ''} ${cls}" data-tip="${esc(label)}" aria-label="${esc(label)}"${col ? ` style="--ic:${col}"` : ''}${ext ? ' target="_blank" rel="noopener"' : ''}${on ? ' aria-current="page"' : ''}><span class="ic">${ic}</span><span class="lb">${esc(label)}</span>${extra}</a>`;
}
function counter(id) {
  if (!S.data) return '';
  if (id === 'idag') { const n = fireCount(); return n ? `<span class="cnt" style="color:var(--fire)">${n}</span><span class="rbadge">${n}</span>` : ''; }
  if (id === 'inkorg') { const c = inboxCount(); return c ? `<span class="cnt">${c}</span><span class="rbadge soft">${c}</span>` : ''; }
  if (id === 'uppgifter') return `<span class="cnt">${(S.data.tasks || []).filter(visible).length}</span>`;
  if (id === 'las') { const c = lasCount(); return c ? `<span class="cnt">${c}</span>` : ''; }
  return '';
}
function itemOn(id, r) {
  const v = r.view, it = ITEMS[id];
  if (id === 'allaprojekt') return v === 'projekt' && !r.args[0];
  if (id === 'register') return v === 'samling' && r.args[0] === 'Projekt';
  return it.views.includes(v);
}
/** Projektets förkortning i menyn: 3–4 tecken, t.ex. JF5, VITT (Vittring), JORD (Jorduppgång). Kolumnen "Kort" i Projektregistret går före. */
const projAbbr = p => { const c = p.cfg || {}; const own = c.short || c.kort || c.Kort || c.abbr; if (own) return String(own).toUpperCase().slice(0, 4); const t = p.tag.slice(1); return t.length <= 4 ? t : t.replace(/[^A-ZÅÄÖ0-9]/gi, '').slice(0, 4); };
function blockHtml(e, r) {
  const v = r.view;
  if (e.id === 'b:projekt') {
    const ps = S.data ? activeProjects().filter(visible).filter(p => p.cfg) : [];
    const pl = p => link('p:' + p.tag, 'projekt/' + encodeURIComponent(p.tag), p.name, `<i class="sw pab" style="--tc:${tagColor(p.tag)}" aria-hidden="true">${esc(projAbbr(p))}</i>`, v === 'projekt' && r.args[0] === p.tag, p.fire.length ? '<span class="dot"></span>' : '');
    const areas = ps.filter(p => p.mode === 'privat'), work = ps.filter(p => p.mode !== 'privat');
    const gA = `<div class="grp" data-nid="b:projekt"><span>Livsområden</span><button data-newarea title="Nytt livsområde" aria-label="Nytt livsområde">+</button></div>`;
    const gP = `<div class="grp" data-nid="b:projekt"><span>${esc(e.label || 'Projekt')}</span><button data-newproject title="Nytt projekt" aria-label="Nytt projekt">+</button></div>`;
    const A = (S.mode === 'privat' || areas.length) ? [gA, ...areas.map(pl)] : [], P = [gP, ...work.map(pl)];
    return (S.mode === 'privat' ? [...A, ...P] : [...P, ...A]).join('');
  }
  if (e.id === 'b:samlingar') {
    const colls = (S.data?.collections || []).filter(c => c.name !== 'Projekt');
    return `<div class="grp coll" data-nid="b:samlingar"><span>${esc(e.label || 'Samlingar')}</span><button data-newcoll title="Ny samling" aria-label="Ny samling">+</button></div>` +
      colls.filter(c => c.rows.length || (v === 'samling' && r.args[0] === c.name)).map(c => link('s:' + c.name, 'samling/' + encodeURIComponent(c.name), cleanName(c.name), icon('table'), v === 'samling' && r.args[0] === c.name, `<span class="cnt">${c.rows.length}</span>`, '', 'coll')).join('');
  }
  return '';
}
/** Hela sidolistens innehåll. */
export function navHtml() {
  const r = S.route;
  return navList().filter(e => !e.hidden).map(e => {
    const k = kindOf(e.id);
    if (k === 'head') return `<div class="grp plain" data-nid="${esc(e.id)}"><span>${esc(e.label || HEADS[e.id] || 'Rubrik')}</span></div>`;
    if (k === 'block') return blockHtml(e, r);
    if (k === 'link') {
      const ext = /^https?:/i.test(e.href || ''), href = ext ? e.href : String(e.href || '').replace(/^#?\/?/, '');
      const on = !ext && decodeURIComponent(location.hash.replace(/^#\/?/, '')) === decodeURIComponent(href);
      return link(e.id, href, e.label || 'Länk', icon(e.icon || 'link'), on, ext ? `<span class="cnt">${icon('out', 12)}</span>` : '', e.color || '');
    }
    const it = ITEMS[e.id];
    if (it.only && !it.only()) return '';
    return link(e.id, it.href, e.label || it.label, icon(e.icon || it.ic), itemOn(e.id, r), counter(e.id), e.color || it.col, it.cls || '');
  }).join('') + `<button class="nav-edit" data-navedit title="Byt namn på, flytta, dölj och lägg till i menyn">${icon('gear', 13)}<span>Anpassa menyn</span></button>`;
}

// ---------- rutan "Anpassa menyn" ----------
let DLG = null, LIST = [], FOCUS = null;
const destOptions = () => {
  const o = [['', 'Välj vart länken går…']];
  o.push(['#vyer', '— Vyer —']);
  Object.entries(ITEMS).forEach(([, it]) => o.push([it.href, it.label]));
  [['kalender/dag', 'Kalender – dag'], ['kalender/vecka', 'Kalender – vecka'], ['kalender/manad', 'Kalender – månad'], ['mote', 'Möten']].forEach(x => o.push(x));
  const colls = S.data?.collections || [];
  if (colls.length) { o.push(['#s', '— Samlingar —']); colls.forEach(c => o.push(['samling/' + encodeURIComponent(c.name), cleanName(c.name)])); }
  const ps = S.data ? activeProjects() : [];
  if (ps.length) { o.push(['#p', '— Projekt —']); ps.forEach(p => o.push(['projekt/' + encodeURIComponent(p.tag), p.name])); }
  o.push(['#a', '— Annat —'], ['_anteckning', 'En anteckning…'], ['_url', 'En webbadress…']);
  return o.map(([v, l]) => `<option value="${esc(v)}"${v.startsWith('#') ? ' disabled' : ''}>${esc(l)}</option>`).join('');
};
function rowHtml(e, i) {
  const k = kindOf(e.id), it = ITEMS[e.id], b = BLOCKS[e.id];
  const ic = k === 'head' ? '' : k === 'block' ? icon(e.id === 'b:projekt' ? 'folder' : 'table', 16) : icon(e.icon || it?.ic || 'link', 16);
  const col = e.color || it?.col || '';
  const sub = k === 'block' ? b.note : k === 'link' ? (e.href || '') : it?.note || '';
  const canStyle = k === 'item' || k === 'link';
  return `<li class="nm-row nm-${k} ${e.hidden ? 'off' : ''}" data-i="${i}" draggable="true">
    <span class="nm-grip" title="Dra för att flytta" aria-hidden="true">${icon('grip', 14)}</span>
    ${canStyle ? `<button type="button" class="nm-ic" data-nmstyle="${i}" style="${col ? `color:${col}` : ''}" title="Byt ikon och färg" aria-label="Byt ikon och färg för ${esc(e.label || baseLabel(e.id) || 'länken')}">${ic}</button>` : `<span class="nm-ic">${ic}</span>`}
    <span class="nm-txt"><input value="${esc(e.label || baseLabel(e.id))}" placeholder="${esc(baseLabel(e.id) || (k === 'link' ? 'Länkens namn' : 'Rubrik'))}" data-nmname="${i}" aria-label="Namn">${sub ? `<small>${esc(sub)}</small>` : ''}</span>
    <span class="nm-act">
      <button type="button" data-nmup="${i}" title="Flytta upp" aria-label="Flytta upp" ${i === 0 ? 'disabled' : ''}>${icon('up', 13)}</button>
      <button type="button" data-nmdown="${i}" title="Flytta ned" aria-label="Flytta ned" ${i === LIST.length - 1 ? 'disabled' : ''}><span style="display:inline-block;transform:rotate(180deg)">${icon('up', 13)}</span></button>
      ${k === 'link' || (k === 'head' && !HEADS[e.id]) ? `<button type="button" data-nmdel="${i}" title="Ta bort" aria-label="Ta bort">${icon('x', 13)}</button>` : `<button type="button" data-nmhide="${i}" class="${e.hidden ? 'on' : ''}" title="${e.hidden ? 'Visa i menyn' : 'Dölj i menyn'}" aria-pressed="${e.hidden ? 'true' : 'false'}" aria-label="${e.hidden ? 'Visa' : 'Dölj'}">${icon('eye', 14)}</button>`}
    </span>
    ${STYLE === i ? `<div class="nm-style"><div class="nm-icons">${ICONS.map(n => `<button type="button" data-nmicon="${n}" class="${(e.icon || it?.ic) === n ? 'on' : ''}" aria-label="Ikon ${n}">${icon(n, 16)}</button>`).join('')}</div><div class="nm-cols">${COLORS.map(c => `<button type="button" data-nmcol="${c}" class="${(e.color || '') === c ? 'on' : ''}" style="--c:${c || 'var(--ink-3)'}" aria-label="${c ? 'Färg ' + c : 'Standardfärg'}"></button>`).join('')}</div></div>` : ''}
  </li>`;
}
let STYLE = -1;
function draw() {
  if (!DLG) return;
  DLG.querySelector('.nm-list').innerHTML = LIST.map(rowHtml).join('');
  if (FOCUS != null) { const inp = DLG.querySelector(`[data-nmname="${FOCUS}"]`); FOCUS = null; inp?.focus(); inp?.select(); }
}
const commit = () => { saveNav(LIST); draw(); };
const move = (i, j) => { if (j < 0 || j >= LIST.length || i === j) return; const [x] = LIST.splice(i, 1); LIST.splice(j, 0, x); STYLE = -1; commit(); };

export function openNavEditor(focusId) {
  if (!S.data) return toast('Vänta tills KC har hämtat data');
  LIST = navList().map(x => ({ ...x })); STYLE = -1;
  if (focusId) { const i = LIST.findIndex(x => x.id === focusId); if (i >= 0) FOCUS = i; }
  if (!DLG) {
    document.body.insertAdjacentHTML('beforeend', `<dialog id="navDlg" class="navdlg" aria-labelledby="navDlgH">
      <header class="nm-head"><h2 id="navDlgH">Anpassa menyn</h2><button type="button" class="ghost" data-nmclose>Klar</button></header>
      <p class="hint">Byt namn genom att skriva i fältet. Dra i raderna eller använd pilarna för att flytta. Ögat döljer. Ändringarna sparas direkt och följer med till dina andra enheter.</p>
      <ol class="nm-list"></ol>
      <form class="nm-add" data-nmadd>
        <h3>Lägg till i menyn</h3>
        <div class="nm-addrow"><input name="label" placeholder="Namn" aria-label="Namn på den nya länken"><select name="dest" aria-label="Vart länken går">${''}</select></div>
        <div class="nm-addrow" data-nmextra hidden><input name="extra" placeholder="" aria-label="Adress eller anteckningens titel"></div>
        <div class="nm-addrow"><button type="submit" class="btn solid">Lägg till länk</button><button type="button" class="btn" data-nmhead>Ny rubrik</button><span class="sp"></span><button type="button" class="btn ghost" data-nmreset>Återställ standardmenyn</button></div>
      </form>
    </dialog>`);
    DLG = document.getElementById('navDlg');
    DLG.addEventListener('click', ev => {
      const t = ev.target, b = t.closest('button');
      if (t === DLG || t.closest('[data-nmclose]')) return DLG.close();
      if (!b) return;
      const n = k => b.dataset[k] != null ? +b.dataset[k] : null;
      if (n('nmup') != null) return move(n('nmup'), n('nmup') - 1);
      if (n('nmdown') != null) return move(n('nmdown'), n('nmdown') + 1);
      if (n('nmhide') != null) { const e = LIST[n('nmhide')]; e.hidden = !e.hidden; return commit(); }
      if (n('nmdel') != null) { LIST.splice(n('nmdel'), 1); STYLE = -1; return commit(); }
      if (n('nmstyle') != null) { STYLE = STYLE === n('nmstyle') ? -1 : n('nmstyle'); return draw(); }
      if (b.dataset.nmicon && STYLE >= 0) { const e = LIST[STYLE]; e.icon = b.dataset.nmicon === ITEMS[e.id]?.ic ? '' : b.dataset.nmicon; return commit(); }
      if (b.dataset.nmcol != null && STYLE >= 0) { LIST[STYLE].color = b.dataset.nmcol; return commit(); }
      if (b.matches('[data-nmhead]')) { LIST.push({ id: 'h:' + Date.now().toString(36), label: 'Ny rubrik' }); FOCUS = LIST.length - 1; return commit(); }
      if (b.matches('[data-nmreset]')) { resetNav(); LIST = navList().map(x => ({ ...x })); STYLE = -1; return draw(); }
    });
    // Namn: sparas medan man skriver (utan att rutan ritas om, så markören stannar kvar).
    DLG.addEventListener('input', ev => {
      const i = ev.target.dataset?.nmname; if (i == null) return;
      const e = LIST[+i], v = ev.target.value.trim(); e.label = v === baseLabel(e.id) ? '' : v; saveNav(LIST);
    });
    DLG.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.dataset?.nmname != null) { ev.preventDefault(); ev.target.blur(); } });
    const form = DLG.querySelector('[data-nmadd]'), extra = form.querySelector('[data-nmextra]');
    form.dest.addEventListener('change', () => {
      const v = form.dest.value; extra.hidden = !(v === '_url' || v === '_anteckning');
      form.extra.placeholder = v === '_url' ? 'https://…' : 'Anteckningens titel';
      if (!form.label.value && v && !v.startsWith('_')) form.label.value = form.dest.selectedOptions[0].textContent;
    });
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      let href = form.dest.value, label = form.label.value.trim();
      if (!href) return toast('Välj vart länken ska gå');
      if (href === '_url') { href = form.extra.value.trim(); if (!href) return toast('Skriv en adress'); if (!/^https?:/i.test(href)) href = 'https://' + href; }
      if (href === '_anteckning') { const t = form.extra.value.trim(); if (!t) return toast('Skriv anteckningens titel'); href = 'anteckning/' + encodeURIComponent(t); label ||= t; }
      LIST.push({ id: 'l:' + Date.now().toString(36), label: label || form.dest.selectedOptions[0]?.textContent || 'Länk', href, icon: /^https?:/i.test(href) ? 'link' : href.startsWith('anteckning/') ? 'note' : href.startsWith('samling/') ? 'table' : href.startsWith('projekt/') ? 'tag' : 'link' });
      form.reset(); extra.hidden = true; commit();
      DLG.querySelector('.nm-list').lastElementChild?.scrollIntoView({ block: 'nearest' });
    });
    // Dra och släpp raderna (dator). På iPhone används pilarna.
    let from = null;
    DLG.addEventListener('dragstart', ev => { const li = ev.target.closest?.('.nm-row'); if (!li || ev.target.closest('input')) return; from = +li.dataset.i; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', String(from)); li.classList.add('dragging'); });
    DLG.addEventListener('dragover', ev => { const li = ev.target.closest?.('.nm-row'); if (from == null || !li) return; ev.preventDefault(); DLG.querySelectorAll('.nm-row.drop').forEach(x => x.classList.remove('drop')); li.classList.add('drop'); });
    DLG.addEventListener('drop', ev => { const li = ev.target.closest?.('.nm-row'); if (from == null || !li) return; ev.preventDefault(); const to = +li.dataset.i; const f = from; from = null; move(f, to); });
    DLG.addEventListener('dragend', () => { from = null; DLG.querySelectorAll('.dragging,.drop').forEach(x => x.classList.remove('dragging', 'drop')); });
  }
  DLG.querySelector('select[name=dest]').innerHTML = destOptions();
  draw();
  document.querySelectorAll('dialog[open]').forEach(d => d !== DLG && d.close());
  if (!DLG.open) DLG.showModal();
}

// ---------- högerklick på menyn ----------
let POP = null;
function closePop() { POP?.remove(); POP = null; }
function openPop(x, y, nid) {
  closePop();
  const list = navList(), e = list.find(z => z.id === nid);
  const fixed = !e; // poster som fylls i automatiskt (ett projekt, en samling) styrs via sitt block
  const blockId = nid.startsWith('p:') ? 'b:projekt' : nid.startsWith('s:') ? 'b:samlingar' : null;
  const target = e ? nid : blockId;
  POP = document.createElement('div');
  POP.className = 'nm-pop'; POP.setAttribute('role', 'menu');
  POP.innerHTML = [
    !fixed ? `<button role="menuitem" data-pop="rename">Byt namn…</button>` : '',
    target ? `<button role="menuitem" data-pop="hide">${fixed ? (blockId === 'b:projekt' ? 'Dölj projekten i menyn' : 'Dölj samlingarna i menyn') : 'Dölj i menyn'}</button>` : '',
    nid.startsWith('l:') ? `<button role="menuitem" data-pop="del">Ta bort länken</button>` : '',
    `<button role="menuitem" data-pop="edit">Anpassa menyn…</button>`,
  ].join('');
  document.body.appendChild(POP);
  const w = POP.offsetWidth, h = POP.offsetHeight;
  POP.style.left = Math.min(x, innerWidth - w - 8) + 'px'; POP.style.top = Math.min(y, innerHeight - h - 8) + 'px';
  POP.querySelector('button')?.focus();
  POP.addEventListener('click', ev => {
    const a = ev.target.closest('[data-pop]')?.dataset.pop; if (!a) return;
    closePop();
    if (a === 'rename') return openNavEditor(nid);
    if (a === 'edit') return openNavEditor();
    if (a === 'hide') { const l = navList().map(z => ({ ...z })); const z = l.find(q => q.id === target); if (z) { z.hidden = true; saveNav(l); toast('Dolt. Visa igen under Anpassa menyn.'); } }
    if (a === 'del') saveNav(navList().filter(q => q.id !== nid));
  });
}
export function initNavMenu() {
  document.addEventListener('contextmenu', ev => {
    const a = ev.target.closest?.('.side .nav [data-nid], .moresheet .nav [data-nid]'); if (!a) return;
    ev.preventDefault(); openPop(ev.clientX, ev.clientY, a.dataset.nid);
  });
  document.addEventListener('click', ev => {
    if (POP && !ev.target.closest('.nm-pop')) closePop();
    if (ev.target.closest('[data-navedit]')) { ev.preventDefault(); document.getElementById('moreDlg')?.close(); openNavEditor(); }
  }, true);
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && POP) closePop(); });
  window.addEventListener('resize', closePop);
}
export { go as _go };
