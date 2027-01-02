import { icon } from './icons.js';
import { recentFiles, recentCached, kindOf } from './drive.js';
/* Sök och hoppa (⌘K): allt KC vet om, plus kommandon med ">". */
import {
  S, $, esc, go, store, emit, refresh, api, toast, sources, relTime, modeCls, todayStr, shortDate, dayLabel, hhmm, cleanTitle, people, projects, notes, tasks, events, contactOf,
} from './core.js';
import { onlyPerson } from './person.js';
import { openTask, openEvent, openAdd, openSetup } from './ui.js';
import { isMob } from './mob/bas.js';
import * as MAC from './mac/palett.js';
const mac = () => !isMob() && matchMedia('(min-width: 900px)').matches;

const COMMANDS = [
  ['Ny uppgift', () => mac() ? openPalette('', 'fanga') : openTask(null, {})],
  ['Ny händelse', () => openEvent(null, null, {})],
  ['Ny anteckning i Notes', () => openAdd('note')],
  ['Skapa dagens dagsanteckning', async () => { try { const r = await api('dailyNote', { date: todayStr() }, true); toast(r.exists ? 'Finns redan' : 'Köad – skapas i Notes inom 5 min'); } catch (e) { toast(e.message); } }],
  ['Ny samling (databas)', () => go('samling/_ny')],
  ['Lägg till person i projekt', () => import('./views/team.js').then(m => m.openTeamAdd({}))],
  ['Läs in manus', () => { const p = projects().find(x => x.cfg); go('projekt/' + encodeURIComponent(p ? p.tag : '') + '/manus'); }],
  ['Nytt projekt eller område', () => import('./nyttprojekt.js').then(m => m.projektRuta())],
  ['Nytt projekt från mall', () => import('./views/mall.js').then(m => m.openNewProject())],
  ['Veckostart / veckoavslut', () => go('vecka')],
  ['Mallar', () => go('mall')],
  ['Produktionsplan', () => go('plan')],
  ['Gå till Idag', () => go('idag')], ['Gå till Kalender – vecka', () => go('kalender/vecka')], ['Gå till Kalender – dag', () => go('kalender/dag')], ['Gå till Kalender – månad', () => go('kalender/manad')],
  ['Gå till Uppgifter', () => go('uppgifter')], ['Gå till Anteckningar', () => go('anteckningar')], ['Gå till Personer', () => go('personer')], ['Gå till Horisont', () => go('horisont')], ['Gå till Projekt', () => go('projekt')],
  ['Byt till jobbläge', () => { S.mode = 'jobb'; store.set('mode', 'jobb'); emit('render'); }],
  ['Byt till privatläge', () => { S.mode = 'privat'; store.set('mode', 'privat'); emit('render'); }],
  ['Uppdatera nu', () => refresh()],
  ['Koppla källor (jobb/privat)', () => openSetup()],
  ['Kortkommandon: visa och ändra', () => import('./keys.js').then(m => m.openKeys())],
  ['Anpassa menyn: byt namn, flytta, dölj, lägg till', () => import('./meny.js').then(m => m.openNavEditor())],
];

const PAGES = [['Idag', 'idag'], ['Kalender', 'kalender/vecka'], ['Uppgifter', 'uppgifter'], ['Anteckningar', 'anteckningar'], ['Personer', 'personer'], ['Horisont', 'horisont'],
  ['Produktionsplan', 'plan'], ['Veckan – veckostart och veckoavslut', 'vecka'], ['Mallar', 'mall'], ['Alla projekt', 'projekt']];
function index() {
  const out = PAGES.map(([t, h]) => ({ k: 'Sida', t, s: '', body: '', go: () => go(h), w: 12 }));
  projects().filter(p => p.cfg).forEach(p => {
    if (p.cfg.planSheetUrl || (p.cfg.phases || []).length) out.push({ k: 'Plan', t: 'Produktionsplan · ' + p.name, s: p.tag, body: p.tag + ' plan gantt', go: () => go('projekt/' + encodeURIComponent(p.tag) + '/plan'), w: 7 });
    if (p.cfg.hasProduction) out.push({ k: 'Produktion', t: 'Produktion · ' + p.name, s: p.tag, body: p.tag + ' callsheet dagar scener', go: () => go('projekt/' + encodeURIComponent(p.tag) + '/produktion'), w: 7 });
  });
  projects().filter(p => p.cfg || p.tasks.length).forEach(p => out.push({ k: 'Projekt', ref: p, t: p.name, s: p.tag, body: p.tag, go: () => go('projekt/' + encodeURIComponent(p.tag)), w: 6 }));
  tasks().forEach(t => out.push({ k: 'Uppgift', ref: t, t: cleanTitle(t.title), s: (t.due ? dayLabel(t.due) + ' · ' : '') + t.list, body: t.notes + ' ' + (t.tags || []).join(' '), go: () => openTask(t.id), w: 4 }));
  [...(S.data?.events || []), ...S.extraEvents].forEach(e => out.push({ k: 'Händelse', ref: e, t: e.title, s: (e.allDay ? shortDate(e.start) : dayLabel(e.start.slice(0, 10)) + ' ' + hhmm(e.start)) + ' · ' + e.cal, body: (e.location || '') + ' ' + (e.description || ''), go: () => openEvent(e.id, e.start), w: 3 }));
  notes().forEach(n => out.push({ k: 'Anteckning', ref: n, t: n.title, s: n.folder, body: n.excerpt + ' ' + (n.tags || []).join(' '), go: () => go('anteckning/' + encodeURIComponent(n.id)), w: 3 }));
  people().forEach(p => out.push({ k: 'Person', p, ref: p, t: p.name || p.email, s: [[p.title, p.org].filter(Boolean).join(', ') || p.email, p.emails?.length > 1 ? p.emails.length + ' adresser' : ''].filter(Boolean).join(' · '), body: [...(p.emails || [p.email]), ...(p.phones || []), ...(p.labels || [])].join(' '), go: () => go('person/' + encodeURIComponent(p.key)), w: 5 }));
  (S.data?.collections || []).forEach(c => {
    out.push({ k: 'Samling', t: c.name, s: c.rows.length + ' rader', body: '', go: () => go('samling/' + encodeURIComponent(c.name)), w: 5 });
    // Projektets egen rad i samlingen Projekt är samma sak som projektet ovan: visa det en gång.
    const pt = c.name === 'Projekt' ? new Set(projects().map(p => p.tag.toUpperCase())) : null;
    c.rows.filter(r => !pt?.has(String(r[c.fields[0]?.name] || '').toUpperCase())).forEach(r => out.push({ k: c.name, t: String(r[c.fields[0]?.name] || '(utan namn)'), s: c.fields.slice(1, 3).map(f => r[f.name]).filter(Boolean).join(' · '), body: Object.values(r).join(' '), go: () => go('samling/' + encodeURIComponent(c.name) + '/' + encodeURIComponent(r._id)), w: 3 }));
  });
  Object.entries(S.prod).forEach(([tag, pr]) => {
    (pr.scenes || []).forEach(s => out.push({ k: 'Scen', t: `${s.film} ${s.scene} · ${s.heading || s.place}`, s: s.status || '', body: (s.cast || '') + ' ' + tag, go: () => go(`projekt/${encodeURIComponent(tag)}/produktion/scener/${encodeURIComponent(s.film + '-' + s.scene)}`), w: 2 }));
    (pr.locations || []).forEach(l => out.push({ k: 'Plats', t: l.place, s: l.address, body: tag, go: () => go(`projekt/${encodeURIComponent(tag)}/produktion/platser`), w: 2 }));
  });
  return out;
}

let items = [], sel = 0, idx = null;

// ---------- sök i Drive och Gmail (alla kopplade konton) ----------
const REMOTE = { q: '', items: [], busy: false };
let remoteT = null;
const KIND = m => /folder/.test(m) ? 'Mapp' : /document/.test(m) ? 'Dokument' : /spreadsheet/.test(m) ? 'Kalkylark' : /presentation/.test(m) ? 'Presentation' : /pdf/.test(m) ? 'PDF' : 'Fil';
function remoteSearch(q) {
  clearTimeout(remoteT);
  q = q.trim();
  if (q.startsWith('>') || q.length < 3) { REMOTE.q = q; REMOTE.items = []; REMOTE.busy = false; return; }
  if (q === REMOTE.q) return;
  REMOTE.q = q; REMOTE.items = []; REMOTE.busy = true;
  remoteT = setTimeout(async () => {
    const srcs = sources().filter((s, i) => i === 0 || S.raw[s.id]?.search);
    const label = s => s.id === 'privat' ? 'privat' : 'jobb';
    const who = onlyPerson(q, people());   // ett namn: alla mejl med personen, oavsett adress
    const jobs = srcs.flatMap(s => [
      api('driveSearch', { q, max: 8 }, true, s.id).then(r => (r.files || []).map(f => ({ k: 'Drive', t: f.name, s: KIND(f.mime) + ' · ' + shortDate(f.modified.slice(0, 10)) + (srcs.length > 1 ? ' · ' + label(s) : ''), mode: label(s), go: () => window.open(f.url, '_blank', 'noopener'), sc: 1 }))),
      (who ? api('mailFor', { emails: who.emails, max: 10 }, true, s.id) : api('mailSearch', { q, max: 6 }, true, s.id)).then(r => (r.threads || []).map(t => ({ k: 'Mejl', date: t.date, t: t.subject, s: t.from + ' · ' + shortDate(t.date.slice(0, 10)) + (srcs.length > 1 ? ' · ' + label(s) : ''), mode: label(s), go: () => window.open(t.web, '_blank', 'noopener'), sc: 0 }))),
    ]);
    const rs = await Promise.allSettled(jobs);
    if (REMOTE.q !== q) return;
    REMOTE.items = rs.filter(r => r.status === 'fulfilled').flatMap(r => r.value).filter(x => modeCls(x.mode) !== null)
      .sort((a, b) => (a.k === b.k ? 0 : (a.k === 'Drive') === !who ? -1 : 1) || (who && a.date && b.date ? String(b.date).localeCompare(String(a.date)) : 0) || (a.mode === S.mode ? 0 : 1) - (b.mode === S.mode ? 0 : 1));
    REMOTE.busy = false;
    if (!$('#palette').hidden) draw(); RITA?.();
  }, 350);
}
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const mark = (t, q) => { if (!q) return esc(t); const i = norm(t).indexOf(norm(q.split(/\s+/)[0])); return i < 0 ? esc(t) : esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + q.split(/\s+/)[0].length)) + '</mark>' + esc(t.slice(i + q.split(/\s+/)[0].length)); };

function search(q) {
  q = q.trim();
  if (q.startsWith('>')) {
    const s = norm(q.slice(1).trim());
    return COMMANDS.filter(([n]) => !s || norm(n).includes(s)).map(([t, fn]) => ({ k: 'Kommando', t, s: '', go: fn }));
  }
  if (!q) {
    const recent = store.get('recent', []);
    const fs = recentCached(); if (!fs && sources().some(x => S.raw[x.id]?.drive)) recentFiles().then(() => { if (!$('#palette').hidden && !$('#pInput')?.value) draw(); }).catch(() => {});
    return [...recent.map(r => ({ ...r, go: () => (location.hash = r.hash) })), ...(fs || []).slice(0, 5).map(f => ({ k: 'Fil', t: f.name, s: kindOf(f).label + ' · ' + relTime(f.updated), go: () => window.open(f.url, '_blank', 'noopener') })), ...COMMANDS.slice(0, 4).map(([t, fn]) => ({ k: 'Kommando', t, s: '', go: fn }))];
  }
  const words = norm(q).split(/\s+/).filter(Boolean);
  idx ||= index();
  const who = onlyPerson(q, idx.filter(x => x.p).map(x => x.p));
  const hits = idx.map(x => {
    const T = norm(x.t), B = norm(x.s + ' ' + x.body);
    if (!words.every(w => T.includes(w) || B.includes(w))) return null;
    let sc = x.w + (who && x.p === who ? 30 : 0);
    if (T.startsWith(words[0])) sc += 10; else if (T.includes(' ' + words[0])) sc += 6; else if (T.includes(words[0])) sc += 4;
    return { ...x, sc };
  }).filter(Boolean).sort((a, b) => b.sc - a.sc).slice(0, 30);
  // Fånga och fråga Claude direkt i ⌘K (samma som rutan på Idag). Står först om inget träffar bra, annars efter de tre bästa.
  const cap = [
    { k: 'Fånga', t: q, s: CAP.hint ? CAP.hint(q) : 'Uppgift i inkorgen', go: () => import('./views/idag.js').then(m => m.captureRaw(q)) },
    { k: 'Claude', t: q, s: 'Fråga Claude (⌘↵)', go: () => import('./claude.js').then(m => m.ask(q)) },
  ];
  const strong = hits.filter(x => x.sc >= 10).length;
  const at = Math.min(strong, 3);
  return [...hits.slice(0, at), ...cap, ...hits.slice(at)].concat(REMOTE.q === q ? REMOTE.items : []);
}
/** Telefonens söksida (js/mob/sok.js) ritar själv. rita() körs när svaren från Drive och mejl kommer. */
let RITA = null;
export const nySok = () => { idx = null; };
export function sokAllt(q, rita) { RITA = rita; remoteSearch(q); return { rader: q.trim() ? search(q) : [], letar: REMOTE.busy && REMOTE.q === q.trim() }; }
const CAP = {}; import('./views/idag.js').then(m => { CAP.hint = m.captureHint; }).catch(() => {});

// ---------- lägen, filter och sparade sökningar (v3, som MailPros ⌘K) ----------
let MODE = 'sok';            // 'sok' | 'fanga' | 'claude'
let TOK = [];                // filter som brickor: { f: 'typ' | 'projekt', v }
const TYPES = [['uppgift', 'Uppgift', 'Uppgifter', 'check'], ['handelse', 'Händelse', 'Händelser', 'calendar'], ['anteckning', 'Anteckning', 'Anteckningar', 'note'],
  ['person', 'Person', 'Personer', 'people'], ['projekt', 'Projekt', 'Projekt', 'folder'], ['mejl', 'Mejl', 'Mejl', 'mail'], ['drive', 'Drive', 'Drive', 'doc']];
const typeOf = v => TYPES.find(t => norm(t[0]) === norm(v) || norm(t[1]) === norm(v) || norm(t[2]) === norm(v));
const tokLabel = t => t.f === 'typ' ? (typeOf(t.v)?.[2] || t.v) : t.v.toUpperCase();
const tokKey = () => TOK.map(t => t.f + ':' + t.v).join(' ');
/** "typ:uppgift " eller "projekt:JF5 " i fältet blir en bricka. */
function eatTokens(inp) {
  const re = /(?:^|\s)(typ|projekt|p):(\S+)\s/i; let m, hit = false;
  while ((m = inp.value.match(re))) {
    const f = /^p$/i.test(m[1]) ? 'projekt' : m[1].toLowerCase(), v = f === 'typ' ? (typeOf(m[2])?.[0] || m[2].toLowerCase()) : m[2].replace(/^#/, '');
    TOK = TOK.filter(t => !(t.f === f && (f === 'typ' || t.v === v))).concat({ f, v });
    inp.value = inp.value.replace(m[0], ' ').replace(/^\s+/, ''); hit = true;
  }
  return hit;
}
function applyTok(list) {
  const typ = TOK.find(t => t.f === 'typ'), prj = TOK.filter(t => t.f === 'projekt').map(t => norm(t.v));
  return list.filter(x => {
    if (typ) { const T = typeOf(typ.v); if (!T || x.k !== T[1]) return false; }
    if (prj.length) { const hay = norm(x.t + ' ' + (x.s || '') + ' ' + (x.body || '')); if (!prj.every(p => hay.includes(p))) return false; }
    return true;
  });
}
const qList = k => store.get(k, []);
function remember(q) {
  if (!q && !TOK.length) return;
  const e = { q, tok: TOK.slice() }, key = JSON.stringify(e);
  store.set('p_recent', [e, ...qList('p_recent').filter(x => JSON.stringify(x) !== key)].slice(0, 8));
}
const qText = e => [...(e.tok || []).map(t => t.f + ':' + tokLabel(t)), e.q].filter(Boolean).join(' ');

function drawChrome() {
  const box = $('#palette'); box.dataset.mode = MODE; box.classList.toggle('mac', mac());
  box.querySelectorAll('[data-pmode]').forEach(b => b.classList.toggle('on', b.dataset.pmode === MODE));
  $('#pIc').innerHTML = icon(MODE === 'sok' ? 'search' : MODE === 'fanga' ? 'plus' : 'spark', 16);
  if (mac()) $('#pInput').placeholder = MAC.PH[MODE]; else $('#pInput').placeholder = MODE === 'sok' ? 'Sök i KC, Drive och mejl…' : MODE === 'fanga' ? 'Fånga en tanke, uppgift eller händelse…' : 'Fråga Claude om din dag, dina projekt, mejl…';
  $('#pToks').innerHTML = MODE === 'sok' ? TOK.map((t, i) => `<button type="button" class="ptok" data-tokdel="${i}" title="Ta bort filtret"><small>${t.f}</small>${esc(tokLabel(t))}<i>×</i></button>`).join('') : '';
  const typ = TOK.find(t => t.f === 'typ')?.v;
  $('#pFilt').innerHTML = MODE === 'sok' ? `<button type="button" data-ptyp="" class="${typ ? '' : 'on'}">Allt</button>` + TYPES.map(([v, , l, ic]) => `<button type="button" data-ptyp="${v}" class="${typ === v ? 'on' : ''}">${icon(ic, 13)}${l}</button>`).join('') : '';
  const q = $('#pInput').value.trim(), saved = qList('p_saved');
  const isSaved = saved.some(e => e.q === q && JSON.stringify(e.tok || []) === JSON.stringify(TOK));
  $('#pSave').hidden = MODE !== 'sok' || (!q && !TOK.length); $('#pSave').textContent = isSaved ? '★' : '☆'; $('#pSave').classList.toggle('on', isSaved);
  const row = (e, i, kind) => `<button type="button" class="pq" data-pq="${kind}:${i}">${icon(kind === 'saved' ? 'star' : 'clock', 13)}<span>${esc(qText(e))}</span></button>`;
  $('#pSide').innerHTML = MODE !== 'sok' ? '' : `<div class="pgrp">Sparade sökningar</div>${saved.length ? saved.map((e, i) => row(e, i, 'saved')).join('') : '<p class="pq-empty">Tryck ☆ i sökfältet för att spara en sökning.</p>'}
    <div class="pgrp">Senaste sökningar</div>${qList('p_recent').map((e, i) => row(e, i, 'recent')).join('') || '<p class="pq-empty">Inga än.</p>'}`;
}

function draw() {
  drawChrome();
  const q = $('#pInput').value;
  if (mac() && MODE !== 'sok') { items = []; $('#pResults').innerHTML = MODE === 'fanga' ? MAC.nyHtml(q) : MAC.claudeHtml(); $('#pSide').innerHTML = MODE === 'fanga' ? MAC.nySida() : MAC.claudeSida(); MAC.efter(MODE); return fot(); }
  if (MODE === 'fanga') {
    items = q.trim() ? [{ k: 'Fånga', t: q.trim(), s: CAP.hint ? CAP.hint(q.trim()) : 'Uppgift i inkorgen', go: () => import('./views/idag.js').then(m => m.captureRaw(q.trim())) }] : [];
    $('#pResults').innerHTML = items.length ? `<div class="pres on" data-i="0"><span class="k"><i class="pk-ic pk-cmd">⌘</i>Fånga</span><span class="t">${esc(items[0].t)}</span><span class="s">${esc(items[0].s)}</span></div>`
      : `<p class="pempty">Skriv det du vill komma ihåg. Datum, tid och #projekt förstås ("ring Folke fre 10 #KOP"). ↵ sparar.</p>`;
    return;
  }
  if (MODE === 'claude') {
    items = q.trim() ? [{ k: 'Claude', t: q.trim(), s: 'Fråga Claude', go: () => import('./claude.js').then(m => m.ask(q.trim())) }] : [];
    $('#pResults').innerHTML = items.length ? `<div class="pres on" data-i="0"><span class="k"><i class="pk-ic pk-cl">${icon('spark', 13)}</i>Claude</span><span class="t">${esc(items[0].t)}</span><span class="s">↵ fråga</span></div>`
      : `<p class="pempty">Claude ser din kalender, dina uppgifter och projekt. Till exempel "vad behöver jag förbereda inför veckan?"</p>`;
    return;
  }
  remoteSearch(q);
  const typ = TOK.find(t => t.f === 'typ');
  const skipRemote = typ && !['mejl', 'drive'].includes(typ.v);
  let raw = (q.trim() || TOK.length) ? search(q.trim() || ' ') : search(q);
  if (!q.trim() && TOK.length) { idx ||= index(); raw = idx.map(x => ({ ...x })); }
  if (skipRemote) raw = raw.filter(x => x.k !== 'Drive' && x.k !== 'Mejl');
  items = TOK.length ? applyTok(raw.filter(x => x.k !== 'Fånga' && x.k !== 'Claude')).slice(0, 40) : raw;
  sel = Math.min(sel, Math.max(0, items.length - 1));
  let last = null;
  $('#pResults').innerHTML = items.map((x, i) => {
    const g = !q.trim() && !TOK.length && x.k !== last ? `<div class="pgrp">${x.k === 'Kommando' ? 'Gör' : x.k === 'Fil' ? 'Senaste filer' : 'Senast öppnat'}</div>` : q.trim() && (x.k === 'Drive' || x.k === 'Mejl') && x.k !== last ? `<div class="pgrp">${x.k === 'Drive' ? 'I Drive' : 'I mejlen'}</div>` : '';
    last = x.k;
    if (mac()) return g + MAC.rad(x, i, i === sel, mark(x.t, q.startsWith('>') ? '' : q));
    return g + `<div class="pres ${i === sel ? 'on' : ''}" data-i="${i}"><span class="k">${x.k === 'Fånga' ? '<i class="pk-ic pk-cmd">⌘</i>' : x.k === 'Claude' ? `<i class="pk-ic pk-cl">${icon('spark', 13)}</i>` : ''}${esc(x.k)}</span><span class="t">${mark(x.t, q.startsWith('>') ? '' : q)}</span><span class="s">${esc(x.s || '')}</span></div>`;
  }).join('') + (REMOTE.busy && REMOTE.q === q.trim() && !skipRemote ? `<div class="pgrp">Söker i Drive och mejl…</div>` : '') || `<p class="pempty">Inget hittades. Skriv &gt; för kommandon.</p>`;
  $('#pResults').querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  if (mac() && (q.trim() || TOK.length) && items[sel]) $('#pSide').innerHTML = MAC.sida(items[sel], REMOTE.items);
  fot();
}
function fot() { if (mac()) $('#palette .phint').innerHTML = MAC.fot(MODE); }

function choose(i) {
  const x = items[i]; if (!x) return;
  if (mac() && MODE === 'sok' && x.k === 'Fånga') return setMode('fanga');
  if (mac() && MODE === 'sok' && x.k === 'Claude') return fraga(x.t);
  if (MODE === 'sok' && x.k !== 'Kommando') remember($('#pInput').value.trim());
  close();
  x.go();
  if (!['Kommando', 'Drive', 'Mejl', 'Fil', 'Fånga', 'Claude'].includes(x.k)) setTimeout(() => {
    const r = store.get('recent', []).filter(y => y.hash !== location.hash);
    r.unshift({ k: x.k, t: x.t, s: x.s, hash: location.hash });
    store.set('recent', r.slice(0, 6));
  }, 50);
}

/** Öppnar fönstret. mode: 'sok' (standard), 'fanga' eller 'claude'. */
export function openPalette(prefix = '', mode = 'sok') {
  if (isMob() && mode === 'sok' && !prefix) return import('./mob/sok.js').then(m => m.oppnaSok(true));
  idx = null; MODE = mode; TOK = []; if (mac()) MAC.nollstall(mode);
  $('#palette').hidden = false;
  const i = $('#pInput'); i.value = prefix; sel = 0; draw(); setTimeout(() => i.focus(), 10);
}
/** Claude svarar inne i rutan på Mac. Utan nyckel öppnas Claude-appen som förut. */
function fraga(q) { if (!q) return; setMode('claude'); $('#pInput').value = ''; MAC.fraga(q); }
MAC.koppla({ rita: () => { if (!$('#palette').hidden) draw(); }, stang: () => close(), lage: m => setMode(m), fraga, text: v => { const i = $('#pInput'); if (v !== undefined) i.value = v; return i.value; }, oppna: () => !$('#palette').hidden, mode: () => MODE });
function close() { $('#palette').hidden = true; }
function setMode(m) { MODE = m; sel = 0; draw(); $('#pInput').focus(); }

$('#pInput').addEventListener('input', e => { if (MODE === 'sok') eatTokens(e.target); sel = 0; draw(); });
$('#pInput').addEventListener('keydown', e => {
  const inp = e.target;
  if (mac() && MODE !== 'sok' && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (MODE === 'fanga') return MAC.nySpara(e.metaKey || e.ctrlKey); return fraga(inp.value.trim()); }
  if (mac() && MODE === 'sok' && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); return fraga(inp.value.trim()); }
  if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); draw(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
  else if (e.key === 'Tab') { e.preventDefault(); const M = ['sok', 'fanga', 'claude']; setMode(M[(M.indexOf(MODE) + (e.shiftKey ? 2 : 1)) % 3]); }
  else if (e.key === 'Backspace' && !inp.value && TOK.length && MODE === 'sok') { e.preventDefault(); TOK.pop(); draw(); }
  else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); const q = inp.value.trim(); if (q) { close(); import('./claude.js').then(m => m.ask(q)); } }
  else if (e.key === 'Enter') { e.preventDefault(); if (MODE === 'sok' && eatTokens(Object.assign(inp, { value: inp.value + ' ' }))) { inp.value = inp.value.trim(); draw(); return; } inp.value = inp.value.replace(/ $/, ''); choose(sel); }
  else if (e.key === 'Escape') { e.preventDefault(); close(); }
});
// Esc stänger även när markören inte står i sökrutan (till exempel efter ett tryck på "Gör det").
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented && !$('#palette').hidden && !document.querySelector('dialog[open]')) { e.preventDefault(); close(); } });
$('#pResults').addEventListener('click', e => { const r = e.target.closest('[data-i]'); if (r) choose(Number(r.dataset.i)); });
$('#palette').addEventListener('click', e => {
  if (e.target.id === 'palette' && !(mac() && MAC.skrivet(MODE)) || e.target.closest('[data-pclose]')) return close();
  if (mac() && MAC.klick(e, () => choose(sel))) return;
  const m = e.target.closest('[data-pmode]'); if (m) return setMode(m.dataset.pmode);
  const d = e.target.closest('[data-tokdel]'); if (d) { TOK.splice(Number(d.dataset.tokdel), 1); draw(); return $('#pInput').focus(); }
  const t = e.target.closest('[data-ptyp]'); if (t) { TOK = TOK.filter(x => x.f !== 'typ'); if (t.dataset.ptyp) TOK.push({ f: 'typ', v: t.dataset.ptyp }); sel = 0; draw(); return $('#pInput').focus(); }
  const q = e.target.closest('[data-pq]'); if (q) { const [k, i] = q.dataset.pq.split(':'); const ent = qList(k === 'saved' ? 'p_saved' : 'p_recent')[+i]; if (ent) { TOK = (ent.tok || []).slice(); $('#pInput').value = ent.q || ''; sel = 0; draw(); $('#pInput').focus(); } return; }
  if (e.target.closest('#pSave')) {
    const ent = { q: $('#pInput').value.trim(), tok: TOK.slice() }, key = JSON.stringify(ent), list = qList('p_saved');
    store.set('p_saved', list.some(x => JSON.stringify(x) === key) ? list.filter(x => JSON.stringify(x) !== key) : [ent, ...list].slice(0, 12));
    toast(list.some(x => JSON.stringify(x) === key) ? 'Sökningen borttagen' : 'Sökningen sparad'); draw();
  }
});

// ---------- iPhone: svep nedåt från mitten av skärmen öppnar sök i alla vyer (som MailPro) ----------
// Bara när sidan står överst, så att vanlig rullning inte störs. Ett drag högst upp (översta fjärdedelen) gör det det alltid gjort.
(() => {
  if (!matchMedia('(hover: none) and (pointer: coarse)').matches) return;
  let y0 = null, x0 = 0, ok = false;
  document.addEventListener('touchstart', e => {
    const t = e.touches[0]; y0 = null; if (e.touches.length !== 1 || !$('#palette').hidden || document.querySelector('dialog[open]')) return;
    const h = innerHeight; if (t.clientY < h * .25 || t.clientY > h * .75) return;
    if ((document.scrollingElement?.scrollTop || 0) > 2) return;
    if (e.target.closest('input, textarea, [contenteditable], .tabs, .kne-doc, .kpv, canvas, .dk-stage, .ag-list, [data-noswipe]')) return;
    let el = e.target; while (el && el !== document.body) { if (el.scrollHeight > el.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollTop > 2) return; el = el.parentElement; }
    y0 = t.clientY; x0 = t.clientX; ok = false;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (y0 == null) return; const t = e.touches[0], dy = t.clientY - y0, dx = Math.abs(t.clientX - x0);
    if (dx > 30 || dy < -10) { y0 = null; return; }
    if (dy > 70 && dx < dy / 2) ok = true;
  }, { passive: true });
  document.addEventListener('touchend', () => { if (y0 != null && ok) openPalette(); y0 = null; ok = false; }, { passive: true });
})();
