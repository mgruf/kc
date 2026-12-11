/* KC – navet: mejlinkorgen, läslistan (artiklar och nyhetsbrev), fack för sparade länkar och aktiekurser.
   Mejl öppnas alltid i MailPro (mailpro://thread/<id>). Svaren sparas i webbläsaren så att allt syns direkt;
   färska hämtas i bakgrunden. Saknar backend ett anrop (gammal version) blir rutan tom med en förklaring. */
import { S, api, sources, store, emit, toast, refresh, tasks, cleanName, modeCls } from './core.js';

export const FACK = [
  { key: 'lasa', label: 'Att läsa', short: 'Läsa', icon: 'book', rx: /^\W*läsa\b/i },
  { key: 'titta', label: 'Att titta', short: 'Titta', icon: 'film', rx: /^\W*titta\b/i },
  { key: 'lyssna', label: 'Att lyssna', short: 'Lyssna', icon: 'headphones', rx: /^\W*lyssna\b/i },
  { key: 'kopa', label: 'Att köpa', short: 'Köpa', icon: 'cart', rx: /^\W*köpa\b/i },
];
export const fackOf = key => FACK.find(f => f.key === key) || FACK[0];
/** Sparade länkar i ett fack (uppgifter i listan Läsa, Titta, Lyssna eller Köpa). */
export const fackItems = key => { const f = fackOf(key); return tasks().filter(t => f.rx.test(cleanName(t.list || '')) && !S.done[t.id]); };
export const urlOf = t => { const m = /\bhttps?:\/\/[^\s<>"]+/i.exec(String(t.notes || '') + ' ' + String(t.title || '')); return m ? m[0].replace(/[).,;]+$/, '') : ''; };
export const siteOf = u => String(u || '').replace(/^https?:\/\/(www\.)?/, '').split('/')[0];

// ---------- cache per anrop och källa ----------
const LS = 'kc_navet';
const C = (() => { try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch { return {}; } })();
const live = {};          // nyckel → { t, loading, error }
let saveT = null;
const persist = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(LS, JSON.stringify(C)); } catch {} }, 400); };
const googleSources = () => sources().filter(s => !s.native && s.url);

/** Hämtar ett anrop från alla Google-källor (jobb och privat). Returnerar cachat svar direkt och ritar om när färskt finns. */
function fromAll(action, params = {}, ttl = 5 * 60e3) {
  const out = [];
  googleSources().forEach(s => {
    const k = action + '|' + s.id;
    const l = live[k] || (live[k] = { t: 0 });
    if (!l.loading && Date.now() - l.t > ttl) {
      l.loading = true;
      api(action, params, false, s.id).then(r => {
        if (r && r.ok === false) throw new Error(r.error || 'fel');
        C[k] = r; l.error = ''; persist();
      }).catch(e => { l.error = String(e.message || e); }).finally(() => { l.loading = false; l.t = Date.now(); emit('render'); });
    }
    if (C[k]) out.push({ src: s.id, data: C[k] });
  });
  return out;
}
export const loading = action => googleSources().some(s => live[action + '|' + s.id]?.loading && !C[action + '|' + s.id]);
export const errorOf = action => googleSources().map(s => live[action + '|' + s.id]?.error).find(Boolean) || '';

/** Mejl i inkorgen från båda kontona, nyast först. */
export function mailInbox() {
  return fromAll('mailInbox', { max: 30 }).flatMap(({ src, data }) => (data.threads || []).map(t => ({ ...t, _src: src, mode: src === 'privat' ? 'privat' : 'jobb' })))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
/** Nyhetsbrev med etiketten Läslista. */
export function readingMail() {
  return fromAll('readingMail', { max: 40 }).flatMap(({ src, data }) => (data.threads || []).map(t => ({ ...t, _src: src, mode: src === 'privat' ? 'privat' : 'jobb' })))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
export const readingLabelMissing = () => { const r = googleSources().map(s => C['readingMail|' + s.id]).filter(Boolean); return r.length > 0 && r.every(x => x.label === false); };

/** Läs en artikel eller ett nyhetsbrev. Sparas i webbläsaren så att det går att läsa igen utan nät. */
const RC = 'kc_read_';
export async function readArticle(url, src) {
  const k = RC + 'u3_' + url;
  try { const c = JSON.parse(localStorage.getItem(k) || 'null'); if (c) return c; } catch {}
  const s = src && googleSources().some(x => x.id === src) ? src : (googleSources()[0]?.id || 'jobb');
  let r = null;
  try { r = await readFull(url, s); } catch (e) { if (!/okänd action/.test(e.message)) console.warn('läsläge', e); }
  if (!r) r = await api('readUrl', { url }, false, s);
  if (!r || r.ok === false) throw new Error(r?.error || 'Kunde inte läsa sidan.');
  try { localStorage.setItem(k, JSON.stringify(r)); } catch { prune(); }
  return r;
}
export async function readMail(id, src) {
  const k = RC + 'm_' + id;
  try { const c = JSON.parse(localStorage.getItem(k) || 'null'); if (c) return c; } catch {}
  const r = await api('readThread', { id }, false, src);
  if (!r || r.ok === false) throw new Error(r?.error || 'Kunde inte hämta mejlet.');
  try { localStorage.setItem(k, JSON.stringify(r)); } catch { prune(); }
  return r;
}
/** Hela artikeln: sidan hämtas av backend och renodlas här med Mozillas Readability (samma motor som Firefox läsläge). */
async function readFull(url, src) {
  const r = await api('fetchHtml', { url }, false, src);
  const { default: Readability } = await import('./vendor/readability.js');
  const doc = new DOMParser().parseFromString(r.html || '', 'text/html');
  const base = doc.createElement('base'); base.href = r.url || url; doc.head.prepend(base);
  const meta = n => doc.querySelector(`meta[property="${n}"], meta[name="${n}"]`)?.getAttribute('content') || '';
  // Bilder som laddas först när man skrollar: ta fram den riktiga adressen.
  doc.querySelectorAll('img').forEach(i => {
    const real = i.getAttribute('data-src') || i.getAttribute('data-lazy-src') || i.getAttribute('data-original') || i.getAttribute('data-srcset')?.split(/\s+/)[0];
    if (real && (!i.getAttribute('src') || /data:image|blank|placeholder|spacer/i.test(i.getAttribute('src')))) i.setAttribute('src', real);
    i.removeAttribute('loading');
  });
  const image = meta('og:image'), description = meta('og:description') || meta('description'), site = meta('og:site_name');
  const a = new Readability(doc, { charThreshold: 400, keepClasses: false }).parse();
  if (!a || !a.content || (a.textContent || '').trim().length < 300) return null;
  const out = new DOMParser().parseFromString(`<div id="x">${a.content}</div>`, 'text/html').getElementById('x');
  out.querySelectorAll('script,style,iframe,form,input,button,object,embed,noscript,svg[width="1"]').forEach(n => n.remove());
  out.querySelectorAll('*').forEach(n => { [...n.attributes].forEach(at => { if (/^on/i.test(at.name) || (/^(href|src)$/i.test(at.name) && /^\s*javascript:/i.test(at.value)) || /^(style|class|id|width|height)$/i.test(at.name) && n.tagName !== 'IMG') n.removeAttribute(at.name); }); if (n.tagName === 'IMG') { n.removeAttribute('style'); n.removeAttribute('width'); n.removeAttribute('height'); } });
  out.querySelectorAll('a[href]').forEach(x => { try { x.href = new URL(x.getAttribute('href'), r.url || url).href; } catch {} });
  out.querySelectorAll('img[src]').forEach(x => { try { x.src = new URL(x.getAttribute('src'), r.url || url).href; } catch {} x.removeAttribute('srcset'); });
  const html = out.innerHTML.replace(/<h1\b/gi, '<h2').replace(/<\/h1>/gi, '</h2>');
  const words = (a.textContent || '').split(/\s+/).filter(Boolean).length;
  return { ok: true, url, title: a.title || meta('og:title'), site: site || a.siteName || siteOf(url), byline: a.byline || '', image, description: description || a.excerpt || '', minutes: Math.max(1, Math.round(words / 220)), html, full: true };
}
function prune() { try { Object.keys(localStorage).filter(k => k.startsWith(RC)).slice(0, 20).forEach(k => localStorage.removeItem(k)); } catch {} }

/** Nyhetsbrevet är läst: tas bort från läslistan och arkiveras i Gmail. */
export async function mailDone(t) {
  const k = 'readingMail|' + t._src;
  if (C[k]) { C[k] = { ...C[k], threads: (C[k].threads || []).filter(x => x.id !== t.id) }; persist(); }
  emit('render');
  try { const r = await api('readDone', { id: t.id }, true, t._src); if (r?.ok === false) throw new Error(r.error); toast('Läst och arkiverat'); }
  catch (e) { toast('Gick inte – ' + e.message); live[k] = { t: 0 }; emit('render'); }
}

/** Spara en länk i ett fack. src: 'jobb' eller 'privat'. */
export async function saveLink(url, fack = 'lasa', src = null, title = '', note = '') {
  const s = src || (S.mode === 'privat' && googleSources().some(x => x.id === 'privat') ? 'privat' : (googleSources()[0]?.id || 'jobb'));
  const r = await api('saveLink', { url, fack, title, note }, true, s);
  if (!r || r.ok === false) {
    // Äldre backend: läs senare finns sedan tidigare.
    if (fack === 'lasa' && /okänd action/.test(r?.error || '')) { const o = await api('readLater', { url, title }, true, s); if (o?.ok) { toast('Sparad i Att läsa'); refresh(); return o; } }
    throw new Error(r?.error || 'Kunde inte spara.');
  }
  toast(`Sparad i ${fackOf(fack).label}`); refresh();
  return r;
}

// ---------- aktiekurser (privat) ----------
// Bevakningslistan är privat: sparas på det privata kontot (_EKONOMI) om det finns, annars bara på enheten.
const hasPriv = () => googleSources().some(s => s.id === 'privat');
export const ekonomi = () => (hasPriv() ? (S.data?.layouts || {})._EKONOMI : null) || store.get('ekonomi', null) || { watch: [] };
export const watchlist = () => ekonomi().watch || [];
export function setWatchlist(l) {
  const d = { ...ekonomi(), watch: l };
  store.set('ekonomi', d);
  if (hasPriv() && S.data) { (S.data.layouts ||= {})._EKONOMI = d; api('setLayout', { tag: '_EKONOMI', layout: d }, true, 'privat').catch(() => toast('Sparades bara på den här enheten')); }
  emit('render');
}
export function quotes() {
  const l = watchlist(), none = { list: [], error: '', loading: false };
  if (!l.length) return none;
  const priv = googleSources().find(s => s.id === 'privat'); if (!priv) return { ...none, error: 'privat' };
  const k = 'quotes|' + priv.id + '|' + l.join(',');
  const lv = live[k] || (live[k] = { t: 0 });
  if (!lv.loading && Date.now() - lv.t > 10 * 60e3) {
    lv.loading = true;
    api('quotes', { symbols: l.join(',') }, false, priv.id).then(r => { if (r?.ok === false) throw new Error(r.error); C[k] = r; lv.error = ''; persist(); })
      .catch(e => { lv.error = String(e.message || e); }).finally(() => { lv.loading = false; lv.t = Date.now(); emit('render'); });
  }
  return { list: C[k]?.quotes || [], error: lv.error, loading: lv.loading && !C[k] };
}

/** Antal i läslistan (att läsa och nyhetsbrev) för menyn. */
export const lasCount = () => fackItems('lasa').length + readingMail().filter(t => modeCls(t.mode) !== null).length;

/** Tolkar Fånga-text som en länk att spara: "titta: https://…", "köp https://…" eller bara en adress (Att läsa). */
export function linkCapture(raw) {
  const m = /^\s*(?:(läs|läsa|titta|se|lyssna|köp|köpa)\b\s*:?\s*)?(https?:\/\/\S+)\s*(.*)$/i.exec(String(raw || ''));
  if (!m) return null;
  const w = (m[1] || '').toLowerCase();
  const url = m[2].replace(/[).,;]+$/, '');
  const fack = /^(titta|se)$/.test(w) ? 'titta' : w === 'lyssna' ? 'lyssna' : /^köp/.test(w) ? 'kopa' : w ? 'lasa' : guessFack(url);
  return { url, fack, title: m[3].trim(), explicit: !!w };
}

/** Gissar fack från adressen: video till Titta, ljud till Lyssna, butiker till Köpa, resten till Läsa. */
export function guessFack(url) {
  const h = siteOf(url).toLowerCase();
  if (/(^|\.)(youtube\.com|youtu\.be|vimeo\.com|netflix\.com|svtplay\.se|tv4play\.se|play\.max\.com|max\.com|disneyplus\.com|primevideo\.com|viaplay\.se|imdb\.com|letterboxd\.com|mubi\.com|twitch\.tv|tiktok\.com|appletv\.apple\.com|tv\.apple\.com)$/.test(h)) return 'titta';
  if (/(^|\.)(spotify\.com|podcasts\.apple\.com|music\.apple\.com|soundcloud\.com|sverigesradio\.se|acast\.com|overcast\.fm|pocketcasts\.com|bandcamp\.com|storytel\.com|bookbeat\.com)$/.test(h)) return 'lyssna';
  if (/(^|\.)(amazon\.[a-z.]+|ikea\.com|blocket\.se|tradera\.com|zalando\.[a-z]+|apple\.com\/shop|clasohlson\.com|elgiganten\.se|webhallen\.com|komplett\.se|prisjakt\.nu|etsy\.com|ebay\.[a-z.]+|biltema\.se|jula\.se|hm\.com|cdon\.se|adlibris\.com|bokus\.com)$/.test(h)) return 'kopa';
  return 'lasa';
}
/** Uppgift i inkorgen som egentligen är en delad länk (titeln är en adress, eller bara en adress och en länkrad). */
export function strayLink(t) {
  const title = String(t.title || '').trim(), notes = String(t.notes || '').replace(/^(Länk|Från|Typ):.*$/gim, '').trim();
  const u = urlOf(t); if (!u) return null;
  const titleIsUrl = /^https?:\/\/\S+$/i.test(title);
  const notesOnlyUrl = !notes || /^https?:\/\/\S+$/i.test(notes);
  if (!titleIsUrl && !(notesOnlyUrl && /^https?:/i.test(String(t.notes || '').replace(/^Länk:\s*/i, '').trim()))) return null;
  return { url: u, fack: guessFack(u), title: titleIsUrl ? '' : title };
}
/** Flyttar en sådan uppgift till rätt fack: sparar länken där och bockar av originalet. */
export async function fileStray(t, fack) {
  const st = strayLink(t); if (!st) return;
  await saveLink(st.url, fack || st.fack, t._src, st.title);
  await api('complete', { listId: t.listId, taskId: t.id, done: true }, true, t._src);
  S.done[t.id] = true; refresh();
}

// ---------- flöden (RSS) och Feedly ----------
// Flödeslistan sparas per konto i layouten _RSS ({ feeds: [{ url, title }] }). Lästa artiklar sparas i webbläsaren.
const srcOf = id => googleSources().find(s => s.id === id);
export const feedSources = () => googleSources().filter(s => modeCls(s.id === 'privat' ? 'privat' : 'jobb') !== null);
export const feedsOf = srcId => ((S.data?.layouts || {})[srcId === 'privat' ? '_RSS_P' : '_RSS'] || store.get('rss_' + srcId, null) || { feeds: [] }).feeds || [];
function setFeeds(srcId, feeds) {
  const tag = srcId === 'privat' ? '_RSS_P' : '_RSS', d = { feeds };
  store.set('rss_' + srcId, d);
  if (S.data) (S.data.layouts ||= {})[tag] = d;
  api('setLayout', { tag, layout: d }, true, srcId).catch(() => toast('Sparades bara på den här enheten'));
  live['rss|' + srcId] = { t: 0 }; emit('render');
}
const homeSrc = () => (S.mode === 'privat' && srcOf('privat')) ? 'privat' : (googleSources().find(s => s.id !== 'privat')?.id || googleSources()[0]?.id || 'jobb');
/** Lägger till ett flöde: hittar flödet på sidan om adressen är en vanlig webbsida. */
export async function addFeed(url, src = homeSrc()) {
  const r = await api('feedFind', { url }, false, src);
  if (!r || r.ok === false) throw new Error(r?.error || 'Hittade inget flöde.');
  const fs = feedsOf(src);
  if (fs.some(f => f.url === r.url)) { toast('Flödet finns redan'); return; }
  setFeeds(src, [...fs, { url: r.url, title: r.title || siteOf(url) }]);
  toast('Lade till ' + (r.title || siteOf(r.url)));
}
export function removeFeed(src, url) { setFeeds(src, feedsOf(src).filter(f => f.url !== url)); }
/** OPML (till exempel exporterat från Feedly): alla flöden läggs till på en gång. */
export function importOpml(text, src = homeSrc()) {
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  const add = [...doc.querySelectorAll('outline[xmlUrl], outline[xmlurl]')].map(o => ({ url: o.getAttribute('xmlUrl') || o.getAttribute('xmlurl'), title: o.getAttribute('title') || o.getAttribute('text') || '' })).filter(f => /^https?:/i.test(f.url));
  const have = new Set(feedsOf(src).map(f => f.url)), fresh = add.filter(f => !have.has(f.url));
  if (fresh.length) setFeeds(src, [...feedsOf(src), ...fresh]);
  return fresh.length;
}
const READ = () => new Set(store.get('rss_read', []));
export const isRead = id => READ().has(id);
export function markRead(ids, read = true) {
  const s = READ(); ids.forEach(i => read ? s.add(i) : s.delete(i));
  store.set('rss_read', [...s].slice(-3000));
  const fl = ids.filter(i => i.startsWith('fl:')).map(i => i.slice(3));
  if (read && fl.length) { const src = googleSources().find(x => C['feedly|' + x.id]?.connected); if (src) api('feedlyRead', { ids: fl.join('\n') }, true, src.id).catch(() => {}); }
  emit('render');
}
/** Alla artiklar från flödena och Feedly, nyast först. */
export function feedItems() {
  const out = [], st = { loading: false, error: '', feedly: null, feeds: 0 };
  feedSources().forEach(s => {
    const fs = feedsOf(s.id); st.feeds += fs.length;
    const k = 'rss|' + s.id, l = live[k] || (live[k] = { t: 0 });
    if (fs.length && !l.loading && Date.now() - l.t > 15 * 60e3) {
      l.loading = true;
      api('feedsFetch', { urls: fs.map(f => f.url).join('\n') }, false, s.id).then(r => { if (r?.ok === false) throw new Error(r.error); C[k] = r; l.error = ''; persist(); })
        .catch(e => { l.error = String(e.message || e); }).finally(() => { l.loading = false; l.t = Date.now(); emit('render'); });
    }
    if (l.loading && !C[k]) st.loading = true;
    if (l.error) st.error = l.error;
    (C[k]?.feeds || []).forEach(f => {
      const name = fs.find(x => x.url === f.url)?.title || f.title;
      (f.items || []).forEach(it => out.push({ ...it, feed: name, feedUrl: f.url, _src: s.id, mode: s.id === 'privat' ? 'privat' : 'jobb' }));
    });
    // Feedly, om nyckeln finns på det här kontot.
    const fk = 'feedly|' + s.id, fl = live[fk] || (live[fk] = { t: 0 });
    if (!fl.loading && Date.now() - fl.t > 15 * 60e3) {
      fl.loading = true;
      api('feedly', { count: 80 }, false, s.id).then(r => { if (r?.ok === false) throw new Error(r.error); C[fk] = r; persist(); })
        .catch(() => {}).finally(() => { fl.loading = false; fl.t = Date.now(); emit('render'); });
    }
    if (C[fk]?.connected) { st.feedly = true; (C[fk].items || []).forEach(it => out.push({ ...it, feedUrl: 'feedly', _src: s.id, mode: s.id === 'privat' ? 'privat' : 'jobb' })); }
    else if (C[fk]?.expired) st.feedly = 'expired';
  });
  const seen = new Set();
  const items = out.filter(x => { const k = x.link || x.id; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return { items, ...st };
}
export const findFeedItem = id => feedItems().items.find(x => x.id === id);
