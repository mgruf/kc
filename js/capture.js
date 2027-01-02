/* KC – smartare fångst. Plockar ut "@person" och "senast fre"/"deadline 12/12" ur en rad innan datum och
   taggar tolkas, och ger tillbaka anteckningsrader (Kontakt, Deadline) som följer med uppgiften. */
import { people, ymd, allContexts, statusByPrefix, todayStr } from './core.js';
import { normRule } from './recur.js';
import { parseQuick } from './quickparse.js';

const WORD = '[A-Za-zÅÄÖåäöÉéÜü][\\wÅÄÖåäöÉéÜü.-]*';
export function preCapture(raw) {
  let text = ' ' + String(raw || '') + ' ', deadline = null, person = null, personText = null;
  // Deadline: "senast fre", "deadline 12/12", "dl imorgon", "senast den 20 dec"
  const dm = new RegExp('\\s(?:senast|deadline|dl)\\s+((?:den\\s+)?(?:\\d{1,2}(?:[/.]\\d{1,2})?(?:\\s+[a-zåäö]{3,})?|' + WORD + '(?:\\s+\\d{1,2}\\/\\d{1,2})?))(?=\\s)', 'i').exec(text);
  if (dm) {
    try { const r = parseQuick(dm[1], { kind: 'task', now: new Date() }); if (r?.date) { deadline = r.date; text = text.replace(dm[0], ' '); } } catch {}
  }
  // @person: "@Folke", "@Folke Andersson" – matchas mot Kontakter och kontaktrader
  const pm = new RegExp('\\s@(' + WORD + '(?:\\s[A-ZÅÄÖ][\\wåäö-]+)?)', 'u').exec(text);
  if (pm) {
    const q = pm[1].toLowerCase(), all = people();
    const hit = all.find(p => String(p.name || '').toLowerCase() === q)
      || all.filter(p => String(p.name || '').toLowerCase().startsWith(q + ' ') || String(p.name || '').toLowerCase().split(' ')[0] === q.split(' ')[0]).sort((a, b) => (b.source === 'kontakter') - (a.source === 'kontakter'))[0];
    personText = pm[1];
    if (hit && hit.email) person = { name: hit.name, email: hit.email };
    // Namnet står kvar i titeln om det inte redan finns där.
    const inTitle = new RegExp('\\b' + pm[1].split(' ')[0] + '\\b', 'i').test(text.replace(pm[0], ' '));
    text = text.replace(pm[0], inTitle ? ' ' : ' ' + (hit ? String(hit.name).split(' ')[0] : pm[1]));
  }
  // :kontext – "Ring Folke :telefon". Kräver mellanslag före och bokstav efter, så 12:30 påverkas inte.
  const contexts = [];
  text = text.replace(new RegExp('\\s:(' + WORD + ')', 'g'), (m, c) => { const n = c.replace(/[.-]+$/, ''); const known = allContexts().find(x => x.toLowerCase() === n.toLowerCase()); contexts.push(known || n[0].toUpperCase() + n.slice(1)); return ' '; });
  // Prioritet och flagga som i Påminnelser: avsluta med "!", "!!" eller "!!!", och "*flagga" eller "*f" flaggar.
  let prio = '', flag = false;
  text = text.replace(/\s(!{1,3})(?=\s)/, (m, x) => { prio = ['', 'låg', 'medel', 'hög'][x.length]; return ' '; });
  text = text.replace(/\s\*(?:flagga|flag|f)(?=\s)/i, () => { flag = true; return ' '; });
  // Klockslag: "kl 14", "kl 14:30" – datumet tolkas som vanligt, tiden sparas på uppgiften.
  let clock = '';
  text = text.replace(/\skl\.?\s*(\d{1,2})(?:[:.](\d{2}))?(?=\s)/i, (m, h, mi) => { if (+h > 23) return m; clock = String(h).padStart(2, '0') + ':' + (mi || '00'); return ' '; });
  text = text.replace(/\s{2,}/g, ' ').trim();
  const lines = [];
  if (prio) lines.push(`Prioritet: ${prio}`);
  if (flag) lines.push('Flagga: ja');
  if (clock) lines.push(`Klockan: ${clock}`);
  if (contexts.length) lines.push(`Kontext: ${[...new Set(contexts)].join(', ')}`);
  if (person) lines.push(`Kontakt: ${person.name} <${person.email}>`);
  if (deadline) lines.push(`Deadline: ${deadline}`);
  return { text, deadline, person, personText, prio, flag, clock, contexts: [...new Set(contexts)], notes: lines.join('\n') };
}
/** "!nästa", "!fokus" och "!svara" i en rad. Fokus är dagens val och Svara en kontext, så båda blir status Nästa. */
export function statusIn(raw) {
  let status = null, focus = false, svar = false;
  const src = String(raw || '').replace(/(^|\s)!([A-Za-zÅÄÖåäö][0-9A-Za-zÅÄÖåäö_]*)/, (m, a, w) => { if (/^fok(us?)?$/i.test(w)) focus = true; if (/^svara$/i.test(w)) svar = true; const s = statusByPrefix(focus || svar ? 'nästa' : w); if (!s) return m; status = s; return a; });
  return { src, status, focus, svar };
}
/** En rad text → allt som behövs för addTask. Samma tolkning överallt där man skriver en ny uppgift:
    datum, klockslag, #projekt, @person, :kontext, !status, senast fre, varje vecka. */
export function taskFrom(raw) {
  let { src, status, focus, svar } = statusIn(raw);
  const pc = preCapture(src);
  let r = {}; try { r = parseQuick(pc.text, { kind: 'task', now: new Date() }) || {}; } catch {}
  const tags = [...new Set((r.tags?.length ? r.tags : pc.text.match(/#[0-9A-Za-zÅÄÖåäö_-]+/g) || []).map(x => x.toUpperCase()))];
  const base = String(r.title || pc.text).replace(/#[0-9A-Za-zÅÄÖåäö_-]+/g, '').replace(/\s{2,}/g, ' ').trim();
  const clock = pc.clock || r.time || '', recur = r.recur ? normRule(r.recur) : null;
  if (!status && (r.date || clock || recur || pc.deadline)) status = statusByPrefix('nästa');   // har den en dag är den bestämd, bara en rubrik hamnar i inkorgen
  const notes = joinNotes(pc.notes, clock && !pc.clock ? `Klockan: ${clock}` : '', recur ? `Upprepa: ${recur}` : '', status ? `Status: ${status.name}` : '', svar && !pc.contexts.length ? 'Kontext: Svara' : '', focus ? `Fokus: ${todayStr()}` : '');
  return { title: [base, ...tags].filter(Boolean).join(' '), base, tags, notes, due: r.date || (clock || recur ? todayStr() : ''), clock, recur, status, pc, r };
}
export const joinNotes = (...xs) => xs.filter(Boolean).join('\n');
