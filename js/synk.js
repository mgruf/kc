/* Synk iCloud ⇄ Google, steg 1: provkörning. Räknar bara ut vad som skulle ändras, skriver ingenting.
   Fält som synkas: namn, e-post, telefon, företag, roll. Ingenting tas bort. */
import { buildPeople, nameKey, phoneKey } from './person.js';

const lc = e => String(e || '').trim().toLowerCase();
const isApple = c => String(c.id || '').startsWith('apple:');

/** cards = alla kort (Google och iCloud). Ger planen: vad som skulle skapas, fyllas i och vad som är oklart. */
export function syncPlan(cards, opts = {}) {
  const plan = { toGoogle: [], toApple: [], fill: [], conflicts: [], dupes: [], same: 0, people: 0 };
  for (const p of buildPeople(cards, opts)) {
    const g = p.cards.filter(c => !isApple(c)), a = p.cards.filter(isApple);
    plan.people++;
    if (g.length > 1 || a.length > 1) plan.dupes.push({ name: p.name, google: g.length, icloud: a.length });
    if (!g.length) { plan.toGoogle.push(card(p)); continue; }
    if (!a.length) { plan.toApple.push(card(p)); continue; }
    const G = g[0], A = a[0], add = { google: [], icloud: [] };
    const missing = (from, to, key, f) => (from[f] || []).filter(v => key(v) && !(to[f] || []).some(w => key(w) === key(v)));
    missing(A, G, lc, 'emails').forEach(v => add.google.push(v));
    missing(G, A, lc, 'emails').forEach(v => add.icloud.push(v));
    missing(A, G, phoneKey, 'phones').forEach(v => add.google.push(v));
    missing(G, A, phoneKey, 'phones').forEach(v => add.icloud.push(v));
    const diff = [];
    for (const f of ['org', 'title']) {
      const x = String(G[f] || '').trim(), y = String(A[f] || '').trim();
      if (x && !y) add.icloud.push(x); else if (y && !x) add.google.push(y);
      else if (x && y && x.toLowerCase() !== y.toLowerCase()) diff.push({ field: f, google: x, icloud: y });
    }
    if (nameKey(G.name) && nameKey(A.name) && nameKey(G.name) !== nameKey(A.name)) diff.push({ field: 'name', google: G.name, icloud: A.name });
    if (diff.length) plan.conflicts.push({ name: p.name, diff });
    if (add.google.length || add.icloud.length) plan.fill.push({ name: p.name, ...add });
    if (!diff.length && !add.google.length && !add.icloud.length) plan.same++;
  }
  return plan;
}
const card = p => ({ name: p.name, emails: p.emails, phones: p.phones, org: p.org, title: p.title });
