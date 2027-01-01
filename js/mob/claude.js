/* KC på telefonen: Claude som följer med i alla vyer. Knappen ligger alltid ovanför flikraden, en prick betyder ett nytt tips.
   Rutan: tips utifrån det man ser (räknas ut i KC, gratis), snabba frågor, samtalet, och förslag som Claude utför när man säger ja. */
import { S, store, todayStr, esc, toast } from '../core.js';
import { MOBIL, T, SUGGEST, ctx, canApi, md, split, ask, doAct, open } from '../claude.js';
import { tips, utfor, giltig } from '../assist.js';
import { isMob, ic, akt, btn, blad, angra, antal } from './bas.js';

let D = null, TIPS = [], AV = new Map();   // AV = avbockade rader i ett förslag
MOBIL.pa = isMob;
const vyn = () => [S.route.view, S.route.args || []];
const borta = () => { const b = store.get('tips_bort', {}); return b.dag === todayStr() ? b.ids : []; };
const sedda = () => { const b = store.get('tips_sedda', {}); return b.dag === todayStr() ? b.ids : []; };
const hamta = () => { try { const b = borta(); return tips(...vyn()).filter(x => !b.includes(x.id)); } catch (e) { console.error(e); return []; } };
const lagg = (k, id) => { const ids = k === 'tips_bort' ? borta() : sedda(); if (!ids.includes(id)) store.set(k, { dag: todayStr(), ids: [...ids, id].slice(-60) }); };

// ---------- knappen ----------
export function start() {
  const b = document.createElement('button'); b.id = 'mClaude'; b.type = 'button'; b.className = 'c-puck'; b.innerHTML = ic('claude', 24, 2.1) + '<i></i>';
  b.onclick = () => { navigator.vibrate?.(6); open(); }; document.body.appendChild(b); pricka();
}
/** Pricken visas när det finns ett tips man inte sett i dag. Ingen siffra och ingen ruta som hoppar upp. */
export function pricka() {
  const b = document.getElementById('mClaude'); if (!b || !isMob()) return;
  const s = sedda(), ny = !D && hamta().some(x => !s.includes(x.id)); b.classList.toggle('ny', ny);
  b.setAttribute('aria-label', ny ? 'Claude har ett tips' : 'Fråga Claude');
}

// ---------- rutan ----------
MOBIL.oppna = () => {
  if (D?.isConnected) return rita();
  TIPS = T.pinned ? [] : hamta();
  blad(`<div class="m-bh c-h"><i class="c-m">${ic('claude', 22, 2.1)}</i><div><h2>Claude</h2><small></small></div><span></span></div><div class="m-lang c-s"></div>
    <form class="c-f"><textarea rows="1" placeholder="Fråga eller be om något" aria-label="Skriv till Claude"></textarea><button aria-label="Skicka">${ic('skicka', 22, 2.2)}</button></form>`,
  { cls: 'hog c-dlg', bind: d => {
    D = d; const ta = d.querySelector('textarea'), f = d.querySelector('form'), vv = window.visualViewport;
    ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 132) + 'px'; f.classList.toggle('har', !!ta.value.trim()); });
    f.onsubmit = e => { e.preventDefault(); const v = ta.value.trim(); if (!v || T.busy) return; ta.value = ''; ta.style.height = ''; f.classList.remove('har'); ask(v); };
    const kb = () => d.style.setProperty('--kb', Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px'); vv?.addEventListener('resize', kb);
    d.addEventListener('close', () => { vv?.removeEventListener('resize', kb); if (D === d) D = null; T.open = false; T.pinned = null; pricka(); });
    rita();
  } });
  TIPS.forEach(x => lagg('tips_sedda', x.id)); pricka();
};
MOBIL.stang = () => D?.close();

function forslag(m, mi) {
  const { acts } = m.parsed, gor = acts.map((a, ai) => ({ a, ai })).filter(x => x.a.type !== 'draft'), ut = acts.map((a, ai) => ({ a, ai })).filter(x => x.a.type === 'draft');
  const kvar = gor.filter(x => !x.a.done), valda = kvar.filter(x => !AV.has(mi + ':' + x.ai)), gjorda = gor.filter(x => x.a.done && x.a.angra);
  return (gor.length ? `<div class="m-kort c-g">${gor.map(({ a, ai }) => { const k = mi + ':' + ai, on = a.done || !AV.has(k);
    return `<button type="button" class="c-r ${a.done ? 'klar' : ''}" data-m="c-val" data-k="${k}" ${a.done ? 'disabled' : ''} role="checkbox" aria-checked="${on}"><i class="c-b ${on ? 'on' : ''}">${on ? ic('bock', 15, 3) : ''}</i><span><b>${esc(a.b.titel)}</b><small>${a.done ? 'Gjort. ' : ''}${esc(a.b.text)}</small></span></button>`; }).join('')}
      ${valda.length || T.gor || (kvar.length && !gjorda.length) ? btn(T.gor ? 'Gör det nu …' : valda.length ? (kvar.length === 1 ? 'Gör det' : `Gör ${antal(valda.length, 'sak', 'saker')}`) : 'Inget valt', 'c-gor', 'mork', `data-k="${mi}" ${valda.length && !T.gor ? '' : 'disabled'}`)  : ''}${gjorda.length && !T.gor ? btn('Ångra', 'c-angra', '', `data-k="${mi}"`) : ''}</div>` : '')
    + ut.map(({ a, ai }) => `<div class="m-kort c-u"><b>${esc(a.b.titel)}</b><p>${esc(a.b.text)}</p>${btn(a.done ? 'Kopierat' : 'Kopiera', 'c-kopia', '', `data-k="${mi}:${ai}"`)}</div>`).join('');
}
function rita() {
  if (!D) return;
  const c = ctx(), v = S.route.view, api = canApi(), s = D.querySelector('.c-s'), nere = s.scrollHeight - s.scrollTop - s.clientHeight < 80;
  D.querySelector('.c-h small').textContent = (T.pinned ? 'Gäller ' : 'Ser ') + (c.label || 'KC');
  D.querySelector('.c-h > span').innerHTML = T.msgs.length ? btn('Börja om', 'c-om', 'liten') : '';
  const fr = T.pinned ? SUGGEST._item : SUGGEST[v] || SUGGEST[v === 'anteckning' ? '_item' : 'idag'];
  const tip = T.msgs.length ? '' : TIPS.map((x, i) => `<div class="m-kort c-t"><p>${esc(x.text)}</p><div>${btn(x.klar ? 'Gjort' : x.knapp, 'c-tips', 'mork', `data-i="${i}" ${x.klar ? 'disabled' : ''}`)}${x.klar ? '' : btn('Inte nu', 'c-inte', '', `data-i="${i}"`)}</div></div>`).join('');
  const snack = T.msgs.map((m, mi) => { if (m.role === 'user') return `<p class="c-jag">${esc(m.show || m.content)}</p>`; const p = m.parsed ||= split(m.content); return `<div class="c-sv">${md(p.body)}</div>${p.acts.length ? forslag(m, mi) : ''}`; }).join('');
  const not = T.pinned?.privat ? 'Uppgiften är privat. Frågor om den öppnas i Claude-appen, så att inget privat går via jobbkontot.' : S.mode === 'privat' ? 'I privatläget öppnas frågor i Claude-appen, så att inget privat går via jobbkontot. Tipsen här räknar KC ut själv.'
    : !api ? 'Frågor öppnas i Claude-appen tills KC har en egen nyckel. Tipsen fungerar ändå. <button type="button" data-opensetup>Koppla Claude</button>' : '';
  s.innerHTML = `${tip}${!T.msgs.length && !tip ? '<p class="m-txt">Jag ser inget du behöver göra åt det här just nu. Fråga gärna.</p>' : ''}${snack}${T.busy ? '<div class="c-v" role="status" aria-label="Claude tänker"><i></i><i></i><i></i></div>' : ''}
    ${T.busy ? '' : `<div class="c-fr">${fr.map(([l], i) => `<button type="button" data-m="c-fraga" data-i="${i}">${esc(l)}</button>`).join('')}</div>`}${not ? `<p class="m-txt c-n">${not}</p>` : ''}`;
  s._fr = fr;
  const sist = [...s.querySelectorAll('.c-jag')].pop(); if (T.msgs.length && (T.busy || nere) && sist) s.scrollTop = sist.offsetTop - s.offsetTop - 8;   // frågan överst, svaret läses uppifrån
}
MOBIL.rita = rita;

akt({
  'c-fraga': b => { const [l, q] = D.querySelector('.c-s')._fr[+b.dataset.i]; ask(q, l); },
  'c-om': () => { T.msgs = []; AV.clear(); TIPS = T.pinned ? [] : hamta(); rita(); },
  'c-val': b => { const k = b.dataset.k; AV.has(k) ? AV.delete(k) : AV.set(k, 1); rita(); },
  'c-kopia': async b => { const [mi, ai] = b.dataset.k.split(':').map(Number); await doAct(mi, ai); rita(); },
  'c-gor': async b => { const mi = +b.dataset.k, acts = T.msgs[mi].parsed.acts; T.gor = true; rita(); for (let i = 0; i < acts.length; i++) if (acts[i].type !== 'draft' && !acts[i].done && !AV.has(mi + ':' + i)) await doAct(mi, i); T.gor = false; rita(); },
  'c-angra': async b => { const mi = +b.dataset.k, acts = T.msgs[mi].parsed.acts; for (let i = acts.length - 1; i >= 0; i--) if (acts[i].done && acts[i].angra) await doAct(mi, i); rita(); },
  'c-inte': b => { const x = TIPS[+b.dataset.i]; lagg('tips_bort', x.id); TIPS = TIPS.filter(y => y !== x); rita(); },
  'c-tips': async b => {
    const x = TIPS[+b.dataset.i]; if (x.fraga) return ask(x.fraga, x.knapp);
    b.disabled = true; const bak = [];
    try { for (const a of x.gor) if (giltig(a)) bak.push(await utfor(a)); x.klar = true; lagg('tips_bort', x.id); rita(); angra('Gjort', async () => { for (const f of bak.reverse()) await f(); x.klar = false; rita(); }); }
    catch (e) { toast('Gick inte, ' + e.message); for (const f of bak.reverse()) await f(); rita(); }
  },
});
