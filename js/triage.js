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
  task: { label: 'Uppgift', icon: 'check', done: 'Uppgift skapad och mejlet arkiverat', undo: 'inbox' },
};
const missing = e => /okänd action/.test(e.message || '');

/** Gör en åtgärd på ett mejl. Returnerar true om det gick. */
export async function mailAct(t, op, quiet = false) {
  const o = OPS[op];
  if (!o.keep) { HANDLED.add(key(t)); emit('render'); }
  try {
    if (op === 'task') {
      await addInboxTask(`Mejl: ${t.subject}`, [`Från ${t.from}${t.fromEmail ? ' <' + t.fromEmail + '>' : ''}`, t.snippet ? `"${t.snippet}"` : '', t.web || ''].filter(Boolean).join('\n'), t._src);
      await api('mailAct', { id: t.id, op: 'archive' }, true, t._src);
    } else await api('mailAct', { id: t.id, op }, true, t._src);
    if (!quiet) toast(o.done);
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

const av = t => { const c = contactByEmail(t.fromEmail); return `<span class="ik2-av" style="${c?.color ? `--av:${c.color}` : ''}">${esc(initials(c?.name || t.from))}</span>`; };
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
const actBar = () => `<div class="mv-acts">${['archive', 'trash', 'star', 'task'].map(op => `<button class="mv-act mv-${op}" data-mv="${op}">${icon(OPS[op].icon, 18)}<span>${OPS[op].label}</span></button>`).join('')}</div>`;

/** Förhandsgranska ett mejl i ett ark. */
export function openMail(t) {
  document.querySelector('dialog.mv')?.remove();
  const d = document.createElement('dialog'); d.className = 'mv';
  d.innerHTML = `<div class="mv-in">
    <header class="mv-h">${av(t)}<div class="mv-who"><b>${who(t)}</b><span>${esc(t.fromEmail || '')} · ${esc(relTime(t.date))}</span></div>
      <button class="qb icon" data-mvclose aria-label="Stäng">${icon('x', 16)}</button></header>
    <h2 class="mv-sub">${esc(t.subject)}${t.count > 1 ? ` <i class="ml-n">${t.count}</i>` : ''}</h2>
    <div class="mv-body"></div>
    <footer class="mv-foot">${actBar()}${t.web ? `<a class="mv-gm" href="${esc(t.web)}" target="_blank" rel="noopener">${icon('out', 13)} Svara i Gmail</a>` : ''}</footer></div>`;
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

/* ---------- Svepkort ---------- */
const DIR = { left: 'trash', right: 'archive', up: 'task', down: 'skip' };
export function openDeck(list) {
  let items = list.filter(t => !isHandled(t)), i = 0; const hist = [];
  if (!items.length) { toast('Inget mejl att gå igenom'); return; }
  document.querySelector('dialog.dk')?.remove();
  const d = document.createElement('dialog'); d.className = 'dk';
  document.body.appendChild(d); d.showModal();
  const close = () => { d.close(); d.remove(); emit('render'); };
  const card = t => `<article class="dk-card" tabindex="0">
      <div class="dk-stamp dk-s-left">${icon('trash', 22)} Släng</div><div class="dk-stamp dk-s-right">${icon('archive', 22)} Arkivera</div><div class="dk-stamp dk-s-up">${icon('check', 22)} Uppgift</div><div class="dk-stamp dk-s-down">Hoppa över</div>
      <header class="mv-h">${av(t)}<div class="mv-who"><b>${who(t)}</b><span>${esc(relTime(t.date))}${t._src === 'privat' ? ' · Privat' : ''}</span></div></header>
      <h2 class="mv-sub">${esc(t.subject)}</h2>
      <div class="mv-body dk-body"><p class="mv-wait">${esc(t.snippet || '')}</p></div></article>`;
  const draw = () => {
    const t = items[i];
    d.innerHTML = `<div class="dk-in">
      <header class="dk-top"><button class="qb icon" data-dkclose aria-label="Stäng">${icon('x', 16)}</button><b>Inkorgen</b><span class="dk-n">${t ? `${i + 1} av ${items.length}` : ''}</span><span class="sp"></span>
        <button class="btn sm" data-dkundo ${hist.length ? '' : 'disabled'}>${icon('left', 13)} Ångra</button></header>
      <div class="dk-stage">${t ? (items[i + 1] ? `<div class="dk-card dk-next"></div>` : '') + card(t) : `<div class="dk-done">${icon('done', 34)}<h3>Inkorgen är genomgången</h3><button class="btn solid" data-dkclose>Klar</button></div>`}</div>
      ${t ? `<nav class="dk-btns">
        <button data-dk="left" class="dk-b dk-trash" aria-label="Släng">${icon('trash', 20)}<span>Släng</span></button>
        <button data-dk="up" class="dk-b dk-task" aria-label="Uppgift och arkivera">${icon('check', 20)}<span>Uppgift</span></button>
        <button data-dkstar class="dk-b dk-star" aria-label="Stjärnmärk">${icon('star', 20)}<span>Stjärna</span></button>
        <button data-dk="down" class="dk-b dk-skip" aria-label="Hoppa över">${icon('right', 20)}<span>Hoppa</span></button>
        <button data-dk="right" class="dk-b dk-arch" aria-label="Arkivera">${icon('archive', 20)}<span>Arkivera</span></button></nav>
        <p class="dk-tip">Svep: vänster släng, höger arkivera, upp uppgift, ned hoppa över. Tryck på kortet för hela mejlet.</p>` : ''}</div>`;
    d.querySelectorAll('[data-dkclose]').forEach(b => b.onclick = close);
    d.querySelector('[data-dkundo]').onclick = back;
    d.querySelectorAll('[data-dk]').forEach(b => b.onclick = () => fling(b.dataset.dk));
    d.querySelector('[data-dkstar]')?.addEventListener('click', e => { e.currentTarget.classList.add('on'); mailAct(items[i], 'star'); });
    const c = d.querySelector('.dk-card:not(.dk-next)'); if (c) drag(c);
  };
  const go = dir => {
    const t = items[i], op = DIR[dir];
    hist.push({ i, t, op });
    if (op !== 'skip') mailAct(t, op, true);
    i++; draw();
  };
  const fling = dir => {
    const c = d.querySelector('.dk-card:not(.dk-next)'); if (!c) return;
    const x = dir === 'left' ? -1 : dir === 'right' ? 1 : 0, y = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
    c.style.transition = 'transform .22s ease-in, opacity .22s'; c.style.transform = `translate(${x * 120}vw, ${y * 110}vh) rotate(${x * 18}deg)`; c.style.opacity = '0';
    setTimeout(() => go(dir), 200);
  };
  const back = () => { const h = hist.pop(); if (!h) return; i = h.i; if (h.op !== 'skip') undo(h.t, h.op === 'task' ? 'archive' : h.op); draw(); };
  function drag(c) {
    let sx = 0, sy = 0, dx = 0, dy = 0, on = false, moved = false;
    const dirOf = () => Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy < 0 ? 'up' : 'down');
    c.addEventListener('pointerdown', e => { on = true; moved = false; sx = e.clientX; sy = e.clientY; dx = dy = 0; c.setPointerCapture(e.pointerId); c.style.transition = 'none'; });
    c.addEventListener('pointermove', e => {
      if (!on) return; dx = e.clientX - sx; dy = e.clientY - sy; if (Math.hypot(dx, dy) > 8) moved = true;
      c.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 22}deg)`;
      const dir = dirOf(), p = Math.min(1, Math.hypot(dx, dy) / 110);
      c.querySelectorAll('.dk-stamp').forEach(s => s.style.opacity = s.classList.contains('dk-s-' + dir) ? p : 0);
    });
    const end = () => {
      if (!on) return; on = false;
      if (Math.hypot(dx, dy) > 110) return fling(dirOf());
      c.style.transition = 'transform .2s'; c.style.transform = ''; c.querySelectorAll('.dk-stamp').forEach(s => s.style.opacity = 0);
      if (!moved) { const t = items[i]; loadBody(t, c.querySelector('.dk-body')); c.classList.add('full'); }
    };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  }
  // Piltangenter = svep. Lyssnar på hela dokumentet så att de fungerar även när fokus hamnat utanför kortet (t.ex. efter ett klick på en knapp).
  const onKey = e => { if (!d.isConnected || !d.open) return document.removeEventListener('keydown', onKey, true);  if (!/^Arrow/.test(e.key) || [...document.querySelectorAll('dialog[open]')].some(x => x !== d)) return; e.stopPropagation(); const k = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key]; if (k && items[i]) { e.preventDefault(); fling(k); } };
  document.addEventListener('keydown', onKey, true);
  draw();
}
