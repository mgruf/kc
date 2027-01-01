/* KC på telefonen: databaserna bakom uppgifterna. Statusarnas färg och ordning, kontexternas namn, ikon och färg,
   och bygget av egna smarta listor. Uppgifter raderas aldrig härifrån. */
import { S, api, go, statuses, STATUS_DEF, ctxOf, setCtxLine, saveCtxCfg, allContexts, ctxIcon, ctxColor, setStatusLine, projects, isArchived } from '../core.js';
import { cfg, saveCfg, ruleMatch, viewTasks, lists } from '../views/uppgifter.js';
import { under, btn, ic, fic, svg, ring, sq, cic, lic, akt, blad, fraga, valj, ordna, kvitto, cap, antal, esc, toast, emit } from './bas.js';
import { oppna, spara, statusId } from './data.js';
import { KI, LI } from './ikon.js';

export const FARG = ['#17171A', '#2457D6', '#0E7C9A', '#0B8457', '#5F7A12', '#B06A00', '#C4511D', '#B8357A', '#8A2FC4', '#5B4BC9', '#7A5230', '#77777E'];
const SVART = FARG[0];
const farger = (cur, lista = FARG) => `<div class="m-fg">${lista.map(c => `<button type="button" data-c="${c}" class="${(cur || SVART).toLowerCase() === c.toLowerCase() ? 'on' : ''} ${c === SVART ? 'sv' : ''}" style="--c:${c}" aria-label="Färg ${lista.indexOf(c) + 1}"></button>`).join('')}</div>`;
const ikoner = (cur, lista) => `<div class="m-ig">${lista.map(k => `<button type="button" data-i="${k}" class="${k === cur ? 'on' : ''}" aria-label="Ikon ${lista.indexOf(k) + 1}">${svg(KI[k] || LI[k], 22, 1.9)}</button>`).join('')}</div>`;

// ---------- statusar ----------
export function statusarSida(el) {
  const all = oppna(), n = id => all.filter(t => statusId(t) === id).length;
  el.innerHTML = `<div class="mob">${under('Statusar', 'Tryck för att byta färg, dra för att byta ordning', 'uppgifter/listor')}<div class="m-kort n-k ls">${statuses().map(s => `<div class="ls-r" data-k="${esc(s.id)}"><button type="button" data-m="ls-status" data-id="${esc(s.id)}">${ring(s.id, 23)}<span>${esc(s.name)}</span><em>${n(s.id)}${s.id === 'pagar' ? ' av högst 3' : ''}</em></button><i class="ls-d" data-drag aria-label="Dra för att flytta">${ic('drag', 22)}</i></div>`).join('')}</div>
    <p class="m-txt">Utan status ligger en uppgift i Inkorg. Formen på ringen är alltid densamma, så att du känner igen statusen även utan färg.</p></div>`;
  ordna(el.querySelector('.ls'), ids => saveCfg({ ...cfg(), statuses: ids.map(i => statuses().find(s => s.id === i)) }));
}
akt({ 'ls-status': async b => {
  const s = statuses().find(x => x.id === b.dataset.id); if (!s) return; const lista = [...FARG.slice(1), SVART], st = STATUS_DEF.find(x => x.id === s.id);
  await blad(`<div class="m-bh"><h2 class="ik">${ring(s.id, 28)}${esc(s.name)}</h2>${btn('Klar', 'blad0', 'liten')}</div>${s.hint || st?.hint ? `<p class="m-txt">${esc(s.hint || st.hint)}.</p>` : ''}<h3>Färg</h3><div class="f">${farger(s.col, lista)}</div>`, { bind: d => d.querySelector('.f').onclick = e => {
    const c = e.target.closest('[data-c]')?.dataset.c; if (!c) return;
    saveCfg({ ...cfg(), statuses: statuses().map(x => x.id === s.id ? { ...x, col: c } : x) }); d.querySelector('.f').innerHTML = farger(c, lista); d.querySelector('h2').innerHTML = ring(s.id, 28) + esc(s.name);
  } });
} });

// ---------- kontexter ----------
const medCtx = c => (S.data?.tasks || []).filter(t => ctxOf(t).some(x => x.toLowerCase() === c.toLowerCase()));
/** Byter eller tar bort en kontext på alla uppgifter som har den. Bara raden Kontext ändras. */
async function bytPaUppgifter(fran, till) {
  const l = medCtx(fran); let fel = 0;
  for (const t of l) {
    const c = ctxOf(t), n = [...new Map(c.map(x => x.toLowerCase() === fran.toLowerCase() ? till : x).filter(Boolean).map(x => [x.toLowerCase(), x])).values()];
    const bas = /^\s*Status:\s*Svara\s*$/mi.test(t.notes || '') ? setStatusLine(t.notes, 'Nästa') : t.notes;
    if (!(await spara(t, { notes: setCtxLine(bas, n) }))) fel++;
  }
  if (fel) toast(`${fel} uppgifter gick inte att ändra`);
}
const utan = (c, l = allContexts()) => l.filter(x => x.toLowerCase() !== c.toLowerCase());
const lay = () => S.data?.layouts?._CTX || {};
const kontextLista = () => { const n = {}; oppna().forEach(t => ctxOf(t).forEach(c => n[c.toLowerCase()] = (n[c.toLowerCase()] || 0) + 1)); return `<div class="m-kort n-k ls">${allContexts().map(c => `<div class="ls-r" data-k="${esc(c)}"><button type="button" class="ls-m" data-m="ls-ctxbort" data-id="${esc(c)}" aria-label="Ta bort ${esc(c)}">${ic('minus', 16, 2.4)}</button><button type="button" data-m="ls-ctx" data-id="${esc(c)}">${cic(c, 22)}<span>${esc(c)}</span><em>${antal(n[c.toLowerCase()] || 0, 'uppgift', 'uppgifter')}</em></button><i class="ls-d" data-drag aria-label="Dra för att flytta">${ic('drag', 22)}</i></div>`).join('')}</div>`; };
const KTXT = '<p class="m-txt">Tryck på en kontext för att byta namn, ikon och färg. Det slår igenom på alla uppgifter.</p>';
export function kontexterSida(el) {
  el.innerHTML = `<div class="mob">${under('Kontexter', '', 'uppgifter/listor', btn('Ny', 'ls-ctxny', 'liten'))}${KTXT}${kontextLista()}</div>`;
  ordna(el.querySelector('.ls'), l => saveCtxCfg(l));
}
/** Samma lista som ett blad, från väljaren på uppgiften. */
export const kontextBlad = () => blad(`<div class="m-bh"><h2>Kontexter</h2>${btn('Ny', 'ls-ctxny', 'liten')}${btn('Klar', 'blad0', 'mork liten')}</div>${KTXT}<div class="f"></div>`, { cls: 'hog', bind: d => { const rita = () => { d.querySelector('.f').innerHTML = kontextLista(); ordna(d.querySelector('.ls'), l => saveCtxCfg(l)); }; rita(); OPPEN = rita; } }).then(() => { OPPEN = null; });
let OPPEN = null;
const rita = () => { OPPEN?.(); emit('render'); };
akt({
  'ls-ctx': async b => {
    const c0 = b.dataset.id; let i = ctxIcon(c0), col = ctxColor(c0); const IK = Object.keys(KI).filter(k => k !== 'etikett' || i === 'etikett');
    const r = await blad(`<form class="m-bh"><i class="ls-i"></i><input class="m-inp" value="${esc(c0)}" aria-label="Namn" autocomplete="off" enterkeyhint="done"><button class="m-btn mork liten">Klar</button></form><h3>Ikon</h3><div class="fi"></div><h3>Färg</h3><div class="ff"></div><p class="m-txt">Den första är utan färg. Det är så en ny kontext börjar.</p>`, { bind: d => {
      const ri = () => { d.querySelector('.ls-i').innerHTML = svg(KI[i], 28, 1.9, col); const f = d.querySelector('.fi'); f.innerHTML = ikoner(i, IK); f.style.setProperty('--c', col || 'var(--m-ink)'); d.querySelector('.ff').innerHTML = farger(col); }; ri();
      d.querySelector('.fi').onclick = e => { const x = e.target.closest('[data-i]'); if (x) { i = x.dataset.i; ri(); } }; d.querySelector('.ff').onclick = e => { const x = e.target.closest('[data-c]'); if (x) { col = x.dataset.c === SVART ? '' : x.dataset.c; ri(); } };
      d.querySelector('form').onsubmit = e => { e.preventDefault(); d.klar(d.querySelector('input').value); };
      d.addEventListener('cancel', () => d.klar(c0));
    } });
    const namn = cap(String(r ?? c0).replace(/[,\n:]/g, ' ').trim()) || c0, k0 = c0.toLowerCase(), k = namn.toLowerCase(), finns = k !== k0 && allContexts().find(x => x.toLowerCase() === k);
    if (finns && await fraga(`Slå ihop med ${finns}?`, `Uppgifterna som har ${c0} får ${finns} i stället.`, [['ja', 'Slå ihop', 'mork'], ['', 'Avbryt', 'tyst']]) !== 'ja') return;
    const IC = { ...(lay().ic || {}) }, CO = { ...(lay().col || {}) }; if (k !== k0) { delete IC[k0]; delete CO[k0]; } if (!finns) { IC[k] = i; CO[k] = col; }
    saveCtxCfg(finns ? utan(c0) : allContexts().map(x => x.toLowerCase() === k0 ? namn : x), { ic: IC, col: CO }); if (namn !== c0) await bytPaUppgifter(c0, finns || namn); rita();
  },
  'ls-ctxny': async () => {
    const n = await blad(`<h2>Ny kontext</h2><form class="m-kol"><input class="m-inp" placeholder="Till exempel Bil" aria-label="Namn" autocomplete="off"><button class="m-btn mork">Lägg till</button></form>`, { bind: d => { const i = d.querySelector('input'); i.focus(); d.querySelector('form').onsubmit = e => { e.preventDefault(); d.klar(cap(i.value.replace(/[,\n:]/g, ' ').trim())); }; } });
    if (!n) return; if (allContexts().some(x => x.toLowerCase() === n.toLowerCase())) return kvitto('Den finns redan');
    saveCtxCfg([...allContexts(), n]); rita();
  },
  'ls-ctxbort': async b => {
    const c = b.dataset.id, n = medCtx(c).length; b.closest('.ls-r')?.classList.add('bort');
    const v = await fraga(`Ta bort ${c}?`, n ? `${antal(n, 'uppgift', 'uppgifter')} har den. ${n === 1 ? 'Den' : 'De'} ligger kvar, men utan kontexten.` : 'Ingen uppgift har den.', [['ja', 'Ta bort från listan', 'mork'], ...(n ? [['byt', 'Byt till en annan i stället']] : []), ['', 'Avbryt', 'tyst']]);
    b.closest('.ls-r')?.classList.remove('bort'); if (!v) return; let till = '';
    if (v === 'byt') { till = await valj(`Byt ${c} till`, utan(c).map(x => [x, cic(x, 22), x]), ''); if (!till) return; }
    saveCtxCfg(utan(c)); await bytPaUppgifter(c, till); rita(); kvitto(till ? `${c} är nu ${till}` : `${c} är borttagen`);
  },
});

// ---------- egna smarta listor ----------
export const smartIkon = (x, s = 22) => lic(x.ic || 'stjarna', x.col && x.col !== SVART ? x.col : '', s);
const TIDER = [['0.25', '15 min'], ['0.5', '30 min'], ['1', '1 timme'], ['2', '2 timmar'], ['4', 'Halvdag']];
const DATUM = [['idag', 'i dag'], ['vecka', 'kommande sju dagar'], ['forsenad', 'försenad'], ['utan', 'utan datum']];
const JN = ['viktig', 'bradskande', 'blockerar', 'kontakt'];
const projLista = () => projects().filter(p => !isArchived(p.tag) && (p.cfg || p.tasks.length)).map(p => [p.tag.slice(1), sq(p.tag, 14), p.name]);
const R = {
  viktig: ['Viktig', 'viktig'], bradskande: ['Brådskande', 'bradskande'], blockerar: ['Blockerar någon', 'blockerar'],
  kontext: ['Kontext', 'kontext', 'är någon av', () => allContexts().map(c => [c, cic(c, 22), c])], status: ['Status', 'status', 'är någon av', () => [...statuses().map(s => [s.id, ring(s.id, 22), s.name]), ['ingen', ring('', 22), 'Ingen status']]],
  label: ['Projekt', 'projekt', 'är någon av', projLista], tid: ['Tid', 'tid', 'högst', () => TIDER.map(([v, l]) => [v, '', l]), 1], date: ['Datum', 'planerat', 'är', () => DATUM.map(([v, l]) => [v, '', cap(l)]), 1],
  kontakt: ['Har en person', 'person'], list: ['Lista i Google', 'ordna', 'är', () => lists().map(l => [l.id, '', l.title]), 1],
};
const namnPa = r => { const d = R[r.kind]; if (!d) return [r.kind, 'är', r.value]; if (!d[3]) return [d[0], 'är', r.value === 'nej' ? 'nej' : 'ja']; const o = d[3](), v = String(r.value).split(','); return [d[0], v.length === 1 && d[2] === 'är någon av' ? 'är' : d[2], v.map(x => o.find(y => String(y[0]).toLowerCase() === x.toLowerCase())?.[2] || x).join(', ')]; };
/** Flera val ur en lista. */
const flera = (titel, rows, cur) => { const sel = new Set(cur.map(x => x.toLowerCase())); return blad(`<div class="m-bh"><h2>${esc(titel)}</h2><button type="button" class="m-btn mork liten" data-k>Klar</button></div><div class="m-val"></div>`, { bind: d => { const b = d.querySelector('.m-val'), ri = () => b.innerHTML = rows.map(([v, i, l]) => { const on = sel.has(String(v).toLowerCase()); return `<button type="button" data-v="${esc(v)}" class="${on ? 'on' : ''}" aria-pressed="${on}">${i}<span>${esc(l)}</span>${on ? ic('bock', 20, 2.2) : ''}</button>`; }).join(''); ri(); b.onclick = e => { const v = e.target.closest('[data-v]')?.dataset.v.toLowerCase(); if (v === undefined) return; sel.has(v) ? sel.delete(v) : sel.add(v); ri(); }; d.querySelector('[data-k]').onclick = () => d.klar(rows.map(r => String(r[0])).filter(v => sel.has(v.toLowerCase()))); } }); };
/** Regler ur en mening, utan AI: "viktigt jag hinner på 30 min", "svara och ringa", "allt i Vittring som blockerar". */
export function reglerUr(text) {
  const s = ' ' + String(text || '').toLowerCase() + ' ', r = [], har = w => new RegExp(`(^|[^\\p{L}])${w}`, 'u').test(s), ord = n => har(n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (har('viktig')) r.push({ kind: 'viktig', value: har('inte viktig|oviktig') ? 'nej' : 'ja' }); if (har('brådsk|akut')) r.push({ kind: 'bradskande', value: har('inte brådsk') ? 'nej' : 'ja' }); if (har('blocker|väntar på mig')) r.push({ kind: 'blockerar', value: 'ja' });
  const c = allContexts().filter(x => ord(x.length > 4 ? x.slice(0, -1) : x)); if (c.length) r.push({ kind: 'kontext', value: c.join(',') });
  const st = statuses().filter(x => ord(x.name)); if (st.length) r.push({ kind: 'status', value: st.map(x => x.id).join(',') });
  const p = projects().filter(x => x.cfg && (ord(x.name) || ord(x.tag.slice(1)))); if (p.length) r.push({ kind: 'label', value: p.map(x => x.tag.slice(1)).join(',') });
  const m = /(\d+)\s*min/.exec(s), h = /(\d+)\s*(tim|h\b)/.exec(s), v = m ? +m[1] / 60 : h ? +h[1] : har('snabb|hinner|på tåget|mellan möten') ? .5 : 0; if (v) r.push({ kind: 'tid', value: (TIDER.find(x => +x[0] >= v - .01) || TIDER.at(-1))[0] });
  if (har('försen')) r.push({ kind: 'date', value: 'forsenad' }); else if (har('utan datum')) r.push({ kind: 'date', value: 'utan' }); else if (har('i ?dag(?!\\p{L})')) r.push({ kind: 'date', value: 'idag' }); else if (har('vecka')) r.push({ kind: 'date', value: 'vecka' });
  return r;
}
async function claudeRegler(text) {
  const r = await api('claude', { context: `Regler för smarta listor. Fält: viktig|bradskande|blockerar|kontakt (ja/nej), kontext (${allContexts().join(', ')}), status (${statuses().map(s => s.id + '=' + s.name).join(', ')}), label (projekt: ${projLista().map(p => p[0] + '=' + p[2]).join(', ')}), tid (högst timmar: 0.25, 0.5, 1, 2, 4), date (idag, vecka, forsenad, utan). Flera värden skrivs med komma.`, messages: [{ role: 'user', content: `Gör regler av: "${text}". Svara bara med JSON: {"name":"högst fyra ord","rules":[{"kind":"viktig","value":"ja"}]}` }] }, true);
  const o = JSON.parse(/\{[\s\S]*\}/.exec(r.text || '')[0]); return { name: String(o.name || ''), rules: (o.rules || []).filter(x => R[x.kind]).map(x => ({ kind: x.kind, value: String(x.value) })) };
}
const traff = (x, l = viewTasks({ kind: 'alla' }).filter(t => !S.done[t.id])) => l.filter(t => x.rules.length && (x.op === 'or' ? x.rules.some(r => ruleMatch(r, t)) : x.rules.every(r => ruleMatch(r, t))));
akt({ 'ls-smart': b => smart(b.dataset.id) });
export async function smart(id) {
  const U = await import('./uppgifter.js'), ex = (cfg().smart || []).find(x => x.id === id), x = ex ? structuredClone(ex) : { id: Math.random().toString(36).slice(2, 9), name: '', op: 'and', rules: [], ordna: 'prio', visa: true }; x.rules ||= []; let busy = false;
  const ORD = [['prio', 'Prioritet'], ['dag', 'Datum'], ['tid', 'Tid'], ['namn', 'Namn']], GR = [['', 'Ingen'], ['projekt', 'Projekt'], ['person', 'Person'], ['kontext', 'Kontext'], ['status', 'Status']];
  const ut = await blad('', { full: true, cls: 'n-dlg sm-dlg', bind: d => {
    d.innerHTML = `<div class="n-in0"><header class="n-h"><button type="button" class="n-av" data-g="av">Avbryt</button><b>${ex ? 'Smart lista' : 'Ny smart lista'}</b><button type="button" class="m-btn mork liten" data-g="ok">Spara</button></header>
      <div class="m-kort sm-n"><small>${ex ? 'Namn' : `Beskriv listan, så bygger ${S.data?.claude ? 'Claude' : 'KC'} reglerna`}</small><form><button type="button" class="sm-i" data-g="ik" aria-label="Byt ikon och färg"></button><input value="${esc(x.name)}" placeholder="Viktigt jag hinner på tåget" aria-label="Namn eller beskrivning" autocomplete="off" enterkeyhint="done"></form></div><div class="f"></div></div>`;
    const inp = d.querySelector('input'), f = d.querySelector('.f');
    const ri = () => {
      const l = U.ordnad(traff(x), x.ordna), y = d.scrollTop; d.querySelector('.sm-i').innerHTML = smartIkon(x, 24);
      const rw = (g, i, n, v) => `<button type="button" class="n-f" data-g="${g}">${fic(i)}<span>${n}</span><b class="${v === 'Ingen' ? 'tom' : ''}">${v}</b>${ic('chev', 18)}</button>`;
      f.innerHTML = `${busy ? '<p class="m-txt">Claude bygger reglerna …</p>' : ''}<button type="button" class="m-lab kn" data-g="op">Visa uppgifter där <u>${x.op === 'or' ? 'något' : 'allt'}</u> stämmer</button><div class="m-kort n-k">${x.rules.map((r, i) => { const [a, o, v] = namnPa(r); return `<div class="sm-r"><button type="button" class="n-f" data-r="${i}"><span>${esc(a)}</span><small>${esc(o)}</small><b>${esc(v)}</b></button><button type="button" class="sm-x" data-x="${i}" aria-label="Ta bort regeln">${ic('kryss', 16, 2.2)}</button></div>`; }).join('')}<button type="button" class="n-f" data-g="ny">${ic('plus', 20)}<span><b>Lägg till regel</b></span></button></div>
        <div class="m-kort n-k">${rw('ord', 'ordna', 'Sortera efter', (ORD.find(o => o[0] === (x.ordna || 'prio')) || ORD[0])[1])}${rw('gr', 'gruppera', 'Gruppera efter', (GR.find(o => o[0] === (x.grupp || '')) || GR[0])[1])}<button type="button" class="n-f n-v" data-g="visa" role="switch" aria-checked="${x.visa !== false}">${fic('visa')}<span>Visa i Listor</span><i class="m-vx"></i></button></div>
        <div class="m-rub"><h2>Så här ser den ut nu</h2><em>${antal(l.length, 'uppgift', 'uppgifter')}</em></div>${l.length ? U.radlista(l.slice(0, 5), { ring: undefined }) : `<p class="m-txt">${x.rules.length ? 'Inget stämmer in just nu.' : 'Lägg till en regel, eller beskriv listan överst.'}</p>`}${ex ? btn('Ta bort listan', 'x', 'n-bort bred').replace('data-m="x"', 'data-g="bort"') : ''}`; d.scrollTop = y;
    };
    const bygg = async () => {
      const t = inp.value.trim(); if (!t || (x.rules.length && ex)) return; let r = null;
      if (S.data?.claude && S.mode !== 'privat') { busy = true; ri(); try { r = await claudeRegler(t); } catch {} busy = false; }
      if (!r?.rules.length) r = { rules: reglerUr(t), name: '' }; if (r.rules.length) x.rules = r.rules; x.name ||= r.name; ri();
    };
    const andra = async i => { const r = x.rules[i], o = R[r.kind]; if (!o) return; if (!o[3]) { r.value = r.value === 'nej' ? 'ja' : 'nej'; return ri(); } const v = o[4] ? await valj(o[0], o[3](), String(r.value)) : await flera(o[0], o[3](), String(r.value).split(',').filter(Boolean)); if (v === undefined) return; const s = Array.isArray(v) ? v.join(',') : v; if (s) r.value = s; else x.rules.splice(i, 1); ri(); };
    d.querySelector('form').onsubmit = e => { e.preventDefault(); inp.blur(); }; inp.onchange = () => bygg();
    d.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return; const g = b.dataset.g;
      if (b.dataset.x) { x.rules.splice(+b.dataset.x, 1); return ri(); } if (b.dataset.r) return andra(+b.dataset.r);
      if (g === 'av') return d.klar(); if (g === 'op') { x.op = x.op === 'or' ? 'and' : 'or'; return ri(); } if (g === 'visa') { x.visa = x.visa === false; return ri(); }
      if (g === 'ord') { const v = await valj('Sortera efter', ORD.map(o => [o[0], '', o[1]]), x.ordna || 'prio'); if (v) x.ordna = v; return ri(); } if (g === 'gr') { const v = await valj('Gruppera efter', GR.slice(1).map(o => [o[0], '', o[1]]), x.grupp || '', { tom: 'Ingen' }); if (v !== undefined) x.grupp = v; return ri(); }
      if (g === 'ny') { const k = await valj('Lägg till regel', Object.entries(R).filter(([k]) => !x.rules.some(r => r.kind === k)).map(([k, o]) => [k, fic(o[1], 22), o[0]]), ''); if (!k) return; if (JN.includes(k)) { x.rules.push({ kind: k, value: 'ja' }); return ri(); } x.rules.push({ kind: k, value: '' }); return andra(x.rules.length - 1).then(() => { x.rules = x.rules.filter(r => r.value !== ''); ri(); }); }
      if (g === 'ik') { const IK = ['tag', 'klaffa', ...Object.keys(KI).filter(k => k !== 'etikett')].slice(0, 18); await blad(`<div class="m-bh"><h2>Ikon och färg</h2>${btn('Klar', 'blad0', 'mork liten')}</div><div class="fi"></div><div class="ff"></div>`, { bind: z => { const r2 = () => { const fi = z.querySelector('.fi'); fi.innerHTML = ikoner(x.ic || 'stjarna', IK.includes(x.ic || 'stjarna') ? IK : [...IK.slice(0, 17), x.ic || 'stjarna']); fi.style.setProperty('--c', x.col || 'var(--m-ink)'); z.querySelector('.ff').innerHTML = farger(x.col); }; r2(); z.querySelector('.fi').onclick = e2 => { const q = e2.target.closest('[data-i]'); if (q) { x.ic = q.dataset.i; r2(); } }; z.querySelector('.ff').onclick = e2 => { const q = e2.target.closest('[data-c]'); if (q) { x.col = q.dataset.c === SVART ? '' : q.dataset.c; r2(); } }; } }); return ri(); }
      if (g === 'bort') { if (await fraga('Ta bort listan?', 'Uppgifterna ligger kvar.', [['ja', 'Ta bort', 'rod'], ['', 'Avbryt', 'tyst']]) === 'ja') d.klar('bort'); return; }
      if (g === 'ok') { x.name = inp.value.trim() || x.name || 'Smart lista'; if (!x.rules.length) { await bygg(); if (!x.rules.length) return kvitto('Lägg till minst en regel'); } d.klar('ok'); }
    });
    ri(); if (!ex) inp.focus();
  } });
  if (!ut) return; const c = structuredClone(cfg()); c.smart ||= []; const i = c.smart.findIndex(y => y.id === x.id);
  if (ut === 'bort') { c.smart = c.smart.filter(y => y.id !== x.id); saveCfg(c); return go('uppgifter/listor'); }
  if (i >= 0) c.smart[i] = x; else c.smart.push(x); saveCfg(c); go('uppgifter/' + encodeURIComponent('smart:' + x.id));
}
