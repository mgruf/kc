/* MEJL I KC – förhandsgranska ett mejl och triagera inkorgen med svepkort (som i MailPro).
   Samma design som MailPro v3 (SwipeDeck.swift, ReaderV3.swift, PhoneMailMenu.swift, MessageList.swift):
   svepkort vänster = arkivera, upp = att göra, höger = svara, ned = följ upp. Allt går via Apps Script-actionen mailAct. */
import { api, emit, esc, toast, initials, contactByEmail } from './core.js';
import { icon } from './icons.js';
import { addInboxTask } from './beeper.js';
import { readMail } from './navet.js';

export const HANDLED = new Set();          // mejl som hanterats här, tills inkorgen hämtats på nytt
const key = t => t._src + '|' + t.id;
export const isHandled = t => HANDLED.has(key(t));

const OPS = {
  archive: { label: 'Arkivera', icon: 'archive', done: 'Arkiverat', undo: 'inbox' },
  trash: { label: 'Släng', icon: 'trash', done: 'Slängt', undo: 'untrash' },
  star: { label: 'Stjärna', icon: 'star', done: 'Stjärnmärkt', keep: true },
  task: { label: 'Att göra', icon: 'check', done: 'Uppgift skapad och mejlet arkiverat', undo: 'inbox' },
  followup: { label: 'Följ upp', icon: 'followup', done: 'Följs upp under Väntar på, mejlet arkiverat', undo: 'inbox' },
  reply: { label: 'Svara', icon: 'reply', done: '', keep: true },
};
/** MailPros knappar i läsvyn och svepkortet, i samma ordning och med samma färger (MailPro v3). */
export const MP_ACTS = ['archive', 'task', 'reply', 'followup', 'star', 'trash'];
export { OPS, moreSheet };
/** Länken som öppnar mejlet för att svara: MailPro på Apple-enheter, annars Gmail. */
export const replyHref = t => /Mac|iPhone|iPad/.test(navigator.userAgent) ? 'mailpro://thread/' + t.id : (t.web || t.url || '');
/** Gör om ett snippet/brödtext till läsbar text: inga <https://…>-länkar, inga långa adresser. */
export const cleanMailText = s => String(s || '').replace(/<\s*mailto:([^>\s]+)\s*>/gi, '$1').replace(/<\s*https?:[^>]*>/gi, '').replace(/[ \t]+([.,;:)])/g, '$1').replace(/\bhttps?:\/\/\S{25,}/gi, '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*\n\s*(\n\s*)+/g, '\n\n').trim();
const missing = e => /okänd action/.test(e.message || '');

/** Gör en åtgärd på ett mejl. Returnerar true om det gick. */
export async function mailAct(t, op, quiet = false) {
  const o = OPS[op];
  if (!o.keep) { HANDLED.add(key(t)); emit('render'); }
  try {
    if (op === 'reply') { const h = replyHref(t); if (h) location.href = h; return true; }
    if (op === 'task' || op === 'followup') {
      const notes = [op === 'followup' ? 'Status: Väntar på' : '', `Från ${t.from}${t.fromEmail ? ' <' + t.fromEmail + '>' : ''}`, t.snippet ? `"${cleanMailText(t.snippet).slice(0, 300)}"` : '', `Tråd: ${t.id}`, `Öppna i MailPro: mailpro://thread/${t.id}`, t.web || ''].filter(Boolean).join('\n');
      await addInboxTask(`${op === 'followup' ? 'Följ upp' : 'Mejl'}: ${t.subject}`, notes, t._src);
      await api('mailAct', { id: t.id, op: 'archive' }, true, t._src);
    } else await api('mailAct', { id: t.id, op }, true, t._src);
    if (!quiet && o.done) toast(o.done);
    return true;
  } catch (e) {
    HANDLED.delete(key(t)); emit('render');
    toast(missing(e) ? 'Lägg in den nya Apps Script-koden (mailAct) först.' : 'Gick inte – ' + e.message);
    return false;
  }
}
async function undo(t, op) {
  const u = OPS[op]?.undo; if (!u) return;
  try { await api('mailAct', { id: t.id, op: u }, true, t._src); HANDLED.delete(key(t)); emit('render'); toast('Ångrat'); }
  catch (e) { toast('Kunde inte ångra – ' + e.message); }
}

/* Avatar som MailPro (Avatar.fill): sju färger, pastell med mörk text i mörkt läge, mättad med vit text i ljust.
   Färgen väljs med samma djb2-hash som i MailPro, så en avsändare får samma färg i båda apparna. */
export const avIndex = key => { let h = 5381n; for (const b of new TextEncoder().encode(String(key || '').toLowerCase())) h = ((h << 5n) + h + BigInt(b)) & 0xFFFFFFFFFFFFFFFFn; return Number(h % 7n); };
export const mpAv = (t, size = 38) => { const c = contactByEmail(t.fromEmail); return `<span class="mp-av" style="--avc:var(--avc${avIndex(t.fromEmail || t.from)});--avs:${size}px">${esc(initials(c?.name || t.from))}${t._src ? `<i class="mp-acct ${t._src === 'privat' ? 'priv' : 'jobb'}" title="${t._src === 'privat' ? 'Privat' : 'Jobb'}"></i>` : ''}</span>`; };
const av = t => mpAv(t, 40);
const SV_D = ['Sön', 'Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör'], SV_M = ['jan', 'feb', 'mars', 'apr', 'maj', 'juni', 'juli', 'aug', 'sep', 'okt', 'nov', 'dec'];
/** Tiden i listan som MailPro (mailListFormat): 11:35, Igår, Mån, 3 dec, 3 dec 2025. */
export function mailTime(iso) {
  if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return '';
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()), now = new Date(), n = Math.round((day(now) - day(d)) / 864e5);
  if (n <= 0) return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  if (n === 1) return 'Igår';
  if (n < 7) return SV_D[d.getDay()];
  return `${d.getDate()} ${SV_M[d.getMonth()]}${d.getFullYear() === now.getFullYear() ? '' : ' ' + d.getFullYear()}`;
}
/** Datumrubriken i listan (MailDateSections): Idag, Igår, Denna vecka, Tidigare. */
export function mailDay(iso) {
  const d = new Date(iso); if (isNaN(d)) return 'Tidigare';
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()), n = Math.round((day(new Date()) - day(d)) / 864e5);
  return n <= 0 ? 'Idag' : n === 1 ? 'Igår' : n < 7 ? 'Denna vecka' : 'Tidigare';
}
const who = t => esc(contactByEmail(t.fromEmail)?.name || t.from);
const frameDoc = html => `<!doctype html><html><head><meta charset="utf-8"><base target="_blank">
<meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;background:#fff;color:#1C1C1E;font:400 16px/1.55 -apple-system,'Inter',system-ui,sans-serif;overflow-wrap:break-word}body{padding:4px 2px 24px}img{max-width:100%;height:auto}table{max-width:100%!important}a{color:#0A66D8}</style></head><body>${html}</body></html>`;
function fit(fr) {
  const set = () => { try { fr.style.height = Math.max(240, fr.contentDocument.documentElement.scrollHeight + 8) + 'px'; } catch {} };
  fr.addEventListener('load', () => { set(); setTimeout(set, 500); setTimeout(set, 1500); });
}
async function loadBody(t, box) {
  box.innerHTML = '<p class="mv-wait">Hämtar mejlet …</p>';
  try {
    const r = await readMail(t.id, t._src);
    box.innerHTML = '<iframe class="mv-frame" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" title="Mejlet"></iframe>';
    const fr = box.querySelector('iframe'); fit(fr); fr.srcdoc = frameDoc(r.html || `<p>${esc(t.snippet)}</p>`);
  } catch (e) { box.innerHTML = `<p class="mv-wait">${esc(t.snippet || '')}</p><p class="mv-wait">${missing(e) ? '' : 'Kunde inte hämta hela mejlet.'}</p>`; }
}
/** Mejlets text, läsbar på kortet (som i MailPro): HTML görs om till stycken, länkar och spårning tas bort. */
const TEXT = new Map();
function htmlText(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  doc.querySelectorAll('style,script,head,title,img,svg,[hidden],[style*="display:none"],[style*="display: none"]').forEach(n => n.remove());
  doc.querySelectorAll('br').forEach(n => n.replaceWith('\n'));
  doc.querySelectorAll('div,tr,li').forEach(n => n.append('\n'));
  doc.querySelectorAll('p,h1,h2,h3,h4,table,blockquote,ul,ol').forEach(n => n.append('\n\n'));
  return cleanMailText((doc.body?.textContent || '').replace(/\u00a0/g, ' ').split('\n').map(x => x.trim()).join('\n'));
}
async function mailText(t) {
  const k = key(t); if (TEXT.has(k)) return TEXT.get(k);
  const p = readMail(t.id, t._src).then(r => htmlText(r.html || r.text || t.snippet)).catch(() => cleanMailText(t.snippet));
  TEXT.set(k, p); return p;
}
const paras = txt => esc(txt.slice(0, 2400)).split(/\n{2,}/).map(x => `<p>${x.replace(/\n/g, '<br>')}</p>`).join('') + (txt.length > 2400 ? '<p class="mv-wait">… tryck för hela mejlet</p>' : '');
/* Läsvyns rad (ReaderDock i MailPro): Svara (ifylld) · Arkivera · Att göra · Stjärna · Släng · Mer. */
const DOCK = ['reply', 'archive', 'task', 'star', 'trash'];
const actBar = () => `<nav class="mp-dock">${DOCK.map(op => `<button class="mp-di mp-${op}" data-mv="${op}"><i>${icon(OPS[op].icon, 18)}</i><span>${OPS[op].label}</span></button>`).join('')}<button class="mp-di mp-more" data-mvmore><i>${icon('dots', 18)}</i><span>Mer</span></button></nav>`;

/** Förhandsgranska ett mejl i ett ark. */
export function openMail(t) {
  document.querySelector('dialog.mv')?.remove();
  const d = document.createElement('dialog'); d.className = 'mv';
  d.innerHTML = `<div class="mv-in">
    <header class="mv-h">${av(t)}<div class="mv-who"><b>${who(t)}</b><span>${esc([t.fromEmail, mailTime(t.date)].filter(Boolean).join(' · '))}</span></div>
      <button class="qb icon" data-mvclose aria-label="Stäng">${icon('x', 16)}</button></header>
    <h2 class="mv-sub">${esc(t.subject || '(Inget ämne)')}</h2>
    <div class="mv-body"></div>
    <footer class="mv-foot">${actBar()}</footer></div>`;
  document.body.appendChild(d); d.showModal();
  const close = () => { d.close(); d.remove(); };
  d.querySelector('[data-mvclose]').onclick = close;
  d.addEventListener('click', e => { if (e.target === d) close(); });
  d.querySelectorAll('[data-mv]').forEach(b => b.onclick = async () => {
    const op = b.dataset.mv; if (!OPS[op].keep) close();
    const ok = await mailAct(t, op, true);
    if (ok) undoToast(t, op);
    if (ok && OPS[op].keep) b.classList.add('on');
  });
  d.querySelector('[data-mvmore]').onclick = e => moreSheet(t, e.currentTarget, d, op => { if (op === 'followup') { close(); mailAct(t, 'followup', true).then(ok => ok && undoToast(t, 'followup')); } });
  loadBody(t, d.querySelector('.mv-body'));
  if (t.unread) api('mailAct', { id: t.id, op: 'read' }, true, t._src).catch(() => {});
}
function undoToast(t, op) {
  if (!OPS[op].undo) { toast(OPS[op].done); return; }
  document.querySelector('.mv-undo')?.remove();
  const u = document.createElement('div'); u.className = 'mv-undo';
  u.innerHTML = `<span>${OPS[op].done}</span><button>Ångra</button>`;
  document.body.appendChild(u);
  u.querySelector('button').onclick = () => { u.remove(); undo(t, op); };
  setTimeout(() => u.remove(), 5000);
}

/* "Mer" som i MailPro: rutor med färgad ikon och namn (SwipeDeck › Mer, PhoneMailMenu › Mer). */
function moreSheet(t, b, host, pick, extra = []) {
  host.querySelector('.mp-more-sheet')?.remove();
  const items = [...extra,
    ['followup', 'followup', 'Följ upp', 'purple'],
    t.unread && ['read', 'mail', 'Markera läst', 'sec'],
    t.web && ['gmail', 'out', 'Öppna i Gmail', 'sec'],
    ['mailpro', 'reply', 'Öppna i MailPro', 'orange']].filter(Boolean);
  const m = document.createElement('div'); m.className = 'mp-more-sheet';
  m.innerHTML = `<header><b>Mer</b><button class="mp-x" data-x aria-label="Stäng">${icon('x', 14)}</button></header><div class="mp-more-grid">${items.map(([k, ic, l, c]) => `<button data-m="${k}" style="--tint:var(--mp-${c})"><i>${icon(ic, 15)}</i><span>${l}</span></button>`).join('')}</div>`;
  (host.querySelector('.dk-in, .mv-in') || host).appendChild(m);
  const off = e => { if (!m.contains(e.target) && e.target !== b) { m.remove(); document.removeEventListener('pointerdown', off, true); } };
  setTimeout(() => document.addEventListener('pointerdown', off, true));
  m.onclick = e => {
    const x = e.target.closest('[data-m],[data-x]'); if (!x) return; m.remove(); document.removeEventListener('pointerdown', off, true);
    const k = x.dataset.m; if (!k) return;
    if (k === 'gmail') return window.open(t.web, '_blank', 'noopener');
    if (k === 'mailpro') { location.href = 'mailpro://thread/' + t.id; return; }
    if (k === 'read') { t.unread = false; api('mailAct', { id: t.id, op: 'read' }, true, t._src).then(() => { toast('Markerat som läst'); emit('render'); }).catch(e => toast('Gick inte – ' + e.message)); return; }
    pick(k);
  };
}

/* ---------- Svepkort (Gå igenom inkorgen) – MailPros SwipeDeck ---------- */
// Samma riktningar som MailPro (DeckDirection.defaultAction): vänster arkivera, upp att göra, höger svara, ned följ upp.
const DIR = { left: 'archive', up: 'task', right: 'reply', down: 'followup' };
const DECK_BAR = ['archive', 'task', 'reply', 'followup', 'star', 'trash'];
export function openDeck(list) {
  let items = list.filter(t => !isHandled(t)), i = 0; const hist = [];
  if (!items.length) { toast('Inget mejl att gå igenom'); return; }
  document.querySelector('dialog.dk')?.remove();
  const d = document.createElement('dialog'); d.className = 'dk dk3';
  document.body.appendChild(d); d.showModal();
  const close = () => { d.close(); d.remove(); emit('render'); };
  const card = t => `<article class="dk-card" tabindex="0">
      <div class="dk-badge"></div>
      <header class="dk-head">${av(t)}<div class="dk-who"><b>${who(t)}</b><span>${esc([t.fromEmail, mailTime(t.date)].filter(Boolean).join(' · '))}</span></div></header>
      <h2 class="dk-subj">${esc(t.subject || '(Inget ämne)')}</h2>
      <div class="dk-text">${paras(cleanMailText(t.snippet))}</div>
      <p class="dk-hint">Svep åt sidan eller uppåt · tryck för hela tråden</p></article>`;
  const segs = () => { const n = Math.min(items.length, 12), on = Math.min(n, Math.ceil((i + 1) / items.length * n)); return `<div class="dk-segs">${Array.from({ length: n }, (_, k) => `<span class="${k < on ? 'on' : ''}"></span>`).join('')}</div>`; };
  const draw = () => {
    const t = items[i];
    d.innerHTML = `<div class="dk-in">
      <header class="dk-top"><b>Gå igenom inkorgen</b><span class="sp"></span>${t ? `<span class="dk-n">${i + 1} av ${items.length}</span>` : ''}
        ${hist.length ? `<button class="mp-sq" data-dkundo aria-label="Ångra senaste" title="Ångra senaste">${icon('undo', 15)}</button>` : ''}
        <button class="mp-sq" data-dkclose aria-label="Stäng">${icon('x', 15)}</button></header>
      ${t ? segs() : ''}
      <div class="dk-stage">${t ? (items[i + 2] ? '<div class="dk-blank dk-b2"></div>' : '') + (items[i + 1] ? '<div class="dk-blank dk-b1"></div>' : '') + card(t) : `<div class="dk-done">${icon('done', 46)}<h3>Allt genomgånget</h3><button class="mp-pill" data-dkclose>Stäng</button></div>`}</div>
      ${t ? `<nav class="dk-bar">${DECK_BAR.map(op => `<button class="mp-ba mp-${op}" data-dkop="${op}" aria-label="${OPS[op].label}"><i>${icon(OPS[op].icon, 18)}</i><span>${OPS[op].label}</span></button>`).join('')}<button class="mp-ba mp-more" data-dkmore aria-label="Mer"><i>${icon('dots', 18)}</i><span>Mer</span></button></nav>` : ''}</div>`;
    d.querySelectorAll('[data-dkclose]').forEach(b => b.onclick = close);
    d.querySelector('[data-dkundo]')?.addEventListener('click', back);
    d.querySelectorAll('[data-dkop]').forEach(b => b.onclick = () => act(b.dataset.dkop, b));
    d.querySelector('[data-dkmore]')?.addEventListener('click', e => moreSheet(t, e.currentTarget, d, k => { if (k === 'skip') fling('right', 'skip'); else if (k === 'full') full(); else act(k); }, [['skip', 'right', 'Hoppa över', 'sec'], ['full', 'mail', 'Visa hela mejlet', 'blue']]));
    const c = d.querySelector('.dk-card');
    if (c) { drag(c); mailText(t).then(txt => { if (items[i] === t && txt && !c.classList.contains('full')) c.querySelector('.dk-text').innerHTML = paras(txt); }); }
    if (items[i + 1]) mailText(items[i + 1]);   // nästa kort hämtas i förväg
  };
  const flingOf = { archive: 'left', task: 'up', followup: 'down', trash: 'down' };
  function act(op, b) {
    const t = items[i]; if (!t) return;
    if (op === 'star') { b?.classList.toggle('on'); mailAct(t, 'star'); return; }
    if (op === 'reply') { mailAct(t, 'reply'); return; }   // kortet ligger kvar: man svarar i MailPro och kommer tillbaka
    fling(flingOf[op] || 'down', op);
  }
  function full() { const c = d.querySelector('.dk-card'); if (!c) return; c.classList.add('full'); const box = document.createElement('div'); box.className = 'mv-body dk-body'; c.querySelector('.dk-text').replaceWith(box); loadBody(items[i], box); }
  const go = op => { const t = items[i]; hist.push({ i, t, op }); if (op !== 'skip') mailAct(t, op, true); i++; draw(); };
  const fling = (dir, op = DIR[dir]) => {
    if (op === 'reply') return act('reply');
    const c = d.querySelector('.dk-card'); if (!c) return;
    const v = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir] || [0, 1];
    c.style.transition = 'transform .22s ease-in, opacity .22s'; c.style.transform = `translate(${v[0] * 120}vw, ${v[1] * 110}vh) rotate(${v[0] * 12}deg)`; c.style.opacity = '0';
    setTimeout(() => go(op), 200);
  };
  const back = () => { const h = hist.pop(); if (!h) return; i = h.i; if (h.op !== 'skip') undo(h.t, h.op === 'task' || h.op === 'followup' ? 'archive' : h.op); draw(); };
  const BADGE = { left: 'archive', up: 'task', right: 'reply', down: 'followup' };
  function drag(c) {
    let sx = 0, sy = 0, dx = 0, dy = 0, on = false, moved = false; const badge = c.querySelector('.dk-badge');
    const dirOf = () => Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy < 0 ? 'up' : 'down');
    c.addEventListener('pointerdown', e => { if (c.classList.contains('full')) return; on = true; moved = false; sx = e.clientX; sy = e.clientY; dx = dy = 0; c.setPointerCapture(e.pointerId); c.style.transition = 'none'; });
    c.addEventListener('pointermove', e => {
      if (!on) return; dx = e.clientX - sx; dy = e.clientY - sy; if (Math.hypot(dx, dy) > 8) moved = true;
      c.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 40}deg)`;
      const dir = dirOf(), o = OPS[BADGE[dir]], p = Math.min(1, Math.max(Math.abs(dx), Math.abs(dy)) / 110);
      badge.dataset.dir = dir; badge.innerHTML = `${icon(o.icon, 16)} ${o.label}`; badge.style.opacity = p; badge.style.transform = `scale(${0.85 + 0.15 * p})`;
    });
    const end = () => {
      if (!on) return; on = false;
      c.style.transition = 'transform .3s cubic-bezier(.3,1.4,.5,1)'; badge.style.opacity = 0;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 110) { const dir = dirOf(); if (DIR[dir] === 'reply') { c.style.transform = ''; return act('reply'); } return fling(dir); }
      c.style.transform = '';
      if (!moved) full();
    };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  }
  // Piltangenter = svep. Lyssnar på hela dokumentet så att de fungerar även när fokus hamnat utanför kortet.
  const onKey = e => { if (!d.isConnected || !d.open) return document.removeEventListener('keydown', onKey, true); if (!/^Arrow/.test(e.key) || [...document.querySelectorAll('dialog[open]')].some(x => x !== d)) return; e.stopPropagation(); const k = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key]; if (k && items[i]) { e.preventDefault(); fling(k); } };
  document.addEventListener('keydown', onKey, true);
  draw();
}
