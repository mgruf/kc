/* MEJL I KC – förhandsgranska ett mejl och triagera inkorgen med svepkort (som i MailPro).
   Åtgärder: arkivera, släng, stjärna, gör till uppgift (och arkivera). Allt går via Apps Script-actionen mailAct.
   Svepkort: vänster = släng, höger = arkivera, upp = uppgift + arkivera, ned = hoppa över. Ångra finns. */
import { api, emit, esc, toast, relTime, initials, contactByEmail } from './core.js';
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

const AVC = ['#5B8DEF', '#3FB68B', '#E8833A', '#8E7CF0', '#2BA3B8', '#C9930A', '#6E8BA8', '#4C9A6A'];
/** Avatarfärg som MailPro: kontaktens färg, annars en fast färg ur adressen. */
export const avColor = s => { let h = 0; for (const ch of String(s || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return AVC[h % AVC.length]; };
const av = t => { const c = contactByEmail(t.fromEmail); return `<span class="ik2-av mp-av" style="--av:${esc(c?.color || avColor(t.fromEmail || t.from))}">${esc(initials(c?.name || t.from))}</span>`; };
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
const actBar = () => `<div class="mv-acts mp-acts">${MP_ACTS.map(op => `<button class="mp-act mp-${op}" data-mv="${op}"><i>${icon(OPS[op].icon, 19)}</i><span>${OPS[op].label}</span></button>`).join('')}</div>`;

/** Förhandsgranska ett mejl i ett ark. */
export function openMail(t) {
  document.querySelector('dialog.mv')?.remove();
  const d = document.createElement('dialog'); d.className = 'mv';
  d.innerHTML = `<div class="mv-in">
    <header class="mv-h">${av(t)}<div class="mv-who"><b>${who(t)}</b><span>${esc(t.fromEmail || '')} · ${esc(relTime(t.date))}</span></div>
      <button class="qb icon" data-mvclose aria-label="Stäng">${icon('x', 16)}</button></header>
    <h2 class="mv-sub">${esc(t.subject)}${t.count > 1 ? ` <i class="ml-n">${t.count}</i>` : ''}</h2>
    <div class="mv-body"></div>
    <footer class="mv-foot">${actBar()}${t.web ? `<a class="mv-gm" href="${esc(t.web)}" target="_blank" rel="noopener">${icon('out', 13)} Öppna i Gmail</a>` : ''}</footer></div>`;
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

/* ---------- Svepkort (Gå igenom inkorgen, som MailPro v3) ---------- */
// Samma riktningar som MailPro: vänster arkivera, upp att göra, höger svara, ned följ upp.
const DIR = { left: 'archive', up: 'task', right: 'reply', down: 'followup' };
const STAMP = { left: ['archive', 'Arkivera'], up: ['check', 'Att göra'], right: ['reply', 'Svara'], down: ['followup', 'Följ upp'] };
export function openDeck(list) {
  let items = list.filter(t => !isHandled(t)), i = 0; const hist = [];
  if (!items.length) { toast('Inget mejl att gå igenom'); return; }
  document.querySelector('dialog.dk')?.remove();
  const d = document.createElement('dialog'); d.className = 'dk dk3';
  document.body.appendChild(d); d.showModal();
  const close = () => { d.close(); d.remove(); emit('render'); };
  const card = t => `<article class="dk-card" tabindex="0">
      ${Object.entries(STAMP).map(([k, [ic, l]]) => `<div class="dk-stamp dk-s-${k}">${icon(ic, 22)} ${l}</div>`).join('')}
      <header class="mv-h">${av(t)}<div class="mv-who"><b>${who(t)}</b><span>${esc([t.fromEmail && t.fromEmail !== t.from ? t.fromEmail : '', relTime(t.date), t._src === 'privat' ? 'Privat' : 'Jobb'].filter(Boolean).join(' · '))}</span></div></header>
      <h2 class="mv-sub">${esc(t.subject)}${t.count > 1 ? ` <i class="ml-n">${t.count}</i>` : ''}</h2>
      <div class="dk-text">${paras(cleanMailText(t.snippet))}</div>
      <p class="dk-hint">Svep åt sidan, uppåt eller nedåt · tryck för hela mejlet</p></article>`;
  const bar = n => n > 14 ? `<div class="dk-prog"><span style="width:${Math.round((i / n) * 100)}%"></span></div>` : `<div class="dk-segs">${Array.from({ length: n }, (_, k) => `<span class="${k < i ? 'done' : k === i ? 'on' : ''}"></span>`).join('')}</div>`;
  const draw = () => {
    const t = items[i];
    d.innerHTML = `<div class="dk-in">
      <header class="dk-top"><b>Gå igenom inkorgen</b><span class="sp"></span><span class="dk-n">${t ? `${i + 1} av ${items.length}` : ''}</span>
        <button class="qb icon" data-dkundo ${hist.length ? '' : 'disabled'} aria-label="Ångra" title="Ångra">${icon('left', 15)}</button>
        <button class="qb icon" data-dkclose aria-label="Stäng">${icon('x', 15)}</button></header>
      ${t ? bar(items.length) : ''}
      <div class="dk-stage">${t ? (items[i + 2] ? '<div class="dk-card dk-next dk-next2"></div>' : '') + (items[i + 1] ? '<div class="dk-card dk-next"></div>' : '') + card(t) : `<div class="dk-done">${icon('done', 34)}<h3>Inkorgen är genomgången</h3><button class="btn solid" data-dkclose>Klar</button></div>`}</div>
      ${t ? `<nav class="dk-btns mp-acts">${MP_ACTS.map(op => `<button class="mp-act mp-${op}" data-dkop="${op}" aria-label="${OPS[op].label}"><i>${icon(OPS[op].icon, 19)}</i><span>${OPS[op].label}</span></button>`).join('')}<button class="mp-act mp-more" data-dkmore aria-label="Mer"><i>${icon('dots', 19)}</i><span>Mer</span></button></nav>` : ''}</div>`;
    d.querySelectorAll('[data-dkclose]').forEach(b => b.onclick = close);
    d.querySelector('[data-dkundo]').onclick = back;
    d.querySelectorAll('[data-dkop]').forEach(b => b.onclick = () => act(b.dataset.dkop, b));
    d.querySelector('[data-dkmore]')?.addEventListener('click', e => more(e.currentTarget));
    const c = d.querySelector('.dk-card:not(.dk-next)');
    if (c) { drag(c); mailText(t).then(txt => { if (items[i] === t && txt) c.querySelector('.dk-text').innerHTML = paras(txt); }); }
    if (items[i + 1]) mailText(items[i + 1]);   // nästa kort hämtas i förväg
  };
  const flingOf = { archive: 'left', task: 'up', reply: 'right', followup: 'down', trash: 'trash', skip: 'skip' };
  function act(op, b) {
    const t = items[i]; if (!t) return;
    if (op === 'star') { b?.classList.add('on'); mailAct(t, 'star'); return; }
    if (op === 'reply') { mailAct(t, 'reply'); return; }   // kortet ligger kvar: man svarar i MailPro och kommer tillbaka
    fling(flingOf[op] || op, op);
  }
  function more(b) {
    d.querySelector('.dk-menu')?.remove();
    const t = items[i], m = document.createElement('div'); m.className = 'dk-menu pv-menu';
    m.innerHTML = `<button data-m="skip">${icon('right', 15)} Hoppa över</button>${t.web ? `<a href="${esc(t.web)}" target="_blank" rel="noopener">${icon('out', 15)} Öppna i Gmail</a>` : ''}<button data-m="full">${icon('mail', 15)} Visa hela mejlet</button>`;
    d.querySelector('.dk-in').appendChild(m);
    const r = b.getBoundingClientRect(); m.style.right = Math.max(8, innerWidth - r.right) + 'px'; m.style.bottom = (innerHeight - r.top + 8) + 'px';
    m.onclick = e => { const x = e.target.closest('[data-m]'); m.remove(); if (!x) return; if (x.dataset.m === 'skip') fling('skip', 'skip'); if (x.dataset.m === 'full') full(); };
    setTimeout(() => document.addEventListener('pointerdown', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('pointerdown', off, true); } }, true));
  }
  function full() { const c = d.querySelector('.dk-card:not(.dk-next)'); if (!c) return; c.classList.add('full'); const box = document.createElement('div'); box.className = 'mv-body dk-body'; c.querySelector('.dk-text').replaceWith(box); loadBody(items[i], box); }
  const go = op => {
    const t = items[i];
    hist.push({ i, t, op });
    if (op !== 'skip') mailAct(t, op, true);
    i++; draw();
  };
  const fling = (dir, op = DIR[dir]) => {
    if (op === 'reply') return act('reply');
    const c = d.querySelector('.dk-card:not(.dk-next)'); if (!c) return;
    const v = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1], trash: [0, 1], skip: [1, 0] }[dir] || [0, 1];
    c.style.transition = 'transform .22s ease-in, opacity .22s'; c.style.transform = `translate(${v[0] * 120}vw, ${v[1] * 110}vh) rotate(${v[0] * 18}deg)`; c.style.opacity = '0';
    setTimeout(() => go(op), 200);
  };
  const back = () => { const h = hist.pop(); if (!h) return; i = h.i; if (h.op !== 'skip') undo(h.t, h.op === 'task' || h.op === 'followup' ? 'archive' : h.op); draw(); };
  function drag(c) {
    let sx = 0, sy = 0, dx = 0, dy = 0, on = false, moved = false;
    const dirOf = () => Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy < 0 ? 'up' : 'down');
    c.addEventListener('pointerdown', e => { if (c.classList.contains('full')) return; on = true; moved = false; sx = e.clientX; sy = e.clientY; dx = dy = 0; c.setPointerCapture(e.pointerId); c.style.transition = 'none'; });
    c.addEventListener('pointermove', e => {
      if (!on) return; dx = e.clientX - sx; dy = e.clientY - sy; if (Math.hypot(dx, dy) > 8) moved = true;
      c.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 22}deg)`;
      const dir = dirOf(), p = Math.min(1, Math.hypot(dx, dy) / 110);
      c.querySelectorAll('.dk-stamp').forEach(s => s.style.opacity = s.classList.contains('dk-s-' + dir) ? p : 0);
    });
    const end = () => {
      if (!on) return; on = false;
      c.style.transition = 'transform .2s'; c.querySelectorAll('.dk-stamp').forEach(s => s.style.opacity = 0);
      if (Math.hypot(dx, dy) > 110) { const dir = dirOf(); if (DIR[dir] === 'reply') { c.style.transform = ''; return act('reply'); } return fling(dir); }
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
