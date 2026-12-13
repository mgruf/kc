/* LÄSLISTAN – det du sparat för att läsa, titta, lyssna på eller köpa, plus nyhetsbrev med Gmail-etiketten
   Läslista. Artiklar och brev läses i KC i ett lugnt läsläge; resten öppnas där de hör hemma.
   #/las · #/las/<fack> · #/las/<fack>/<uppgifts-id> · #/las/brev/<källa>/<tråd-id> */
import { S, esc, cleanTitle, relTime, modeCls, store, toast } from '../core.js';
import { head, toggleDone } from '../ui.js';
import { icon } from '../icons.js';
import { FACK, fackOf, fackItems, urlOf, siteOf, readingMail, readingLabelMissing, readArticle, readMail, mailDone, loading, feedItems, feedSources, feedsOf, addFeed, removeFeed, importOpml, isRead, markRead, findFeedItem, saveLink } from '../navet.js';

const TILES = [{ key: 'flode', label: 'Flöden', icon: 'rss' }, { key: 'brev', label: 'Nyhetsbrev', icon: 'mail' }, ...FACK];
const countOf = k => k === 'flode' ? feedItems().items.filter(x => modeCls(x.mode) !== null && !isRead(x.id)).length : k === 'brev' ? readingMail().filter(t => modeCls(t.mode) !== null).length : fackItems(k).length;

function itemRow(t, f) {
  const u = urlOf(t);
  return `<a class="ik2-row" href="#/las/${f.key}/${encodeURIComponent(t.id)}"><span class="ik2-ic">${icon(f.icon, 16)}</span>
    <span class="ik2-main"><span class="ik2-t">${esc(cleanTitle(t.title))}</span><span class="ik2-s">${u ? esc(siteOf(u)) : 'Ingen länk'}${t.updated ? ' · sparad ' + esc(relTime(t.updated)) : ''}</span></span><button class="ik2-arch" data-arch="${esc(t.id)}" title="Klar – arkivera" aria-label="Arkivera länken">${icon('done', 15)}</button></a>`;
}
function letterRow(t) {
  return `<a class="ik2-row ${t.unread ? 'unread' : ''} ${modeCls(t.mode) || ''}" href="#/las/brev/${encodeURIComponent(t._src)}/${encodeURIComponent(t.id)}"><span class="ik2-ic">${icon('mail', 16)}</span>
    <span class="ik2-main"><span class="ik2-top"><b>${esc(t.from)}</b><span>${esc(relTime(t.date))}</span></span><span class="ik2-t">${esc(t.subject)}</span><span class="ik2-s">${esc(t.snippet)}</span></span></a>`;
}

/** Klar med en länk: bockas av och försvinner ur vyn. Ångra genom att bocka ur i Uppgifter. */
export function bindArchive(el) {
  el.querySelectorAll('[data-arch]').forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); const r = b.closest('.ik2-row'); if (r) r.classList.add('gone'); setTimeout(() => toggleDone(b.dataset.arch), 180); toast('Arkiverad'); });
}
// ---------- flöden ----------
let FFILTER = '', FMANAGE = false;
function flodeBody() {
  const st = feedItems(), all = st.items.filter(x => modeCls(x.mode) !== null);
  const names = [...new Set(all.map(x => x.feed))].sort((a, b) => a.localeCompare(b, 'sv'));
  const showRead = store.get('rss_showread', false);
  const list = all.filter(x => (!FFILTER || x.feed === FFILTER) && (showRead || !isRead(x.id)));
  const chips = names.length > 1 ? `<div class="fl-chips"><button class="${!FFILTER ? 'on' : ''}" data-ff="">Alla</button>${names.map(n => `<button class="${FFILTER === n ? 'on' : ''}" data-ff="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : '';
  const row = x => `<a class="fl-row ${isRead(x.id) ? 'read' : ''}" href="#/las/flode/${encodeURIComponent(x.id)}">
      <span class="fl-main"><span class="fl-top"><b>${esc(x.feed)}</b>${x.date ? `<span>${esc(relTime(x.date))}</span>` : ''}</span><span class="fl-t">${esc(x.title)}</span>${x.snippet ? `<span class="fl-s">${esc(x.snippet)}</span>` : ''}</span>
      ${x.image ? `<span class="fl-img" style="background-image:url('${esc(x.image).replace(/'/g, '%27')}')"></span>` : ''}</a>`;
  const empty = st.feeds === 0 && !st.feedly
    ? `<div class="mp-empty">${icon('rss', 20)}<span>Inga flöden än. Lägg till en webbplats nedan, importera en OPML-fil från Feedly, eller koppla Feedly.</span></div>`
    : st.loading ? `<div class="mp-empty">${icon('rss', 20)}<span>Hämtar flödena …</span></div>`
    : /okänd action/.test(st.error) ? `<div class="mp-empty">${icon('rss', 20)}<span>Flödena behöver den nya backend-koden.</span></div>`
    : `<div class="mp-empty">${icon('done', 20)}<span>Allt är läst${FFILTER ? ' i ' + esc(FFILTER) : ''}.</span></div>`;
  const tools = `<div class="fl-tools"><button class="btn sm" data-fallread ${list.some(x => !isRead(x.id)) ? '' : 'disabled'}>${icon('done', 13)}Markera allt som läst</button><button class="btn sm ${showRead ? 'on' : ''}" data-fshowread>${showRead ? 'Dölj lästa' : 'Visa lästa'}</button><span class="sp"></span><button class="btn sm ${FMANAGE ? 'on' : ''}" data-fmanage>${icon('gear', 13)}Flöden</button></div>`;
  const srcs = feedSources();
  const manage = FMANAGE ? `<section class="fl-manage">
    <form class="fl-add" data-fadd><input name="u" placeholder="Webbplats eller flödesadress, t.ex. svd.se" autocomplete="off" aria-label="Webbplats eller flöde">${srcs.length > 1 ? `<select name="s" aria-label="Konto">${srcs.map(x => `<option value="${x.id}" ${x.id === (S.mode === 'privat' ? 'privat' : 'jobb') ? 'selected' : ''}>${x.id === 'privat' ? 'Privat' : 'Jobb'}</option>`).join('')}</select>` : ''}<button class="btn solid">Lägg till</button></form>
    <div class="fl-list">${srcs.flatMap(x => feedsOf(x.id).map(f => `<div class="fl-feed"><span>${esc(f.title || siteOf(f.url))}<small>${esc(siteOf(f.url))}${srcs.length > 1 ? ' · ' + (x.id === 'privat' ? 'privat' : 'jobb') : ''}</small></span><button class="qb icon sm" data-frm="${esc(f.url)}" data-fsrc="${x.id}" aria-label="Ta bort ${esc(f.title || f.url)}">${icon('x', 13)}</button></div>`)).join('') || '<p class="fl-hint">Inga flöden ännu.</p>'}</div>
    <div class="fl-import"><label class="btn sm">${icon('doc', 13)}Importera OPML<input type="file" accept=".opml,.xml,text/xml" data-fopml hidden></label><span class="fl-hint">Feedly: Organize → Export OPML. Då kommer alla dina flöden in här på en gång.</span></div>
    <div class="fl-feedly"><b>Feedly${st.feedly === true ? ' är kopplat' : st.feedly === 'expired' ? ': nyckeln har gått ut' : ''}</b>
      <span class="fl-hint">${st.feedly === true ? 'Olästa artiklar från Feedly syns här, och det du läser markeras som läst i Feedly.' : 'För att läsa direkt från Feedly: hämta en åtkomstnyckel i Feedly (Settings → Developer, kräver Feedly Pro) och lägg in den i Apps Script under Projektinställningar → Skriptegenskaper som <code>FEEDLY_TOKEN</code>. Nyckeln stannar i ditt Apps Script och syns aldrig i KC.'}</span></div>
  </section>` : '';
  return tools + manage + chips + (list.length ? `<div class="fl-items">${list.slice(0, 150).map(row).join('')}</div>` : empty);
}
function bindFlode(el) {
  el.querySelectorAll('[data-ff]').forEach(b => b.onclick = () => { FFILTER = b.dataset.ff; emit('render'); });
  el.querySelector('[data-fshowread]')?.addEventListener('click', () => { store.set('rss_showread', !store.get('rss_showread', false)); emit('render'); });
  el.querySelector('[data-fmanage]')?.addEventListener('click', () => { FMANAGE = !FMANAGE; emit('render'); });
  el.querySelector('[data-fallread]')?.addEventListener('click', () => { const ids = feedItems().items.filter(x => modeCls(x.mode) !== null && (!FFILTER || x.feed === FFILTER) && !isRead(x.id)).map(x => x.id); markRead(ids); });
  const f = el.querySelector('[data-fadd]');
  if (f) f.onsubmit = async e => {
    e.preventDefault(); let u = String(f.u.value || '').trim(); if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    const btn = f.querySelector('button'); btn.disabled = true; btn.textContent = 'Letar …';
    try { await addFeed(u, f.s?.value); f.u.value = ''; } catch (err) { toast(/okänd action/.test(err.message) ? 'Lägg in den nya backend-koden först.' : err.message); }
    btn.disabled = false; btn.textContent = 'Lägg till';
  };
  el.querySelectorAll('[data-frm]').forEach(b => b.onclick = () => removeFeed(b.dataset.fsrc, b.dataset.frm));
  el.querySelector('[data-fopml]')?.addEventListener('change', async e => { const file = e.target.files?.[0]; if (!file) return; const n = importOpml(await file.text()); toast(n ? `Lade till ${n} flöden` : 'Inga nya flöden i filen'); });
}
function feedArticle(el, id) {
  const x = findFeedItem(decodeURIComponent(id));
  if (!x) { reader(el, { back: '#/las/flode', backLabel: 'Flöden', acts: '', load: async () => ({ title: 'Artikeln finns inte längre i flödet', html: '<p>Den kan ha fallit ur flödet. Gå tillbaka till Flöden.</p>', text: 'x'.repeat(300) }) }); return; }
  if (!isRead(x.id)) markRead([x.id]);
  const acts = `<button class="btn solid" data-fsave title="Spara i Att läsa">${icon('book', 14)}<span>Spara</span></button>${x.link ? `<a class="btn" href="${esc(x.link)}" target="_blank" rel="noopener" title="Öppna originalet">${icon('out', 13)}<span>Original</span></a>` : ''}<button class="btn" data-rclaude title="Fråga Claude">${icon('spark', 13)}<span>Claude</span></button>`;
  reader(el, {
    back: '#/las/flode', backLabel: 'Flöden', acts,
    bind: (root, get) => {
      root.querySelector('[data-fsave]').onclick = () => saveLink(x.link, 'lasa', x._src, x.title).catch(e => toast('Kunde inte spara – ' + e.message));
      root.querySelector('[data-rclaude]').onclick = () => askClaude(x.title, `${x.title} (${x.feed})\n${x.link}\n\n${plain(get()?.html) || x.snippet}`, 'Sammanfatta artikeln kort på svenska: huvudpoängen, tre saker värda att komma ihåg, och om något är relevant för mina projekt.');
    },
    load: async () => {
      if (!x.link) return { title: x.title, kicker: esc(x.feed), html: `<p>${esc(x.snippet)}</p>`, text: 'x'.repeat(300) };
      try {
        const r = await readArticle(x.link, x._src);
        return { title: r.title || x.title, kicker: esc(`${x.feed} · ${r.minutes} min läsning`), lede: r.description && !plain(r.html).startsWith(r.description.slice(0, 40)) ? r.description : '', by: r.byline ? esc(r.byline) : '', image: r.image || x.image, html: r.html, base: x.link, text: plain(r.html) };
      } catch (e) { if (/okänd action/.test(e.message)) throw e; return { title: x.title, kicker: esc(x.feed), image: x.image, html: `<p>${esc(x.snippet)}</p><p><a href="${esc(x.link)}">Läs hela artikeln hos ${esc(siteOf(x.link))}</a></p>`, base: x.link, text: 'x'.repeat(300) }; }
    },
  });
}
function listView(el, k) {
  const tiles = `<nav class="ik2-tiles" aria-label="Fack">${TILES.map(x => `<a class="ik2-tile ${x.key === k ? 'on' : ''}" href="#/las/${x.key}" data-k="${x.key}"><span class="ik2-tk">${icon(x.icon, 14)}${x.short || x.label}</span><b class="num">${countOf(x.key)}</b></a>`).join('')}</nav>`;
  let body;
  if (k === 'flode') {
    body = flodeBody();
  } else if (k === 'brev') {
    const ls = readingMail().filter(t => modeCls(t.mode) !== null);
    body = ls.map(letterRow).join('') || `<div class="mp-empty">${icon('mail', 20)}<span>${loading('readingMail') ? 'Hämtar nyhetsbreven …' : readingLabelMissing()
      ? 'Ge ett nyhetsbrev etiketten <b>Läslista</b> i Gmail (eller låt ett filter göra det), så hamnar det här i stället för i mejlen.'
      : 'Inga nyhetsbrev att läsa'}</span></div>`;
  } else {
    const f = fackOf(k);
    body = fackItems(k).map(t => itemRow(t, f)).join('') || `<div class="mp-empty">${icon(f.icon, 20)}<span>Inget i ${esc(f.label.toLowerCase())}. Dela en länk till KC från iPhone och välj ${esc(f.short)}, eller klistra in den i Fånga.</span></div>`;
  }
  const cur = TILES.find(x => x.key === k);
  el.innerHTML = `<div class="os mp bento ik2">${head('Konsumera', 'Att läsa, titta, lyssna på och köpa – och nyhetsbreven')}${tiles}
    <div class="ik2-cols one"><section class="bt ik2-sec"><header class="mp-h"><span class="mp-ic">${icon(cur.icon, 15)}</span><h3>${esc(cur.label)}</h3><span class="mp-n">${countOf(k)}</span></header><div class="bt-b">${body}</div></section></div></div>`;
  el.querySelectorAll('[data-k]').forEach(a => a.addEventListener('click', () => store.set('las_k', a.dataset.k)));
  bindArchive(el);
  if (k === 'flode') bindFlode(el);
}

// ---------- läsläget: som en bok eller en tidningsartikel, utan reklam ----------
const RD = () => ({ size: 2, theme: 'auto', font: 'serif', ...(store.get('rd_prefs', {}) || {}) });
const SIZES = [16, 17.5, 19, 20.5, 22.5];
const THEMES = {
  ljus: { paper: '#FFFFFF', ink: '#1C1B19', mute: '#6E6B64', rule: '#E6E3DD', link: '#2D5B96' },
  sepia: { paper: '#F6EFE2', ink: '#3A2E21', mute: '#857360', rule: '#E4D8C3', link: '#7A4E1E' },
  mork: { paper: '#18181B', ink: '#E7E4DD', mute: '#9C988F', rule: '#2C2C31', link: '#9EBFE6' },
};
const themeOf = p => p.theme === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'mork' : 'ljus') : p.theme;
const SERIF = "Charter, 'Iowan Old Style', 'Source Serif 4', 'Palatino', Georgia, serif";
const SANS = "-apple-system, 'Inter', system-ui, 'Helvetica Neue', sans-serif";

/** Hela artikeln som ett eget dokument: rubrik, ingress, bild och brödtext. Ingen kod körs i ramen. */
function articleDoc(a, prefs, mail = false) {
  const th = THEMES[themeOf(prefs)], fs = SIZES[prefs.size] || 19, body = prefs.font === 'sans' ? SANS : SERIF;
  const head = a.title ? `<header class="ah">${a.kicker ? `<div class="kick">${a.kicker}</div>` : ''}<h1>${esc(a.title)}</h1>${a.lede ? `<p class="lede">${esc(a.lede)}</p>` : ''}${a.by ? `<div class="by">${a.by}</div>` : ''}</header>` : '';
  const hero = a.image && !mail && !/<img\b/i.test(String(a.html || '').slice(0, 2500)) ? `<figure class="hero"><img src="${esc(a.image)}" alt=""></figure>` : '';
  return `<!doctype html><html lang="sv"><head><meta charset="utf-8"><title>${esc(a.title || '')}</title><base href="${esc(a.base || '')}" target="_blank">
<meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'">
<style>
:root{--paper:${th.paper};--ink:${th.ink};--mute:${th.mute};--rule:${th.rule};--link:${th.link}}
html{background:var(--paper)}
body{margin:0;padding:0 0 64px;background:var(--paper);color:var(--ink);font:400 ${fs}px/1.68 ${body};-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;font-kerning:normal;hyphens:auto;-webkit-hyphens:auto;overflow-wrap:break-word}
.col{max-width:34em;margin:0 auto}
.ah{margin:0 0 1.6em}
.kick{font:600 .68em/1.3 ${SANS};letter-spacing:.06em;text-transform:uppercase;color:var(--mute);margin-bottom:1.1em}
h1{font:700 2.15em/1.1 ${SERIF};letter-spacing:-.018em;margin:0 0 .45em;text-wrap:balance}
.lede{font:400 1.2em/1.45 ${body};font-style:italic;color:var(--mute);margin:0 0 .9em;text-wrap:pretty}
.by{font:500 .72em/1.4 ${SANS};color:var(--mute);padding-top:.9em;border-top:1px solid var(--rule)}
.hero{margin:0 0 2em}
.hero img{width:100%;max-height:62vh;object-fit:cover;border-radius:6px;display:block}
.body > p:first-of-type::first-letter{float:left;font:700 3.6em/.82 ${SERIF};margin:.07em .09em 0 0;color:var(--ink)}
p,li{margin:0 0 1.05em;text-wrap:pretty}
h2,h3,h4{font-family:${SANS};letter-spacing:-.005em;line-height:1.25;margin:2em 0 .6em}
h2{font-size:1.18em;font-weight:700}h3{font-size:1.02em;font-weight:700}h4{font-size:.92em;font-weight:650;text-transform:uppercase;letter-spacing:.04em;color:var(--mute)}
blockquote{margin:1.8em 0;padding:.9em 0;border-top:1px solid var(--rule);border-bottom:1px solid var(--rule);font:italic 400 1.28em/1.42 ${SERIF};color:var(--ink);text-align:left}
figure{margin:1.8em 0}figure img{border-radius:4px}
figcaption{font:400 .72em/1.45 ${SANS};color:var(--mute);margin-top:.5em}
img{max-width:100%;height:auto}
a{color:var(--link);text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:.18em;text-decoration-color:color-mix(in srgb,var(--link) 40%,transparent)}
ul,ol{padding-left:1.3em}
pre,code{font:400 .78em/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap}
hr{border:0;border-top:1px solid var(--rule);margin:2.2em auto;width:30%}
.end{margin:3em auto 0;text-align:center;color:var(--mute);font:600 .7em ${SANS};letter-spacing:.3em}
.mail{max-width:44em;margin:0 auto;font:400 16px/1.55 ${SANS};color:#1C1C1A;background:#fff;border-radius:8px;padding:8px}
.mail table{max-width:100%!important}
@page{margin:18mm 16mm}
@media print{html,body{background:#fff!important;color:#111!important}body{padding:0;font-size:11.5pt}.col{max-width:none}.hero img{max-height:none}a{color:#111;text-decoration:none}}
</style></head><body><div class="col">${head}${hero}${mail ? `<div class="mail">${a.html}</div>` : `<div class="body">${a.html}</div><div class="end">· · ·</div>`}</div></body></html>`;
}
function fitFrame(fr) {
  const set = () => { try { const d = fr.contentDocument; if (d?.body) fr.style.height = Math.max(400, d.documentElement.scrollHeight + 8) + 'px'; } catch {} };
  fr.addEventListener('load', () => { set(); setTimeout(set, 400); setTimeout(set, 1500); try { fr.contentDocument.querySelectorAll('img').forEach(i => i.addEventListener('load', set)); } catch {} });
}
/** Spara som PDF: i appen via systemets utskrift (där finns Spara som PDF), i webbläsaren via ramens egen utskrift. */
function savePdf(fr, title) {
  const html = fr?.srcdoc; if (!html) return;
  const h = window.webkit?.messageHandlers?.kc;
  if (h) { h.postMessage({ printHTML: html, title: title || 'Artikel' }); return; }
  try { fr.contentWindow.focus(); fr.contentWindow.print(); }
  catch { const w = window.open('', '_blank'); if (w) { w.document.write(html); w.document.close(); w.focus(); w.print(); } }
}

/** Gemensamt skal för artiklar, nyhetsbrev och flöden. load() → { title, html, image, site, minutes, lede, by }. */
function reader(el, o) {
  const p = RD(), th = themeOf(p);
  el.innerHTML = `<div class="os mp rd rd-t-${th}">
    <div class="rd-bar"><a class="rd-back" href="${o.back}">${icon('left', 16)}${esc(o.backLabel || 'Konsumera')}</a><span class="sp"></span>
      <details class="rd-aa"><summary class="btn" title="Text och utseende">Aa</summary><div class="rd-aam">
        <div class="rd-row"><span>Storlek</span><button data-rsz="-1" aria-label="Mindre text">A−</button><button data-rsz="1" aria-label="Större text">A+</button></div>
        <div class="rd-row"><span>Typsnitt</span><button data-rfont="serif" class="${p.font === 'serif' ? 'on' : ''}" style="font-family:${SERIF}">Bok</button><button data-rfont="sans" class="${p.font === 'sans' ? 'on' : ''}">Ren</button></div>
        <div class="rd-row"><span>Färg</span>${[['auto', 'Auto'], ['ljus', 'Ljus'], ['sepia', 'Sepia'], ['mork', 'Mörk']].map(([k, l]) => `<button data-rth="${k}" class="sw ${p.theme === k ? 'on' : ''}" title="${l}" style="--sw:${k === 'auto' ? 'linear-gradient(135deg,#fff 50%,#18181b 50%)' : THEMES[k].paper}"><span class="sr">${l}</span></button>`).join('')}</div>
      </div></details>
      <button class="btn" data-rpdf title="Spara som PDF">${icon('doc', 14)}<span>PDF</span></button>
      ${o.acts}</div>
    <article class="rd-art"><div class="rd-body" id="rdBody"><p class="rd-wait">Hämtar …</p></div></article></div>`;
  const body = el.querySelector('#rdBody');
  let art = null;
  const draw = () => {
    if (!art) return;
    body.innerHTML = `<iframe class="rd-frame" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-modals" title="${esc(art.title || '')}"></iframe>`;
    const fr = body.querySelector('iframe'); fitFrame(fr); fr.srcdoc = articleDoc(art, RD(), o.mail);
  };
  const setP = d => { store.set('rd_prefs', { ...RD(), ...d }); const t = themeOf(RD()); el.querySelector('.rd').className = `os mp rd rd-t-${t}`; draw(); };
  el.querySelectorAll('[data-rsz]').forEach(b => b.onclick = () => setP({ size: Math.max(0, Math.min(SIZES.length - 1, RD().size + Number(b.dataset.rsz))) }));
  el.querySelectorAll('[data-rfont]').forEach(b => b.onclick = () => { el.querySelectorAll('[data-rfont]').forEach(x => x.classList.toggle('on', x === b)); setP({ font: b.dataset.rfont }); });
  el.querySelectorAll('[data-rth]').forEach(b => b.onclick = () => { el.querySelectorAll('[data-rth]').forEach(x => x.classList.toggle('on', x === b)); setP({ theme: b.dataset.rth }); });
  el.querySelector('[data-rpdf]').onclick = () => savePdf(body.querySelector('iframe'), art?.title);
  o.bind?.(el, () => art);
  o.load().then(a => {
    art = a;
    if (!a.html || a.text?.length < 200) { body.innerHTML = `<p class="rd-wait">${o.empty || 'Sidan gick inte att visa i läsläge. Öppna originalet i stället.'}</p>`; return; }
    draw();
  }).catch(e => { body.innerHTML = `<p class="rd-wait">${/okänd action/.test(e.message) ? 'Läsläget behöver den nya backend-koden. Öppna originalet så länge.' : 'Kunde inte hämta: ' + esc(e.message)}</p>`; });
}
const plain = h => String(h || '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const askClaude = (title, text, q) => import('../claude.js').then(c => { c.open({ label: title, text: text.slice(0, 20000) }); c.ask(q, 'Sammanfatta'); });

function savedItem(el, k, id) {
  const f = fackOf(k);
  const t = (S.data?.tasks || []).find(x => x.id === id);
  const back = '#/las/' + k;
  if (!t) { reader(el, { back, acts: '', load: async () => ({ title: 'Finns inte längre', html: '<p>Den här länken är redan klar eller borttagen.</p>', text: 'x'.repeat(300) }) }); return; }
  const u = urlOf(t), note = String(t.notes || '').replace(u, '').trim();
  const acts = `<button class="btn solid" data-rdone>${icon('done', 14)}<span>${k === 'kopa' ? 'Köpt' : k === 'lasa' ? 'Läst' : 'Klar'}</span></button>${u ? `<a class="btn" href="${esc(u)}" target="_blank" rel="noopener" title="Öppna originalet">${icon('out', 13)}<span>Original</span></a>` : ''}<button class="btn" data-rclaude title="Fråga Claude">${icon('spark', 13)}<span>Claude</span></button>`;
  reader(el, {
    back, acts,
    bind: (root, get) => {
      root.querySelector('[data-rdone]').onclick = () => { toggleDone(t.id); location.hash = back; };
      root.querySelector('[data-rclaude]').onclick = () => askClaude(cleanTitle(t.title), `${cleanTitle(t.title)}\n${u}\n\n${plain(get()?.html) || note}`, 'Sammanfatta det här kort på svenska: huvudpoängen, tre saker värda att komma ihåg, och om något är relevant för mina projekt.');
    },
    load: async () => {
      if (!u) return { title: cleanTitle(t.title), html: note ? `<p>${esc(note)}</p>` : '', text: note };
      if (k !== 'lasa') return { title: cleanTitle(t.title), kicker: esc(f.label + ' · ' + siteOf(u)), html: `<p>${esc(f.label)}: öppna originalet för att ${k === 'titta' ? 'titta' : k === 'lyssna' ? 'lyssna' : 'köpa'}.</p>${note ? `<p>${esc(note)}</p>` : ''}`, text: 'x'.repeat(300) };
      const r = await readArticle(u, t._src);
      return { title: r.title || cleanTitle(t.title), kicker: esc(`${r.site || siteOf(u)} · ${r.minutes} min läsning`), lede: r.description && !plain(r.html).startsWith(r.description.slice(0, 40)) ? r.description : '', by: r.byline ? esc(r.byline) : '', image: r.image, html: r.html, base: u, text: plain(r.html) };
    },
  });
}

function letter(el, src, id) {
  const t = readingMail().find(x => x.id === id && x._src === src) || { id, _src: src, subject: 'Nyhetsbrev', from: '' };
  const acts = `<button class="btn solid" data-ldone>${icon('done', 14)}<span>Läst</span></button><a class="btn" href="mailpro://thread/${encodeURIComponent(id)}" title="Öppna i MailPro">${icon('mail', 13)}<span>MailPro</span></a><button class="btn" data-rclaude title="Fråga Claude">${icon('spark', 13)}<span>Claude</span></button>`;
  reader(el, {
    back: '#/las/brev', acts, mail: true,
    bind: (root, get) => {
      root.querySelector('[data-ldone]').onclick = () => { mailDone(t); location.hash = '#/las/brev'; };
      root.querySelector('[data-rclaude]').onclick = () => askClaude(t.subject, `${t.subject} (${t.from})\n\n${plain(get()?.html)}`, 'Sammanfatta nyhetsbrevet kort på svenska: det viktigaste, och om något är relevant för mina projekt.');
    },
    load: async () => { const r = await readMail(id, src); return { title: r.subject || t.subject, kicker: esc(`Nyhetsbrev · ${r.from || t.from}`), by: esc(relTime(r.date || t.date)), html: r.html, text: plain(r.html) }; },
  });
}

export function render(el, args = []) {
  if (!S.data) { el.innerHTML = head('Konsumera') + '<p class="empty">Ingen data än.</p>'; return; }
  const [a, b, c] = args;
  if (a === 'brev' && b && c) return letter(el, b, c);
  if (a === 'flode' && b) return feedArticle(el, b);
  if (FACK.some(f => f.key === a) && b) return savedItem(el, a, b);
  const k = TILES.some(x => x.key === a) ? a : store.get('las_k', 'lasa');
  return listView(el, k);
}
export function context(args = []) {
  const lines = FACK.map(f => `${f.label}: ${fackItems(f.key).slice(0, 15).map(t => cleanTitle(t.title)).join('; ') || 'inget'}`);
  return `Min läslista. ${lines.join('. ')}. Nyhetsbrev: ${readingMail().slice(0, 10).map(t => t.subject).join('; ')}.`;
}
