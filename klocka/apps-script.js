
// ---------- Anropen från klockan ----------
/** Uppgifter, möten i dag och i morgon. Bara läsning. p = { mode, other }: telefonens läge (jobb/privat, det andra dolt eller nedtonat). */
EXTRA.klocka = function (p) {
  const today = startOfDay_(new Date()), to = addDays_(today, 2), from = addDays_(today, -1);
  const tasks = safe_(getTasksFast_, null) || getTasks_();
  const events = safe_(function () { return getEventsFast_(from, to); }, null) || getEvents_(from, to);
  const d = Object.assign(klockTom_(), { mode: p.mode, other: p.other, tasks: tasks, events: events,
    calendars: CONFIG.calendars.map(function (c) { return { id: c.id, name: c.name, mode: c.mode }; }),
    taskLists: TASKLISTS_.map(function (l) { return { id: l.id, title: l.title, mode: CONFIG.privateTaskLists.indexOf(l.title) >= 0 ? 'privat' : 'jobb', waiting: CONFIG.waitingLists.test(l.title) }; }),
    projects: klockProjekt_() });
  return Object.assign({ ok: true, generated: new Date().toISOString() }, klocka_().laget(d));
};
function klockTom_() { return { tasks: [], doneTasks: [], events: [], notes: [], birthdays: [], collections: [], writableCalendars: [], calendars: [], taskLists: [], projects: [], layouts: propMap_('layout_') }; }
/** Projekten behövs bara för inspelningsdagarna (de gör en uppgift viktig). Ändras sällan, så de sparas i sex timmar. */
function klockProjekt_() {
  const c = CacheService.getScriptCache(), hit = c.get('klockprojekt');
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  const out = safe_(function () { return allProjects_().map(function (pr) { const p = projectData_(pr, false); return { tag: p.tag, name: p.name, mode: p.mode, phase: p.phase, shootDays: (p.shootDays || []).map(function (x) { return { date: x.date, day: x.day }; }) }; }); }, null);
  if (!out) return [];
  safe_(function () { c.put('klockprojekt', JSON.stringify(out), 21600); }, null);
  return out;
}
/** Klar: p = { listId, taskId }. Skapar nästa gång om uppgiften upprepas. Är den redan klar händer inget. */
EXTRA.klockaKlar = function (p) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const t = klockUppgift_(p);
    if (t.status === 'completed') return { ok: true, already: true, listId: t.listId };
    completeTask_(t.listId, p.taskId, true);
    const n = klocka_().nasta({ id: p.taskId, title: t.title, notes: t.notes || '', due: t.due ? t.due.substring(0, 10) : null });
    if (!n || n.slut) return { ok: true, listId: t.listId };
    const ny = addTask_({ title: t.title, notes: n.notes, due: n.due, listId: t.listId });
    return { ok: true, listId: t.listId, next: { id: ny.id, listId: ny.listId, due: n.due } };
  } finally { lock.releaseLock(); }
};
/** Ångra Klar: p = { listId, taskId, next }. Öppnar uppgiften igen och tar bort den nästa gång som skapades. */
EXTRA.klockaAngra = function (p) {
  completeTask_(p.listId, p.taskId, false);
  if (p.next && p.next.id) safe_(function () { deleteTask_(p.next.listId, p.next.id); }, null);   // redan borttagen
  return { ok: true };
};
/** Uppgiften där den ligger nu, även om den flyttats till en annan lista. */
function klockUppgift_(p) {
  let t = safe_(function () { return Object.assign({}, Tasks.Tasks.get(p.listId, p.taskId), { listId: p.listId }); }, null);
  if (!t) (Tasks.Tasklists.list({ maxResults: 100 }).items || []).some(function (l) { t = safe_(function () { return Object.assign({}, Tasks.Tasks.get(l.id, p.taskId), { listId: l.id }); }, null); return !!t; });
  if (!t || t.deleted) throw new Error('uppgiften finns inte längre (raderad eller flyttad)');
  return t;
}
/** Intalat: p = { text, id }. Samma tolkning som i KC (datum, klockslag, #projekt). id gör att ett omförsök inte ger en dubblett. */
EXTRA.klockaNy = function (p) {
  const text = String(p.text || '').trim(); if (!text) return { ok: false, error: 'tom text' };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const c = CacheService.getScriptCache(), key = p.id ? 'klockny_' + String(p.id).substring(0, 80) : '', hit = key && c.get(key);
    if (hit) return JSON.parse(hit);
    const t = klocka_().tolka(text, klockTom_()), r = addTask_({ title: t.title, notes: t.notes, due: t.due });
    const out = { ok: true, id: r.id, listId: r.listId, list: r.list, title: t.title, due: t.due || '' };
    if (key) safe_(function () { c.put(key, JSON.stringify(out), 21600); }, null);
    return out;
  } finally { lock.releaseLock(); }
};
