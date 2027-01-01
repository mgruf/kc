/* KC – Claude-panelen. Ser det du tittar på, svarar i KC (via Apps Script) och föreslår saker du själv väljer att lägga in.
   Utan API-nyckel, och alltid i privatläget, öppnas frågan i Claude-appen i stället – privat text skickas aldrig via jobbkontot. */
import { S, api, $, esc, toast, refresh, emit, todayStr, dayLabel, claudeUrl, sources } from './core.js';
import { icon } from './icons.js';
import { underlag, giltig, beskriv, utfor } from './assist.js';

let ctxFn = () => ({ label: '', text: '' });
export const setContextProvider = f => { ctxFn = f; };

/** Telefonen ritar sin egen ruta (js/mob/claude.js): { pa(), oppna(), rita(), stang() }. */
export const MOBIL = {};
export const T = { msgs: [], pinned: null, busy: false, open: false };
export const SUGGEST = {
  idag: [['Planera min dag', 'Lägg upp ett realistiskt upplägg för resten av dagen utifrån kalendern och det som brinner. Föreslå tidsblock.'], ['Vad ska jag ta först?', 'Vilka tre saker ska jag ta först, och varför? Kort.'], ['Vad kan jag släppa?', 'Vad av det här kan jag stryka, skjuta på eller lämna över till någon annan? Var konkret.']],
  kalender: [['Hitta luft i veckan', 'Var finns sammanhängande tid för eget arbete den här veckan? Föreslå tidsblock.'], ['Vad krockar?', 'Finns det krockar eller för täta dagar? Vad skulle du flytta?']],
  uppgifter: [['Sortera listan', 'Gruppera uppgifterna efter vad som är brådskande, viktigt och kan vänta. Kort.'], ['Bryt ner det största', 'Välj den uppgift som verkar störst eller otydligast och bryt ner den i konkreta steg som uppgifter.'], ['Vad kan lämnas över?', 'Vilka uppgifter passar att delegera, och till vilken roll?']],
  projekt: [['Var står projektet?', 'Sammanfatta läget i projektet på fem rader: var vi är, vad som är nära, vad som är risk.'], ['Vad saknas?', 'Vad borde finnas här men saknas – uppgifter, beslut, personer eller datum?'], ['Nästa steg', 'Föreslå de närmaste stegen som uppgifter med datum.']],
  mote: [['Förbered mötet', 'Förbered mig: syfte, tre punkter jag bör driva, och frågor att få svar på.'], ['Följ upp', 'Föreslå uppföljande uppgifter efter mötet.']],
  person: [['Vad är öppet?', 'Vad har jag öppet med den här personen, och vad bör jag ta upp nästa gång?'], ['Skriv ett utkast', 'Skriv ett kort mejlutkast till personen om det som är mest aktuellt.']],
  vecka: [['Sammanfatta veckan', 'Sammanfatta veckan kort: vad blev gjort, vad hänger kvar, vad är viktigast nästa vecka.']],
  _item: [['Bryt ner i steg', 'Bryt ner det här i konkreta steg som uppgifter.'], ['Skriv ett utkast', 'Skriv ett kort utkast (mejl eller meddelande) som för det här framåt.'], ['Vad behöver jag veta?', 'Vad är oklart här, och vad behöver jag bestämma?']],
};

export const ctx = () => T.pinned || ctxFn();
export const canApi = () => S.mode !== 'privat' && !T.pinned?.privat && !!S.data?.claude && !!sources()[0]?.url;

export function md(s) {
  const lines = esc(s).split('\n'); let out = '', list = null;
  const inl = x => x.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const close = () => { if (list) { out += `</${list}>`; list = null; } };
  for (const l of lines) {
    const b = /^\s*[-•*]\s+(.*)/.exec(l), n = /^\s*\d+[.)]\s+(.*)/.exec(l), h = /^#{1,4}\s+(.*)/.exec(l);
    if (b || n) { const k = b ? 'ul' : 'ol'; if (list !== k) { close(); out += `<${k}>`; list = k; } out += `<li>${inl((b || n)[1])}</li>`; continue; }
    close();
    if (h) out += `<h5>${inl(h[1])}</h5>`; else if (l.trim()) out += `<p>${inl(l)}</p>`;
  }
  close(); return out;
}
export function split(text) {
  const m = /```kc\s*([\s\S]*?)```/.exec(text); let acts = [];
  if (m) { try { const j = JSON.parse(m[1]); if (Array.isArray(j)) acts = j.filter(giltig).slice(0, 8).map(a => ({ ...a, b: beskriv(a) })); } catch {} }
  return { body: text.replace(/```kc[\s\S]*?(```|$)/, '').trim(), acts };
}
const SORT = { task: 'Uppgift', event: 'Tidsblock', draft: 'Utkast', update: 'Ändra', done: 'Klar' };
const actHtml = (a, mi, ai) => `<div class="cl-act ${a.done ? 'done' : ''}" data-act="${mi}:${ai}"><span class="cl-ak">${SORT[a.type]}</span>
    <div class="cl-at"><b>${esc(a.b.titel)}</b>${a.type === 'draft' ? `<div class="cl-draft">${esc(a.b.text)}</div>` : `<small>${esc(a.b.text)}</small>`}</div>
    <button data-do>${a.done ? (a.angra ? 'Ångra' : 'Klart') : a.type === 'draft' ? 'Kopiera' : a.type === 'task' || a.type === 'event' ? 'Lägg till' : 'Gör det'}</button></div>`;

let DOCK = null;
export const setDockProvider = fn => { DOCK = fn; };
const TABS = [['claude', 'Claude', 'spark'], ['dag', 'Dagen', 'calendar'], ['vantar', 'Väntar', 'clock']];
const tabsHtml = () => `<div class="dk-tabs" role="tablist">${TABS.map(([k, l, ic]) => `<button class="${T.tab === k ? 'on' : ''} ${k === 'claude' ? 'cl-t' : ''}" data-tab="${k}" role="tab">${icon(ic, 14)}${l}</button>`).join('')}</div>`;
function draw() {
  if (MOBIL.pa?.()) return MOBIL.rita();
  const el = $('#cl'); if (!el) return;
  T.tab ||= 'claude';
  if (T.tab !== 'claude' && DOCK) {
    el.innerHTML = `<header>${tabsHtml()}<span class="sp"></span><button data-close title="Stäng (C)">${icon('x', 16)}</button></header><div class="dk-body">${DOCK(T.tab)}</div>`;
    return;
  }
  const c = ctx(), view = S.route.view;
  const sug = T.pinned ? SUGGEST._item : (SUGGEST[view] || SUGGEST[view === 'anteckning' ? '_item' : 'idag']);
  const thread = T.msgs.map((m, mi) => {
    if (m.role === 'user') return `<div class="cl-u">${esc(m.show || m.content)}</div>`;
    const { body, acts } = m.parsed ||= split(m.content);
    return `<div class="cl-a">${md(body)}${acts.length ? `<div class="cl-acts">${acts.map((a, ai) => actHtml(a, mi, ai)).join('')}${acts.filter(a => a.type !== 'draft' && !a.done).length > 1 ? `<button class="cl-all" data-all="${mi}">Gör alla</button>` : ''}</div>` : ''}</div>`;
  }).join('');
  const note = S.mode === 'privat' ? 'I privatläget svarar Claude inte här – frågan öppnas i Claude-appen, så att privat text inte går via jobbkontot.'
    : !S.data?.claude ? 'Lägg in en API-nyckel så svarar Claude direkt här. Tills dess öppnas frågan i Claude-appen. <button data-opensetup>Koppla Claude</button>' : '';
  el.innerHTML = `<header>${tabsHtml()}<span class="sp"></span>
      ${T.msgs.length ? `<button data-new title="Börja om">${icon('refresh', 16)}</button>` : ''}<button data-close title="Stäng (C)">${icon('x', 16)}</button></header>
    <div class="cl-ctx">${T.pinned ? `<span class="cl-pin">${esc(c.label)}<button data-unpin aria-label="Släpp">×</button></span>` : `<span>Ser: ${esc(c.label || 'KC')}</span>`}</div>
    <div class="cl-body" id="clBody">
      ${thread || `<div class="cl-empty"><p class="cl-hi">Vad vill du ha hjälp med?</p><p class="cl-sub">Jag ser det du har framför dig och föreslår – du väljer vad som läggs in.</p></div>`}
      ${T.busy ? '<div class="cl-a cl-wait"><i></i><i></i><i></i></div>' : ''}
      ${!T.busy ? `<div class="cl-sug">${sug.map(([l], i) => `<button data-sug="${i}">${esc(l)}</button>`).join('')}</div>` : ''}
      ${note ? `<p class="cl-note">${note}</p>` : ''}
    </div>
    <form class="cl-form"><textarea rows="1" placeholder="Fråga om det du ser" aria-label="Fråga Claude"></textarea><button aria-label="Skicka">${icon('up', 16)}</button></form>
    <a class="cl-ext" data-ext target="_blank" rel="noopener" href="${esc(extUrl())}">Fortsätt i Claude-appen ${icon('out', 12)}</a>`;
  const body = $('#clBody'); body.scrollTop = body.scrollHeight;
  const ta = el.querySelector('textarea');
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 140) + 'px'; });
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); el.querySelector('form').requestSubmit(); } if (e.key === 'Escape') close(); e.stopPropagation(); });
  el.querySelector('form').onsubmit = e => { e.preventDefault(); const v = ta.value.trim(); if (v) ask(v); };
  el._sug = sug;
}
export const extUrl = q => claudeUrl(ctx().text + (T.msgs.length ? '\n\nHittills:\n' + T.msgs.map(m => (m.role === 'user' ? 'Jag: ' : 'Claude: ') + m.content).join('\n').slice(-3000) : '') + (q ? '\n\nFråga: ' + q : ''));

/** Reglerna och listorna först, sedan det han tittar på. Kod.gs kapar vid 24 000 tecken. */
const underlagFor = () => { const c = ctx(); return `${T.pinned ? 'DET HAN FRÅGAR OM:\n' : `Han tittar på: ${c.label || 'KC'}.\n`}${T.pinned || !/^(idag|inkorg|uppgifter|mer)$/.test(S.route.view) ? String(c.text || '').slice(0, 5000) : ''}\n\n${underlag()}`; };
export async function ask(q, show) {
  if (T.busy) return;
  if (!T.open) open();
  if (T.tab !== 'claude') { T.tab = 'claude'; draw(); }
  if (!canApi()) { window.open(extUrl(q), '_blank', 'noopener'); return; }
  T.msgs.push({ role: 'user', content: q, show }); T.busy = true; draw();
  try {
    const r = await api('claude', { context: underlagFor(), messages: T.msgs.map(m => ({ role: m.role, content: m.content })) }, true);
    T.msgs.push({ role: 'assistant', content: r.text || '(tomt svar)' });
  } catch (e) {
    T.msgs.pop();
    toast(e.message === 'nokey' ? 'Claude är inte kopplad – lägg in nyckeln under Koppla källor' : 'Claude svarade inte – ' + e.message);
  }
  T.busy = false; draw(); $('#cl textarea')?.focus();
}

/** Utför ett förslag, eller ångrar det om det redan är gjort. */
export async function doAct(mi, ai) {
  const a = T.msgs[mi]?.parsed?.acts[ai]; if (!a || a.busy || (a.done && !a.angra)) return;
  a.busy = true;
  try {
    if (a.done) { await a.angra(); a.done = false; a.angra = null; toast('Ångrat'); }
    else if (a.type === 'draft') { await navigator.clipboard.writeText((a.title ? a.title + '\n\n' : '') + (a.text || '')); toast('Kopierat'); a.done = true; }
    else { a.angra = await utfor(a); a.done = true; }
  } catch (e) { toast('Gick inte, ' + e.message); }
  a.busy = false;
}

export function open(pin) {
  if (pin) { T.pinned = pin; T.tab = 'claude'; }
  if (MOBIL.pa?.()) { T.open = true; return MOBIL.oppna(); }
  T.open = true; document.body.classList.add('cl-open'); $('#cl').hidden = false; draw();
  if (window.matchMedia('(min-width: 900px)').matches) setTimeout(() => $('#cl textarea')?.focus(), 30);
}
export function close() { if (MOBIL.pa?.()) { T.open = false; return MOBIL.stang(); } T.open = false; document.body.classList.remove('cl-open'); $('#cl').hidden = true; }
export const toggle = () => T.open ? close() : open();
export const isOpen = () => T.open;
export const redraw = () => { if (T.open && !T.busy && document.activeElement?.closest?.('#cl') == null) draw(); };

export function initClaude() {
  document.body.insertAdjacentHTML('beforeend', '<aside id="cl" class="cl" hidden aria-label="Claude"></aside>');
  const el = $('#cl');
  el.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.matches('[data-close]')) { close(); try { localStorage.setItem('kc_dock', 'false'); } catch {} document.querySelector('[data-tbpanel]')?.classList.remove('on'); return; }
    if (b.matches('[data-tab]')) { T.tab = b.dataset.tab; return draw(); }
    if (b.matches('[data-new]')) { T.msgs = []; T.pinned = null; return draw(); }
    if (b.matches('[data-unpin]')) { T.pinned = null; return draw(); }
    if (b.matches('[data-sug]')) { const s = el._sug[+b.dataset.sug]; return ask(s[1], s[0]); }
    if (b.matches('[data-do]')) { const [mi, ai] = b.closest('[data-act]').dataset.act.split(':').map(Number); await doAct(mi, ai); draw(); return refresh(); }
    if (b.matches('[data-all]')) { const mi = +b.dataset.all; const acts = T.msgs[mi].parsed.acts; for (let i = 0; i < acts.length; i++) if (acts[i].type !== 'draft' && !acts[i].done) await doAct(mi, i); toast('Gjort'); draw(); return refresh(); }
  });
  // Alla "Fråga Claude"-länkar i KC öppnar panelen med just den saken som sammanhang.
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="https://claude.ai/new?q="]'); if (!a || a.hasAttribute('data-ext') || e.metaKey || e.ctrlKey) return;
    e.preventDefault(); e.stopPropagation();
    if (a.id === 'claudeBtn') return toggle();
    let text = ''; try { text = decodeURIComponent(new URL(a.href).searchParams.get('q') || '').replace(/^Från KC \([^)]*\):\n/, '').trim(); } catch {}
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    T.msgs = []; open({ label: text.split('\n')[0].slice(0, 60), text });
  }, true);
}
