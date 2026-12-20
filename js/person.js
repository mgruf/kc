/* Vad som är samma person. Samma regler som MailPros PersonBook.swift, ändra på båda ställena.
   - kort som delar e-post eller telefonnummer, om namnen inte säger emot (kollegor kan dela info@ eller växel)
   - kort med samma för- och efternamn, om man inte valt Dela upp
   - adresser man själv sagt hör till en person (links: adress → någon av personens adresser) */
export const cleanName = n => { const s = String(n || '').replace(/^[\s"']+|[\s"']+$/g, '').replace(/\s+/g, ' '); return s.includes('@') ? '' : s; };
export const nameKey = n => { const p = cleanName(n).split(/,(.*)/s).map(x => (x || '').trim()); return (p[1] ? p[1] + ' ' + p[0] : cleanName(n)).toLowerCase(); };
/** Sista nio siffrorna: 070-123 45 67 och +46 70 123 45 67 är samma nummer. */
export const phoneKey = t => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 8 ? d.slice(-9) : ''; };
export function compatible(a, b, splits = new Set()) {
  const ka = nameKey(a), x = new Set(ka.split(' ').filter(Boolean)), y = new Set(nameKey(b).split(' ').filter(Boolean));
  const sub = (p, q) => [...p].every(w => q.has(w));
  if (sub(x, y) && sub(y, x)) return !splits.has(ka);
  return sub(x, y) || sub(y, x);
}
const uniqBy = (list, key) => { const seen = new Set(); return list.filter(x => { const k = key(x); return k && !seen.has(k) && seen.add(k); }); };
const lc = e => String(e || '').trim().toLowerCase();

/** cards = kontaktkort ({ id, name, emails, phones, … }), Google först. Ger en post per person. */
export function buildPeople(cards, { splits = [], links = {} } = {}) {
  const S = new Set(splits), parent = cards.map((_, i) => i);
  const root = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const join = (a, b) => { const x = root(a), y = root(b); if (x !== y) parent[Math.max(x, y)] = Math.min(x, y); };
  const byName = new Map(), shared = new Map();
  cards.forEach((c, i) => {
    const k = nameKey(c.name);
    if (k.includes(' ') && !S.has(k)) byName.has(k) ? join(byName.get(k), i) : byName.set(k, i);
    const keys = new Set([...(c.emails || []).map(lc).filter(Boolean).map(e => 'e:' + e), ...(c.phones || []).map(phoneKey).filter(Boolean).map(t => 't:' + t)]);
    keys.forEach(x => shared.has(x) ? shared.get(x).push(i) : shared.set(x, [i]));
  });
  shared.forEach(g => g.forEach((i, n) => g.slice(0, n).forEach(j => { if (compatible(cards[i].name, cards[j].name, S)) join(j, i); })));
  const extra = new Map();
  Object.entries(links).forEach(([e, a]) => {
    const own = shared.get('e:' + a)?.[0]; if (own == null) return;
    const other = shared.get('e:' + e)?.[0];
    if (other != null) join(own, other); else extra.set(own, [...(extra.get(own) || []), e]);
  });
  const groups = new Map();
  cards.forEach((c, i) => { const r = root(i); groups.has(r) ? groups.get(r).push(i) : groups.set(r, [i]); });
  const taken = new Set(), first = (cs, f) => cs.map(c => c[f]).find(Boolean) || '';
  return [...groups.values()].map(ix => {
    const cs = ix.map(i => cards[i]);
    // En adress visas hos en person. Delar två olika personer info@ får den första ha den.
    const emails = uniqBy([...cs.flatMap(c => c.emails || []), ...ix.flatMap(i => extra.get(i) || [])], lc).filter(e => !taken.has(lc(e)));
    emails.forEach(e => taken.add(lc(e)));
    const names = cs.map(c => cleanName(c.name)).filter(Boolean);
    // Kortet man ändrar: Google-kortet om det finns. Bara det kortets egna uppgifter får sparas tillbaka.
    const card = cs.find(c => c.id && !String(c.id).startsWith('apple:')) || cs[0];
    return { ...card, card, cards: cs, name: names.find(n => n.includes(' ')) || names[0] || emails[0] || '', emails, email: lc(emails[0]), key: lc(emails[0]) || card.id,
      phones: uniqBy(cs.flatMap(c => c.phones || []), t => phoneKey(t) || String(t).trim()), labels: [...new Set(cs.flatMap(c => c.labels || []))],
      org: first(cs, 'org'), title: first(cs, 'title'), notes: first(cs, 'notes'), photo: first(cs, 'photo'), source: 'kontakter' };
  });
}

/** Personen man menar när man skrivit ett namn: hela namnet, annars enda namnträffen. */
export function onlyPerson(q, people) {
  q = cleanName(q).toLowerCase(); if (q.length < 3) return null;
  const hits = people.filter(p => { const n = String(p.name || '').toLowerCase(); return p.emails?.length && (n.startsWith(q) || n.split(' ').some(w => w.startsWith(q))); });
  const exact = hits.filter(p => p.name.toLowerCase() === q);
  return exact.length === 1 ? exact[0] : hits.length === 1 ? hits[0] : null;
}
