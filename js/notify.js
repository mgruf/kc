/* KC – det appen behöver veta av sidan: vilka notiser som ska schemaläggas (klockslag på uppgifter, deadlines,
   morgonläget), dagens sammanfattning till widgeten och källorna till delningsbladet. Allt stannar på enheten.
   I webbläsaren gör den här filen ingenting. */
import { S, store, tasks, eventsOnce, evOnDay, isShootDup, todayStr, ymd, addDays, cleanTitle, cleanName, hhmm,
  timeOf, deadlineOf, contactOf, isFire, sources, visible } from './core.js';

const NATIVE = /KCApp\//.test(navigator.userAgent);
const post = msg => { try { window.webkit.messageHandlers.kc.postMessage(JSON.parse(JSON.stringify(msg))); } catch {} };
export const notifyOn = () => store.get('pref_notif', true) !== false;
export const morningTime = () => { const v = String(store.get('pref_notif_morning', '07:30')); return /^\d{2}:\d{2}$/.test(v) ? v : '07:30'; };

/** Listan över notiser de närmaste två veckorna. Räknas om efter varje hämtning och ersätter den gamla. */
export function notifyPlan() {
  if (!S.data || !notifyOn()) return [];
  const now = Date.now(), out = [], t = todayStr(), horizon = ymd(addDays(new Date(), 14));
  const at = (day, hm) => new Date(`${day}T${hm}:00`).getTime();
  const open = (S.data.tasks || []).filter(x => !S.done[x.id]);
  open.forEach(x => {
    const who = contactOf(x)?.name, where = [cleanName(x.list || ''), who].filter(Boolean).join(' · ');
    const tm = timeOf(x);
    if (x.due && tm && x.due <= horizon) out.push({ id: 't-' + x.id, at: at(x.due, tm), title: cleanTitle(x.title), body: where, link: 'kc://uppgifter/idag' });
    const dl = deadlineOf(x);
    if (dl && dl <= horizon) {
      out.push({ id: 'd0-' + x.id, at: at(dl, '09:00'), title: 'Deadline idag', body: cleanTitle(x.title), link: 'kc://uppgifter/forsenade' });
      out.push({ id: 'd1-' + x.id, at: at(ymd(addDays(new Date(dl + 'T12:00:00'), -1)), '09:00'), title: 'Deadline imorgon', body: cleanTitle(x.title), link: 'kc://uppgifter/alla' });
    }
  });
  // Morgonläget: en notis per morgon de närmaste dagarna, med det som är känt nu (uppdateras varje gång KC hämtar nytt).
  const evs = eventsOnce().filter(e => !isShootDup(e));
  for (let i = 0; i < 4; i++) {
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

let timer = null, lastSrc = '';
/** Skickar läget till appen (högst var tredje sekund). */
export function syncNative(summaryJson) {
  if (!NATIVE || !S.data) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    const msg = { notify: notifyPlan() };
    try { const s = JSON.parse(summaryJson()); if (s.ok) msg.summary = { ...s, t: Date.now() }; } catch {}
    const src = sources().filter(s => !s.native && s.url && s.key).map(s => ({ id: s.id, label: s.label || s.id, url: s.url, key: s.key }));
    const sig = JSON.stringify(src); if (sig !== lastSrc) { lastSrc = sig; msg.sources = src; }
    post(msg);
  }, 3000);
}
export const nativeReady = () => { if (NATIVE) post({ ready: 1 }); };
