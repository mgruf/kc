/* Synk iCloud ⇄ Google. syncPlan räknar ut vad som skulle ändras utan att skriva något.
   runSync skriver: lägger bara till (nya kort, saknade adresser och nummer, tomt företag och tom roll).
   Tar aldrig bort och skriver aldrig över. Olika uppgifter och dubbletter rörs inte, de visas för Mathias.
   Fält: namn (bara vid nya kort), e-post, telefon, företag, roll. */
import { buildPeople, nameKey, phoneKey } from './person.js';

const lc = e => String(e || '').trim().toLowerCase();
const isApple = c => String(c.id || '').startsWith('apple:');
/** Det som finns i from men inte i to. Samma värde två gånger tas en gång. own(k) = false hoppar över värden som hör till någon annan. */
const missing = (from, to, key, own = () => true) => { const seen = new Set((to || []).map(key)); return (from || []).filter(v => { const k = key(v); if (!k || seen.has(k) || !own(k)) return false; seen.add(k); return true; }); };

/** cards = alla kort (Google och iCloud). */
export function syncPlan(cards, opts = {}) {
  const plan = { toGoogle: [], toApple: [], fill: [], conflicts: [], dupes: [], same: 0, people: 0 };
  const people = buildPeople(cards, opts);
  // Vem som har en adress eller ett nummer. Står en kollegas adress på någons kort ska den inte kopieras dit den inte hör hemma.
  const owners = new Map();
  people.forEach((p, i) => p.cards.forEach(c => [...(c.emails || []).map(e => 'e:' + lc(e)), ...(c.phones || []).map(t => 't:' + phoneKey(t))].forEach(k => { if (k.length > 2) (owners.get(k) || owners.set(k, new Set()).get(k)).add(i); })));
  // Kort med samma namn på båda sidor men inget gemensamt (t.ex. ett företag med bara namn) räknas som samma: skapa inget nytt kort.
  const sideNames = side => new Set(people.filter(p => p.cards.length === 1 && isApple(p.cards[0]) === side).map(p => nameKey(p.cards[0].name)).filter(Boolean));
  const appleNames = sideNames(true), googleNames = sideNames(false);
  for (const [i, p] of people.entries()) {
    const g = p.cards.filter(c => !isApple(c)), a = p.cards.filter(isApple);
    plan.people++;
    if (g.length > 1 || a.length > 1) { plan.dupes.push({ name: p.name, google: g.length, icloud: a.length, cards: p.cards }); continue; }
    const ownE = e => owners.get('e:' + lc(e))?.size === 1, ownT = t => !phoneKey(t) || owners.get('t:' + phoneKey(t))?.size === 1;
    const fresh = from => ({ ...card(p), emails: p.emails.filter(ownE), phones: p.phones.filter(ownT), from });
    // Ett kort utan eget namn, adress eller nummer går inte att känna igen efteråt och skulle skapas igen varje gång.
    const blank = c => !nameKey(c.name) && !(c.emails || []).some(ownE) && !(c.phones || []).some(t => phoneKey(t) && ownT(t));
    if (p.cards.length === 1 && blank(p.cards[0])) { plan.same++; continue; }
    if (!g.length) { if (googleNames.has(nameKey(a[0].name))) plan.same++; else plan.toGoogle.push(fresh(a[0].id)); continue; }
    if (!a.length) { if (!appleNames.has(nameKey(g[0].name))) plan.toApple.push(fresh(g[0].id)); continue; }
    const G = g[0], A = a[0];
    const mine = pre => k => owners.get(pre + k)?.size === 1;
    const add = { google: { emails: missing(A.emails, G.emails, lc, mine('e:')), phones: missing(A.phones, G.phones, phoneKey, mine('t:')) },
                  icloud: { emails: missing(G.emails, A.emails, lc, mine('e:')), phones: missing(G.phones, A.phones, phoneKey, mine('t:')) } };
    const diff = [];
    for (const f of ['org', 'title']) {
      const x = String(G[f] || '').trim(), y = String(A[f] || '').trim();
      if (x && !y) add.icloud[f] = x; else if (y && !x) add.google[f] = y;
      else if (x && y && x.toLowerCase() !== y.toLowerCase()) diff.push({ field: f, google: x, icloud: y });
    }
    if (nameKey(G.name) && nameKey(A.name) && nameKey(G.name) !== nameKey(A.name)) diff.push({ field: 'name', google: G.name, icloud: A.name });
    const has = x => x.emails.length || x.phones.length || x.org || x.title;
    // Olika uppgifter: hela personen väntar på Mathias, inget fylls i under tiden.
    if (diff.length) { plan.conflicts.push({ name: p.name, diff, google: G, icloud: A }); continue; }
    if (has(add.google) || has(add.icloud)) plan.fill.push({ name: p.name, google: G, icloud: A, add });
    else plan.same++;
  }
  return plan;
}
const card = p => ({ name: p.name, emails: p.emails, phones: p.phones, org: p.org, title: p.title });
const vals = x => [...x.emails, ...x.phones, x.org, x.title].filter(Boolean);
export const fillText = (f, side) => vals(f.add[side]);

/** Stegen synken skulle ta, i ordning: ifyllnader först, sedan nya kort. */
export function syncSteps(plan) {
  const steps = [];
  for (const f of plan.fill) {
    const g = f.add.google, a = f.add.icloud, G = f.google;
    if (vals(g).length) steps.push({ name: f.name, where: 'Google', what: 'fyller i ' + vals(g).join(', '), google: { id: G.id, name: G.name, notes: G.notes || '',
      emails: [...(G.emails || []), ...g.emails], phones: [...(G.phones || []), ...g.phones], org: G.org || g.org || '', title: G.title || g.title || '' } });
    if (vals(a).length) steps.push({ name: f.name, where: 'iCloud', what: 'fyller i ' + vals(a).join(', '), apple: { id: f.icloud.id, ...a } });
  }
  for (const c of plan.toApple) steps.push({ name: c.name, where: 'iCloud', what: 'nytt kort', apple: { name: c.name, emails: c.emails, phones: c.phones, org: c.org, title: c.title } });
  for (const c of plan.toGoogle) steps.push({ name: c.name, where: 'Google', what: 'nytt kort', google: { name: c.name, emails: c.emails, phones: c.phones, org: c.org, title: c.title } });
  return steps;
}

/** Skriver högst limit steg. io = { google(contact), apple(params) } som returnerar ett löfte. Stannar vid första felet. */
export async function runSync(steps, limit, io, log = () => {}) {
  const done = [];
  for (const s of steps.slice(0, limit)) {
    try {
      const r = s.google ? await io.google(s.google) : await io.apple(s.apple);
      if (r && r.skipped) { log({ ...s, ok: true, skipped: r.skipped }); continue; }   // kortet går inte att ändra, gå vidare
      done.push(s); log({ ...s, ok: true });
    }
    catch (e) { log({ ...s, ok: false, error: String(e.message || e) }); return { done, error: `${s.name}: ${e.message || e}` }; }
  }
  return { done };
}

/** Nyckel för ett steg, så att kort som inte går att ändra kan hoppas över nästa gång. */
export const stepKey = s => (s.where || '') + ':' + ((s.apple && s.apple.id) || (s.google && s.google.id) || s.name);

/** Mathias har valt vilken uppgift som gäller: side är sidan vars värde behålls, och det skrivs till den andra. */
export function resolveStep(c, field, side) {
  const d = c.diff.find(x => x.field === field); if (!d) return null;
  const value = d[side], label = { name: 'namn', org: 'företag', title: 'titel' }[field] || field;
  if (side === 'google') return { name: c.name, where: 'iCloud', what: `${label} blir "${value}"`, apple: { id: c.icloud.id, set: { [field]: value } } };
  const G = c.google;
  return { name: c.name, where: 'Google', what: `${label} blir "${value}"`, google: { id: G.id, name: G.name, notes: G.notes || '', emails: G.emails || [], phones: G.phones || [], org: G.org || '', title: G.title || '', [field]: value } };
}

/** Flera val för samma person blir ett steg per sida, så att ett senare steg inte skriver tillbaka ett gammalt värde. */
export function resolveSteps(conflicts, picks) {
  const out = new Map();
  for (const [k, side] of picks) {
    const [i, field] = k.split('|'), c = conflicts.find(x => x.google.id === i); if (!c) continue;   // i = Google-kortets id, stabilt om listan ändras
    const s = resolveStep(c, field, side); if (!s) continue;
    const key = s.where + ':' + i, prev = out.get(key);
    if (!prev) { out.set(key, s); continue; }
    if (s.google) Object.assign(prev.google, { [field]: s.google[field] }); else Object.assign(prev.apple.set, s.apple.set);
    prev.what += ', ' + s.what;
  }
  return [...out.values()];
}

/** Samma person: dubbletterna på varje sida slås ihop till kortet med mest uppgifter. */
export function mergeSteps(d) {
  const size = c => (c.emails || []).length + (c.phones || []).length + (c.org ? 1 : 0) + (c.title ? 1 : 0) + (c.notes ? 1 : 0);
  const out = [];
  for (const [where, side] of [['Google', d.cards.filter(c => !isApple(c))], ['iCloud', d.cards.filter(isApple)]]) {
    if (side.length < 2) continue;
    const keep = [...side].sort((a, b) => size(b) - size(a))[0];
    out.push({ name: d.name, where, what: `slår ihop ${side.length} kort`, merge: { keep: keep.id, remove: side.filter(c => c !== keep).map(c => c.id) } });
  }
  return out;
}
