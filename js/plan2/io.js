/* KC – Planeraren (ny yta): läsa och spara projektets planark.
   Samma ark och samma format som den gamla planvyn (plan.html): Apps Script-actions planRead/planWrite,
   bara ändrade celler skickas och varje rad kontrolleras mot det som lästes. Regelmotorn är ../plan-engine.js. */
import { rowsToPlan, planToRows, normResources, ensureRowsForAll, DEFAULT_RECIPIENTS, toS, addDays } from '../plan-engine.js';

const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

// Källor och projekt: samma nycklar som KC (kc_sources) och samma adress som plan.html (#tagg, ?src=)
export const KC = (() => {
  let s = lsGet('kc_sources', null);
  if (!s) { const url = lsGet('kc_url', ''), key = lsGet('kc_key', ''); s = url ? [{ id: 'jobb', label: 'Jobb', url, key }] : []; }
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const qs = new URLSearchParams(location.search);
  return { sources: s, src: qs.get('src') || 'jobb', tag: h && h !== 'pf' ? h : '', demo: qs.has('demo') };
})();

export async function kcApi(action, params, post) {
  const s = KC.sources.find(x => x.id === KC.src) || KC.sources[0];
  if (!s || !s.url || !s.key) throw { code: 'kc_nosource', message: 'KC är inte kopplat till någon källa' };
  let res;
  if (post) res = await fetch(s.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action, key: s.key }, params || {})) });
  else res = await fetch(s.url + '?' + new URLSearchParams(Object.assign({ action, key: s.key }, params || {})));
  const j = await res.json();
  if (!j.ok) throw { code: 'tool_error', message: j.error || 'fel' };
  return j;
}

export function normalize(p) {
  p.resources = normResources(p.resources).map(r => Object.assign({ blocks: [] }, r, { members: r.members.map(m => Object.assign({ blocks: [] }, m)) }));
  p.settings = p.settings || {};
  p.settings.breaks = p.settings.breaks || [];
  if (!p.recipients || !p.recipients.length) p.recipients = DEFAULT_RECIPIENTS.map(x => Object.assign({}, x));
  ensureRowsForAll(p);
  return p;
}

const SNAP = tag => 'kc_plansnap_' + JSON.stringify({ tag });

/** Läs planen. Senast lästa ark visas direkt (onCached), en färsk läsning görs alltid. */
export async function readPlan(tag, onCached) {
  const old = lsGet(SNAP(tag), null);
  if (old && old.sheets && onCached) { try { onCached(fromSnap(old)); } catch (e) {} }
  const d = await kcApi('planRead', { tag }, true);
  lsSet(SNAP(tag), d);
  return fromSnap(d);
}
function fromSnap(d) {
  const sh = d.sheets || {};
  if (!(sh.Faser || []).length) throw { message: 'fliken Faser är tom' };
  const plan = normalize(rowsToPlan(sh.Faser, sh.Resurser || [], sh['Inställningar'] || [], sh.Rader || [], sh.Kalender || [], sh.Mottagare || []));
  return { plan, raw: sh, version: d.version || 0, url: d.url || '' };
}

export async function sheetVersion(tag) { const r = await kcApi('planVersion', { tag }); return r.version || 0; }

// ---- Diff mot det som lästes ----
const cellS = v => String(v == null ? '' : v).trim();
export function diffTab(oldRows, newRows, keyCol) {
  const head = (newRows[0] || []).map(String), oh = ((oldRows || [])[0] || []).map(String);
  const ov = (r, c) => { const i = oh.indexOf(c); return i < 0 ? '' : cellS(r[i]); };
  const nv = (r, c) => cellS(r[head.indexOf(c)]);
  const rows = [], del = [];
  const changedCols = (o, n) => head.filter(c => c && ov(o, c) !== nv(n, c));
  const valsOf = (n, cols) => { const v = {}; cols.forEach(c => { v[c] = n[head.indexOf(c)] == null ? '' : n[head.indexOf(c)]; }); return v; };
  const old = oldRows || [[]];
  if (keyCol) {
    const byKey = new Map();
    old.forEach((r, i) => { if (!i) return; const k = ov(r, keyCol); if (!k) return; if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(i); });
    const seen = new Set();
    newRows.slice(1).forEach(n => {
      const k = nv(n, keyCol); if (!k) return;
      const list = byKey.get(k) || []; const i = list.find(x => !seen.has(x));
      if (i == null) { rows.push({ key: { [keyCol]: k }, values: valsOf(n, head.filter(c => c && nv(n, c))) }); return; }
      seen.add(i); const o = old[i]; const ch = changedCols(o, n); if (!ch.length) return;
      const expect = { [keyCol]: k }; if (oh.includes('Namn')) expect['Namn'] = ov(o, 'Namn'); ch.forEach(c => { if (oh.includes(c)) expect[c] = ov(o, c); });
      rows.push({ at: i + 1, key: { [keyCol]: k }, expect, values: valsOf(n, ch) });
    });
    byKey.forEach((list, k) => list.forEach(i => { if (!seen.has(i)) del.push({ at: i + 1, key: { [keyCol]: k }, expect: oh.includes('Namn') ? { Namn: ov(old[i], 'Namn') } : {} }); }));
  } else {
    const N = Math.max(old.length, newRows.length);
    for (let i = 1; i < N; i++) {
      const o = old[i], n = newRows[i];
      if (o && n) { const ch = changedCols(o, n); if (!ch.length) continue; const expect = {}; oh.forEach(c => { if (c) expect[c] = ov(o, c); }); rows.push({ at: i + 1, expect, values: valsOf(n, ch) }); }
      else if (n) { if (n.some(x => cellS(x))) rows.push({ values: valsOf(n, head.filter(c => c && nv(n, c))) }); }
      else if (o && o.some(x => cellS(x))) { const expect = {}; oh.forEach(c => { if (c) expect[c] = ov(o, c); }); del.push({ at: i + 1, expect }); }
    }
  }
  return { rows, del };
}

/** Spara planen. Mallar, budget, varianter och logg rörs inte här (de sköts i den gamla vyn).
    Fliken Status skrivs så att KC:s Idag ser kommande hållpunkter. Returnerar { raw, version, conflicts, miss }. */
export async function savePlan(tag, plan, sched, raw, statusRows) {
  const rows = planToRows(plan, sched);
  const tabs = [['Faser', rows.faser, 'ID'], ['Rader', rows.rader], ['Inställningar', rows.set], ['Resurser', rows.res], ['Kalender', rows.kal], ['Mottagare', rows.mot]];
  if (statusRows) tabs.push(['Status', statusRows]);
  let conflicts = 0, version = 0; const miss = [];
  for (const [tab, nw, key] of tabs) {
    const d = diffTab(raw[tab], nw, key);
    if (!d.rows.length && !d.del.length) continue;
    try {
      const r = await kcApi('planWrite', { tag, sheet: tab, keyCols: key ? [key] : undefined, rows: d.rows, del: d.del, log: { who: 'KC Planeraren', what: 'Ändrade ' + tab } }, true);
      conflicts += (r.conflicts || []).length; if (r.version) version = r.version;
    } catch (e) { miss.push(tab); }
  }
  if (miss.length === tabs.length) throw { message: 'ingen flik kunde sparas' };
  // läs om så att nästa diff görs mot det som faktiskt ligger i arket
  let fresh = raw;
  try { const d = await kcApi('planRead', { tag }, true); lsSet(SNAP(tag), d); fresh = d.sheets || raw; if (d.version) version = d.version; } catch (e) {}
  return { raw: fresh, version, conflicts, miss };
}

// ---- Utkast i webbläsaren (osparat finns kvar om fliken stängs) ----
export const draft = {
  get: tag => lsGet('kc_plan2.draft.' + (tag || 'demo'), null),
  set: (tag, plan) => lsSet('kc_plan2.draft.' + (tag || 'demo'), { at: Date.now(), plan }),
  clear: tag => { try { localStorage.removeItem('kc_plan2.draft.' + (tag || 'demo')); } catch (e) {} },
};

// ---- Exempelplan: visas med ?demo eller när KC saknar källa, så att ytan går att prova ----
export function demoPlan() {
  const S = '2027-09-01';
  const p = {
    meta: { title: 'Exempel · Långfilmstrilogi S5', company: 'Bigster', updated: toS(new Date()) },
    settings: { projectStart: S, holidays: true, breaks: [{ name: 'Jul och nyår', from: '2027-12-23', to: '2028-01-06', on: true }, { name: 'Sommar', from: '2028-07-03', to: '2028-08-04', on: true }] },
    resources: [], recipients: [],
    rows: [
      { id: 'r1', section: 'Utveckling', name: 'Manus' }, { id: 'r2', section: 'Utveckling', name: 'Green light' },
      { id: 'r3', section: 'Förproduktion', name: 'Soft prep' }, { id: 'r4', section: 'Förproduktion', name: 'Hard prep' }, { id: 'r5', section: 'Förproduktion', name: 'Casting' }, { id: 'r6', section: 'Förproduktion', name: 'Location scout' },
      { id: 'r7', section: 'Inspelning', name: 'Huvudinspelning' },
      { id: 'r8', section: 'Klipp', name: 'Klipp F1' }, { id: 'r9', section: 'Klipp', name: 'Klipp F2' }, { id: 'r10', section: 'Klipp', name: 'Klipp F3' },
      { id: 'r11', section: 'Ljud', name: 'Ljudläggning' }, { id: 'r12', section: 'Bild', name: 'Grade och VFX' },
      { id: 'r13', section: 'Leverans', name: 'Leveranser' },
    ],
    tasks: [
      { id: 'man', name: 'Manus V3 alla filmer', group: 'Utveckling', row: 'r1', type: 'fixed', start: '2027-09-01', end: '2027-09-24' },
      { id: 'gl', name: 'Green light', group: 'Utveckling', row: 'r2', type: 'fixed', ms: true, locked: true, start: '2027-09-30', end: '2027-09-30' },
      { id: 'sp', name: 'Soft prep', group: 'Förproduktion', row: 'r3', dur: 30, deps: [{ id: 'gl', type: 'FS', lag: 15 }] },
      { id: 'hp', name: 'Hard prep', group: 'Förproduktion', row: 'r4', dur: 35, deps: [{ id: 'sp', type: 'FS', lag: 0 }] },
      { id: 'cast', name: 'Casting', group: 'Förproduktion', row: 'r5', dur: 25, color: 'purple', deps: [{ id: 'sp', type: 'SS', lag: 5 }] },
      { id: 'loc', name: 'Location scout', group: 'Förproduktion', row: 'r6', dur: 20, color: 'orange', deps: [{ id: 'sp', type: 'SS', lag: 10 }] },
      { id: 'ins', name: 'Inspelning 69 dagar', group: 'Inspelning', row: 'r7', dur: 69, cal: 's4', deps: [{ id: 'hp', type: 'FS', lag: 0 }] },
      { id: 'k1', name: 'Klipp F1', group: 'Klipp', row: 'r8', film: 1, dur: 45, deps: [{ id: 'ins', type: 'SS', lag: 20 }] },
      { id: 'pl1', name: 'Picture lock F1', group: 'Klipp', row: 'r8', film: 1, type: 'milestone', ms: true, deps: [{ id: 'k1', type: 'FS', lag: 0 }] },
      { id: 'k2', name: 'Klipp F2', group: 'Klipp', row: 'r9', film: 2, dur: 45, deps: [{ id: 'k1', type: 'SS', lag: 20 }] },
      { id: 'pl2', name: 'Picture lock F2', group: 'Klipp', row: 'r9', film: 2, type: 'milestone', ms: true, deps: [{ id: 'k2', type: 'FS', lag: 0 }] },
      { id: 'k3', name: 'Klipp F3', group: 'Klipp', row: 'r10', film: 3, dur: 45, deps: [{ id: 'k2', type: 'SS', lag: 20 }] },
      { id: 'pl3', name: 'Picture lock F3', group: 'Klipp', row: 'r10', film: 3, type: 'milestone', ms: true, deps: [{ id: 'k3', type: 'FS', lag: 0 }] },
      { id: 'lj1', name: 'Ljud F1', group: 'Ljud', row: 'r11', film: 1, dur: 25, deps: [{ id: 'pl1', type: 'FS', lag: 0 }] },
      { id: 'lj2', name: 'Ljud F2', group: 'Ljud', row: 'r11', film: 2, dur: 25, deps: [{ id: 'pl2', type: 'FS', lag: 0 }] },
      { id: 'lj3', name: 'Ljud F3', group: 'Ljud', row: 'r11', film: 3, dur: 25, deps: [{ id: 'pl3', type: 'FS', lag: 0 }] },
      { id: 'gr1', name: 'Grade F1', group: 'Bild', row: 'r12', film: 1, dur: 15, deps: [{ id: 'pl1', type: 'FS', lag: 5 }] },
      { id: 'gr2', name: 'Grade F2', group: 'Bild', row: 'r12', film: 2, dur: 15, deps: [{ id: 'pl2', type: 'FS', lag: 5 }] },
      { id: 'gr3', name: 'Grade F3', group: 'Bild', row: 'r12', film: 3, dur: 15, deps: [{ id: 'pl3', type: 'FS', lag: 5 }] },
      { id: 'lv1', name: 'Leverans F1', group: 'Leverans', row: 'r13', film: 1, type: 'milestone', ms: true, deps: [{ id: 'lj1', type: 'FS', lag: 3 }, { id: 'gr1', type: 'FS', lag: 3 }] },
      { id: 'lv2', name: 'Leverans F2', group: 'Leverans', row: 'r13', film: 2, type: 'milestone', ms: true, deps: [{ id: 'lj2', type: 'FS', lag: 3 }, { id: 'gr2', type: 'FS', lag: 3 }] },
      { id: 'lv3', name: 'Leverans F3', group: 'Leverans', row: 'r13', film: 3, type: 'milestone', ms: true, deps: [{ id: 'lj3', type: 'FS', lag: 3 }, { id: 'gr3', type: 'FS', lag: 3 }] },
    ],
  };
  return normalize(p);
}
export { addDays };
