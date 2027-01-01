/* KC – det appen behöver veta av sidan: vilka notiser som ska schemaläggas (klockslag på uppgifter, deadlines,
   morgonläget), dagens sammanfattning till widgeten och källorna till delningsbladet. Allt stannar på enheten.
   I webbläsaren gör den här filen ingenting. */
import { S, store, tasks, eventsOnce, evOnDay, isShootDup, todayStr, ymd, addDays, cleanTitle, cleanName, hhmm,
  timeOf, deadlineOf, contactOf, isFire, sources, visible } from './core.js';
import { recurOf } from './recur.js';

const NATIVE = /KCApp\//.test(navigator.userAgent);
const post = msg => { try { window.webkit.messageHandlers.kc.postMessage(JSON.parse(JSON.stringify(msg))); } catch {} };
export const notifyOn = () => store.get('pref_notif', true) !== false;
/** Notistyper som kan slås av och på var för sig (Inställningar → Notiser). */
export const NOTIF_TYPES = [
  ['uppgifter', 'Uppgifter med klockslag', 'När det är dags för en uppgift som har en tid', true],
  ['deadlines', 'Deadlines', 'Kl 9 dagen före och samma dag', true],
  ['morgon', 'Morgonläget', 'Dagens möten och uppgifter varje morgon', true],
  ['handelser', 'Kalenderhändelser', 'En stund innan något börjar i kalendern', false],
  ['inbjudningar', 'Nya inbjudningar', 'När någon bjuder in dig till ett möte', true],
  ['inkorg', 'Nytt i inkorgen', 'Uppgifter, länkar och anteckningar som landar i inkorgen', false],
  ['meddelanden', 'Nya meddelanden', 'Olästa chattar från Beeper (bara på Macen)', false],
];
export const notifType = id => { const m = store.get('pref_notif_types', {}) || {}; return id in m ? m[id] !== false : !!NOTIF_TYPES.find(x => x[0] === id)?.[3]; };
export const setNotifType = (id, on) => store.set('pref_notif_types', { ...(store.get('pref_notif_types', {}) || {}), [id]: !!on });
export const notifLead = () => { const n = +store.get('pref_notif_lead', 10); return [0, 5, 10, 15, 30, 60].includes(n) ? n : 10; };
/* Nytt som dyker upp (inbjudningar, inkorgen, meddelanden) aviseras en gång. Första gången allt redan finns
   aviseras inget, annars skulle allt gammalt komma på en gång. */
let SOURCES = {};
/** Andra moduler lämnar in vad som är nytt: setNotifySource('inbjudningar', () => [{ id, title, body, link }]). */
export function setNotifySource(type, fn) { SOURCES[type] = fn; }
function fresh(type, now) {
  const fn = SOURCES[type]; if (!fn) return [];
  let items = null; try { items = fn(); } catch { return []; }
  if (!items) return [];   // inte hämtat än: vänta, så att det som redan finns inte aviseras som nytt
  const key = 'notif_seen_' + type, seen = store.get(key, null), first = !seen, map = seen || {}, out = [];
  items.forEach(x => { if (!x || !x.id) return; if (!(x.id in map)) map[x.id] = first ? 0 : now + 4000; if (map[x.id] > now) out.push({ ...x, id: type[0] + '-' + x.id, at: map[x.id] }); });
  const keep = {}; Object.entries(map).forEach(([k, v]) => { if (v === 0 || now - v < 30 * 864e5) keep[k] = v; });
  if (Object.keys(keep).length > 400) Object.keys(keep).slice(0, Object.keys(keep).length - 400).forEach(k => delete keep[k]);
  store.set(key, keep);
  return out;
}
export const morningTime = () => { const v = String(store.get('pref_notif_morning', '07:30')); return /^\d{2}:\d{2}$/.test(v) ? v : '07:30'; };

/** Listan över notiser de närmaste två veckorna. Räknas om efter varje hämtning och ersätter den gamla. */
export function notifyPlan() {
  if (!S.data || !notifyOn()) return [];
  const now = Date.now(), out = [], t = todayStr(), horizon = ymd(addDays(new Date(), 14));
  const at = (day, hm) => new Date(`${day}T${hm}:00`).getTime();
  const open = (S.data.tasks || []).filter(x => !S.done[x.id]);
  open.forEach(x => {
    const who = contactOf(x)?.name, where = [cleanName(x.list || ''), who].filter(Boolean).join(' · ');
    // Det appen behöver för knapparna Klar, Om en timme och I morgon (även på klockan). En återkommande uppgift
    // bockas av av sidan, som också skapar nästa gång (kcCommand('klar:…')).
    const task = { id: x.id, listId: x.listId, src: x._src || 'jobb', recur: !!recurOf(x) };
    const tm = timeOf(x);
    if (notifType('uppgifter') && x.due && tm && x.due <= horizon) out.push({ id: 't-' + x.id, at: at(x.due, tm), title: cleanTitle(x.title), body: where, link: 'kc://uppgifter/idag', task });
    const dl = deadlineOf(x);
    if (notifType('deadlines') && dl && dl <= horizon) {
      out.push({ id: 'd0-' + x.id, at: at(dl, '09:00'), title: 'Deadline idag', body: cleanTitle(x.title), link: 'kc://uppgifter/forsenade', task });
      out.push({ id: 'd1-' + x.id, at: at(ymd(addDays(new Date(dl + 'T12:00:00'), -1)), '09:00'), title: 'Deadline imorgon', body: cleanTitle(x.title), link: 'kc://uppgifter/alla', task });
    }
  });
  // Morgonläget: en notis per morgon de närmaste dagarna, med det som är känt nu (uppdateras varje gång KC hämtar nytt).
  const evs = eventsOnce().filter(e => !isShootDup(e));
  if (notifType('handelser')) {
    const lead = notifLead(), until = now + 3 * 864e5;
    evs.filter(e => !e.allDay).forEach(e => { const st = new Date(e.start).getTime(); if (st - lead * 6e4 <= now || st > until) return;
      out.push({ id: 'e-' + e.id + '-' + st, at: st - lead * 6e4, title: cleanTitle(e.title), body: [lead ? `Om ${lead} min, kl ${hhmm(e.start)}` : `Börjar nu, kl ${hhmm(e.start)}`, e.location ? String(e.location).split(',')[0] : ''].filter(Boolean).join(' · '), link: 'kc://kalender/dag/' + ymd(new Date(e.start)) }); });
  }
  ['inbjudningar', 'inkorg', 'meddelanden'].forEach(k => { const f = fresh(k, now); if (notifType(k)) out.push(...f); });
  for (let i = 0; notifType('morgon') && i < 4; i++) {
    const d = ymd(addDays(new Date(), i)), when = at(d, morningTime());
    if (when <= now) continue;
    const meets = evs.filter(e => !e.allDay && evOnDay(e, d)).sort((a, b) => String(a.start).localeCompare(String(b.start)));
    const due = open.filter(x => x.due && x.due <= d).length;
    const fire = open.filter(x => { const dl = deadlineOf(x); return dl && dl <= d; }).length;
    const parts = [
      meets.length ? `${meets.length} ${meets.length === 1 ? 'möte' : 'möten'}, först ${hhmm(meets[0].start)} ${cleanTitle(meets[0].title)}` : 'Inga möten',
      due ? `${due} ${due === 1 ? 'uppgift' : 'uppgifter'} att göra` : '',
      fire ? `${fire} med deadline` : '',
    ].filter(Boolean);
    out.push({ id: 'm-' + d, at: when, title: i === 0 ? 'Dagens läge' : 'God morgon', body: parts.join('. ') + '.', link: 'kc://idag' });
  }
  return out.filter(x => x.at > now).sort((a, b) => a.at - b.at).slice(0, 55);
}

/** Öppna uppgifter. Appen tar bort notiser och uppskjutna påminnelser för allt annat. */
export const openIds = () => (S.data?.tasks || []).filter(x => !S.done[x.id]).map(x => x.id);

let timer = null, lastSrc = '';
/** Skickar läget till appen (högst var tredje sekund). */
export function syncNative(summaryJson) {
  if (!NATIVE || !S.data) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    const msg = { notify: notifyPlan(), open: openIds() };
    try { const s = JSON.parse(summaryJson()); if (s.ok) msg.summary = { ...s, t: Date.now() }; } catch {}
    const src = sources().filter(s => !s.native && s.url && s.key).map(s => ({ id: s.id, label: s.label || s.id, url: s.url, key: s.key }));
    const sig = JSON.stringify(src); if (sig !== lastSrc) { lastSrc = sig; msg.sources = src; }
    post(msg);
  }, 3000);
}
export const nativeReady = () => { if (NATIVE) post({ ready: 1 }); };
