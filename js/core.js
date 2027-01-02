import { buildPeople, nameKey } from './person.js';
/* KC – kärnan: tillstånd, datakällor, API, hjälpfunktioner, router.
   Repot innehåller bara själva sidan. Allt innehåll kommer från Apps Script-källorna. */

// ---------- lagring (bara den här webbläsaren) ----------
export const store = {
  get(k, d) { try { const v = localStorage.getItem('kc_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('kc_' + k, JSON.stringify(v)); } catch {} },
};

// ---------- källor: jobb och ev. privat (eget konto) ----------
export function sources() {
  let s = store.get('sources', null);
  if (!s) {
    const url = store.get('url', ''), key = store.get('key', '');
    s = url ? [{ id: 'jobb', label: 'Jobb', url, key }] : [];
  }
  // KC-appen på Mac och iPhone: Apples egna kalendrar, påminnelser och kontakter som källan "apple" (privat).
  if (hasApple() && store.get('apple', true) !== false) s = [...s.filter(x => x.id !== 'apple'), { id: 'apple', label: 'Apple', native: true }];
  return s;
}
export function setSources(list) { store.set('sources', list.filter(x => !x.native)); }
export const hasApple = () => { try { return !!window.webkit?.messageHandlers?.kcnative; } catch { return false; } };
export async function native(action, params = {}) {
  const r = await window.webkit.messageHandlers.kcnative.postMessage({ action, params: JSON.parse(JSON.stringify(params)) });
  if (!r || r.ok === false) throw new Error(r?.error || 'fel i appen');
  return r;
}

// ---------- tillstånd ----------
export const S = {
  raw: store.get('raw', {}),        // data per källa
  data: null,                        // sammanslaget
  mode: store.get('mode', 'jobb'),
  other: store.get('other', 'ton'),  // 'ton' = nedtonat, 'dolj' = dolt helt
  closed: store.get('closed', {}),
  done: {},                          // optimistiskt avbockade uppgifter
  extraEvents: [],                   // händelser utanför standardfönstret (kalender/horisont)
  loaded: {},                        // laddade intervall
  contacts: store.get('contacts', null),
  prod: {},                          // produktion per projekttagg
  noteText: {},                      // hela texten per anteckning
  weather: store.get('weather', null),
  route: { view: 'idag', args: [] },
};

// ---------- API ----------
// Skrivningar räknas, så att en hämtning som startade före ändringen aldrig får skriva över den (se refresh).
const READ_POST = new Set(['claude', 'lage', 'driveSearch', 'eventDetail', 'mailFor', 'noteGet', 'pastEvents', 'placeImages', 'templates', 'mailSearch']);
const writes = { n: 0, open: 0, idle: [] };
let lediga = 5; const ko = [];   // högst fem skrivningar i taget: Google säger ifrån om många uppgifter ändras samtidigt
const writesIdle = () => writes.open ? new Promise(r => writes.idle.push(r)) : Promise.resolve();
export async function api(action, params = {}, post = false, src = 'jobb') {
  if (!post || READ_POST.has(action)) return call(action, params, post, src);
  writes.n++; writes.open++;
  try { if (!lediga) await new Promise(r => ko.push(r)); else lediga--; try { return await call(action, params, post, src); } finally { const r = ko.shift(); r ? r() : lediga++; } }
  finally { writes.n++; if (!--writes.open) writes.idle.splice(0).forEach(r => r()); }
}
async function call(action, params, post, src) {
  const s = sources().find(x => x.id === src) || sources()[0];
  if (s?.native) return native(action, params);
  if (!s || !s.url || !s.key) throw new Error('ej kopplad');
  let res;
  if (post) {
    res = await fetch(s.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, key: s.key, ...params }) });
  } else {
    const q = new URLSearchParams({ action, key: s.key, ...params });
    res = await fetch(`${s.url}?${q}`);
  }
  if (!res.ok) throw new Error('servern svarade ' + res.status);
  const txt = await res.text();
  let j; try { j = JSON.parse(txt); } catch { throw new Error(/too many|simultaneous|samtidiga/i.test(txt) ? 'Google är upptaget, försök igen om en stund' : 'oväntat svar från Google'); }
  if (!j.ok) throw new Error(j.error || 'fel');
  return j;
}

/** Bockar av eller återöppnar en uppgift. Försöker igen vid tillfälliga fel (nät, Google upptaget). */
const _compl = new Map();   // ett klick i taget per uppgift, så att bocka av och ångra alltid hamnar i rätt ordning hos Google
export function completeTask(t, done) {
  const p = (_compl.get(t.id) || Promise.resolve()).catch(() => {}).then(() => completeNow(t, done));
  _compl.set(t.id, p);
  p.catch(() => {}).finally(() => { if (_compl.get(t.id) === p) _compl.delete(t.id); });
  return p;
}
async function completeNow(t, done) {
  const call = () => api('complete', { listId: t.listId, taskId: t.id, done }, true, t._src || 'jobb');
  try { const r = await call(); if (r.listId) t.listId = r.listId; return r; }
  catch (e) {
    if (/nyckel|ej kopplad|finns inte/i.test(e.message)) throw e;
    await new Promise(r => setTimeout(r, 1500));
    const r = await call(); if (r.listId) t.listId = r.listId; return r;
  }
}

// Slår ihop källorna. Varje sak får _src så att ändringar går till rätt konto.
export function merge() {
  const list = sources();
  const out = { tasks: [], doneTasks: [], calendars: [], events: [], notes: [], birthdays: [], projects: [], taskLists: [], writableCalendars: [], collections: [], summaries: {}, layouts: {}, links: {}, pins: [], weather: null, generated: null };
  list.forEach((s, i) => {
    const d = S.raw[s.id]; if (!d) return;
    const tag = x => Object.assign(x, { _src: s.id });
    ['tasks', 'doneTasks', 'calendars', 'events', 'notes', 'birthdays', 'projects', 'taskLists', 'writableCalendars'].forEach(k => (d[k] || []).forEach(x => out[k].push(tag(x))));
    (d.collections || []).forEach(c => {
      // Den privata källan har egna, oftast tomma samlingar: tomma hoppas över, samma namn slås ihop.
      if (i > 0 && !(c.rows || []).length) return;
      const same = i > 0 && out.collections.find(x => x.name === c.name);
      if (same) { same.rows = same.rows.concat((c.rows || []).map(tag)); return; }
      out.collections.push({ ...c, _src: s.id, rows: (c.rows || []).map(tag) });
    });
    Object.assign(out.summaries, d.summaries || {}); Object.assign(out.layouts, d.layouts || {}); Object.assign(out.links, d.links || {});
    if (i === 0) { out.pins = d.pins || []; out.weather = d.weather; out.generated = d.generated; out.dbUrl = d.dbUrl; out.claude = !!d.claude; out.lagen = d.lagen || {}; }
  });
  // Apple + Google samtidigt: påminnelselistor som speglar en Google Tasks-lista (samma namn) och
  // iCloud-kalendrar som också importerats till Google visas bara en gång.
  if (S.raw.apple) {
    const nm = x => cleanName(String(x || '')).toLowerCase().replace(/\s*\(icloud\)\s*/g, '').trim();
    const gl = new Set(out.taskLists.filter(l => l._src !== 'apple').map(l => nm(l.title)));
    const dupLists = new Set(out.taskLists.filter(l => l._src === 'apple' && gl.has(nm(l.title))).map(l => l.id));
    out.taskLists = out.taskLists.filter(l => !dupLists.has(l.id));
    out.tasks = out.tasks.filter(t => !dupLists.has(t.listId)); out.doneTasks = out.doneTasks.filter(t => !dupLists.has(t.listId));
    const ac = new Set(out.calendars.filter(c => c._src === 'apple').map(c => nm(c.name)));
    const imp = (id, name) => /import\.calendar\.google\.com/.test(id || '') || /\(icloud\)/i.test(name || '');
    const dupCals = new Set(out.calendars.filter(c => c._src !== 'apple' && imp(c.id, c.name) && ac.has(nm(c.name))).map(c => c.id));
    // Importerade kalendrar som bara syns via sina händelser (inte i kalenderlistan) räknas också.
    out.events.forEach(e => { if (e._src !== 'apple' && e.calId && imp(e.calId, e.cal) && ac.has(nm(e.cal))) dupCals.add(e.calId); });
    out.calendars = out.calendars.filter(c => !dupCals.has(c.id)); out.events = out.events.filter(e => !dupCals.has(e.calId));
  }
  out.events.sort((a, b) => String(a.start).localeCompare(String(b.start)));
  // Listan Svara är sådant Mathias ska svara på, inte något han väntar på (backend räknar den som väntande).
  const isSvara = s => /svara/i.test(s || '') && !/vänta/i.test(s || '');
  out.taskLists.forEach(l => { if (isSvara(l.title)) l.waiting = false; });
  out.tasks.forEach(t => { if (isSvara(t.list)) t.waiting = false; });
  // "#all" i en Gmail-adress är ingen tagg: taggar som bara finns inuti länkar räknas inte.
  [...out.tasks, ...out.events].forEach(x => {
    if (!x.tags?.length) return;
    const txt = [x.title, x.notes, x.description, x.location].filter(Boolean).join('\n'), urls = txt.match(/[a-z][\w+.-]*:\/\/\S+/gi);
    if (!urls || !urls.some(u => u.includes('#'))) return;
    const inUrl = new Set((urls.join(' ').match(TAG_RE) || []).map(g => g.toUpperCase())), own = new Set((txt.replace(/[a-z][\w+.-]*:\/\/\S+/gi, ' ').match(TAG_RE) || []).map(g => g.toUpperCase()));
    x.tags = x.tags.filter(g => !inUrl.has(g.toUpperCase()) || own.has(g.toUpperCase()));
  });
  // Uppgifter som kommer från obesvarade mejl ("Tråd: …") räknas som Väntar på, oavsett lista. Ett mejl man gjort en uppgift av ("Från Erik …") ska man göra själv.
  out.tasks.forEach(t => { if (!t.waiting && /^\s*Tråd:\s/m.test(t.notes || '') && !/^\s*Från\s/m.test(t.notes || '')) t.waiting = true; });
  // Typ i Projektregistret: Produktion, Projekt eller Area (cfg.typ 'område'). Tomt = produktion på jobbet, område privat (de gamla livsområdena).
  const typer = new Map((out.collections.find(c => c.name === 'Projekt')?.rows || []).map(r => [normTagg(r['Tagg']), String(r['Typ'] || '').trim().toLowerCase().replace('area', 'område')]));
  out.projects.forEach(p => { const t = typer.get(p.tag); p.typ = ['produktion', 'projekt', 'område'].includes(t) ? t : p.mode === 'privat' ? 'område' : 'produktion'; });
  S.data = Object.keys(S.raw).length ? out : null;
  kalenderTaggar(out.events);
  return S.data;
}
const normTagg = t => String(t || '').trim().toUpperCase().replace(/^([^#])/, '#$1');
/** Kalendrar man prenumererar på har egna # i beskrivningen (Arsenals matcher: "Join In #ARSBOU"). En sådan tagg räknas
    bara om den redan finns i KC, eller om den står i händelsens titel. tags0 = taggarna som de kom från kalendern. */
function kalenderTaggar(list) {
  if (!S.data) return;
  const kand = new Set([...S.data.projects.map(p => p.tag), ...[...S.data.tasks, ...S.data.notes].flatMap(x => x.tags || [])]);
  list.forEach(e => {
    if (!(e.tags0 || e.tags)?.length) return;
    const iTitel = new Set((String(e.title || '').match(TAG_RE) || []).map(g => g.toUpperCase()));
    e.tags0 ||= e.tags; e.tags = e.tags0.filter(g => isDateTag(g) || g === '#PRIVAT' || kand.has(g) || iTitel.has(g));
  });
}

/** Hämtar tills svaret är nyare än senaste ändringen. Annars kan ett långsamt svar lägga tillbaka det man nyss ändrade. */
async function fresh(get, wait = true) {
  for (let i = 0; ; i++) {
    const n = writes.n, r = await get();
    if (!wait || i >= 3 || (writes.n === n && !writes.open)) return r;
    await writesIdle();
  }
}
const evId = e => e._src + e.id + e.start;
let refreshing = null;
export async function refresh() {
  if (refreshing) return refreshing;
  setSync('…');
  refreshing = (async () => {
    const list = sources();
    if (!list.length) { emit('setup'); setSync(''); return; }
    // Varje källa ritas så fort den svarar – den snabbaste (Apple, sedan privat) väntar inte på den långsammaste.
    let got = 0;
    const results = await Promise.allSettled(list.map(s => { const old = S.raw[s.id], nv = old?.notes && old.notesUpdated ? { nv: old.notesUpdated } : {}; return fresh(() => api('data', { days: 15, ...nv }, false, s.id), !!old).then(d => { if (d.notesSame && old?.notes) d.notes = old.notes; else if (!Array.isArray(d.notes)) d.notes = []; S.raw[s.id] = d; if (++got < list.length && S.data) { merge(); emit('render'); } return d; }); }));
    const failed = results.filter(r => r.status === 'rejected');
    if (failed.length === results.length) {
      const msg = failed[0].reason?.message;
      setSync(msg === 'ej kopplad' ? '' : 'offline');
      if (msg === 'ej kopplad' || msg === 'nyckel') emit('setup', msg);
      return;
    }
    S.done = {}; S.loaded = {};
    store.set('raw', S.raw);
    merge();
    // Händelser utanför grundfönstret ligger kvar tills intervallet hämtats igen, annars blinkar kalendern tom.
    { const a = ymd(addDays(new Date(), -1)), b = ymd(addDays(new Date(), 14)), have = new Set(S.data.events.map(evId));
      S.extraEvents = S.extraEvents.filter(e => { const d = evDay(e); return (d < a || d > b) && !have.has(evId(e)); }); }
    emit('render'); emit('hamtat');
    setSync(hhmm(S.data.generated) + (failed.length ? ' · en källa saknas' : ''));
  })().finally(() => { refreshing = null; });
  return refreshing;
}

// ---------- medan man trycker eller skriver ----------
let down = false, downSafe = 0; const waiting = new Map();
/** Kör fn nu, eller när musen/fingret släppts, så att knappen man trycker på inte byts ut innan klicket hunnit fram. */
export const afterPress = (key, fn) => { if (down) waiting.set(key, fn); else fn(); };
export const pressed = () => down;
export const releasePress = () => { down = false; clearTimeout(downSafe); const w = [...waiting.values()]; waiting.clear(); w.forEach(f => f()); };
if (typeof document !== 'undefined' && document.addEventListener) {
  const press = () => { down = true; clearTimeout(downSafe); downSafe = setTimeout(releasePress, 1500); };
  ['pointerdown', 'mousedown'].forEach(t => document.addEventListener(t, press, true));
  ['pointerup', 'mouseup', 'pointercancel', 'dragstart'].forEach(t => document.addEventListener(t, () => { clearTimeout(downSafe); setTimeout(releasePress, 0); }, true));
  // Datum och tid som skrivs med tangenterna: webbläsaren säger "ändrat" efter varje siffra (år 0002, 0020 …). Vi väntar tills man är klar, annars
  // sparas halva datum och fältet ritas om mitt i. Händelserutan räknar om sig själv löpande och undantas.
  let typed = null, owed = null;
  const isDT = t => t?.matches?.('input[type=date],input[type=time]') && !t.closest('#evDlg');
  const pay = () => { const t = owed; owed = typed = null; if (t?.isConnected) t.dispatchEvent(new Event('change', { bubbles: true })); };
  document.addEventListener('keydown', e => { if (!isDT(e.target)) return; if (e.key === 'Enter') { if (owed) pay(); } else if (e.key !== 'Tab') typed = e.target; }, true);
  document.addEventListener('change', e => { if (isDT(e.target) && typed === e.target && e.isTrusted) { owed = e.target; e.stopImmediatePropagation(); } }, true);
  document.addEventListener('blur', e => { if (owed && e.target === owed) pay(); else if (e.target === typed) typed = null; }, true);
  document.addEventListener('pointerdown', e => { if (e.target === typed) typed = null; }, true);
}

/** Händelser i ett intervall (för kalender och horisont). Hämtas en gång per intervall. */
export async function ensureRange(from, to) {
  // Hämtar bara det som inte redan finns (grunddatan täcker igår + ~2 veckor). Hämtar med marginal så att nästa bläddring är gratis,
  // och ritar bara om när något nytt faktiskt kom. Förut: ny hämtning + extra omritning vid varje bläddring – segt på iPhone.
  const baseFrom = ymd(addDays(new Date(), -1)), baseTo = ymd(addDays(new Date(), 14));
  const R = (S.loaded._r ||= []);
  const covered = (a, b) => (a >= baseFrom && b <= baseTo) || R.some(([x, y]) => a >= x && b <= y);
  if (!S.data || covered(from, to)) return;
  const a = ymd(addDays(parseYmd(from), -14)), b = ymd(addDays(parseYmd(to), 35));
  const iv = [a, b]; R.push(iv);
  let added = 0;
  await Promise.all(sources().map(async s => {
    try {
      const r = await fresh(() => api('range', { from: a, to: b }, false, s.id));
      // Svaret ersätter det som fanns för källan i intervallet, så att flyttat och borttaget försvinner.
      const sig = l => l.map(e => JSON.stringify(e)).sort().join();
      const inIv = e => e._src === s.id && evDay(e) >= a && evDay(e) <= b, base = new Set((S.data?.events || []).map(evId));
      const nya = (r.events || []).map(e => Object.assign(e, { _src: s.id })).filter(e => !base.has(evId(e))), ids = new Set(nya.map(evId)); kalenderTaggar(nya);
      const gamla = S.extraEvents.filter(e => inIv(e) || ids.has(evId(e)));
      if (sig(gamla) !== sig(nya)) { S.extraEvents = [...S.extraEvents.filter(e => !gamla.includes(e)), ...nya]; added++; }
      (r.birthdays || []).forEach(x => { if (!S.data.birthdays.some(y => y.date === x.date && y.title === x.title)) { S.data.birthdays.push(x); added++; } });
    } catch { const k = R.indexOf(iv); if (k >= 0) R.splice(k, 1); }
  }));
  if (added) emit('render');
}

export async function loadContacts(force) {
  if (S.contacts?.v === 2 && !force && Date.now() - (S.contacts.t || 0) < 12 * 3600e3) return S.contacts;   // hämtningen tar ~20 s – en gång per halvdygn räcker, ändringar i KC hämtar om direkt
  try {
    const [r, a] = await Promise.all([api('contacts'), sources().some(x => x.id === 'apple') ? native('contacts').catch(() => ({ contacts: [] })) : { contacts: [] }]);
    // Alla kort sparas, Google först. people() slår ihop dem till personer.
    S.contacts = { v: 2, t: Date.now(), list: [...(r.contacts || []), ...(a.contacts || [])], labels: r.labels };
    store.set('contacts', S.contacts);
    emit('render');
  } catch (e) { if (!S.contacts) S.contacts = { t: 0, list: [], labels: [], error: e.message }; }
  return S.contacts;
}

// Produktionen (scenarket + mappar) tar tid att läsa – senaste svaret sparas i webbläsaren och visas direkt.
const prodLoading = {};
export async function loadProduction(tag, force) {
  if (S.prod[tag] && !S.prod[tag]._stale && !force) return S.prod[tag];
  if (prodLoading[tag]) return prodLoading[tag];
  if (!S.prod[tag]) { const c = store.get('prod_' + tag, null); if (c) { S.prod[tag] = { ...c, _stale: true }; emit('render'); } }
  const p = (S.data?.projects || []).find(x => x.tag === tag);
  return prodLoading[tag] = (async () => {
  try {
    const r = await api('production', { tag }, false, p?._src || 'jobb');
    S.prod[tag] = r.production;
    store.set('prod_' + tag, r.production);
  } catch (e) { if (!S.prod[tag] || !S.prod[tag]._stale) S.prod[tag] = { error: e.message }; }
  finally { delete prodLoading[tag]; }
  emit('render');
  return S.prod[tag];
  })();
}

export async function loadNoteText(n) {
  if (S.noteText[n.id]) return S.noteText[n.id];
  try {
    const r = await api('note', { id: n.id }, false, n._src || 'jobb');
    S.noteText[n.id] = r.note.excerpt || '';
  } catch (e) { S.noteText[n.id] = null; }
  emit('render');
  return S.noteText[n.id];
}

// ---------- händelser mellan moduler ----------
const bus = {};
export const on = (ev, fn) => (bus[ev] ||= []).push(fn);
let tyst = 0, ritaSen = false;
export const emit = (ev, ...a) => { if (tyst && ev === 'render') { ritaSen = true; return; } (bus[ev] || []).forEach(fn => fn(...a)); };
/** Gör flera ändringar och ritar om en gång i stället för en gång per ändring. */
export function samla(fn) { tyst++; try { return fn(); } finally { if (!--tyst && ritaSen) { ritaSen = false; emit('render'); } } }

// ---------- router (#/vy/arg/arg) ----------
export function go(path) { if (location.hash !== '#/' + path) location.hash = '#/' + path; else emit('route'); }
export function parseRoute() {
  // Dela först, avkoda sen: id:n kan själva innehålla snedstreck (Notes-id:n är x-coredata://…/ICNote/p123).
  const dec = x => { try { return decodeURIComponent(x); } catch { return x; } };
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(dec);
  S.route = { view: parts[0] || 'idag', args: parts.slice(1) };
  return S.route;
}

// ---------- DOM ----------
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2200); }
export function setSync(s) { ['#sync', '#sync2'].forEach(q => { const el = $(q); if (el) el.textContent = s; }); }

// ---------- datum ----------
export const DAYS = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag'];
export const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
export const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseYmd = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const todayStr = () => ymd(new Date());
export const week = d => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n); const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y) / 864e5 + 1) / 7); };
export const monday = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
export const hhmm = iso => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export const evDay = e => e.allDay ? e.start : ymd(new Date(e.start));
/** Händelser grupperade per dag (samma regel som evOnDay) – för vyer som annars filtrerar alla händelser för varje dag. */
export function eventsByDay(list) {
  const m = new Map(), add = (k, e) => { const l = m.get(k); l ? l.push(e) : m.set(k, [e]); };
  for (const e of list) {
    if (!e.allDay) { add(ymd(new Date(e.start)), e); continue; }
    let d = parseYmd(e.start); const end = String(e.end || e.start); let n = 0;
    while (ymd(d) < end && n++ < 400) { add(ymd(d), e); d = addDays(d, 1); }
    if (n === 0) add(e.start, e);
  }
  return m;
}
export const evOnDay = (e, s) => e.allDay ? (e.start <= s && e.end > s) : ymd(new Date(e.start)) === s;
export const tagDate = t => { const m = /^#(\d{2})(\d{2})(\d{2})$/.exec(t); return m ? `20${m[1]}-${m[2]}-${m[3]}` : null; };
export const isDateTag = t => !!tagDate(t);
export const shortDate = s => { if (!s) return ''; const d = parseYmd(s); return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`; };
export const dayLabel = s => { const t = todayStr(); if (s === t) return 'idag'; if (s === ymd(addDays(new Date(), 1))) return 'imorgon'; if (s === ymd(addDays(new Date(), -1))) return 'igår'; const d = parseYmd(s); const diff = (d - parseYmd(t)) / 864e5; return diff > 0 && diff < 7 ? DAYS[d.getDay()] : shortDate(s); };
export const relTime = iso => { const m = Math.round((Date.now() - new Date(iso)) / 60e3); if (m < 60) return m + ' min sedan'; const h = Math.round(m / 60); if (h < 24) return h + ' tim sedan'; const d = Math.round(h / 24); return d < 30 ? d + ' d sedan' : shortDate(ymd(new Date(iso))); };

// ---------- taggar (enda färgen utöver rött) ----------
export const TAG_RE = /#[0-9A-Za-zÅÄÖåäö_-]+/g;
const TAG_COLORS = ['#2F6BFF', '#B14BF4', '#00B386', '#FF9F0A', '#FF2D78', '#00A3C4', '#5DB300', '#5856D6'];
/** Egen projektfärg (layout _PCOL, väljs på projektsidan) går före den automatiska. */
export const setTagColor = async (tag, col) => { const l = { ...((S.data?.layouts || {})._PCOL || {}) }; if (col) l[tag] = col; else delete l[tag]; (S.data.layouts ||= {})._PCOL = l; emit('render'); try { await api('setLayout', { tag: '_PCOL', layout: l }, true); } catch { toast('Kunde inte spara färgen'); } };
export const PICK_COLORS = ['#2F6BFF', '#5856D6', '#B14BF4', '#FF2D78', '#FF5B45', '#FF9F0A', '#E5B800', '#5DB300', '#00B386', '#00A3C4', '#8E6A4F', '#6E6E76'];
/* Automatisk färg ur namnet. Krockar två projekt får det senare i registret nästa lediga, så att två projekt inte ser likadana ut. */
const hashCol = t => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return TAG_COLORS[h % TAG_COLORS.length]; };
let PF = { p: null, o: null, m: {} };
function projFarg(t) {
  const p = S.data?.projects, o = S.data?.layouts?._PCOL;
  if (PF.p !== p || PF.o !== o) {
    const m = {}, upp = new Set(Object.values(o || {}).map(c => String(c).toUpperCase())), sen = [];
    (p || []).forEach(x => { const k = String(x.tag || '').toUpperCase(); if (!k || o?.[k] || m[k]) return; const c = hashCol(x.tag); if (upp.has(c)) sen.push([k, c]); else { upp.add(c); m[k] = c; } });
    sen.forEach(([k, c]) => { const ny = [...TAG_COLORS, '#FF5B45', '#8E6A4F', '#E5B800'].find(x => !upp.has(x)) || c; upp.add(ny); m[k] = ny; });
    PF = { p, o, m };
  }
  return PF.m[t];
}
export const tagColor = t => { const k = String(t).toUpperCase(); return S.data?.layouts?._PCOL?.[k] || projFarg(k) || hashCol(t); };
// ---------- kalendrarnas färg och ordning (egna val i KC – Google och Apple ändras inte) ----------
// Jobbkalendrar sparas på jobbkontot (_KCAL), privata på det privata kontot (_KCALP) och annars bara på enheten.
// Apple-kalendrar känns igen på namn (deras id skiljer sig mellan Mac och iPhone).
export const calPrefKey = c => c?._src === 'apple' ? 'apple:' + c.name : (c?.id || '');
const KLOC = () => store.get('pref_kcal_local', {});
export function calPrefs() {
  const L = S.data?.layouts || {}, a = L._KCAL || {}, b = L._KCALP || {}, l = KLOC();
  const order = (l.order && l.order.length) ? l.order : [...(a.order || []), ...(b.order || [])];
  return { colors: { ...(a.egna || {}), ...(b.egna || {}), ...(l.egna || {}) }, order };
}
const calTarget = c => c?._src === 'jobb' || (!c?._src && c?.mode !== 'privat') ? 'jobb' : sources().some(s => s.id === 'privat') ? 'privat' : 'local';
async function writeCal(target, fn) {
  const tag = target === 'jobb' ? '_KCAL' : '_KCALP';
  if (target !== 'local') { const cur = { colors: {}, order: [], ...((S.data.layouts ||= {})[tag] || {}) }; fn(cur); S.data.layouts[tag] = cur; api('setLayout', { tag, layout: cur }, true, target).catch(() => toast('Kunde inte spara kalenderinställningen')); }
  if (target !== 'jobb') { const l = { colors: {}, order: [], ...KLOC() }; fn(l, true); store.set('pref_kcal_local', l); }
}
export function setCalColor(c, color) {
  const k = calPrefKey(c);
  writeCal(calTarget(c), p => { p.egna = { ...(p.egna || {}) }; if (color) p.egna[k] = color; else delete p.egna[k]; });
  if (!color) { const l = KLOC(); if (l.egna) { delete l.egna[k]; store.set('pref_kcal_local', l); } }
  emit('render');
}
export function setCalOrder(cals) {
  const keys = cals.map(calPrefKey);
  const l = { colors: {}, ...KLOC(), order: keys }; store.set('pref_kcal_local', l);
  ['jobb', 'privat'].forEach(t => { const ks = cals.filter(c => calTarget(c) === t).map(calPrefKey); if (ks.length && sources().some(s => s.id === t)) { const tag = t === 'jobb' ? '_KCAL' : '_KCALP'; const cur = { colors: {}, ...((S.data.layouts ||= {})[tag] || {}), order: ks }; S.data.layouts[tag] = cur; api('setLayout', { tag, layout: cur }, true, t).catch(() => {}); } });
  emit('render');
}
/* Googles API svarar alltid med de gamla färgerna (Classic), men Google Kalender visar de nya (Modern). Samma 24 färger, i par. */
const GOOGLE_NY = Object.fromEntries(('ac725e795548 d06b64e67c73 f83a22d50000 fa573cf4511e ff7537ef6c00 ffad46f09300 42d692009688 16a7650b8043 7bd1487cb342 b3dc6cc0ca33 fbe983e4c441 fad165f6bf26 92e1c033b679 9fe1e7039be5 '
  + '9fc6e74285f4 4986e73f51b5 9a9cff7986cb b99affb39ddb c2c2c2616161 cabdbfa79b8e cca6acad1457 f691b2d81b60 cd74e68e24aa a47ae29e69af').split(' ').map(x => ['#' + x.slice(0, 6), '#' + x.slice(6).toUpperCase()]));
/** Kalenderns färg (Mathias 2027-01-02): samma som i Google för Googles kalendrar och samma som i Apple för iCloud.
    En färg som valts i KC (egna) går före; valen från 2026 (colors) används inte längre. */
export const calColorOf = c => {
  if (!c) return tagColor('kal:');
  const alla = S.data?.calendars || [], id = typeof c === 'object' ? c.id : c;
  const o = alla.find(x => x.id === id) || alla.find(x => x.name === (c.name || id)) || (typeof c === 'object' ? c : { id: c, name: c });
  const kalla = o.color || c.color || '';
  return calPrefs().colors[calPrefKey(o)] || (o._src === 'apple' ? kalla : GOOGLE_NY[kalla.toLowerCase()] || kalla) || tagColor('kal:' + (o.name || o.id || ''));
};
/** Händelsens färg är kalenderns, samma överallt i KC. Har händelsen fått en egen färg i Google gäller den (EGEN_FARG fylls av js/kaltid.js).
    Projektet syns som bricka, inte som färg på händelsen. */
export const EGEN_FARG = new Map();
export const evNyckel = e => `${e.calId}|${e.id}|${e.start}`;
export const evColor = e => EGEN_FARG.get(evNyckel(e)) || calColorOf({ id: e.calId || '', name: e.cal || '', color: e.color || '', _src: e._src });
/** Vit eller mörk text, det som går att läsa på färgen. */
export const inkOn = c => { const m = /^#([0-9a-f]{6})$/i.exec(c || ''); if (!m) return '#FFFFFF'; const l = [0, 2, 4].reduce((a, i, k) => { let v = parseInt(m[1].slice(i, i + 2), 16) / 255; v = v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; return a + v * [.2126, .7152, .0722][k]; }, 0); return l > .32 ? '#1C1C20' : '#FFFFFF'; };
export const ctx = { hideTag: null };   // projektets egen tagg visas inte inne i projektet
// Taggar är spans (inte länkar) så att de kan ligga inuti klickbara rader; main.js navigerar vid klick.
export const tagHtml = tags => (tags || []).filter(t => !isDateTag(t) && t !== '#PRIVAT' && t !== ctx.hideTag).map(t => `<span class="tag" data-tag="${esc(t)}" style="--tc:${tagColor(t)}">${esc(t.slice(1))}</span>`).join('');
/** Visningsnamn för listor och mappar: utan emoji och numrering, och inte i VERSALER. */
export const cleanName = s => {
  let x = String(s || '').replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{2714}\u{2716}\u{23F3}]/gu, '').replace(/^\s*\d+\.\s*/, '').replace(/^[\s*·\-–]+/, '').trim();
  if (x && x === x.toUpperCase() && /[A-ZÅÄÖ]{3}/.test(x)) x = x[0] + x.slice(1).toLowerCase();
  return x || String(s || '');
};
export const cleanTitle = s => String(s || '').replace(/\s*#[0-9A-Za-zÅÄÖåäö_-]+/g, '').trim() || s;

// ---------- läge jobb/privat ----------
export const modeCls = m => (m && m !== S.mode) ? (S.other === 'dolj' ? null : 'dim') : '';
export const visible = x => modeCls(x.mode) !== null;

// ---------- urval ----------
/** Visa från (som OmniFocus defer): uppgiften göms i Idag och listorna tills den dagen. Raden "Visa från: ÅÅÅÅ-MM-DD" i anteckningen. */
export const deferOf = t => { const m = /^\s*Visa från:\s*(\d{4}-\d{2}-\d{2})/mi.exec(t?.notes || ''); return m ? m[1] : null; };
export const isDeferred = t => { const d = deferOf(t); return !!d && d > todayStr(); };
/** Nästa steg (som OmniFocus sekventiella projekt): i ett projekt "i ordning" syns bara första öppna uppgiften. */
let _seqKey = null, _seqHide = new Set();
export function seqHidden() {
  const seq = S.data?.layouts?._TASKS?.seq || [];
  const key = JSON.stringify(seq) + '|' + (S.data?.tasks || []).length + '|' + Object.keys(S.done || {}).length + '|' + S.data?.generated;
  if (key === _seqKey) return _seqHide;
  _seqKey = key; _seqHide = new Set();
  seq.forEach(g => (S.data?.tasks || []).filter(t => !S.done[t.id] && (t.tags || []).includes(g))
    .sort((a, b) => String(a.position || '').localeCompare(String(b.position || '')) || (a.due || '9').localeCompare(b.due || '9'))
    .slice(1).forEach(t => _seqHide.add(t.id)));
  return _seqHide;
}
export const tasks = () => { const h = seqHidden(); return (S.data?.tasks || []).filter(visible).filter(t => !isDeferred(t) && !h.has(t.id)); };
// Dolda kalendrar gäller överallt (väljs under Kalendrar i kalendervyn). Utan eget val döljs andras kalendrar
// (kollegor, delade) som kommit med från kontot – de syns bara när Mathias slår på dem.
export function hiddenCals() {
  const own = store.get('pref_k_hidden', null);
  if (Array.isArray(own)) return new Set(own);
  return new Set((S.data?.calendars || []).filter(c => c.extra && !c.own).map(c => c.id));
}
/* Kalender-set (dec 2026): namngivna urval av kalendrar. Kalendervyn väljer set själv; resten av KC (Idag, Veckan …)
   följer setet som valts för Idag (pref k_set_idag). Alla = alla utom dolda; Jobb/Privat = läget, utom dolda; egna set = exakt de kalendrarna. */
export const calSets = () => { pullSets(); return store.get('pref_k_sets', []); };
/* Kalender-set synkas mellan Mac och iPhone via jobbkontot (layout _KSETS). Senast ändrade vinner (t).
   Apple-kalendrar sparas med namn, eftersom deras id skiljer sig mellan enheterna. */
export const SET_SYNC_KEYS = ['k_sets', 'k_setorder', 'k_sethide', 'k_set_idag', 'k_auto'];
let _ksSeen = null, _ksTimer = null;
export function pullSets() {
  const L = S.data?.layouts?._KSETS;
  if (!L) { if (S.data?.generated && !_ksSeen && store.get('pref_k_sets', []).length) { _ksSeen = true; pushSets(); } return; }   // första gången: lägg upp det som finns på den här enheten
  if (L === _ksSeen) return; _ksSeen = L;
  if ((L.t || 0) <= store.get('pref_ksets_t', 0)) return;
  const cals = S.data?.calendars || [];
  const fromKey = k => String(k).startsWith('apple:') ? (cals.find(c => c._src === 'apple' && 'apple:' + c.name === k)?.id || k) : k;
  if (Array.isArray(L.sets)) store.set('pref_k_sets', L.sets.map(s => ({ ...s, cals: Array.isArray(s.cals) ? s.cals.map(fromKey) : s.cals })));
  [['k_setorder', 'order'], ['k_sethide', 'hide'], ['k_set_idag', 'idag'], ['k_auto', 'auto']].forEach(([k, f]) => { if (L[f] !== undefined) store.set('pref_' + k, L[f]); });
  store.set('pref_ksets_t', L.t);
}
export function pushSets() {
  clearTimeout(_ksTimer);
  _ksTimer = setTimeout(() => {
    const cals = S.data?.calendars || [];
    const toKey = id => { const c = cals.find(x => x.id === id); return c ? calPrefKey(c) : id; };
    const t = Date.now();
    const layout = { t, sets: store.get('pref_k_sets', []).map(s => ({ ...s, cals: Array.isArray(s.cals) ? s.cals.map(toKey) : s.cals })),
      order: store.get('pref_k_setorder', []), hide: store.get('pref_k_sethide', []), idag: store.get('pref_k_set_idag', 'alla'), auto: store.get('pref_k_auto', true) };
    store.set('pref_ksets_t', t);
    if (S.data) { (S.data.layouts ||= {})._KSETS = layout; _ksSeen = layout; }
    if (sources().some(s => s.id === 'jobb')) api('setLayout', { tag: '_KSETS', layout }, true, 'jobb').catch(() => toast('Kunde inte synka kalender-seten'));
  }, 800);
}
/* Personer: fästa personer och gruppernas ordning följer med mellan Mac och iPhone (sparas som layout _PEOPLE i jobbskriptet). */
export const PEOPLE_SYNC_KEYS = ['p_pins', 'p_gsort', 'p_gorder'];
let _ppSeen = null, _ppTimer = null;
export function pullPeople() {
  const L = S.data?.layouts?._PEOPLE;
  if (!L) { if (S.data?.generated && !_ppSeen && store.get('pref_p_pins', []).length) { _ppSeen = true; pushPeople(); } return; }
  if (L === _ppSeen) return; _ppSeen = L;
  if ((L.t || 0) <= store.get('pref_ppl_t', 0)) return;
  PEOPLE_SYNC_KEYS.forEach(k => { if (L[k] !== undefined) store.set('pref_' + k, L[k]); });
  store.set('pref_ppl_t', L.t);
}
export function pushPeople() {
  clearTimeout(_ppTimer);
  _ppTimer = setTimeout(() => {
    const t = Date.now(), layout = { t };
    PEOPLE_SYNC_KEYS.forEach(k => { const v = store.get('pref_' + k, undefined); if (v !== undefined) layout[k] = v; });
    store.set('pref_ppl_t', t);
    if (S.data) { (S.data.layouts ||= {})._PEOPLE = layout; _ppSeen = layout; }
    if (sources().some(s => s.id === 'jobb')) api('setLayout', { tag: '_PEOPLE', layout }, true, 'jobb').catch(() => toast('Kunde inte synka fästa personer'));
  }, 800);
}
export function setFilter(id) {
  const h = hiddenCals();
  if (id === 'jobb' || id === 'privat') return e => e.mode === id && !h.has(e.calId);
  const s = calSets().find(x => x.id === id);
  if (s && Array.isArray(s.cals)) { const c = new Set(s.cals); return e => c.has(e.calId || e.cal); }
  return e => !h.has(e.calId);
}
/* Automatiskt set (som Fantastical): vardagar 8–18 = Jobb, annars Privat. Ett manuellt val gäller tills perioden byts. */
export const autoSet = () => { const d = new Date(), w = d.getDay(), h = d.getHours(); return w >= 1 && w <= 5 && h >= 8 && h < 18 ? 'jobb' : 'privat'; };
const autoPeriod = () => todayStr() + autoSet();
export const autoOn = () => store.get('pref_k_auto', true) !== false;
export function effSet(key) { pullSets(); const man = store.get('pref_' + key, 'alla'); if (!autoOn()) return man; return store.get('pref_' + key + '_man', '') === autoPeriod() ? man : autoSet(); }
export function pickSet(key, id) { store.set('pref_' + key, id); store.set('pref_' + key + '_man', autoPeriod()); if (key === 'k_set_idag') pushSets(); }
/* Videolänk i en händelse: Meet-länk från backend, annars första Meet/Zoom/Teams/FaceTime-länk i plats eller beskrivning. */
const VID_RE = /https?:\/\/(?:[\w-]+\.)*(?:meet\.google\.com|zoom\.us|teams\.microsoft\.com|teams\.live\.com|facetime\.apple\.com|whereby\.com)\/[^\s<>"')]*/i;
export function videoOf(e) {
  const url = e?.meet || (VID_RE.exec(`${e?.location || ''} ${e?.description || ''}`) || [])[0];
  if (!url) return null;
  const kind = /meet\.google/i.test(url) ? 'Meet' : /zoom/i.test(url) ? 'Zoom' : /teams/i.test(url) ? 'Teams' : /facetime/i.test(url) ? 'FaceTime' : 'Video';
  return { url, kind };
}
/** Anslut-knapp: från 5 min före start tills mötet slutar. */
export function joinNow(e, now = Date.now()) {
  if (!e || e.allDay) return null; const v = videoOf(e); if (!v) return null;
  return now >= new Date(e.start).getTime() - 5 * 60e3 && now < new Date(e.end).getTime() ? v : null;
}
export const joinChip = (e, big = false) => { const v = joinNow(e); return v ? `<span class="kjoin ${big ? 'big' : ''}" role="link" tabindex="0" data-join="${esc(v.url)}" title="Anslut till ${v.kind}">Anslut${big ? ' till ' + v.kind : ''}</span>` : ''; };
export const allEventsRaw = () => [...(S.data?.events || []), ...S.extraEvents].filter(visible);
export const events = () => allEventsRaw().filter(setFilter(effSet('k_set_idag')));
/** Samma händelse i flera kalendrar (egen, kollegans, projektets) räknas en gång – den skrivbara/rikaste kopian vinner. Kalendervyn slår ihop själv. */
let _eoKey = null, _eo = [], _eoSrc = null, _eoX = null;
export function eventsOnce() {
  const key = [S.data?.generated, (S.data?.events || []).length, S.extraEvents.length, S.mode, store.get('pref_k_hidden', ''), effSet('k_set_idag'), JSON.stringify(calSets())].join('|');
  if (key === _eoKey && S.data?.events === _eoSrc && S.extraEvents === _eoX) return _eo;
  _eoSrc = S.data?.events; _eoX = S.extraEvents; _eoKey = key;
  const b = new Map(), rich = e => (e.mode === S.mode ? 4 : 0) + (e.writable && !e.recurring ? 3 : 0) + (e.location ? 1 : 0) + ((e.tags || []).length ? 2 : 0);
  events().forEach(e => { const k = `${cleanTitle(e.title).trim().toLowerCase().replace(/\s+/g, ' ')}|${e.allDay ? e.start : new Date(e.start).getTime()}|${e.allDay ? 1 : 0}`; const p = b.get(k); if (!p || rich(e) > rich(p)) b.set(k, e); });
  return (_eo = [...b.values()]);
}
export const notes = () => (S.data?.notes || []).filter(visible);
/** Startdag och deadline (som TaskPocket): Google Tasks-datumet är startdagen – när du tänkt göra det.
    Raden "Deadline: ÅÅÅÅ-MM-DD" i anteckningen är när det måste vara klart. Brinner gör det först vid deadline.
    Uppgifter utan deadline vars startdag passerat räknas som försenade (isLate), inte som bränder. */
// ---------- kontexter: raden "Kontext: Telefon, Dator" i uppgiftens anteckning ----------
const LIST_CTX = [[/^svara$/i, 'Svara'], [/^kontakta$/i, 'Ringa']];
/** Kontexterna på uppgiften. Den gamla statusen Svara och listorna SVARA och KONTAKTA räknas som kontext (jan 2027). */
export const ctxOf = t => {
  const m = /^\s*Kontext:\s*(.+)$/mi.exec(t?.notes || ''), a = m ? m[1].split(',').map(x => x.trim()).filter(Boolean) : [];
  const add = c => { if (!a.some(x => x.toLowerCase() === c.toLowerCase())) a.push(c); };
  if (/^\s*Status:\s*Svara\s*$/mi.test(t?.notes || '')) add('Svara');
  if (!m) { const n = cleanName(t?.list || '').trim(), l = LIST_CTX.find(x => x[0].test(n)); if (l) add(l[1]); }
  return a;
};
export const setCtxLine = (notes, arr) => { const rest = String(notes || '').split('\n').filter(l => !/^\s*Kontext:/i.test(l)).join('\n').trim(); return arr.length ? (rest ? rest + '\n' : '') + 'Kontext: ' + arr.join(', ') : rest; };
/* Listan över kontexter ligger i layouten _CTX: { v: 2, list, ic: { namn: ikon }, col: { namn: färg } }. De åtta första är en början,
   Mathias lägger till, tar bort och döper om i Uppgifter → Listor → Kontext → Ändra. Äldre sparade listor (utan v) fylls på med de åtta. */
export const CTX_DEF = ['Beslut', 'Svara', 'Ringa', 'Läsa', 'Tänka', 'Admin', 'Hemma', 'Ärenden'];
const CTX_COL = { beslut: '#B8357A', svara: '#2457D6', ringa: '#0B8457', 'läsa': '#8A2FC4', hemma: '#7A5230' };
const CTX_ICON = { beslut: 'vag', svara: 'svar', ringa: 'lur', 'läsa': 'bok', 'tänka': 'lampa', admin: 'kvitto', hemma: 'hus', 'ärenden': 'pase', telefon: 'lur', dator: 'skarm', mejl: 'kuvert' };
const ctxLay = () => (S.data?.layouts || {})._CTX || {};
export const ctxCfg = () => { const c = ctxLay(), l = c.list || []; if (c.v) return l; const have = new Set(l.map(x => x.toLowerCase())); return [...CTX_DEF.filter(x => !have.has(x.toLowerCase())), ...l]; };
export const ctxColor = c => { const k = String(c).toLowerCase(), o = ctxLay().col || {}; return k in o ? o[k] : CTX_COL[k] || ''; };   // '' = svart, utan färg
export const ctxIcon = c => { const k = String(c).toLowerCase(); return (ctxLay().ic || {})[k] || CTX_ICON[k] || 'etikett'; };
export function allContexts() {
  const own = ctxCfg(), seen = new Set(own.map(x => x.toLowerCase()));
  const used = []; (S.data?.tasks || []).forEach(t => ctxOf(t).forEach(c => { if (!seen.has(c.toLowerCase())) { seen.add(c.toLowerCase()); used.push(c); } }));
  return [...own, ...used.sort((a, b) => a.localeCompare(b, 'sv'))];
}
export async function saveCtxCfg(list, extra = {}) {
  const old = ctxLay(), lay = { v: 2, ic: old.ic || {}, col: old.col || {}, ...extra, list };
  (S.data.layouts ||= {})._CTX = lay; emit('render');
  try { await api('setLayout', { tag: '_CTX', layout: lay }, true); } catch { toast('Kunde inte spara kontexterna'); }
}
// ---------- uppgiftens egenskaper som rader i anteckningen (Google Tasks har inga egna fält för dem) ----------
export const META_KEYS = ['Status', 'Kontakt', 'Kontext', 'Deadline', 'Deadlinetid', 'Påminn', 'Visa från', 'Från', 'Upprepa', 'Öppna mailet', 'Öppna i MailPro', 'Tråd', 'Delegerad', 'Avstämning', 'Tid', 'Flagga', 'Prioritet', 'Klockan', 'Länk', 'Person', 'Fokus', 'Viktig', 'Brådskande', 'Blockerar'];
const META_RE = new RegExp('^\\s*(' + META_KEYS.join('|') + ')\\s*:', 'i');
export const isMetaLine = l => META_RE.test(l);
/* Status (jan 2027, Mathias uppgiftssystem): en uppgift har exakt en status, utan status ligger den i Inkorg. Sparas som raden "Status: Nästa".
   Fokus är inte längre en status utan dagens val av högst tre (raden "Fokus: ÅÅÅÅ-MM-DD"). Svara är en kontext. Planerad är en uppgift med datum.
   Uppgifter med de gamla namnen skrivs inte om, de läses via STATUS_ALIAS. Namn, färg och ordning sparas i layout _TASKS.statuses. */
export const STATUS_DEF = [
  { id: 'planera', name: 'Planera', col: '#B8357A', hint: 'Behöver tänkas igenom eller delas upp' },
  { id: 'nasta', name: 'Nästa', col: '#2457D6', hint: 'Ett konkret steg som går att göra nu' },
  { id: 'pagar', name: 'Pågående', col: '#0B8457', hint: 'Du har börjat men är inte klar, högst tre samtidigt' },
  { id: 'delegerad', name: 'Delegerat', col: '#8A2FC4', hint: 'Någon annan gör, du ansvarar och följer upp' },
  { id: 'vantar', name: 'Väntar på', col: '#B06A00', hint: 'Du behöver något av någon för att komma vidare' },
  { id: 'framtid', name: 'Någon gång', col: '#77777E', hint: 'Inget åtagande, syns i veckogenomgången' },
];
export const STATUS_ALIAS = { fokus: 'nasta', planerad: 'nasta', svara: 'nasta', kontakta: 'nasta', delegerad: 'delegerad', delegerat: 'delegerad', framtiden: 'framtid', someday: 'framtid', 'någon gång': 'framtid', 'pågår': 'pagar' };
const OLD_ST = new Set(['fokus', 'planerad', 'svara']);
let _stSrc = null, _st = STATUS_DEF;
export const statuses = () => {
  const s = S.data?.layouts?._TASKS?.statuses;
  if (!Array.isArray(s) || !s.length) return STATUS_DEF;
  if (s === _stSrc) return _st;
  _stSrc = s;
  // Sparad före bytet: de nya sex gäller, egna statusar som Mathias lagt till ligger kvar sist.
  return (_st = s.some(x => OLD_ST.has(x.id)) ? [...STATUS_DEF, ...s.filter(x => !OLD_ST.has(x.id) && !STATUS_DEF.some(d => d.id === x.id))] : s);
};
const findStatus = v => { const ss = statuses(), a = STATUS_ALIAS[v]; return ss.find(x => x.name.toLowerCase() === v || x.id === v) || (a && ss.find(x => x.id === a)) || null; };
export function statusOf(t) {
  const v = (metaLine(t, 'Status') || '').toLowerCase();
  if (v) { const s = findStatus(v); if (s) return s; }
  if (/^\s*Delegerad:/mi.test(t?.notes || '')) { const s = findStatus('delegerad'); if (s) return s; }
  if (t?.waiting) return findStatus('vantar');
  return statusOfList(t?.list);
}
/** Listor som heter som en status (PLANERA, FOKUS) ger uppgiften den statusen om ingen annan är satt. */
export const statusOfList = list => { const n = cleanName(list || '').trim().toLowerCase(); return n ? findStatus(n) : null; };
/** Byter statusraden. Den gamla statusen Svara blir kvar som kontext. */
export const setStatusLine = (notes, name) => {
  if (/^\s*Status:\s*Svara\s*$/mi.test(notes || '')) { const c = ctxOf({ notes }); notes = setCtxLine(setMetaLine(notes, 'Status', ''), c); }
  return setMetaLine(notes, 'Status', name || '');
};
/* ---------- Fokus, viktig, brådskande och blockerar ---------- */
export const FOCUS_MAX = 3;
export const inFocus = (t, day = todayStr()) => metaLine(t, 'Fokus').slice(0, 10) === day;
export const blocks = t => { const v = metaLine(t, 'Blockerar'); return !!v && !/^nej/i.test(v); };
export const isWorkday = d => d.getDay() % 6 !== 0 && !holidayOn(ymd(d))?.red;
/** n arbetsdagar framåt (helger och röda dagar räknas inte). */
export function addWorkdays(d, n) { let x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); while (n > 0) { x = addDays(x, 1); if (isWorkday(x)) n--; } return x; }
export function workdaysSince(iso, now = new Date()) { let x = new Date(iso), n = 0; x = new Date(x.getFullYear(), x.getMonth(), x.getDate()); const end = ymd(now); while (ymd(x) < end && n < 99) { x = addDays(x, 1); if (isWorkday(x)) n++; } return n; }
const own = (t, k) => { const v = metaLine(t, k); return /^ja/i.test(v) ? true : /^nej/i.test(v) ? false : null; };
/** Brådskande räknas ut på nytt varje dag: inom tre arbetsdagar eller blockerar någon. Det Mathias själv ändrat gäller före. */
export function urgency(t) {
  const o = own(t, 'Brådskande'), b = blocks(t), d = [deadlineOf(t), t?.due].filter(Boolean).sort()[0];
  const near = !!d && d <= ymd(addWorkdays(new Date(), 3)), sug = b || near;
  return { on: o ?? sug, own: o !== null, sug, why: b ? 'blockerar någon' : near ? (d < todayStr() ? 'försenad' : 'inom tre arbetsdagar') : d ? 'mer än tre arbetsdagar kvar' : 'inget datum' };
}
/** Viktig: eget val, annars Claudes förslag (layout _VIKTIG), annars KC:s egen gissning ur det som står på uppgiften. */
export function importance(t) {
  const o = own(t, 'Viktig'), c = (S.data?.layouts?._VIKTIG?.t || {})[t?.id];
  const dl = deadlineOf(t), shoot = (t?.tags || []).map(g => cfgProject(g)).find(p => (p?.shootDays || []).some(x => x.date >= todayStr() && x.date <= ymd(addDays(new Date(), 42))));
  const sug = c ? c.v : flagOf(t) || prioOf(t) === 3 || blocks(t) || !!dl || !!shoot;
  const why = c ? c.why || 'Claudes förslag' : flagOf(t) ? 'flaggad' : prioOf(t) === 3 ? 'hög prioritet' : blocks(t) ? 'blockerar någon' : dl ? 'har en deadline' : shoot ? 'inspelningen är nära' : 'inget talar för det';
  return { on: o ?? sug, own: o !== null, sug, why };
}
export const isImportant = t => importance(t).on;
export const isUrgent = t => urgency(t).on;
/** Eisenhower: 0 Gör nu, 1 Avsätt tid, 2 Gör snabbt, 3 Ompröva. */
export const QUAD = ['Gör nu', 'Avsätt tid', 'Gör snabbt', 'Ompröva'];
export const quadOf = t => (isImportant(t) ? 0 : 2) + (isUrgent(t) ? 0 : 1);
/** Inkorgen för nya uppgifter: i det läge man är i (jobb eller privat), annars den första. */
export const inboxFor = () => { const l = (S.data?.taskLists || []).filter(x => /INBOX|inkorg/i.test(x.title)); return l.find(x => x.mode === S.mode && x._src !== 'apple') || l.find(x => x._src === 'jobb') || l[0] || null; };
/** Listorna man kan välja mellan i KC. Status styr var en uppgift ligger, så det som bara är en status (FOKUS, PLANERA, VÄNTAR),
    extra inkorgar och tomma listor visas inte. cur = listan uppgiften ligger i, den är alltid med. Inget ändras i Google Tasks. */
export function egnaListor(src = '', cur = '') {
  const inb = new Set([...new Set((S.data?.taskLists || []).map(l => l._src))].map(s => (S.data?.taskLists || []).find(l => l._src === s && /INBOX|inkorg/i.test(l.title))?.id)), fyllda = new Set((S.data?.tasks || []).map(t => t.listId));
  return (S.data?.taskLists || []).filter(l => (!src || l._src === src) && (l.id === cur || inb.has(l.id) || !/INBOX|inkorg/i.test(l.title) && !l.waiting && !statusOfList(l.title) && !arAterk(l.title) && (fyllda.has(l.id) || MEDIA.test(cleanName(l.title)))));
}
/** Listan Återkommande är en egen vy i KC och visas inte en gång till bland listorna. */
export const arAterk = l => /^återkommande\b/i.test(cleanName(l || '').trim());
const MEDIA = /^(titta|lyssna|läsa|läs|köpa)\b/i;
/** "!fok" → den status som heter så eller börjar så (snabbtillägg). */
export const statusByPrefix = q => { q = String(q || '').toLowerCase().replace(/_/g, ' '); if (!q) return null; const ss = statuses(); return ss.find(s => s.name.toLowerCase() === q || s.id === q) || ss.find(s => s.name.toLowerCase().startsWith(q) || s.id.startsWith(q)) || ss.find(s => s.name.toLowerCase().replace(/\s/g, '').startsWith(q)) || findStatus(q); };
export const metaLine = (t, key) => { const m = new RegExp('^\\s*' + key + ':\\s*(.+)$', 'mi').exec(t?.notes || ''); return m ? m[1].trim() : ''; };
export const setMetaLine = (notes, key, val) => { const rest = String(notes || '').split('\n').filter(l => !new RegExp('^\\s*' + key + '\\s*:', 'i').test(l)); while (rest.length && !rest[rest.length - 1].trim()) rest.pop(); return (val ? [...rest, `${key}: ${val}`] : rest).join('\n'); };
/** Anteckningens egen text (utan egenskapsrader) – och tillbaka igen med raderna kvar. */
export const noteBody = notes => String(notes || '').split('\n').filter(l => !isMetaLine(l)).join('\n').trim();
export const withBody = (notes, body) => [String(body || '').trim(), ...String(notes || '').split('\n').filter(isMetaLine)].filter(Boolean).join('\n');
export const flagOf = t => /^ja/i.test(metaLine(t, 'Flagga'));
export const PRIO = { 'hög': 3, 'medel': 2, 'låg': 1 };
export const prioOf = t => PRIO[metaLine(t, 'Prioritet').toLowerCase()] || 0;
export const timeOf = t => (/^(\d{1,2})[:.](\d{2})/.exec(metaLine(t, 'Klockan')) || []).slice(1, 3).map((x, i) => i ? x : x.padStart(2, '0')).join(':');
export const urlOf = t => (/https?:\/\/\S+/.exec(metaLine(t, 'Länk')) || [''])[0];
let _cmSrc = null, _cm = null;
/** Kontakt för en e-postadress (uppslagstabell som byggs om när kontakterna hämtats på nytt). */
export function contactByEmail(k) {
  const list = S.contacts?.list || [];
  if (_cmSrc !== list) { _cmSrc = list; _cm = new Map(); list.forEach(c => (c.emails || []).forEach(e => { const x = String(e).toLowerCase(); if (!_cm.has(x)) _cm.set(x, c); })); }
  return _cm.get(String(k || '').toLowerCase()) || null;
}
/** Personens ansikte: foto från Kontakter om det finns, annars initialer på personens egen färg. */
export function avatarHtml(p, size = 26, link = true) {
  if (!p) return '';
  const k = String(p.email || '').toLowerCase(), c = contactByEmail(k);
  const inner = c?.photo ? `<img src="${esc(c.photo)}" alt="" loading="lazy">` : esc(initials(p.name || p.email));
  const st = `width:${size}px;height:${size}px;font-size:${Math.max(9, Math.round(size * .38))}px;--tc:${tagColor('person:' + (k || p.name))}`;
  return link && k ? `<a class="tav ${c?.photo ? 'ph' : ''}" href="#/person/${encodeURIComponent(k)}" title="${esc(p.name || k)}" style="${st}">${inner}</a>` : `<span class="tav ${c?.photo ? 'ph' : ''}" title="${esc(p.name || k)}" style="${st}">${inner}</span>`;
}
export const deadlineOf = t => { const m = /^\s*Deadline:\s*(\d{4}-\d{2}-\d{2})/mi.exec(t?.notes || ''); return m ? m[1] : null; };
/** Klockslaget för deadline (egen rad), "" om det bara är en dag. Försvinner när deadline tas bort. */
export const deadlineTimeOf = t => { const m = /^(\d{1,2})[:.](\d{2})$/.exec(metaLine(t, 'Deadlinetid')); return m && deadlineOf(t) ? m[1].padStart(2, '0') + ':' + m[2] : ''; };
export const setDeadlineLine = (notes, d) => { const rest = String(notes || '').split('\n').filter(l => !(d ? /^\s*Deadline:/i : /^\s*Deadline(tid)?:/i).test(l)).join('\n').trim(); return d ? `Deadline: ${d}` + (rest ? '\n' + rest : '') : rest; };
export const isFire = t => { if (S.done[t.id]) return false; const d = deadlineOf(t); return d ? d <= todayStr() : false; };
export const isLate = t => !S.done[t.id] && !!t.due && t.due < todayStr() && !isFire(t);
export const WAIT_DAYS = 7;
export const waitedDays = t => Math.floor((Date.now() - new Date(t.updated)) / 864e5);
export const isWaitingLong = t => t.waiting && !t.due && !S.done[t.id] && waitedDays(t) >= WAIT_DAYS;
export const cfgProjects = () => S.data?.projects || [];
export const cfgProject = tag => cfgProjects().find(p => p.tag === tag);

// ---------- kontakt och mail (samma format som MailPro) ----------
export function personIn(text) {
  const t = String(text || '').trim();
  const m = /^(.*?)<\s*([^>\s]+@[^>\s]+)\s*>/.exec(t);
  if (m) { const n = m[1].trim().replace(/^["']|["']$/g, ''); return { name: n || m[2], email: m[2] }; }
  const tok = t.split(/\s+/).find(x => x.includes('@'));
  if (!tok) return null;
  const e = tok.replace(/[<>,;"']/g, '');
  return { name: e, email: e };
}
export function contactOf(t) {
  const lines = String(t.notes || '').split('\n').map(l => l.trim());
  for (const k of ['Kontakt:', 'Från:']) {
    const l = lines.find(x => x.startsWith(k));
    const p = l && personIn(l.slice(k.length));
    if (p) return p;
  }
  return null;
}
export const contactLine = p => p.name && p.name.toLowerCase() !== p.email.toLowerCase() ? `Kontakt: ${p.name} <${p.email}>` : `Kontakt: <${p.email}>`;
export function threadOf(t) {
  const s = (t.notes || '') + ' ' + (t.mail || '');
  // Hela id:t fram till blanksteg eller radslut (MailPro-id kan innehålla _ och -).
  let m = /mailpro:\/\/thread\/([^\s<>"')\]]+)/.exec(s); if (m) { try { return decodeURIComponent(m[1]); } catch { return m[1]; } }
  m = /mail\.google\.com\/mail\/[^\s#]*#[^\s\/]+\/([A-Fa-f0-9]{10,})/.exec(s);
  return m ? m[1] : null;
}
export const mailHref = t => { const id = threadOf(t); return id ? 'mailpro://thread/' + id : (t.mail || null); };
export const firstName = n => String(n || '').split(/[\s@]+/)[0];
export const initials = n => String(n || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join('');
let _pSrc = null, _pLen = 0, _pList = [], _pMap = new Map();
/** Kontakterna som personer + uppslag adress → person. Räknas om när kontakterna eller de egna valen ändrats. */
function contactPeople() {
  const list = S.contacts?.list || [];
  if (_pSrc !== list || _pLen !== list.length) {
    _pSrc = list; _pLen = list.length;
    _pList = buildPeople(list, { splits: store.get('personSplits', []), links: store.get('personLinks', {}) });
    _pMap = new Map(); _pList.forEach(p => { _pMap.set(p.key, p); p.cards.forEach(c => c.id && _pMap.set(String(c.id).toLowerCase(), p)); p.emails.forEach(e => _pMap.set(e.toLowerCase(), p)); });
  }
  return _pList;
}
/** Personen i kontakterna som har adressen (vilken som helst av hennes adresser). */
export function personByEmail(email) { contactPeople(); return _pMap.get(String(email || '').toLowerCase()) || null; }
/** Alla personer KC känner till: kontakterna + kontaktrader i uppgifter. Nyckel = första adressen (gemener). */
export function people() {
  const out = [...contactPeople()], seen = new Set();
  (S.data?.tasks || []).forEach(t => {
    const p = contactOf(t); if (!p) return;
    const k = p.email.toLowerCase();
    if (seen.has(k) || _pMap.has(k)) return;
    seen.add(k);
    out.push({ id: null, name: p.name, email: k, emails: [p.email], phones: [], labels: [], key: k, source: 'uppgift' });
  });
  return out.sort((a, b) => String(a.name).localeCompare(String(b.name), 'sv'));
}
export const personByKey = k => personByEmail(k) || people().find(p => p.key === String(k).toLowerCase());
export const tasksFor = email => (S.data?.tasks || []).filter(t => contactOf(t)?.email.toLowerCase() === String(email).toLowerCase());
/** Samma person på alla adresser. Utan kontaktkort är adressen personen. */
export const personKeyOf = email => personByEmail(email)?.key || String(email || '').toLowerCase();
/** Egna val om personer. Kontakterna ändras inte. */
export function splitPerson(p) {
  const own = new Set(p.emails.map(e => e.toLowerCase()));
  store.set('personLinks', Object.fromEntries(Object.entries(store.get('personLinks', {})).filter(([e]) => !own.has(e))));
  store.set('personSplits', [...new Set([...store.get('personSplits', []), ...p.cards.map(c => nameKey(c.name)).filter(k => k.includes(' '))])]);
  _pSrc = null; emit('render');
}
export function linkPerson(email, p) {
  store.set('personLinks', { ...store.get('personLinks', {}), [String(email).toLowerCase()]: p.emails[0].toLowerCase() });
  _pSrc = null; emit('render');
}
/** Okänd adress med ett namn som redan finns. Kopplas aldrig automatiskt: vem som helst kan sätta vilket namn som helst. */
export function possibleOwner(name, email) {
  const k = nameKey(name); if (!k.includes(' ') || personByEmail(email)) return null;
  return contactPeople().find(p => p.emails.length && nameKey(p.name) === k) || null;
}

export const gcalLink = e => { try { return 'https://calendar.google.com/calendar/event?eid=' + btoa(unescape(encodeURIComponent(String(e.id).replace(/@google\.com$/, '') + ' ' + e.calId))).replace(/=+$/, ''); } catch { return 'https://calendar.google.com/'; } };
export const notesUrl = n => `shortcuts://run-shortcut?name=${encodeURIComponent('KC anteckning')}&input=text&text=${encodeURIComponent(n.folder + '|' + n.title)}`;
export const claudeUrl = c => 'https://claude.ai/new?q=' + encodeURIComponent(`Från KC (${new Date().toLocaleDateString('sv-SE')}):\n${c}\n\n`);

// ---------- projekt (tagg → allt som hör dit) ----------
/** Sådant som ser ut som en tagg men inte är det: bara siffror (#1, #2258) och färgkoder (#0800FF). */
export const isJunkTag = t => /^#\d+$/.test(t) || (/^#[0-9A-F]{6}$/i.test(t) && /\d/.test(t));
/** Taggen för ett nytt projekt: "Resa till Rom" blir #RESA-TILL-ROM. Ser den ut som ett datum eller bara siffror får den ett P först. */
export const projTagg = namn => {
  const s = String(namn || '').toUpperCase().replace(/[^ÅÄÖ]/g, c => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '')).replace(/[^0-9A-ZÅÄÖ]+/g, '-').replace(/^-|-$/g, '');
  if (!s) return ''; const t = '#' + s; return isJunkTag(t) || isDateTag(t) || t === '#PRIVAT' ? '#P-' + s : t;
};
/** Taggar som raderats på Taggar-sidan. De visas inte längre någonstans i KC (layout _TASKS.delTags). */
export const deletedTags = () => S.data?.layouts?._TASKS?.delTags || [];
export function projects() {
  const map = {};
  const ensure = tag => (map[tag] ||= { tag, tasks: [], notes: [], events: [], rows: [], modes: {}, cfg: cfgProject(tag) || null });
  const del = new Set(deletedTags());
  const add = (tag, kind, x) => {
    if (isDateTag(tag) || tag === '#PRIVAT' || isJunkTag(tag) || (del.has(tag) && !cfgProject(tag))) return;
    const p = ensure(tag);
    p[kind].push(x);
    p.modes[x.mode] = (p.modes[x.mode] || 0) + 1;
  };
  cfgProjects().forEach(c => ensure(c.tag));
  (S.data?.tasks || []).forEach(x => (x.tags || []).forEach(g => add(g, 'tasks', x)));
  (S.data?.notes || []).forEach(x => (x.tags || []).forEach(g => add(g, 'notes', x)));
  (S.data?.collections || []).filter(c => c.name !== 'Projekt').forEach(c => c.fields.filter(f => f.type === 'projekt').forEach(f => c.rows.forEach(r => {
    String(r[f.name] || '').split(/[\s,]+/).filter(Boolean).forEach(t => { const tag = t.startsWith('#') ? t.toUpperCase() : '#' + t.toUpperCase(); const p = ensure(tag); p.rows.push({ coll: c.name, row: r }); });
  })));
  // Kalendern sist: en händelse hör till ett projekt som finns, men skapar aldrig ett.
  [...(S.data?.events || []), ...S.extraEvents].forEach(x => (x.tags || []).forEach(g => map[g] && add(g, 'events', x)));
  const list = Object.values(map);
  list.forEach(p => {
    p.mode = p.cfg?.mode || ((p.modes.privat || 0) > (p.modes.jobb || 0) ? 'privat' : 'jobb');
    p.name = p.cfg?.name || p.tag.slice(1);
    p.fire = [...p.tasks.filter(isFire), ...p.tasks.filter(isWaitingLong), ...(p.cfg?.warnings || []).filter(w => /röd/i.test(w.level))];
    if (p.cfg?.shoot?.restadUtanDatum) p.fire.push({ restad: p.cfg.shoot.restadUtanDatum });
  });
  const weight = p => (p.cfg ? 1000 : 0) + p.tasks.length * 3 + p.notes.length + p.events.length;
  return list.sort((a, b) => weight(b) - weight(a));
}
// Arkiv: projekt som Mathias arkiverat, eller som har fasen Avslutat/Arkiverad i projektregistret
// (om han inte tagit tillbaka dem). Ett arkiverat projekt syns igen om det får öppna uppgifter.
const ARK = () => (S.data?.layouts || {})._ARKIV || { tags: [] };
export const archivedTags = () => ARK().tags || [];
export const isArchived = tag => {
  if (archivedTags().includes(tag)) return true;
  if ((ARK().keep || []).includes(tag)) return false;
  return /avslutat|arkiver/i.test(cfgProject(tag)?.phase || '');
};
export async function setArchived(tag, on) {
  const a = ARK();
  const tags = (a.tags || []).filter(t => t !== tag); if (on) tags.push(tag);
  const keep = (a.keep || []).filter(t => t !== tag); if (!on && /avslutat|arkiver/i.test(cfgProject(tag)?.phase || '')) keep.push(tag);
  const lay = { tags, keep, at: { ...(a.at || {}), [tag]: on ? new Date().toISOString().slice(0, 10) : undefined } };
  (S.data.layouts ||= {})._ARKIV = lay; emit('render');
  try { await api('setLayout', { tag: '_ARKIV', layout: lay }, true); } catch { toast('Kunde inte spara arkivet'); }
}
const openTasksOf = p => p.tasks.filter(t => !S.done[t.id]).length;
export const activeProjects = () => projects().filter(p => !isArchived(p.tag) || openTasksOf(p) > 0);
export const knownTags = () => projects().filter(p => p.cfg || p.tasks.length).map(p => p.tag);

// ---------- anteckningar som sidor ----------
const norm = s => String(s || '').trim().toLowerCase();
export const noteByTitle = t => (S.data?.notes || []).find(n => norm(n.title) === norm(t));
export const backlinks = n => (S.data?.notes || []).filter(x => x !== n && (x.links || []).some(l => norm(l) === norm(n.title)));
/** Text med [[länkar]], #taggar, adresser och webblänkar som klickbara. */
export function richText(text) {
  let h = esc(String(text ?? '').replace(/\n[ \t]*\n([ \t]*\n)+/g, '\n\n'));
  h = h.replace(/\[\[([^\]|#]+?)(?:\|([^\]]+))?\]\]/g, (m, t, label) => {
    const n = noteByTitle(t);
    return n ? `<a class="wl" href="#/anteckning/${encodeURIComponent(n.id)}">${label || t}</a>` : `<span class="wl missing" title="Finns ingen anteckning med den titeln">${label || t}</span>`;
  });
  h = h.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
  h = h.replace(/(^|\s)(#[0-9A-Za-zÅÄÖåäö_-]{2,})/g, (m, sp, t) => sp + (isDateTag(t) ? `<a class="tag date" href="#/kalender/dag/${tagDate(t)}">${t}</a>` : `<a class="tag" href="#/projekt/${encodeURIComponent(t.toUpperCase())}" style="--tc:${tagColor(t.toUpperCase())}">${t.slice(1)}</a>`));
  return h;
}

// ---------- väder ----------
/* Svenska helgdagar (röda dagar + aftnar), räknas fram lokalt. */
const _hol = {};
export function holidays(y) {
  if (_hol[y]) return _hol[y];
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const easter = new Date(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
  const E = n => ymd(addDays(easter, n)), F = (mo, dd) => ymd(new Date(y, mo - 1, dd));
  const firstDow = (mo, from, dow) => { const x = new Date(y, mo - 1, from); while (x.getDay() !== dow) x.setDate(x.getDate() + 1); return x; };
  const mids = firstDow(6, 20, 6), allh = firstDow(10, 31, 6);
  const L = [[F(1, 1), 'Nyårsdagen', 1], [F(1, 6), 'Trettondedag jul', 1], [E(-2), 'Långfredagen', 1], [E(-1), 'Påskafton', 0], [E(0), 'Påskdagen', 1], [E(1), 'Annandag påsk', 1],
    [F(4, 30), 'Valborg', 0], [F(5, 1), 'Första maj', 1], [E(39), 'Kristi himmelsfärd', 1], [E(49), 'Pingstdagen', 1], [F(6, 6), 'Nationaldagen', 1],
    [ymd(addDays(mids, -1)), 'Midsommarafton', 0], [ymd(mids), 'Midsommardagen', 1], [ymd(addDays(allh, -1)), 'Allhelgonaafton', 0], [ymd(allh), 'Alla helgons dag', 1],
    [F(12, 24), 'Julafton', 0], [F(12, 25), 'Juldagen', 1], [F(12, 26), 'Annandag jul', 1], [F(12, 31), 'Nyårsafton', 0]];
  return (_hol[y] = Object.fromEntries(L.map(([dt, name, red]) => [dt, { name, red: !!red }])));
}
export const holidayOn = s => holidays(+String(s).slice(0, 4))[s] || null;
/** Liten väderglyf per WMO-kod. */
export const wxGlyph = c => c === 0 ? '☀︎' : c <= 2 ? '⛅︎' : c === 3 ? '☁︎' : c <= 48 ? '≋' : c <= 67 ? '☂︎' : c <= 77 ? '❄︎' : c <= 82 ? '☂︎' : c <= 86 ? '❄︎' : 'ϟ';
export const WX = c => c === 0 ? 'Klart' : c <= 2 ? 'Lätt molnigt' : c === 3 ? 'Mulet' : c <= 48 ? 'Dimma' : c <= 57 ? 'Duggregn' : c <= 67 ? 'Regn' : c <= 77 ? 'Snö' : c <= 82 ? 'Regnskurar' : c <= 86 ? 'Snöbyar' : 'Åska';
export async function weather() {
  // Plats från Kod.gs (CONFIG); annars Stockholm så att vädret alltid syns i Idag och Kalender.
  const loc = S.data?.weather || (S.data ? { lat: 59.33, lon: 18.07, name: 'Stockholm' } : null);
  if (!loc) return;
  if (S.weather && Date.now() - S.weather.t < 30 * 60e3) return;
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=Europe%2FStockholm&forecast_days=14`;
    const j = await (await fetch(u)).json();
    S.weather = { t: Date.now(), place: loc.name, temp: j.current.temperature_2m, code: j.current.weather_code, max: j.daily.temperature_2m_max[0], min: j.daily.temperature_2m_min[0],
      days: j.daily.time.map((d, i) => ({ date: d, max: j.daily.temperature_2m_max[i], min: j.daily.temperature_2m_min[i], code: j.daily.weather_code[i] })) };
    store.set('weather', S.weather);
    emit('render');
  } catch {}
}

// ---------- det som brinner ----------
/** Allt som brinner: förfallna uppgifter, svar man väntat för länge på, röda planvarningar, restade scener utan datum.
    Döljs det andra läget helt tystnar även dess bränder. */
export function fireList() {
  const ok = m => !(m && m !== S.mode && S.other === 'dolj');
  const out = [];
  tasks().filter(isFire).filter(t => ok(t.mode)).sort((a, b) => deadlineOf(a).localeCompare(deadlineOf(b))).forEach(t => out.push({ kind: 'task', t, ctx: `Deadline ${deadlineOf(t)}: ${t.title}` }));
  tasks().filter(isWaitingLong).filter(t => ok(t.mode)).forEach(t => out.push({ kind: 'task', t, ctx: `Väntat ${waitedDays(t)} dagar på svar: ${t.title}` }));
  cfgProjects().filter(p => ok(p.mode)).forEach(p => {
    (p.warnings || []).filter(w => /röd/i.test(w.level)).forEach(w => out.push({ kind: 'warn', w, p, ctx: `${p.name}: ${w.text}` }));
    if (p.shoot?.restadUtanDatum) out.push({ kind: 'warn', w: { name: `${p.shoot.restadUtanDatum} restade scener utan nytt datum`, text: 'Scenarket', url: '#/projekt/' + encodeURIComponent(p.tag) + '/produktion/scener' }, p, ctx: `${p.name}: ${p.shoot.restadUtanDatum} restade scener utan nytt datum` });
  });
  FIRE_EXTRA.forEach(f => { try { out.push(...(f() || [])); } catch {} });
  return out;
}
export const FIRE_EXTRA = [];   // andra moduler (mejl, delegering, avtal …) lägger till egna bränder här
export const fireCount = () => fireList().length;

/** Kalenderhändelser som bara upprepar en inspelningsdag ("Inspelningsdag 45", "Inpelningsdag 45"). */
export const SHOOT_EV = /\bin?s?pelningsdag\s*\d+/i;
export function isShootDup(e) {
  if (!SHOOT_EV.test(e.title || '')) return false;
  const day = e.allDay ? e.start : ymd(new Date(e.start));
  return cfgProjects().some(p => (p.shootDays || []).some(d => d.date === day));
}
