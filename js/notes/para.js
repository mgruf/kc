/* Mapparna i Anteckningar enligt PARA: Inkorg, Projects, Areas, Resources, Archive. Ren räkning, inget ritas här.
   Bara projekt är undermappar. Areas och Resources är platta listor, och mappar som ändå finns i dem (Apple Notes) blir filter i listan.
   Trädet räknas fram ur det som finns: projekten i Projekthubben, mapparna i KC och mapparna i Apple Notes. Inget flyttas
   av att det visas här. Egna val (plats, ikon, färg) ligger i layouten _KNPARA: { f: { mappnyckel: { g, ic, col } }, imp: { appleId: 1 } }. */
export const GRUPPER = [['in', 'Inkorg', 'inbox', '#9A5A00'], ['p', 'Projects', 'flag', '#2457D6'], ['a', 'Areas', 'target', '#0B8457'], ['r', 'Resources', 'book', '#8A2FC4'], ['x', 'Archive', 'archive', '#77777E']];
export const gruppNamn = g => GRUPPER.find(x => x[0] === g)?.[1] || '';

/** Samma mapp oavsett emoji, skiljetecken och stora bokstäver: "#JohanFalk-S04" och "Johan Falk S04". */
export const norm = s => String(s || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** Mappnamnet som det visas: utan emoji, sorteringssiffra och #. */
export const visa = s => String(s || '').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').replace(/^\s*\d\.\s+/, '').replace(/^[\s#_]+/, '').replace(/\s{2,}/g, ' ').trim() || String(s || '');

/** Var en mapp hör hemma om man inte valt själv: [grupp, är det själva gruppens mapp]. */
export function gissa(namn) {
  const n = visa(namn).toLowerCase(), raw = String(namn || '').trim();
  if (!raw || /^(inbox|inkorg|anteckningar|notes)$/.test(n)) return ['in', true];
  if (/^(projects?|projekt)$/.test(n)) return ['p', true];
  if (/^(areas?|områden?)$/.test(n)) return ['a', true];
  if (/^(resources?|resurser|resurs)$/.test(n)) return ['r', true];
  if (/^(archives?|arkiv)$/.test(n)) return ['x', true];
  if (raw.startsWith('#')) return ['p', false];
  if (raw.startsWith('_') || /arkiv|archive|\d{4}\s*[–-]\s*\d{4}/.test(n)) return ['x', false];
  if (/resurs|resourc|mallar|templates|referens/.test(n)) return ['r', false];
  return ['a', false];
}
const IKON = [[/famil|hem\b|hus|bostad/, 'hus'], [/ekonomi|budget|kvitto|faktur/, 'kvitto'], [/häls|trän|gym/, 'hantel'], [/resa|resor|semester/, 'vaska'], [/delat|team|person|cast/, 'folk'], [/app|dator|teknik|system/, 'skarm'], [/idé|ide\b|ideer/, 'lampa'], [/bok|läs|manus|artik/, 'bok'], [/avtal|juridik/, 'vag'], [/mat|recept|restaurang/, 'kopp'], [/bil\b|bilar/, 'bil'], [/köp|önske|shopping/, 'pase'], [/mejl|brev/, 'kuvert']];
export const gissaIkon = namn => IKON.find(([re]) => re.test(visa(namn).toLowerCase()))?.[1] || '';

/** projekt: [{ tag, name, short, mode, arkiv, omrade }] (bara sådant som finns i Projekthubben, aldrig lösa taggar) · mappar: [{ src, name }] (KC) · noter: alla synliga, { _src, folder, tags: Set med små bokstäver utan # } · cfg: _KNPARA
    Ger { in, p, a, r, x } med { noter, lista }, där varje post i lista är { key, namn, tag, g, egen, delar: [[src, mapp]], noter, ic, col }. */
export function byggTrad({ projekt = [], mappar = [], noter = [], cfg = {} }) {
  const ut = {}; GRUPPER.forEach(([g]) => { ut[g] = { los: [], lista: [] }; });
  const f = cfg.f || {}, tagg = t => String(t).replace(/^#/, '').toLowerCase();
  const P = projekt.map(p => ({ key: 'proj:' + p.tag, namn: p.name, tag: p.tag, mode: p.mode, g: p.arkiv ? 'x' : p.omrade ? 'a' : 'p', delar: [], noter: new Set(), ic: '', col: '' }));
  const medTagg = new Map(P.map(p => [tagg(p.tag), p]));
  const pNamn = new Map(); P.forEach((p, i) => [projekt[i].name, projekt[i].tag, projekt[i].short].filter(Boolean).forEach(n => { if (norm(n) && !pNamn.has(norm(n))) pNamn.set(norm(n), p); }));
  // Mapparna, med sina anteckningar
  const M = new Map();
  const mapp = (src, name) => { const k = src + '/' + name; if (!M.has(k)) M.set(k, { src, name, noter: [] }); return M.get(k); };
  mappar.forEach(m => mapp(m.src, m.name));
  noter.forEach(n => mapp(n._src, n.folder || '').noter.push(n));
  const egna = new Map();
  for (const m of M.values()) {
    const k = norm(visa(m.name)), [g0, rot] = gissa(m.name), val = f[k] || {};
    if (rot) { ut[g0].los.push(...m.noter); continue; }
    // Projektets mapp: samma namn, eller en #-mapp där det mesta bär projektets tagg.
    let p = pNamn.get(k);
    if (!p && m.name.startsWith('#') && m.noter.length) {
      const c = new Map(); m.noter.forEach(n => n.tags.forEach(t => { const q = medTagg.get(t); if (q) c.set(q, (c.get(q) || 0) + 1); }));
      const top = [...c].sort((a, b) => b[1] - a[1])[0]; if (top && top[1] >= m.noter.length * .6) p = top[0];
    }
    if (p) { p.delar.push([m.src, m.name]); m.noter.forEach(n => p.noter.add(n)); continue; }
    if (!egna.has(k)) egna.set(k, { key: 'mapp:' + k, namn: visa(m.name), tag: '', g: val.g || g0, egen: !!val.g, delar: [], noter: new Set(), ic: val.ic ?? gissaIkon(m.name), col: val.col || '' });
    const e = egna.get(k); e.delar.push([m.src, m.name]); if (m.src !== 'apple') { e.namn = m.name; e.egen = true; } m.noter.forEach(n => e.noter.add(n));
  }
  // En anteckning med projektets tagg hör till projektet var den än ligger, och ligger den löst i Inkorgen räknas den som sorterad.
  noter.forEach(n => n.tags.forEach(t => medTagg.get(t)?.noter.add(n)));
  ut.in.los = ut.in.los.filter(n => ![...n.tags].some(t => medTagg.has(t)));
  P.forEach(p => ut[p.g].lista.push(p));
  [...egna.values()].sort((a, b) => a.namn.localeCompare(b.namn, 'sv')).forEach(e => ut[e.g === 'in' ? 'a' : e.g].lista.push(e));
  GRUPPER.forEach(([g]) => { const s = new Set(ut[g].los); ut[g].lista.forEach(x => { x.noter.forEach(n => s.add(n)); x.noter = [...x.noter]; }); ut[g].noter = [...s]; });
  return ut;
}
/** Det som står som undermapp i trädet, och det som bara är filter överst i gruppens lista. */
export const undermappar = (t, g) => t[g].lista.filter(x => g === 'p' || (g === 'x' && x.tag));
export const filter = (t, g) => t[g].lista.filter(x => g !== 'p' && !(g === 'x' && x.tag));
export const allaPoster = t => GRUPPER.flatMap(([g]) => t[g].lista);
/** Hitta en post på nyckel, eller på den mapp den innehåller (gamla sparade val som "jobb:Vittring"). */
export function hitta(t, key) {
  const l = allaPoster(t), x = l.find(p => p.key === key); if (x) return x;
  const m = /^(jobb|privat|apple):(.+)$/.exec(key || ''); return m ? l.find(p => p.delar.some(([s, n]) => s === m[1] && n === m[2])) : undefined;
}
