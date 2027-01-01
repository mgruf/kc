/* KC på klockan: serverdelen. Byggs ihop med KC:s egen kod till en enda Apps Script-fil (node klocka/bygg.mjs),
   så att klockan räknar fram exakt samma uppgifter och tolkar text på samma sätt som telefonen. */
import { S, merge, cleanTitle, evOnDay, eventsOnce, isShootDup, visible, todayStr, ymd, addDays, statusOf } from '../js/core.js';
import { dagen, andra, skal } from '../js/mob/data.js';
import { taskFrom } from '../js/capture.js';
import { recurOf, nextInstance } from '../js/recur.js';

const plats = e => String(e.location || '').split(',')[0].replace(/^https?:.*$/, '');
const rad = t => { const s = statusOf(t), k = skal(t); return { id: t.id, listId: t.listId, title: cleanTitle(t.title), color: s?.col || '#77777E', why: k.txt, hot: !!k.hot, recur: !!recurOf(t), private: t.mode === 'privat' }; };

const ladda = d => { S.raw = { jobb: d }; S.done = {}; S.extraEvents = []; S.mode = d.mode === 'privat' ? 'privat' : 'jobb'; S.other = d.other === 'dolj' ? 'dolj' : 'dim'; merge(); };

/** d = samma form som action=data (uppgifter, händelser, listor, projekt, layouter). */
export function laget(d) {
  ladda(d);
  const now = Date.now(), dag = dagen(), t0 = todayStr(), t1 = ymd(addDays(new Date(), 1));
  const evs = eventsOnce().filter(e => visible(e) && !isShootDup(e) && (evOnDay(e, t0) || evOnDay(e, t1)) && (e.allDay || +new Date(e.end) > now));
  return {
    today: t0,
    events: evs.filter(e => !e.allDay).slice(0, 12).map(e => ({ id: e.id, title: cleanTitle(e.title), start: e.start, end: e.end, place: plats(e) })),
    allDay: evs.filter(e => e.allDay && evOnDay(e, t0)).slice(0, 4).map(e => cleanTitle(e.title)),
    tasks: dag.valt.slice(0, 12).map(rad), top: Math.min(3, dag.tre.length), chosen: dag.fokus.length > 0,
    count: dag.valt.length, follow: andra().nu.length,
  };
}
/** Egna statusar och kontexter i layouterna styr tolkningen, precis som i KC. */
export const tolka = (text, d) => { ladda(d); const t = taskFrom(text); return { title: t.title, notes: t.notes, due: t.due }; };
export const nasta = t => nextInstance(t);
