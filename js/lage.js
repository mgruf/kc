/* LÄGET – ren logik (testas i test/lage.test.mjs): sökorden för ett projekt och vilka uppgifter som hör dit utan tagg. */
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TKN = '0-9A-Za-zÅÄÖåäöÉé';

/** "Johan Falk S4" + "#JF4" ger JF4, Johan Falk S4, Johan Falk, JF och Falk. Orden är de man faktiskt skriver i mejl. */
export function sokord(namn, tag) {
  const t = String(tag || '').replace(/^#/, ''), n = String(namn || '').trim();
  const bas = n.replace(/[\s,]+(?:s|säsong|season|del|film)?\s*\d+$/i, '').trim(), bokst = (/^([A-ZÅÄÖ]{2,6})\d+$/i.exec(t) || [])[1] || '', delar = bas.split(/\s+/);
  const sist = delar.length > 1 && delar.at(-1).length >= 4 && bas !== n ? delar.at(-1) : '';
  const sett = new Set();
  return [t, n, bas, bokst, sist].filter(x => x.length > 1 && !sett.has(x.toLowerCase()) && sett.add(x.toLowerCase()));
}
/** Hör texten till projektet? Ord måste stå för sig själva: "JF" finns inte i "JFK". */
export const nyckel = ord => ord.length ? new RegExp(`(^|[^${TKN}])(${ord.map(esc).join('|')})(?![${TKN}])`, 'i') : null;

/** Uppgifterna med taggen, och de som nämner projektet men saknar projekttagg. kanda = taggarna på alla projekt. */
export function uppgifterFor(tasks, tag, ord, kanda) {
  const re = nyckel(ord), k = new Set(kanda);
  return tasks.filter(t => t.mode !== 'privat' && ((t.tags || []).includes(tag) || (!(t.tags || []).some(g => k.has(g)) && re?.test(String(t.title)))));
}
