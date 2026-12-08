/* LÄSLISTAN – det du sparat för att läsa, titta, lyssna på eller köpa, plus nyhetsbrev med Gmail-etiketten
   Läslista. Artiklar och brev läses i KC i ett lugnt läsläge; resten öppnas där de hör hemma.
   #/las · #/las/<fack> · #/las/<fack>/<uppgifts-id> · #/las/brev/<källa>/<tråd-id> */
import { S, esc, cleanTitle, relTime, modeCls, store } from '../core.js';
import { head, toggleDone } from '../ui.js';
import { icon } from '../icons.js';
import { FACK, fackOf, fackItems, urlOf, siteOf, readingMail, readingLabelMissing, readArticle, readMail, mailDone, loading } from '../navet.js';

const TILES = [{ key: 'brev', label: 'Nyhetsbrev', icon: 'mail' }, ...FACK];
const countOf = k => k === 'brev' ? readingMail().filter(t => modeCls(t.mode) !== null).length : fackItems(k).length;

function itemRow(t, f) {
  const u = urlOf(t);
  return `<a class="ik2-row" href="#/las/${f.key}/${encodeURIComponent(t.id)}"><span class="ik2-ic">${icon(f.icon, 16)}</span>
    <span class="ik2-main"><span class="ik2-t">${esc(cleanTitle(t.title))}</span><span class="ik2-s">${u ? esc(siteOf(u)) : 'Ingen länk'}${t.updated ? ' · sparad ' + esc(relTime(t.updated)) : ''}</span></span></a>`;
}
function letterRow(t) {
  return `<a class="ik2-row ${t.unread ? 'unread' : ''} ${modeCls(t.mode) || ''}" href="#/las/brev/${encodeURIComponent(t._src)}/${encodeURIComponent(t.id)}"><span class="ik2-ic">${icon('mail', 16)}</span>
    <span class="ik2-main"><span class="ik2-top"><b>${esc(t.from)}</b><span>${esc(relTime(t.date))}</span></span><span class="ik2-t">${esc(t.subject)}</span><span class="ik2-s">${esc(t.snippet)}</span></span></a>`;
}

function listView(el, k) {
  const tiles = `<nav class="ik2-tiles" aria-label="Fack">${TILES.map(x => `<a class="ik2-tile ${x.key === k ? 'on' : ''}" href="#/las/${x.key}" data-k="${x.key}"><span class="ik2-tk">${icon(x.icon, 14)}${x.short || x.label}</span><b class="num">${countOf(x.key)}</b></a>`).join('')}</nav>`;
  let body;
  if (k === 'brev') {
    const ls = readingMail().filter(t => modeCls(t.mode) !== null);
    body = ls.map(letterRow).join('') || `<div class="mp-empty">${icon('mail', 20)}<span>${loading('readingMail') ? 'Hämtar nyhetsbreven …' : readingLabelMissing()
      ? 'Ge ett nyhetsbrev etiketten <b>Läslista</b> i Gmail (eller låt ett filter göra det), så hamnar det här i stället för i mejlen.'
      : 'Inga nyhetsbrev att läsa'}</span></div>`;
  } else {
    const f = fackOf(k);
    body = fackItems(k).map(t => itemRow(t, f)).join('') || `<div class="mp-empty">${icon(f.icon, 20)}<span>Inget i ${esc(f.label.toLowerCase())}. Dela en länk till KC från iPhone och välj ${esc(f.short)}, eller klistra in den i Fånga.</span></div>`;
  }
  const cur = TILES.find(x => x.key === k);
  el.innerHTML = `<div class="os mp bento ik2">${head('Läslistan', 'Det du sparat, och nyhetsbreven som hör hit')}${tiles}
    <div class="ik2-cols one"><section class="bt ik2-sec"><header class="mp-h"><span class="mp-ic">${icon(cur.icon, 15)}</span><h3>${esc(cur.label)}</h3><span class="mp-n">${countOf(k)}</span></header><div class="bt-b">${body}</div></section></div></div>`;
  el.querySelectorAll('[data-k]').forEach(a => a.addEventListener('click', () => store.set('las_k', a.dataset.k)));
}

/** Läsläget: artikeln eller brevet i en ram utan skript, i lugn typografi. */
function frameDoc(html, base) {
  return `<!doctype html><html lang="sv"><head><meta charset="utf-8"><base href="${esc(base || '')}" target="_blank">
<meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'">
<style>
:root{color-scheme:light dark}
body{margin:0;padding:8px 2px 40px;font:400 18px/1.62 Charter,'Iowan Old Style',Georgia,serif;color:#1C1C1A;background:transparent;overflow-wrap:break-word}
@media (prefers-color-scheme:dark){body{color:#E8E6E1}a{color:#9FC1E8}}
h2,h3,h4{font-family:-apple-system,Inter,system-ui,sans-serif;line-height:1.25;letter-spacing:-.01em;margin:1.6em 0 .5em}
h2{font-size:24px}h3{font-size:20px}h4{font-size:17px}
p,li,blockquote,pre{margin:0 0 1em}
blockquote{margin-left:0;padding-left:16px;border-left:3px solid #D8D7D2;color:#55554F}
img{max-width:100%;height:auto;border-radius:10px}
figure{margin:1.4em 0}
a{color:#2F5E9E}
pre{white-space:pre-wrap;font-size:14px}
.mailwrap table{max-width:100%!important}
.mailwrap{font:400 16px/1.5 -apple-system,Inter,system-ui,sans-serif}
</style></head><body>${html}</body></html>`;
}
function fitFrame(fr) {
  const set = () => { try { const d = fr.contentDocument; if (d?.body) fr.style.height = Math.max(400, d.documentElement.scrollHeight + 20) + 'px'; } catch {} };
  fr.addEventListener('load', () => { set(); setTimeout(set, 400); setTimeout(set, 1500); try { fr.contentDocument.querySelectorAll('img').forEach(i => i.addEventListener('load', set)); } catch {} });
}

function readerShell(kicker, title, sub, acts) {
  return `<div class="os mp rd"><a class="rd-back" href="#/las/${esc(store.get('las_k', 'lasa'))}">${icon('left', 16)}Läslistan</a>
    <article class="rd-art"><header class="rd-h"><span class="rd-k">${kicker}</span><h1>${esc(title)}</h1>${sub ? `<div class="rd-sub">${sub}</div>` : ''}<div class="rd-acts">${acts}</div></header>
    <div class="rd-body" id="rdBody"><p class="rd-wait">Hämtar …</p></div></article></div>`;
}

function savedItem(el, k, id) {
  const f = fackOf(k);
  const t = (S.data?.tasks || []).find(x => x.id === id);
  if (!t) { el.innerHTML = readerShell(esc(f.label), 'Finns inte längre', '', ''); el.querySelector('#rdBody').innerHTML = '<p>Den här länken är redan klar eller borttagen.</p>'; return; }
  const u = urlOf(t);
  const note = String(t.notes || '').replace(u, '').trim();
  const acts = `<button class="btn solid" data-rdone>${icon('done', 14)}${k === 'kopa' ? 'Köpt' : k === 'lasa' ? 'Läst' : 'Klar'}</button>${u ? `<a class="btn" href="${esc(u)}" target="_blank" rel="noopener">${icon('out', 13)}Öppna originalet</a>` : ''}<button class="btn" data-rclaude>${icon('spark', 13)}Fråga Claude</button>`;
  el.innerHTML = readerShell(`${icon(f.icon, 13)}${esc(f.label)}${u ? ' · ' + esc(siteOf(u)) : ''}`, cleanTitle(t.title), note ? esc(note) : '', acts);
  const body = el.querySelector('#rdBody');
  el.querySelector('[data-rdone]').onclick = () => { toggleDone(t.id); location.hash = '#/las/' + k; };
  let text = '';
  el.querySelector('[data-rclaude]').onclick = () => import('../claude.js').then(c => { c.open({ label: cleanTitle(t.title), text: `${cleanTitle(t.title)}\n${u}\n\n${text || note}`.slice(0, 20000) }); c.ask('Sammanfatta det här kort på svenska: huvudpoängen, tre saker värda att komma ihåg, och om något är relevant för mina projekt.', 'Sammanfatta'); });
  if (!u) { body.innerHTML = note ? `<p>${esc(note)}</p>` : '<p class="rd-wait">Ingen länk sparad.</p>'; return; }
  if (k !== 'lasa') { body.innerHTML = `<p class="rd-wait">${esc(f.label)}: öppna originalet för att ${k === 'titta' ? 'titta' : k === 'lyssna' ? 'lyssna' : 'köpa'}.</p>`; return; }
  readArticle(u, t._src).then(r => {
    text = String(r.html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    if (!r.html || text.length < 200) { body.innerHTML = `<p class="rd-wait">Sidan gick inte att visa i läsläge. Öppna originalet i stället.</p>`; return; }
    el.querySelector('.rd-sub').innerHTML = `${esc(r.site || siteOf(u))} · ${r.minutes} min läsning`;
    body.innerHTML = `<iframe class="rd-frame" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" title="${esc(r.title)}"></iframe>`;
    const fr = body.querySelector('iframe'); fitFrame(fr); fr.srcdoc = frameDoc(r.html, u);
  }).catch(e => { body.innerHTML = `<p class="rd-wait">${/okänd action/.test(e.message) ? 'Läsläget behöver den nya backend-koden. Öppna originalet så länge.' : 'Kunde inte hämta sidan: ' + esc(e.message)}</p>`; });
}

function letter(el, src, id) {
  const t = readingMail().find(x => x.id === id && x._src === src) || { id, _src: src, subject: 'Nyhetsbrev', from: '' };
  const acts = `<button class="btn solid" data-ldone>${icon('done', 14)}Läst, arkivera</button><a class="btn" href="mailpro://thread/${encodeURIComponent(id)}">${icon('mail', 13)}Öppna i MailPro</a><button class="btn" data-rclaude>${icon('spark', 13)}Fråga Claude</button>`;
  el.innerHTML = readerShell(`${icon('mail', 13)}Nyhetsbrev${t.from ? ' · ' + esc(t.from) : ''}`, t.subject, t.date ? esc(relTime(t.date)) : '', acts);
  const body = el.querySelector('#rdBody');
  let text = '';
  el.querySelector('[data-ldone]').onclick = () => { mailDone(t); location.hash = '#/las/brev'; };
  el.querySelector('[data-rclaude]').onclick = () => import('../claude.js').then(c => { c.open({ label: t.subject, text: `${t.subject} (${t.from})\n\n${text}`.slice(0, 20000) }); c.ask('Sammanfatta nyhetsbrevet kort på svenska: det viktigaste, och om något är relevant för mina projekt.', 'Sammanfatta'); });
  readMail(id, src).then(r => {
    if (r.subject) el.querySelector('.rd-h h1').textContent = r.subject;
    text = String(r.html || '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    body.innerHTML = `<iframe class="rd-frame" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" title="${esc(r.subject || '')}"></iframe>`;
    const fr = body.querySelector('iframe'); fitFrame(fr); fr.srcdoc = frameDoc(`<div class="mailwrap">${r.html}</div>`, '');
  }).catch(e => { body.innerHTML = `<p class="rd-wait">${/okänd action/.test(e.message) ? 'Nyhetsbreven behöver den nya backend-koden.' : 'Kunde inte hämta brevet: ' + esc(e.message)}</p>`; });
}

export function render(el, args = []) {
  if (!S.data) { el.innerHTML = head('Läslistan') + '<p class="empty">Ingen data än.</p>'; return; }
  const [a, b, c] = args;
  if (a === 'brev' && b && c) return letter(el, b, c);
  if (FACK.some(f => f.key === a) && b) return savedItem(el, a, b);
  const k = TILES.some(x => x.key === a) ? a : store.get('las_k', 'lasa');
  return listView(el, k);
}
export function context(args = []) {
  const lines = FACK.map(f => `${f.label}: ${fackItems(f.key).slice(0, 15).map(t => cleanTitle(t.title)).join('; ') || 'inget'}`);
  return `Min läslista. ${lines.join('. ')}. Nyhetsbrev: ${readingMail().slice(0, 10).map(t => t.subject).join('; ')}.`;
}
