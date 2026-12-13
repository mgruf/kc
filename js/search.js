import { icon } from './icons.js';
import { recentFiles, recentCached, kindOf } from './drive.js';
/* Sök och hoppa (⌘K): allt KC vet om, plus kommandon med ">". */
import {
  S, $, esc, go, store, emit, refresh, api, toast, sources, relTime, modeCls, todayStr, shortDate, dayLabel, hhmm, cleanTitle, people, projects, notes, tasks, events, contactOf,
} from './core.js';
import { openTask, openEvent, openAdd, openSetup } from './ui.js';

const COMMANDS = [
  ['Ny uppgift', () => openTask(null, {})],
  ['Ny händelse', () => openEvent(null, null, {})],
  ['Ny anteckning i Notes', () => openAdd('note')],
  ['Skapa dagens dagsanteckning', async () => { try { const r = await api('dailyNote', { date: todayStr() }, true); toast(r.exists ? 'Finns redan' : 'Köad – skapas i Notes inom 5 min'); } catch (e) { toast(e.message); } }],
  ['Ny samling (databas)', () => go('samling/_ny')],
  ['Lägg till person i projekt', () => import('./views/team.js').then(m => m.openTeamAdd({}))],
  ['Läs in manus', () => { const p = projects().find(x => x.cfg); go('projekt/' + encodeURIComponent(p ? p.tag : '') + '/manus'); }],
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
  projects().filter(p => p.cfg || p.tasks.length).forEach(p => out.push({ k: 'Projekt', t: p.name, s: p.tag, body: p.tag, go: () => go('projekt/' + encodeURIComponent(p.tag)), w: 6 }));
  tasks().forEach(t => out.push({ k: 'Uppgift', t: cleanTitle(t.title), s: (t.due ? dayLabel(t.due) + ' · ' : '') + t.list, body: t.notes + ' ' + (t.tags || []).join(' '), go: () => openTask(t.id), w: 4 }));
  [...(S.data?.events || []), ...S.extraEvents].forEach(e => out.push({ k: 'Händelse', t: e.title, s: (e.allDay ? shortDate(e.start) : dayLabel(e.start.slice(0, 10)) + ' ' + hhmm(e.start)) + ' · ' + e.cal, body: (e.location || '') + ' ' + (e.description || ''), go: () => openEvent(e.id, e.start), w: 3 }));
  notes().forEach(n => out.push({ k: 'Anteckning', t: n.title, s: n.folder, body: n.excerpt + ' ' + (n.tags || []).join(' '), go: () => go('anteckning/' + encodeURIComponent(n.id)), w: 3 }));
  people().forEach(p => out.push({ k: 'Person', t: p.name || p.email, s: [p.title, p.org].filter(Boolean).join(', ') || p.email, body: [p.email, ...(p.phones || []), ...(p.labels || [])].join(' '), go: () => go('person/' + encodeURIComponent(p.key)), w: 5 }));
  (S.data?.collections || []).forEach(c => {
    out.push({ k: 'Samling', t: c.name, s: c.rows.length + ' rader', body: '', go: () => go('samling/' + encodeURIComponent(c.name)), w: 5 });
    c.rows.forEach(r => out.push({ k: c.name, t: String(r[c.fields[0]?.name] || '(utan namn)'), s: c.fields.slice(1, 3).map(f => r[f.name]).filter(Boolean).join(' · '), body: Object.values(r).join(' '), go: () => go('samling/' + encodeURIComponent(c.name) + '/' + encodeURIComponent(r._id)), w: 3 }));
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
    const jobs = srcs.flatMap(s => [
      api('driveSearch', { q, max: 8 }, true, s.id).then(r => (r.files || []).map(f => ({ k: 'Drive', t: f.name, s: KIND(f.mime) + ' · ' + shortDate(f.modified.slice(0, 10)) + (srcs.length > 1 ? ' · ' + label(s) : ''), mode: label(s), go: () => window.open(f.url, '_blank', 'noopener'), sc: 1 }))),
      api('mailSearch', { q, max: 6 }, true, s.id).then(r => (r.threads || []).map(t => ({ k: 'Mejl', t: t.subject, s: t.from + ' · ' + shortDate(t.date.slice(0, 10)) + (srcs.length > 1 ? ' · ' + label(s) : ''), mode: label(s), go: () => window.open(t.web, '_blank', 'noopener'), sc: 0 }))),
    ]);
    const rs = await Promise.allSettled(jobs);
    if (REMOTE.q !== q) return;
    REMOTE.items = rs.filter(r => r.status === 'fulfilled').flatMap(r => r.value).filter(x => modeCls(x.mode) !== null)
      .sort((a, b) => (a.k === b.k ? 0 : a.k === 'Drive' ? -1 : 1) || (a.mode === S.mode ? 0 : 1) - (b.mode === S.mode ? 0 : 1));
    REMOTE.busy = false;
    if (!$('#palette').hidden) draw();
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
  const hits = idx.map(x => {
    const T = norm(x.t), B = norm(x.s + ' ' + x.body);
    if (!words.every(w => T.includes(w) || B.includes(w))) return null;
    let sc = x.w;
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
const CAP = {}; import('./views/idag.js').then(m => { CAP.hint = m.captureHint; }).catch(() => {});

function draw() {
  const q = $('#pInput').value;
  remoteSearch(q);
  items = search(q);
  sel = Math.min(sel, Math.max(0, items.length - 1));
  let last = null;
  $('#pResults').innerHTML = items.map((x, i) => {
    const g = !q.trim() && x.k !== last ? `<div class="pgrp">${x.k === 'Kommando' ? 'Gör' : x.k === 'Fil' ? 'Senaste filer' : 'Senast öppnat'}</div>` : q.trim() && (x.k === 'Drive' || x.k === 'Mejl') && x.k !== last ? `<div class="pgrp">${x.k === 'Drive' ? 'I Drive' : 'I mejlen'}</div>` : '';
    last = x.k;
    return g + `<div class="pres ${i === sel ? 'on' : ''}" data-i="${i}"><span class="k">${x.k === 'Fånga' ? '<i class="pk-ic pk-cmd">⌘</i>' : x.k === 'Claude' ? `<i class="pk-ic pk-cl">${icon('spark', 13)}</i>` : ''}${esc(x.k)}</span><span class="t">${mark(x.t, q.startsWith('>') ? '' : q)}</span><span class="s">${esc(x.s || '')}</span></div>`;
  }).join('') + (REMOTE.busy && REMOTE.q === q.trim() ? `<div class="pgrp">Söker i Drive och mejl…</div>` : '') || `<p class="empty" style="padding:12px">Inget hittades. Skriv &gt; för kommandon.</p>`;
  $('#pResults').querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}

function choose(i) {
  const x = items[i]; if (!x) return;
  close();
  x.go();
  if (!['Kommando', 'Drive', 'Mejl', 'Fil'].includes(x.k)) setTimeout(() => {
    const r = store.get('recent', []).filter(y => y.hash !== location.hash);
    r.unshift({ k: x.k, t: x.t, s: x.s, hash: location.hash });
    store.set('recent', r.slice(0, 6));
  }, 50);
}

export function openPalette(prefix = '') {
  idx = null;
  $('#palette').hidden = false;
  const i = $('#pInput'); i.value = prefix; sel = 0; draw(); setTimeout(() => i.focus(), 10);
}
function close() { $('#palette').hidden = true; }

$('#pInput').addEventListener('input', () => { sel = 0; draw(); });
$('#pInput').addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); draw(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
  else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); const q = $('#pInput').value.trim(); if (q) { close(); import('./claude.js').then(m => m.ask(q)); } }
  else if (e.key === 'Enter') { e.preventDefault(); choose(sel); }
  else if (e.key === 'Escape') { e.preventDefault(); close(); }
});
$('#pResults').addEventListener('click', e => { const r = e.target.closest('[data-i]'); if (r) choose(Number(r.dataset.i)); });
$('#palette').addEventListener('click', e => { if (e.target.id === 'palette') close(); });
