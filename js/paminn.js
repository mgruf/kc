/* Påminnelser på en uppgift, som i Apple Påminnelser men så många man vill. De ligger som en rad i uppgiftens anteckning
   och räknas bakåt från deadline, så de följer med av sig själva när en återkommande uppgift flyttas fram:
     Deadline: 2027-01-05
     Deadlinetid: 07:00
     Påminn: 1 dag innan, 3 timmar innan, dagen innan kl 19:00
   Saknas deadline räknas de från dagen man planerat (och raden Klockan). Utan klockslag räknas de från kl 9.
   Deadlinetid är en egen rad, så att klockan och Claude-kopplingen läser Deadline precis som förut. */
import { ymd, parseYmd, addDays, deadlineOf, deadlineTimeOf, timeOf, metaLine, DAYS, MONTHS } from './core.js';

export const UTAN_KL = '09:00';
const MIN = { min: 1, tim: 60, dag: 1440, vecka: 10080 };
const enhet = s => /^min/.test(s) ? 'min' : /^(h|tim)/.test(s) ? 'tim' : /^(dag|dygn)/.test(s) ? 'dag' : 'vecka';
const hm = s => { const m = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(s || ''); return m && +m[1] < 24 && +(m[2] || 0) < 60 ? m[1].padStart(2, '0') + ':' + (m[2] || '00') : ''; };

/** En påminnelse: { min } = så långt innan, { dagar, kl } = ett klockslag så många dagar innan. null om texten inte går att tolka. */
export function tolkaEn(text) {
  const s = String(text || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (/^(när det är dags|vid deadline)$/.test(s)) return { min: 0 };
  let m = /^(samma dag|dagen innan|dagen före|(\d{1,3}) (?:dagar|dag|dygn) (?:innan|före)) kl\.? ?(\d{1,2}(?:[:.]\d{2})?)$/.exec(s);
  if (m) { const kl = hm(m[3]); return kl ? { dagar: m[2] ? +m[2] : m[1] === 'samma dag' ? 0 : 1, kl } : null; }
  m = /^(\d{1,4}) ?(minuter|minut|min|timmar|timme|tim|h|dagar|dag|dygn|veckor|vecka)(?: (?:innan|före))?$/.exec(s);
  return m ? { min: +m[1] * MIN[enhet(m[2])] } : null;
}
export function textEn(p) {
  if (p.kl) return `${p.dagar === 0 ? 'samma dag' : p.dagar === 1 ? 'dagen innan' : p.dagar + ' dagar innan'} kl ${p.kl}`;
  if (!p.min) return 'när det är dags';
  const [k, en, fl] = [['vecka', 'vecka', 'veckor'], ['dag', 'dag', 'dagar'], ['tim', 'timme', 'timmar'], ['min', 'minut', 'minuter']].find(([k]) => p.min % MIN[k] === 0), n = p.min / MIN[k];
  return `${n} ${n === 1 ? en : fl} innan`;
}
export const tolkaRad = s => String(s || '').split(',').map(tolkaEn).filter(Boolean);
/** Raden i fast form, utan dubbletter och med den tidigaste först. */
const langd = p => p.kl ? p.dagar * 1440 + 540 - (+p.kl.slice(0, 2) * 60 + +p.kl.slice(3)) : p.min;
export const radAv = l => [...new Set([...l].sort((a, b) => langd(b) - langd(a)).map(textEn))].join(', ');
export const paminnOf = t => radAv(tolkaRad(metaLine(t, 'Påminn')));

/** Det påminnelserna räknas från: { dag, kl, exakt, deadline } eller null om uppgiften saknar både deadline och dag. */
export function bas({ deadline, dltid, due, clock }) {
  const dag = deadline || due; if (!dag) return null;
  const kl = deadline ? dltid : clock;
  return { dag, kl: kl || UTAN_KL, exakt: !!kl, deadline: !!deadline };
}
export const basOf = t => bas({ deadline: deadlineOf(t), dltid: deadlineTimeOf(t), due: t.due, clock: timeOf(t) });
/** När den ringer. Hela dagar räknas i kalendern, så att sommartid inte flyttar klockslaget. */
export function nar(p, b) {
  const d = p.kl ? p.dagar : p.min % 1440 ? 0 : p.min / 1440, x = new Date(`${ymd(addDays(parseYmd(b.dag), -d))}T${p.kl || b.kl}:00`);
  return p.kl || d ? x : new Date(x.getTime() - p.min * 6e4);
}
const punkt = s => s.replace(':', '.');
const dagtext = (dag, fran) => { const n = Math.round((parseYmd(dag) - parseYmd(fran)) / 864e5), d = parseYmd(dag); return n === 0 ? 'i dag' : n === 1 ? 'i morgon' : `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
/** Notistexten, skriven för stunden då den ringer: "Deadline i morgon kl 07.00". */
export const notistext = (b, at) => `${b.deadline ? 'Deadline' : 'Planerad'} ${dagtext(b.dag, ymd(new Date(at)))}${b.exakt ? ' kl ' + punkt(b.kl) : ''}`;
/** "mån 4 jan 07.00" */
export const narText = d => `${DAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
/** Alla påminnelser på uppgiften med tidpunkt, tidigast först: [{ at, text }]. */
export function tider(t) {
  const b = basOf(t); if (!b) return [];
  const m = new Map(); tolkaRad(metaLine(t, 'Påminn')).forEach(p => { const at = nar(p, b).getTime(); if (!m.has(at)) m.set(at, { at, text: notistext(b, at) }); });
  return [...m.values()].sort((a, c) => a.at - c.at);
}
/** Kort på uppgiften: "1 dag innan" eller "1 dag innan och 1 till". */
export const kortRad = rad => { const l = tolkaRad(rad).map(textEn), f = l[0] ? l[0][0].toUpperCase() + l[0].slice(1).replace(/(\d{2}):(\d{2})/, '$1.$2') : ''; return l.length > 1 ? `${f} och ${l.length - 1} till` : f; };
