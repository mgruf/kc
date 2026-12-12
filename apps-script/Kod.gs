/**
 * KC – kommandocentralen, Apps Script-delen.
 * Läser Google Tasks, Google Kalender och tar emot anteckningar från Apple Notes.
 * Den snabba sidan (GitHub Pages) pratar med detta skript med en privat nyckel.
 *
 * Inställning (en gång):
 *  1. Tjänster (+) → lägg till "Google Tasks API".
 *  2. Kör funktionen setup() och godkänn behörigheterna.
 *  3. Distribuera → Ny distribution → Webbapp. Kör som: Jag. Åtkomst: Alla.
 */

// ---------- Inställningar ----------
// I repot är CONFIG (kalendrar, projekt, Drive-ID:n) borttagen eftersom repot är publikt.
// I Apps Script ligger CONFIG kvar här. Mall: Config.example.gs.

// ---------- Ingång ----------
/** Fler actions och datafält läggs till av delarna längst ner i filen (moten.gs, prod.gs …). */
const EXTRA = {};          // EXTRA.namn = p => ({ ok: true, … })
const DATA_HOOKS = [];     // f(out, p) lägger till fält i svaret på action=data

function doGet(e) {
  return handle_(e, null);
}

function doPost(e) {
  let body = {};
  try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) { body = {}; }
  return handle_(e, body);
}

function handle_(e, body) {
  const p = Object.assign({}, (e && e.parameter) || {}, body || {});
  if (!checkKey_(p.key)) return json_({ ok: false, error: 'nyckel' });
  if (!/^(data|range|production|note|contacts|files|scripts|script|calendars|planRead|planVersion|portfolio|mailFor|mailProject|mailToday|mailWaiting|eventDetail|pastEvents|templates|contractTemplates|dprMails|dprAttachment|placeImages|speedcheck|project|eventMore|projectFile|claude|claudeKey|driveSearch|mailSearch|driveList|driveRecent|mailInbox|readingMail|readThread|readUrl|quotes|feedsFetch|feedFind|feedly|notesList|noteGet|notesSearch|noteImageGet|fetchHtml)$/.test(String(p.action || ''))) dropCollCache_();
  try {
    switch (p.action) {
      case 'data':        return json_(getData_(p));
      case 'range':       return json_(getRange_(p.from, p.to));
      case 'complete':    return json_(completeTask_(p.listId, p.taskId, p.done !== false));
      case 'addTask':     return json_(addTask_(p));
      case 'updateTask':  return json_(updateTask_(p));
      case 'deleteTask':  return json_(deleteTask_(p.listId, p.taskId));
      case 'addEvent':    return json_(addEvent_(p));
      case 'updateEvent': return json_(updateEvent_(p));
      case 'deleteEvent': return json_(deleteEvent_(p));
      case 'addNote':     return json_(queueNote_(p));
      case 'notes':       return json_(saveNotes_(p));
      case 'notequeue':   return json_(readQueue_());
      case 'noteack':     return json_(ackQueue_(p.ids || []));
      case 'calendars':   return json_({ ok: true, calendars: writableCalendars_() });
      case 'setSummary':  return json_(setSummary_(p.tag, p.text));
      case 'setLayout':   return json_(setJsonProp_('layout_' + String(p.tag).toUpperCase(), p.layout));
      case 'setLinks':    return json_(setJsonProp_('links_' + String(p.tag).toUpperCase(), p.links));
      case 'setPins':     return json_(setJsonProp_('pins', p.pins));
      case 'budget':      return json_(saveBudget_(p.tag, p.budget));
      case 'project':     return json_({ ok: true, project: projectData_(projectByTag_(p.tag), true) });
      case 'production':  return json_({ ok: true, production: production_(p.tag) });
      case 'note':        return json_(noteText_(p.id, p.title));
      case 'dailyNote':   return json_(dailyNote_(p));
      case 'contacts':    return json_(contacts_());
      case 'saveContact': return json_(saveContact_(p));
      case 'labelContact':return json_(labelContact_(p));
      case 'saveRow':     return json_(saveRow_(p));
      case 'deleteRow':   return json_(deleteRow_(p));
      case 'addCollection': return json_(addCollection_(p));
      case 'addField':    return json_(addField_(p));
      case 'files':       return json_({ ok: true, files: recentFiles_(idFromUrl_(p.folder), 60) });
      case 'saveScript':  return json_(saveScript_(p));
      case 'scripts':     return json_(listScripts_(p.tag));
      case 'script':      return json_({ ok: true, script: JSON.parse(DriveApp.getFileById(p.id).getBlob().getDataAsString()) });
      case 'saveRows':    return json_(saveRows_(p));
      default:
        if (EXTRA[p.action]) return json_(EXTRA[p.action](p));
        return json_({ ok: false, error: 'okänd action' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function checkKey_(k) {
  const real = PropertiesService.getScriptProperties().getProperty('KC_KEY');
  return !!real && k === real;
}

// ---------- Engångsinställning ----------
function setup() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('KC_KEY')) {
    props.setProperty('KC_KEY', Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
  }
  // Rör tjänsterna så att alla behörigheter efterfrågas.
  Tasks.Tasklists.list();
  CalendarApp.getDefaultCalendar();
  DriveApp.getRootFolder();
  CONFIG.projects.forEach(p => {
    if (p.sceneSheet) SpreadsheetApp.openById(p.sceneSheet).getName();
    if (p.planSheet) SpreadsheetApp.openById(p.planSheet).getName();
  });
  Logger.log('Kalkylark: OK');
  Logger.log('KC_Databas: ' + db_().getUrl());
  try { People.ContactGroups.list({ pageSize: 1 }); Logger.log('Kontakter: OK'); } catch (e) { Logger.log('Kontakter: lägg till tjänsten People API (Tjänster +) och kör setup igen'); }
  Logger.log('KC_KEY = ' + props.getProperty('KC_KEY'));
  Logger.log('Kopiera nyckeln ovan och klistra in den i KC första gången.');
}

/** Sätt en egen nyckel: kör setKey('...') från redigeraren. */
function setKey(k) {
  PropertiesService.getScriptProperties().setProperty('KC_KEY', k);
}

// ---------- Data ----------
function getData_(p) {
  const now = new Date(), T = {};
  const tm = (k, f) => { const s = Date.now(); try { return f(); } finally { T[k] = Date.now() - s; } };
  const today = startOfDay_(now);
  const horizonEnd = addDays_(today, Number(p.days || 15));
  const tasks = tm('tasks', () => CONFIG.fast === false ? getTasks_() : safe_(getTasksFast_, null) || getTasks_());
  const events = tm('events', () => CONFIG.fast === false ? getEvents_(addDays_(today, -1), horizonEnd) : safe_(() => getEventsFast_(addDays_(today, -1), horizonEnd), null) || getEvents_(addDays_(today, -1), horizonEnd));
  // Snabbväg: har klienten redan samma version av anteckningarna (nv) läses inte filen och listan skickas inte igen.
  const nvProp = PropertiesService.getScriptProperties().getProperty('notesUpdated');
  const notesSame = !!(p.nv && nvProp && String(p.nv) === nvProp);
  const notes = notesSame ? { notes: null, updated: nvProp } : tm('notes', loadNotes_);
  if (!notesSame && notes.updated && notes.updated !== nvProp) safe_(() => PropertiesService.getScriptProperties().setProperty('notesUpdated', notes.updated), null);
  const birthdays = tm('birthdays', () => getBirthdays_(today, addDays_(today, 14)));
  const out = {
    ok: true,
    generated: now.toISOString(),
    today: fmtDate_(today),
    tasks: tasks,
    doneTasks: DONE_,
    calendars: safe_(() => { const w = writableIds_(); return CONFIG.calendars.map(c => ({ id: c.id, name: c.name, mode: c.mode, writable: !!w[c.id], extra: !!c.extra, own: c.extra ? !!c.own : true, color: c.color || '' })); }, []),
    taskLists: TASKLISTS_.map(l => ({ id: l.id, title: l.title, mode: CONFIG.privateTaskLists.indexOf(l.title) >= 0 ? 'privat' : 'jobb', waiting: CONFIG.waitingLists.test(l.title) })),
    events: events,
    notesSame: notesSame,
    notes: notesSame ? null : (notes.notes || []).map(n => ({ id: n.id, title: n.title, folder: n.folder, modified: n.modified, excerpt: String(n.excerpt || '').substring(0, 300), tags: n.tags, links: n.links || [], mode: n.mode })),
    collections: tm('collections', () => safe_(() => collectionsCached_().map(c => ({ name: c.name, fields: c.fields, rows: c.rows })), [])),
    dbUrl: safe_(() => db_().getUrl(), null),
    notesUpdated: notes.updated || null,
    birthdays: birthdays,
    summaries: getSummaries_(),
    projects: tm('projects', () => allProjects_().map(pr => projectData_(pr, false))),
    pins: getJsonProp_('pins', []),
    layouts: propMap_('layout_'),
    links: propMap_('links_'),
    weather: CONFIG.weather,
    writableCalendars: tm('writable', writableCalendars_),
  };
  DATA_HOOKS.forEach((f, i) => tm('hook' + i, () => safe_(() => f(out, p), null)));
  out.timing = T;
  return out;
}

// ---------- Projektsammanfattningar (Mathias skriver själv) ----------
function getSummaries_() {
  const all = PropertiesService.getScriptProperties().getProperties();
  const out = {};
  Object.keys(all).forEach(k => { if (k.indexOf('summary_') === 0) out[k.substring(8)] = all[k]; });
  return out;
}
function setSummary_(tag, text) {
  PropertiesService.getScriptProperties().setProperty('summary_' + String(tag).toUpperCase(), String(text || ''));
  return { ok: true };
}

function getRange_(from, to) {
  const a = parseDate_(from), b = parseDate_(to);
  return { ok: true, from: from, to: to, events: CONFIG.fast === false ? getEvents_(a, b) : (safe_(() => getEventsFast_(a, b), null) || getEvents_(a, b)), birthdays: getBirthdays_(a, b) };
}

// ---------- Tasks ----------
let TASKLISTS_ = [], DONE_ = [];
function getTasks_() {
  const out = [];
  const lists = Tasks.Tasklists.list({ maxResults: 100 }).items || [];
  TASKLISTS_ = lists;
  lists.forEach(function (l) {
    // Två varv: öppna uppgifter (completedMin skulle annars filtrera bort dem) och klara senaste 14 dagarna.
    [{ showCompleted: false }, { showCompleted: true, showHidden: true, completedMin: new Date(Date.now() - 14 * 864e5).toISOString() }].forEach(function (opt) {
    let pageToken;
    do {
      const res = Tasks.Tasks.list(l.id, Object.assign({ maxResults: 100, pageToken: pageToken }, opt));
      (res.items || []).forEach(function (t) {
        if (!t.title) return;
        const priv = CONFIG.privateTaskLists.indexOf(l.title) >= 0 || /#privat\b/i.test(t.title);
        if (t.status === 'completed') {
          DONE_.push({ id: t.id, listId: l.id, list: l.title, title: t.title, completed: t.completed, due: t.due ? t.due.substring(0, 10) : null, mode: priv ? 'privat' : 'jobb', tags: tags_(t.title) });
          return;
        }
        out.push({
          id: t.id,
          listId: l.id,
          list: l.title,
          title: t.title,
          notes: t.notes || '',
          due: t.due ? t.due.substring(0, 10) : null,
          updated: t.updated,
          link: t.webViewLink || null,
          mail: ((t.links || []).filter(x => x.type === 'email')[0] || {}).link || null,
          links: (t.links || []).map(x => ({ type: x.type, link: x.link, description: x.description || '' })),
          parent: t.parent || null,
          position: t.position || '',
          mode: priv ? 'privat' : 'jobb',
          tags: tags_(t.title + ' ' + (t.notes || '')),
          waiting: CONFIG.waitingLists.test(l.title),
        });
      });
      pageToken = res.nextPageToken;
    } while (pageToken);
    });
  });
  return out;
}

function completeTask_(listId, taskId, done) {
  const t = Tasks.Tasks.get(listId, taskId);
  t.status = done ? 'completed' : 'needsAction';
  if (!done) t.completed = null;
  Tasks.Tasks.update(t, listId, taskId);
  return { ok: true };
}

function addTask_(p) {
  const lists = Tasks.Tasklists.list({ maxResults: 100 }).items || [];
  const list = lists.filter(l => p.listId ? l.id === p.listId : l.title === (p.list || CONFIG.inboxTaskList))[0]
    || lists.filter(l => l.title === CONFIG.inboxTaskList)[0] || lists[0];
  const task = { title: p.title };
  if (p.notes) task.notes = p.notes;
  if (p.due) task.due = p.due + 'T00:00:00.000Z';
  // parent: deluppgift under en annan uppgift i samma lista
  const r = retry_(() => p.parent ? Tasks.Tasks.insert(task, list.id, { parent: p.parent }) : Tasks.Tasks.insert(task, list.id));
  return { ok: true, id: r.id, listId: list.id, list: list.title, parent: p.parent || '' };
}

/** Ändrar titel, anteckning, datum och/eller lista. due: '' tar bort datumet. */
function updateTask_(p) {
  let listId = p.listId, taskId = p.taskId;
  if (p.newListId && p.newListId !== listId) {
    // Bara riktig flytt. Ingen kopiera-och-radera: misslyckas raderingen blir det dubbletter.
    const m = retry_(() => Tasks.Tasks.move(listId, taskId, { destinationTasklist: p.newListId }));
    taskId = m.id || taskId; listId = p.newListId;
  }
  const change = p.title != null || p.notes != null || (p.due !== undefined && p.due !== null);
  if (change) {
    const t = retry_(() => Tasks.Tasks.get(listId, taskId));
    const same = (p.title == null || t.title === String(p.title)) && (p.notes == null || (t.notes || '') === String(p.notes))
      && (p.due == null || (t.due ? t.due.substring(0, 10) : '') === p.due);
    if (!same) {
      if (p.title != null) t.title = String(p.title);
      if (p.notes != null) t.notes = String(p.notes);
      if (p.due != null) t.due = p.due ? p.due + 'T00:00:00.000Z' : null;
      retry_(() => Tasks.Tasks.update(t, listId, taskId));
    }
  }
  return { ok: true, id: taskId, listId: listId };
}

/** Google Tasks säger ibland "Quota Exceeded" vid snabba anrop i följd – vänta och försök igen. */
function retry_(fn) {
  for (let i = 0; ; i++) {
    try { return fn(); }
    catch (e) {
      if (i >= 3 || !/quota|rate|backend|503|500/i.test(String(e))) {
        if (/quota/i.test(String(e))) throw new Error('Google Tasks hinner inte med – vänta en minut och försök igen');
        throw e;
      }
      Utilities.sleep(1000 * Math.pow(2, i));
    }
  }
}

function deleteTask_(listId, taskId) {
  retry_(() => Tasks.Tasks.remove(listId, taskId));
  return { ok: true };
}

// ---------- Kalender ----------
/** Kalendrar KC får skriva till: write: true i CONFIG, eller egna Google-kalendrar (inte importerade). */
let WRITABLE_;
function writableIds_() {
  if (WRITABLE_) return WRITABLE_;
  WRITABLE_ = {};
  CONFIG.calendars.forEach(c => {
    if (c.write) { WRITABLE_[c.id] = true; return; }
    if (c.extra) { if (c.own) WRITABLE_[c.id] = true; return; }
    if (/import\.calendar\.google\.com$/.test(c.id)) return;
    try { const cal = CalendarApp.getCalendarById(c.id); if (cal && cal.isOwnedByMe()) WRITABLE_[c.id] = true; } catch (e) {}
  });
  return WRITABLE_;
}
function writableCalendars_() {
  const w = writableIds_();
  return CONFIG.calendars.filter(c => w[c.id]).map(c => ({ id: c.id, name: c.name, mode: c.mode }));
}
function writableCal_(id) {
  if (!writableIds_()[id]) throw new Error('kalendern går inte att skriva till');
  const cal = CalendarApp.getCalendarById(id);
  if (!cal) throw new Error('kalendern saknas');
  return cal;
}
function at_(date, time) { return Utilities.parseDate(date + ' ' + time, CONFIG.tz, 'yyyy-MM-dd HH:mm'); }

function getEvents_(from, to) {
  const out = [];
  const w = writableIds_();
  CONFIG.calendars.forEach(function (c) {
    const cal = CalendarApp.getCalendarById(c.id);
    if (!cal) return;
    cal.getEvents(from, to).forEach(function (ev) {
      const allDay = ev.isAllDayEvent();
      const start = allDay ? ev.getAllDayStartDate() : ev.getStartTime();
      const end = allDay ? ev.getAllDayEndDate() : ev.getEndTime();
      out.push({
        id: ev.getId(),
        calId: c.id,
        cal: c.name,
        writable: !!w[c.id],
        recurring: ev.isRecurringEvent(),
        description: c.mode === 'privat' ? '' : String(ev.getDescription() || '').substring(0, 2000),
        mode: c.mode,
        title: ev.getTitle(),
        location: ev.getLocation() || '',
        allDay: allDay,
        start: allDay ? fmtDate_(start) : start.toISOString(),
        end: allDay ? fmtDate_(end) : end.toISOString(),
        tags: c.tag ? [c.tag] : tags_(ev.getTitle() + ' ' + (ev.getDescription() || '')),
      });
    });
  });
  out.sort((a, b) => String(a.start).localeCompare(String(b.start)));
  return out;
}

function getBirthdays_(from, to) {
  try {
    const cal = CalendarApp.getCalendarById(CONFIG.birthdayCalendar);
    if (!cal) return [];
    return cal.getEvents(from, to).map(ev => ({ title: ev.getTitle(), date: fmtDate_(ev.getAllDayStartDate()) }));
  } catch (e) { return []; }
}

function addEvent_(p) {
  const list = writableCalendars_();
  const target = list.filter(c => c.id === p.calendarId)[0] || list[0];
  const cal = writableCal_(target.id);
  const opts = {};
  if (p.location) opts.location = String(p.location);
  if (p.description) opts.description = String(p.description);
  let ev;
  if (p.time) {
    const start = at_(p.date, p.time);
    const end = p.endTime ? at_(p.endDate || p.date, p.endTime) : new Date(start.getTime() + Number(p.minutes || 60) * 60000);
    ev = cal.createEvent(p.title, start, end > start ? end : new Date(start.getTime() + 3600000), opts);
  } else if (p.endDate && p.endDate > p.date) {
    ev = cal.createAllDayEvent(p.title, parseDate_(p.date), addDays_(parseDate_(p.endDate), 1), opts);
  } else {
    ev = cal.createAllDayEvent(p.title, parseDate_(p.date), opts);
  }
  return { ok: true, id: ev.getId(), calId: target.id, cal: target.name };
}

/** Ändrar en händelse. Återkommande händelser ändras i Google Kalender. endDate för heldag = sista dagen (inklusive). */
function updateEvent_(p) {
  const cal = writableCal_(p.calendarId);
  const ev = cal.getEventById(p.id);
  if (!ev) throw new Error('händelsen hittades inte');
  if (ev.isRecurringEvent()) throw new Error('återkommande – ändra i Google Kalender');
  if (p.title != null) ev.setTitle(String(p.title));
  if (p.location != null) ev.setLocation(String(p.location));
  if (p.description != null) ev.setDescription(String(p.description));
  if (p.date) {
    if (p.time) {
      const start = at_(p.date, p.time);
      let end = p.endTime ? at_(p.endDate || p.date, p.endTime) : new Date(start.getTime() + Number(p.minutes || 60) * 60000);
      if (end <= start) end = new Date(start.getTime() + 3600000);
      ev.setTime(start, end);
    } else if (p.endDate && p.endDate > p.date) {
      ev.setAllDayDates(parseDate_(p.date), addDays_(parseDate_(p.endDate), 1));
    } else {
      ev.setAllDayDate(parseDate_(p.date));
    }
  }
  return { ok: true };
}

function deleteEvent_(p) {
  const cal = writableCal_(p.calendarId);
  const ev = cal.getEventById(p.id);
  if (!ev) throw new Error('händelsen hittades inte');
  if (ev.isRecurringEvent()) throw new Error('återkommande – ta bort i Google Kalender');
  ev.deleteEvent();
  return { ok: true };
}

// ---------- Anteckningar (Apple Notes) ----------
function notesFile_(name) {
  const it = DriveApp.getFilesByName(name);
  if (it.hasNext()) return it.next();
  return DriveApp.createFile(name, name === CONFIG.notesFileName ? '{"notes":[]}' : '[]', MimeType.PLAIN_TEXT);
}

// Cachen tar max 100 kB per post, så anteckningarna delas i bitar.
function cachePut_(s) {
  const cache = CacheService.getScriptCache(), size = 90000, parts = {};
  const n = Math.ceil(s.length / size);
  for (let i = 0; i < n; i++) parts['notes_' + i] = s.substring(i * size, (i + 1) * size);
  parts['notes_n'] = String(n);
  try { cache.putAll(parts, 21600); } catch (e) { cache.remove('notes_n'); }
}
function cacheGet_() {
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get('notes_n') || 0);
  if (!n) return null;
  const keys = []; for (let i = 0; i < n; i++) keys.push('notes_' + i);
  const got = cache.getAll(keys);
  if (Object.keys(got).length !== n) return null;
  return keys.map(k => got[k]).join('');
}
function loadNotes_() {
  const c = cacheGet_();
  if (c) return JSON.parse(c);
  const s = notesFile_(CONFIG.notesFileName).getBlob().getDataAsString();
  cachePut_(s);
  return JSON.parse(s);
}

/**
 * Tar emot anteckningar.
 *  full: true  → ersätter allt (från Macen)
 *  full: false → slår ihop på mapp+titel (från iPhone-genvägen)
 */
function saveNotes_(p) {
  const incoming = (p.notes || []).map(normNote_);
  let store;
  if (p.full) {
    store = { notes: incoming };
  } else {
    store = loadNotes_();
    // Från iPhone: mappen kan bli fel, så matcha på mapp+titel och annars på titel.
    // iPhone skickar aldrig text – titel, mapp, datum och privat-läge behålls från Macen.
    const idx = {}, byTitle = {};
    (store.notes || []).forEach((n, i) => { idx[n.folder + '|' + n.title] = i; (byTitle[n.title] = byTitle[n.title] || []).push(i); });
    incoming.forEach(function (n) {
      let i = idx[n.folder + '|' + n.title];
      if (i === undefined && (byTitle[n.title] || []).length === 1) i = byTitle[n.title][0];
      if (i !== undefined) store.notes[i] = Object.assign({}, store.notes[i], { modified: n.modified });
      else store.notes.push(Object.assign(n, { excerpt: '' }));
    });
  }
  store.updated = new Date().toISOString();
  PropertiesService.getScriptProperties().setProperty('notesUpdated', store.updated);
  const s = JSON.stringify(store);
  notesFile_(CONFIG.notesFileName).setContent(s);
  cachePut_(s);
  return { ok: true, count: store.notes.length };
}

function normNote_(n) {
  const text = String(n.text || n.body || '');
  const folder = String(n.folder || '');
  const isPriv = CONFIG.privateNoteFolders.some(f => folder.toLowerCase().indexOf(f.toLowerCase()) >= 0) || /#privat\b/i.test(text);
  return {
    id: n.id || null,
    title: String(n.title || n.name || '').trim(),
    folder: folder,
    modified: n.modified || null,
    excerpt: isPriv ? '' : text.substring(0, 20000),   // privat text sparas aldrig här (fältet heter excerpt av historiska skäl)
    links: Array.isArray(n.links) ? n.links.slice(0, 50) : (String(n.text || '').match(/\[\[([^\]|#]+)/g) || []).map(x => x.slice(2).trim()),
    // En mapp som heter t.ex. "#Veronika-S02" blir projekttagg för allt i mappen.
    tags: tags_(String(n.title || '') + ' ' + text + (folder.charAt(0) === '#' ? ' ' + folder.split(' ')[0] : '')),
    mode: isPriv ? 'privat' : 'jobb',
  };
}

function queueNote_(p) {
  const f = notesFile_(CONFIG.queueFileName);
  const q = JSON.parse(f.getBlob().getDataAsString() || '[]');
  const item = { id: Utilities.getUuid(), title: p.title || '', text: p.text || '', created: new Date().toISOString() };
  q.push(item);
  f.setContent(JSON.stringify(q));
  return { ok: true, id: item.id };
}

function readQueue_() {
  return { ok: true, queue: JSON.parse(notesFile_(CONFIG.queueFileName).getBlob().getDataAsString() || '[]') };
}

function ackQueue_(ids) {
  const f = notesFile_(CONFIG.queueFileName);
  const q = JSON.parse(f.getBlob().getDataAsString() || '[]').filter(x => ids.indexOf(x.id) < 0);
  f.setContent(JSON.stringify(q));
  return { ok: true, left: q.length };
}

// ---------- Hjälp ----------
function tags_(s) {
  const m = String(s || '').match(/#[0-9A-Za-zÅÄÖåäö_-]+/g) || [];
  const alias = aliasMap_();
  return Array.from(new Set(m.map(x => { const t = x.toUpperCase(); return alias[t] || t; })));
}
let ALIAS_;
function aliasMap_() {
  if (ALIAS_) return ALIAS_;
  ALIAS_ = {};
  CONFIG.projects.forEach(p => (p.aliases || []).forEach(a => ALIAS_[a.toUpperCase()] = p.tag));
  return ALIAS_;
}
function startOfDay_(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function addDays_(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function fmtDate_(d) { return Utilities.formatDate(d, CONFIG.tz, 'yyyy-MM-dd'); }
function parseDate_(s) { const p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }


// ---------- Projekt ----------
function projectByTag_(tag) {
  const t = String(tag || '').toUpperCase();
  return allProjects_().filter(p => p.tag === t || (p.aliases || []).map(a => a.toUpperCase()).indexOf(t) >= 0)[0];
}
function propMap_(prefix) {
  const all = PropertiesService.getScriptProperties().getProperties(), out = {};
  Object.keys(all).forEach(k => { if (k.indexOf(prefix) === 0) { try { out[k.substring(prefix.length)] = JSON.parse(all[k]); } catch (e) {} } });
  return out;
}
function getJsonProp_(k, d) {
  try { const v = PropertiesService.getScriptProperties().getProperty(k); return v ? JSON.parse(v) : d; } catch (e) { return d; }
}
function setJsonProp_(k, v) {
  PropertiesService.getScriptProperties().setProperty(k, JSON.stringify(v == null ? null : v));
  return { ok: true };
}

/** Allt KC vet om ett projekt. Tunga delar (arken) cachas i 10 minuter. */
function projectData_(pr, fresh) {
  if (!pr) return null;
  const cache = CacheService.getScriptCache(), key = 'proj_' + pr.tag;
  let heavy = null;
  if (!fresh) { const c = cache.get(key); if (c) heavy = JSON.parse(c); }
  if (!heavy) {
    heavy = {};
    try { if (pr.callsheetFolder) heavy.callsheet = latestFile_(pr.callsheetFolder); } catch (e) { heavy.callsheetError = String(e); }
    try { if (pr.sceneSheet) Object.assign(heavy, shootData_(pr.sceneSheet)); } catch (e) { heavy.shootError = String(e); }
    try { if (pr.planSheet) Object.assign(heavy, planData_(pr.planSheet)); } catch (e) { heavy.planError = String(e); }
    try { if (pr.crewList) { const f = DriveApp.getFileById(pr.crewList); heavy.crew = { name: f.getName(), url: f.getUrl(), updated: fmtDate_(f.getLastUpdated()) }; } } catch (e) { heavy.crewError = String(e); }
    try { cache.put(key, JSON.stringify(heavy), 600); } catch (e) {}
  }
  return Object.assign({
    tag: pr.tag, name: pr.name, phase: pr.phase, mode: pr.mode, rowId: pr.rowId || null, client: pr.client || '', hasProduction: !!pr.sceneSheet,
    driveUrl: pr.driveFolder ? 'https://drive.google.com/drive/folders/' + pr.driveFolder : null,
    sceneSheetUrl: pr.sceneSheet ? 'https://docs.google.com/spreadsheets/d/' + pr.sceneSheet + '/edit' : null,
    planSheetUrl: pr.planSheet ? 'https://docs.google.com/spreadsheets/d/' + pr.planSheet + '/edit' : null,
    budget: getJsonProp_('budget_' + pr.tag, null),
  }, heavy);
}

/** Budgetens toppsida (kontonivå) från Macen. Behåller bara det som behövs, så att det ryms i en egenskap. */
function saveBudget_(tag, b) {
  if (!b || !projectByTag_(tag)) return { ok: false, error: 'okänt projekt' };
  const slim = x => x && ({ file: x.file, date: x.date, total: x.total, groups: x.groups || [], rows: (x.rows || []).map(r => [r.acc, r.name, r.amount]) });
  const out = slim(b);
  if (b.prev) { const p = slim(b.prev); out.prev = { file: p.file, date: p.date, total: p.total, rows: p.rows.map(r => [r[0], r[2]]) }; }
  setJsonProp_('budget_' + String(tag).toUpperCase(), out);
  return { ok: true };
}

function latestFile_(folderId) {
  const it = DriveApp.getFolderById(folderId).getFiles();
  let best = null;
  while (it.hasNext()) {
    const f = it.next();
    if (f.getMimeType() !== MimeType.PDF) continue;
    if (!best || f.getName() > best.getName()) best = f;   // namnen bär datum: <P>_Callsheet_ÅÅMMDD_DagNN
  }
  return best ? { name: best.getName(), url: best.getUrl() } : null;
}

/** Inspelningsläge, dagar och manusversioner ur scendatabasen. Läser bara – ändrar aldrig arket. */
function shootData_(id) {
  const ss = SpreadsheetApp.openById(id);
  const val = (name) => { const sh = ss.getSheetByName(name); return sh ? sh.getDataRange().getDisplayValues() : []; };
  const dagar = val('Dagar'), insp = val('Inspelning'), scener = val('Scener');
  const today = fmtDate_(new Date());
  const days = dagar.slice(1).filter(r => r[0] && r[1]).map(r => {
    const n = splitNote_(r[7] || '');
    return { day: Number(r[0]), date: r[1], hours: r[4] || '', pages: r[5] || '', strips: Number(r[6] || 0), note: n.place, info: n.info };
  });
  // Scener per dag (bara det som behövs för idag och de närmaste dagarna)
  const upcomingDates = days.filter(d => d.date >= today).slice(0, 4).map(d => d.date);
  const byDate = {};
  insp.slice(1).forEach(r => {
    if (upcomingDates.indexOf(r[1]) < 0) return;
    (byDate[r[1]] = byDate[r[1]] || []).push({ scene: r[4] || r[3], film: r[5], ie: r[7], tod: r[8], place: r[10], pages: r[12], cast: r[13], desc: r[15] });
  });
  days.forEach(d => { if (byDate[d.date]) d.scenes = byDate[d.date]; });
  // Läget
  const done = days.filter(d => d.date < today), current = days.filter(d => d.date === today)[0];
  const next = days.filter(d => d.date > today)[0];
  const sc = scener.slice(1).filter(r => r[1] && !r[12]);   // ej omitted
  const st = (r) => (r[17] || r[16] || '').toUpperCase();      // DPR vinner över plan
  const filmed = sc.filter(r => st(r) === 'FILMAD').length;
  const confirmed = sc.filter(r => (r[17] || '').toUpperCase() === 'FILMAD').length;
  const restad = sc.filter(r => /RESTAD/.test(st(r))).length;
  const restadUtanDatum = sc.filter(r => /RESTAD/.test(st(r)) && !r[20]).length;
  // Manusversioner: senaste version per film
  const ver = {};
  sc.forEach(r => { const f = r[0], v = r[2]; if (f && v && (!ver[f] || v > ver[f])) ver[f] = v; });
  return {
    shoot: {
      totalDays: days.length, doneDays: done.length + (current ? 1 : 0),
      today: current || null, next: next || null,
      lastDay: days.length ? days[days.length - 1].date : null,
      scenes: sc.length, filmed: filmed, confirmed: confirmed, restad: restad, restadUtanDatum: restadUtanDatum,
    },
    shootDays: days.map(d => ({ day: d.day, date: d.date, hours: d.hours, pages: d.pages, strips: d.strips, note: d.note, info: d.info, scenes: d.scenes || null })),
    scripts: Object.keys(ver).sort().map(f => ({ film: f, version: ver[f] })),
  };
}
/** Dagsrubriken i planen blandar plats, förflyttningar och anmärkningar. Plats blir rubrik, långa anmärkningar blir info. */
function splitNote_(s) {
  const parts = String(s).split('·').map(x => x.replace(/\s{2,}.*$/, '').trim())
    .filter(x => x && !/MASTERPLAN|version \d|^FÖRFLYTTNING$|^HEMRESA$|VINTERTID|SOMMARTID/i.test(x));
  const place = [], info = [];
  parts.forEach(x => {
    if (/^(OBS|DENNA|RESTAD|SPLIT|INTIMREP|VFX|\d)/i.test(x)) return info.push(x);
    const m = /^(.{3,34}?)\s+-\s+(.+)$/.exec(x);
    if (x.length > 34 && m) { place.push(m[1]); info.push(m[2]); return; }
    (x.length > 34 ? info : place).push(x);
  });
  return { place: place.join(' · '), info: info.join(' · ') };
}

/** Faser, milstolpar och varningar ur Bigster Produktionsplan. Läser bara. */
function planData_(id) {
  const ss = SpreadsheetApp.openById(id);
  const faser = (ss.getSheetByName('Faser') || { getDataRange: () => ({ getDisplayValues: () => [] }) }).getDataRange().getDisplayValues();
  const status = (ss.getSheetByName('Status') || { getDataRange: () => ({ getDisplayValues: () => [] }) }).getDataRange().getDisplayValues();
  const h = faser[0] || [], ix = n => h.indexOf(n);
  const iS = ix('Beräknad start'), iE = ix('Beräknat slut'), iT = ix('Typ'), iN = ix('Namn'), iG = ix('Grupp'), iF = ix('Film'), iSt = ix('Stil');
  const phases = faser.slice(1).filter(r => r[iN] && r[iS]).map(r => ({
    id: r[0], group: r[iG], film: r[iF], name: r[iN], type: r[iT], start: r[iS], end: r[iE] || r[iS],
    milestone: /milstolpe|låst/i.test(r[iT]), background: r[iSt] === 'bakgrund',
  }));
  const deadlines = status.slice(1).filter(r => r[0] === 'deadline' && r[2]).map(r => ({ date: r[2], name: r[4], text: r[6], to: r[7] }));
  const warnings = status.slice(1).filter(r => r[0] === 'varning').map(r => ({ level: r[1], date: r[2], name: r[4], text: r[6] }));
  return { phases: phases, deadlines: deadlines, warnings: warnings };
}

// =====================================================================
// v4 (261115): KC som arbetsyta – databas-arket, samlingar, projekt,
// produktion ur scenarket, Google Kontakter, anteckningstext.
// =====================================================================

// ---------- KC_Databas: ett Google-ark som KC läser och skriver ----------
const DB_NAME = 'KC_Databas';
const FIELDS_TAB = '_Fält';
// Typer: text, lång, datum, val (options), flerval (options), tal, kryss, länk, person, projekt
const SEED = {
  'Projekt': [['Tagg', 'text'], ['Namn', 'text'], ['Fas', 'val', 'Utveckling,Finansiering,Förproduktion,Inspelning,Postproduktion,Leverans,Vilande,Avslutat'], ['Läge', 'val', 'jobb,privat'],
              ['Drive-mapp', 'länk'], ['Scenark', 'länk'], ['Produktionsplan', 'länk'], ['Callsheetmapp', 'länk'], ['Beställare', 'text'], ['Anteckning', 'lång']],
  'Platser':  [['Namn', 'text'], ['Projekt', 'projekt'], ['Status', 'val', 'Förslag,Rekad,Vald,Bokad,Avbokad'], ['Adress', 'text'], ['Kontakt', 'person'], ['Rekdatum', 'datum'], ['Länk', 'länk'], ['Anteckning', 'lång']],
  'Beslut':   [['Beslut', 'text'], ['Projekt', 'projekt'], ['Datum', 'datum'], ['Varför', 'lång'], ['Vem', 'person'], ['Status', 'val', 'Gäller,Ändrat,Upphävt']],
  'Team':     [['Person', 'person'], ['Projekt', 'projekt'], ['Typ', 'val', 'Crew,Skådespelare,Leverantör,Manus,Regi,Producent,Beställare,Finansiär,Övrigt'], ['Avdelning', 'val', 'Produktion,Regi,Foto,Ljus,Grip,Ljud,Scenografi,Rekvisita,Kostym,Mask,Location,Casting,Stunt,SFX,VFX,Klipp,Ljudpost,Musik,Post,Transport,Catering,Övrigt'],
              ['Roll', 'text'], ['Status', 'val', 'Förfrågad,Intresserad,Bekräftad,Kontrakterad,Avböjd'], ['Från', 'datum'], ['Till', 'datum'], ['Avtal', 'länk'], ['Anteckning', 'lång']],
  'Breakdown': [['Scen', 'text'], ['Projekt', 'projekt'], ['Film', 'text'], ['Rekvisita', 'lång'], ['Kostym', 'lång'], ['Mask', 'lång'], ['Fordon', 'lång'], ['Statister', 'text'], ['Stunt', 'lång'], ['SFX', 'lång'], ['VFX', 'lång'], ['Djur', 'text'], ['Anteckning', 'lång']],
  'Leverantörer': [['Namn', 'text'], ['Typ', 'val', 'Postproduktion,Utrustning,Transport,Catering,Studio,VFX,Ljud,Övrigt'], ['Projekt', 'projekt'], ['Kontakt', 'person'], ['Telefon', 'text'], ['Avtal', 'länk'], ['Anteckning', 'lång']],
};

function db_() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('KC_DB');
  if (id) {
    let ss = null;
    try { ss = SpreadsheetApp.openById(id); } catch (e) {}
    if (ss) {
      if (props.getProperty('KC_DB_V') !== '2') {   // nya standardsamlingar läggs till i befintligt ark
        Object.keys(SEED).forEach(name => { if (!ss.getSheetByName(name)) createCollectionIn_(ss, name, SEED[name].map(f => ({ name: f[0], type: f[1], options: f[2] || '' }))); });
        props.setProperty('KC_DB_V', '2');
      }
      return ss;
    }
  }
  const ss = SpreadsheetApp.create(DB_NAME);
  props.setProperty('KC_DB', ss.getId()); props.setProperty('KC_DB_V', '2');
  const meta = ss.getSheets()[0].setName(FIELDS_TAB);
  meta.appendRow(['Samling', 'Fält', 'Typ', 'Val', 'Ordning']);
  Object.keys(SEED).forEach(name => createCollectionIn_(ss, name, SEED[name].map(f => ({ name: f[0], type: f[1], options: f[2] || '' }))));
  // Projekten i CONFIG blir första raderna i Projekt
  const sh = ss.getSheetByName('Projekt');
  CONFIG.projects.forEach(p => sh.appendRow([newId_(), p.tag, p.name, p.phase || '', p.mode || 'jobb',
    p.driveFolder ? 'https://drive.google.com/drive/folders/' + p.driveFolder : '',
    p.sceneSheet ? 'https://docs.google.com/spreadsheets/d/' + p.sceneSheet + '/edit' : '',
    p.planSheet ? 'https://docs.google.com/spreadsheets/d/' + p.planSheet + '/edit' : '',
    p.callsheetFolder ? 'https://drive.google.com/drive/folders/' + p.callsheetFolder : '', '', '']));
  return ss;
}
const newId_ = () => Utilities.getUuid().slice(0, 8);

function createCollectionIn_(ss, name, fields) {
  if (ss.getSheetByName(name)) throw new Error('finns redan: ' + name);
  const sh = ss.insertSheet(name);
  sh.appendRow(['_id'].concat(fields.map(f => f.name)));
  sh.setFrozenRows(1);
  const meta = ss.getSheetByName(FIELDS_TAB);
  fields.forEach((f, i) => meta.appendRow([name, f.name, f.type || 'text', f.options || '', i]));
  return sh;
}

/** Alla samlingar med fält och rader. Läses en gång per anrop. */
let COLL_;
function collections_() {
  if (COLL_) return COLL_;
  const ss = db_();
  const meta = ss.getSheetByName(FIELDS_TAB).getDataRange().getValues().slice(1);
  const types = {};
  meta.forEach(r => ((types[r[0]] = types[r[0]] || {})[r[1]] = { type: r[2] || 'text', options: String(r[3] || '').split(',').map(s => s.trim()).filter(Boolean) }));
  COLL_ = ss.getSheets().filter(s => s.getName() !== FIELDS_TAB && s.getName().charAt(0) !== '_').map(sh => {
    const vals = sh.getDataRange().getValues();
    const head = vals[0] || ['_id'];
    const fields = head.slice(1).filter(Boolean).map(h => Object.assign({ name: String(h) }, (types[sh.getName()] || {})[h] || { type: 'text', options: [] }));
    const rows = vals.slice(1).filter(r => r[0]).map(r => {
      const o = { _id: String(r[0]) };
      head.slice(1).forEach((h, i) => { if (h) o[h] = cell_(r[i + 1]); });
      return o;
    });
    return { name: sh.getName(), fields: fields, rows: rows };
  });
  return COLL_;
}
function cell_(v) { return v instanceof Date ? fmtDate_(v) : v === '' || v == null ? '' : v; }

function addCollection_(p) {
  const ss = db_();
  createCollectionIn_(ss, String(p.name).trim(), (p.fields && p.fields.length ? p.fields : [{ name: 'Namn', type: 'text' }, { name: 'Projekt', type: 'projekt' }, { name: 'Anteckning', type: 'lång' }]));
  return { ok: true };
}

function addField_(p) {
  const ss = db_(), sh = ss.getSheetByName(p.collection);
  if (!sh) throw new Error('okänd samling');
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  if (head.indexOf(p.field.name) >= 0) throw new Error('fältet finns redan');
  sh.getRange(1, head.length + 1).setValue(p.field.name);
  ss.getSheetByName(FIELDS_TAB).appendRow([p.collection, p.field.name, p.field.type || 'text', p.field.options || '', head.length]);
  return { ok: true };
}

/** Sparar en rad. Saknas _id skapas raden. Bara fält som skickas ändras. */
function saveRow_(p) {
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const sh = db_().getSheetByName(p.collection);
    if (!sh) throw new Error('okänd samling');
    const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    const v = p.values || {};
    let id = p.id, rowIx = -1;
    if (id) {
      const ids = sh.getRange(2, 1, Math.max(1, sh.getLastRow() - 1), 1).getValues().map(r => String(r[0]));
      rowIx = ids.indexOf(String(id));
    }
    if (rowIx < 0) {
      id = id || newId_();
      sh.appendRow(head.map((h, i) => i === 0 ? id : (v[h] != null ? v[h] : '')));
    } else {
      const r = sh.getRange(rowIx + 2, 1, 1, head.length), cur = r.getValues()[0];
      r.setValues([head.map((h, i) => i === 0 ? cur[0] : (Object.prototype.hasOwnProperty.call(v, h) ? v[h] : cur[i]))]);
    }
    return { ok: true, id: id };
  } finally { lock.releaseLock(); }
}

function deleteRow_(p) {
  const sh = db_().getSheetByName(p.collection);
  if (!sh) throw new Error('okänd samling');
  const ids = sh.getRange(2, 1, Math.max(1, sh.getLastRow() - 1), 1).getValues().map(r => String(r[0]));
  const i = ids.indexOf(String(p.id));
  if (i < 0) throw new Error('raden finns inte');
  sh.deleteRow(i + 2);
  return { ok: true };
}

// ---------- Projekt: CONFIG + raderna i samlingen Projekt ----------
const idFromUrl_ = u => { const m = /\/(?:folders|d)\/([A-Za-z0-9_-]{10,})/.exec(String(u || '')); return m ? m[1] : (/^[A-Za-z0-9_-]{20,}$/.test(String(u || '')) ? String(u) : ''); };
let PROJ_;
function allProjects_() {
  if (PROJ_) return PROJ_;
  const out = CONFIG.projects.map(p => Object.assign({}, p));
  let rows = [];
  try { rows = (collections_().filter(c => c.name === 'Projekt')[0] || { rows: [] }).rows; } catch (e) {}
  rows.forEach(r => {
    const tag = String(r['Tagg'] || '').trim().toUpperCase().replace(/^([^#])/, '#$1');
    if (tag.length < 2) return;
    let p = out.filter(x => x.tag === tag)[0];
    if (!p) { p = { tag: tag, aliases: [] }; out.push(p); }
    p.rowId = r._id;
    if (r['Namn']) p.name = r['Namn'];
    if (r['Fas']) p.phase = r['Fas'];
    if (r['Läge']) p.mode = r['Läge'];
    if (r['Beställare']) p.client = r['Beställare'];
    const d = idFromUrl_(r['Drive-mapp']), s = idFromUrl_(r['Scenark']), pl = idFromUrl_(r['Produktionsplan']), cs = idFromUrl_(r['Callsheetmapp']);
    if (d) p.driveFolder = d; if (s) p.sceneSheet = s; if (pl) p.planSheet = pl; if (cs) p.callsheetFolder = cs;
  });
  out.forEach(p => { p.name = p.name || p.tag.slice(1); p.mode = p.mode || 'jobb'; });
  if (typeof linkPlansFromRegistry_ === 'function') safe_(() => linkPlansFromRegistry_(out), null);
  PROJ_ = out;
  return out;
}

// ---------- Produktion (Yamdu-läget) ur scenarket ----------
function production_(tag) {
  const pr = projectByTag_(tag);
  if (!pr) throw new Error('okänt projekt');
  const cache = CacheService.getScriptCache(), key = 'prod_' + pr.tag;
  const c = cache.get(key); if (c) return JSON.parse(c);
  const out = { tag: pr.tag, days: [], strips: [], scenes: [], roles: [], locations: [], callsheets: [], docs: [] };
  if (pr.sceneSheet) {
    const ss = SpreadsheetApp.openById(pr.sceneSheet);
    const rows = name => { const sh = ss.getSheetByName(name); if (!sh) return []; const v = sh.getDataRange().getDisplayValues(); const h = v[0]; return v.slice(1).map(r => { const o = {}; h.forEach((k, i) => o[k] = r[i]); return o; }); };
    out.days = rows('Dagar').filter(r => r['Dag #'] && r['Datum']).map(r => { const n = splitNote_(r['Huvudmiljö / dagsanteckningar'] || ''); return { day: Number(r['Dag #']), date: r['Datum'], weekday: r['Veckodag'], period: r['Period'], hours: r['Arbetstid'], pages: r['Sidor (plan)'], strips: Number(r['Antal stripar'] || 0), note: n.place, info: n.info }; });
    out.strips = rows('Inspelning').filter(r => r['Datum']).map(r => ({ day: Number(r['Dag #']), date: r['Datum'], scene: r['Manusscen'] || r['Plan-ID'], film: r['Film'], part: r['Del'], ie: r['INT/EXT'], tod: r['Tid på dygnet'], storyDay: r['Berättardag'], place: r['Plats'], address: r['Adress'], pages: r['Sidor (plan)'], cast: String(r['Rollkoder'] || '').split(',').map(s => s.trim()).filter(Boolean), est: r['Est. tid'], desc: r['Beskrivning (plan)'], notes: r['Planens noter'] }));
    out.scenes = rows('Scener').filter(r => r['Film'] && r['Scen']).map(r => ({ film: r['Film'], scene: r['Scen'], version: r['Manusversion'], heading: r['Scenrubrik (manus)'], ie: r['INT/EXT'], place: r['Plats'], tod: r['Tid på dygnet'], storyDay: r['Berättardag'], pages: r['Sidor (manus)'], page: r['Manussida'], cast: r['Roller (manus)'], omitted: !!r['Omitted'], parts: Number(r['Antal inspelningsdelar'] || 0), first: r['Första insp.datum'], last: r['Sista insp.datum'], status: r['Status'] || r['Status bekräftad (DPR)'] || r['Status enl. plan'], dpr: r['Status bekräftad (DPR)'], reason: r['Restorsak'], newDate: r['Nytt datum'], extras: r['Antal statister'], runtime: r['Speltid'], unit: r['Kameraenhet'], equipment: r['Särskild utrustning'] }));
    out.roles = rows('Roller').filter(r => r['Rollkod (MMS)']).map(r => ({ code: r['Rollkod (MMS)'], name: r['Rollnamn (förslag – bekräfta)'], actor: r['Skådespelare'], strips: Number(r['Antal stripar'] || 0), days: Number(r['Antal insp.dagar'] || 0), first: r['Första dag'], last: r['Sista dag'], note: r['Anteckning'] }));
    const loc = {};
    out.strips.forEach(s => { if (!s.place) return; const k = s.place + '|' + (s.address || ''); const l = loc[k] = loc[k] || { place: s.place, address: s.address || '', dates: [], strips: 0 }; l.strips++; if (l.dates.indexOf(s.date) < 0) l.dates.push(s.date); });
    out.locations = Object.keys(loc).map(k => loc[k]).sort((a, b) => a.dates[0] < b.dates[0] ? -1 : 1);
  }
  if (pr.callsheetFolder) {
    const it = DriveApp.getFolderById(pr.callsheetFolder).getFiles();
    while (it.hasNext()) { const f = it.next(); if (f.getMimeType() !== MimeType.PDF) continue; const m = /_(\d{6})_/.exec(f.getName()); out.callsheets.push({ name: f.getName(), url: f.getUrl(), date: m ? '20' + m[1].slice(0, 2) + '-' + m[1].slice(2, 4) + '-' + m[1].slice(4) : fmtDate_(f.getLastUpdated()) }); }
    out.callsheets.sort((a, b) => a.name < b.name ? 1 : -1);
  }
  if (pr.driveFolder) out.docs = recentFiles_(pr.driveFolder, 40);
  try { cache.put(key, JSON.stringify(out), 900); } catch (e) {}
  return out;
}

/** Senast ändrade filer i en mapp och två nivåer ner. */
function recentFiles_(folderId, max) {
  const out = [];
  const walk = (f, depth, path) => {
    const fi = f.getFiles();
    while (fi.hasNext()) { const x = fi.next(); out.push({ name: x.getName(), url: x.getUrl(), mime: x.getMimeType(), updated: x.getLastUpdated().toISOString(), path: path }); }
    if (depth < 2) { const fo = f.getFolders(); while (fo.hasNext()) { const s = fo.next(); walk(s, depth + 1, path ? path + ' / ' + s.getName() : s.getName()); } }
  };
  walk(DriveApp.getFolderById(folderId), 0, '');
  return out.sort((a, b) => a.updated < b.updated ? 1 : -1).slice(0, max);
}

// ---------- Google Kontakter (People API – lägg till tjänsten "People API") ----------
const PERSON_FIELDS = 'names,emailAddresses,phoneNumbers,organizations,memberships,biographies,photos,urls';
function contacts_() {
  const groups = {};
  // Bara egna etiketter (inte "Mina kontakter", "Stjärnmärkta" osv.)
  (People.ContactGroups.list({ pageSize: 200 }).contactGroups || []).filter(g => g.groupType === 'USER_CONTACT_GROUP').forEach(g => groups[g.resourceName] = g.formattedName || g.name);
  const out = [];
  let tok;
  do {
    const r = People.People.Connections.list('people/me', { personFields: PERSON_FIELDS, pageSize: 1000, pageToken: tok, sortOrder: 'FIRST_NAME_ASCENDING' });
    (r.connections || []).forEach(p => out.push(person_(p, groups)));
    tok = r.nextPageToken;
  } while (tok);
  return { ok: true, contacts: out, labels: Object.keys(groups).map(k => ({ id: k, name: groups[k] })) };
}
function person_(p, groups) {
  const n = (p.names || [])[0] || {}, o = (p.organizations || [])[0] || {};
  return {
    id: p.resourceName, etag: p.etag,
    name: n.displayName || ((p.emailAddresses || [])[0] || {}).value || '',
    emails: (p.emailAddresses || []).map(e => e.value),
    phones: (p.phoneNumbers || []).map(e => e.value),
    org: o.name || '', title: o.title || '',
    notes: ((p.biographies || [])[0] || {}).value || '',
    photo: ((p.photos || []).filter(x => !x.default)[0] || {}).url || '',
    labels: (p.memberships || []).map(m => m.contactGroupMembership && groups[m.contactGroupMembership.contactGroupResourceName]).filter(Boolean),
  };
}
function saveContact_(p) {
  const c = p.contact || {};
  const body = {
    names: [{ unstructuredName: c.name || '' }],
    emailAddresses: (c.emails || []).filter(Boolean).map(v => ({ value: v })),
    phoneNumbers: (c.phones || []).filter(Boolean).map(v => ({ value: v })),
    organizations: c.org || c.title ? [{ name: c.org || '', title: c.title || '' }] : [],
    biographies: c.notes ? [{ value: c.notes, contentType: 'TEXT_PLAIN' }] : [],
  };
  let r;
  if (c.id) {
    const cur = People.People.get(c.id, { personFields: 'names' });
    body.etag = cur.etag;
    r = People.People.updateContact(body, c.id, { updatePersonFields: 'names,emailAddresses,phoneNumbers,organizations,biographies', personFields: PERSON_FIELDS });
  } else {
    r = People.People.createContact(body, { personFields: PERSON_FIELDS });
  }
  return { ok: true, contact: person_(r, {}) };
}
/** Sätter eller tar bort en etikett (t.ex. #JF5 · Foto) på en kontakt. Etiketten skapas om den saknas. */
function labelContact_(p) {
  const name = String(p.label || '').trim(); if (!name) throw new Error('etikett saknas');
  let g = (People.ContactGroups.list({ pageSize: 200 }).contactGroups || []).filter(x => x.name === name || x.formattedName === name)[0];
  if (!g) { if (p.on === false) return { ok: true }; g = People.ContactGroups.create({ contactGroup: { name: name } }); }
  const req = p.on === false ? { resourceNamesToRemove: [p.id] } : { resourceNamesToAdd: [p.id] };
  People.ContactGroups.Members.modify(req, g.resourceName);
  return { ok: true };
}

// ---------- Anteckningar: hela texten på begäran ----------
function noteText_(id, title) {
  const all = JSON.parse(notesFile_(CONFIG.notesFileName).getBlob().getDataAsString()).notes || [];
  const n = all.filter(x => (id && x.id === id) || (!id && x.title === title))[0];
  if (!n) throw new Error('anteckningen hittades inte');
  return { ok: true, note: n };
}

/** Dagsanteckning: köas och skapas i Notes av Macen. Finns den redan görs inget. */
function dailyNote_(p) {
  const d = parseDate_(p.date || fmtDate_(new Date()));
  const tag = '#' + Utilities.formatDate(d, CONFIG.tz, 'yyMMdd');
  const title = 'Dag ' + tag.slice(1) + ' – ' + ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag'][d.getDay()] + ' ' + Utilities.formatDate(d, CONFIG.tz, 'd/M');
  const exists = (loadNotes_().notes || []).some(n => n.title === title);
  if (exists) return { ok: true, title: title, exists: true };
  queueNote_({ title: title, text: tag + '\n\n' });
  return { ok: true, title: title, queued: true };
}

function safe_(fn, d) { try { return fn(); } catch (e) { return d; } }

// ---------- Manus (inlästa versioner sparas som JSON i Drive-mappen KC_Manus) ----------
function manusFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('KC_MANUS');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder('KC_Manus');
  props.setProperty('KC_MANUS', f.getId());
  return f;
}
const scriptName_ = (tag, film, version) => [tag, film || 'Manus', version || fmtDate_(new Date())].join('_').replace(/[\/\\:*?"<>|#]/g, '').replace(/\s+/g, ' ') + '.json';
/** p = { tag, film, version, data } där data är manuset som JSON (scener, roller, platser, text). Samma namn skrivs över. */
function saveScript_(p) {
  const f = manusFolder_(), name = scriptName_(p.tag, p.film, p.version);
  const body = typeof p.data === 'string' ? p.data : JSON.stringify(Object.assign({ tag: p.tag, film: p.film, version: p.version, saved: new Date().toISOString() }, p.data));
  const it = f.getFilesByName(name);
  let file;
  if (it.hasNext()) { file = it.next(); file.setContent(body); }
  else file = f.createFile(name, body, MimeType.PLAIN_TEXT);
  file.setDescription(JSON.stringify({ tag: p.tag, film: p.film || '', version: p.version || '' }));
  return { ok: true, id: file.getId(), name: name };
}
function listScripts_(tag) {
  const out = [], it = manusFolder_().getFiles();
  while (it.hasNext()) {
    const f = it.next();
    let m = {}; try { m = JSON.parse(f.getDescription() || '{}'); } catch (e) {}
    if (tag && String(m.tag || '').toUpperCase() !== String(tag).toUpperCase()) continue;
    out.push({ id: f.getId(), name: f.getName(), tag: m.tag || '', film: m.film || '', version: m.version || '', updated: f.getLastUpdated().toISOString(), size: f.getSize() });
  }
  return { ok: true, scripts: out.sort((a, b) => a.updated < b.updated ? 1 : -1) };
}
/** Flera rader på en gång: p = { collection, rows: [{ id?, values }] }. */
function saveRows_(p) {
  const ids = (p.rows || []).map(r => saveRow_({ collection: p.collection, id: r.id, values: r.values }).id);
  return { ok: true, ids: ids };
}


// ===== allcals.gs =====
/* ===== Alla kalendrar på kontot (261207) =====
   Mathias såg inte alla sina Bigster-kalendrar i KC. Utöver de som står i CONFIG läggs nu alla kalendrar
   kontot har i sin kalenderlista till (cache 6 h). Egna/skrivbara markeras own: true; andras (kollegor,
   delade) own: false – KC visar dem i Kalender men döljer dem som standard på Idag tills Mathias slår på dem. */
(function addAllCalendars_() {
  try {
    const cache = CacheService.getScriptCache();
    let list = null;
    try { list = JSON.parse(cache.get('calList_v1') || 'null'); } catch (e) {}
    if (!list) {
      list = (Calendar.CalendarList.list({ maxResults: 250, showHidden: false }).items || [])
        .filter(x => !/#holiday@|#contacts@|#weeknum@|addressbook#/.test(x.id))
        .map(x => ({ id: x.id, name: x.summaryOverride || x.summary, role: x.accessRole, color: x.backgroundColor || '' }));
      cache.put('calList_v1', JSON.stringify(list), 21600);
    }
    const have = {}; CONFIG.calendars.forEach(c => { have[c.id] = c; });
    list.forEach(x => {
      if (have[x.id]) { have[x.id].color = have[x.id].color || x.color; return; }
      CONFIG.calendars.push({ id: x.id, name: x.name, mode: 'jobb', extra: true, own: x.role === 'owner' || x.role === 'writer', color: x.color });
    });
  } catch (e) {}
})();


// ===== avtal.gs =====
// =====================================================================
// Avtal (261115): avtalsstatus per teammedlem och avtalsutkast ur Google Docs-mallar.
// Mallarna ligger i Drive-mappen KC_Avtalsmallar. Inget skickas – Mathias skickar själv.
// =====================================================================
const AVTAL_STATUS = 'Ej påbörjat,Utkast,Skickat,Signerat,Fakturerat';

/** Lägger till fältet Avtalsstatus i Team en gång. */
function ensureAvtal_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('KC_TEAM_AVTAL') === '1') return;
  const sh = db_().getSheetByName('Team');
  if (!sh) return;
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  if (head.indexOf('Avtalsstatus') < 0) addField_({ collection: 'Team', field: { name: 'Avtalsstatus', type: 'val', options: AVTAL_STATUS } });
  props.setProperty('KC_TEAM_AVTAL', '1');
}
DATA_HOOKS.unshift(() => ensureAvtal_());   // körs före samlingarna läses i nästa anrop; billig efter första gången

function avtalsmallar_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('KC_AVTALSMALLAR');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const it = DriveApp.getFoldersByName('KC_Avtalsmallar');
  const f = it.hasNext() ? it.next() : DriveApp.createFolder('KC_Avtalsmallar');
  props.setProperty('KC_AVTALSMALLAR', f.getId());
  return f;
}

EXTRA.contractTemplates = () => {
  const f = avtalsmallar_(), out = [], it = f.getFilesByType(MimeType.GOOGLE_DOCS);
  while (it.hasNext()) { const x = it.next(); out.push({ id: x.getId(), name: x.getName(), url: x.getUrl() }); }
  out.sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  return { ok: true, templates: out, folderUrl: f.getUrl() };
};

/** p = { tag, rowId, template, phone? } → kopia i projektets mapp Avtal, platshållare ifyllda, raden får länk + Utkast. */
EXTRA.contractDraft = p => {
  ensureAvtal_();
  const team = collections_().filter(c => c.name === 'Team')[0];
  const row = team && team.rows.filter(r => String(r._id) === String(p.rowId))[0];
  if (!row) throw new Error('teamraden finns inte');
  const tpl = DriveApp.getFileById(p.template);
  if (tpl.getMimeType() !== MimeType.GOOGLE_DOCS) throw new Error('mallen måste vara ett Google-dokument');
  const pr = projectByTag_(p.tag || String(row['Projekt'] || '').split(/[\s,]+/)[0]);
  const m = /^(.*?)<\s*([^>\s]+@[^>\s]+)\s*>/.exec(String(row['Person'] || ''));
  const name = m ? (m[1].trim() || m[2]) : String(row['Person'] || '').trim();
  const email = m ? m[2] : (/@/.test(row['Person']) ? String(row['Person']).trim() : '');
  const vals = {
    'Namn': name, 'E-post': email, 'Telefon': p.phone || '', 'Roll': row['Roll'] || '', 'Avdelning': row['Avdelning'] || row['Typ'] || '',
    'Projekt': pr ? pr.tag.slice(1) : String(p.tag || '').replace('#', ''), 'Projektnamn': pr ? pr.name : '',
    'Från': row['Från'] || '', 'Till': row['Till'] || '', 'Datum': fmtDate_(new Date()),
  };
  // Målmapp: projektets befintliga avtalsmapp (t.ex. JF4_Avtal), annars en ny "Avtal"
  let dest = null;
  if (pr && pr.driveFolder) {
    const root = DriveApp.getFolderById(pr.driveFolder);
    const find = (f, depth) => { const it = f.getFolders(); while (it.hasNext()) { const x = it.next(); if (/avtal/i.test(x.getName())) return x; if (depth < 1) { const y = find(x, depth + 1); if (y) return y; } } return null; };
    dest = find(root, 0) || root.createFolder('Avtal');
  } else dest = avtalsmallar_();
  const fileName = `${vals['Projekt']}_Avtal_${name.replace(/[\\/:*?"<>|]/g, '')}_${Utilities.formatDate(new Date(), CONFIG.tz, 'yyMMdd')}`;
  const copy = tpl.makeCopy(fileName, dest);
  const doc = DocumentApp.openById(copy.getId());
  const parts = [doc.getBody(), doc.getHeader(), doc.getFooter()].filter(Boolean);
  Object.keys(vals).forEach(k => parts.forEach(pt => pt.replaceText('\\{\\{\\s*' + k.replace(/[-]/g, '\\-') + '\\s*\\}\\}', String(vals[k]))));
  doc.saveAndClose();
  saveRow_({ collection: 'Team', id: row._id, values: { 'Avtal': copy.getUrl(), 'Avtalsstatus': 'Utkast' } });
  return { ok: true, url: copy.getUrl(), name: fileName };
};


// ===== claude.gs =====
/* ===== Claude i KC =====
   Nyckeln ligger i skriptegenskapen ANTHROPIC_KEY (sätts från KC: Koppla källor, eller för hand under Projektinställningar).
   Inget av det som skickas sparas eller loggas här. */
const CLAUDE_SYSTEM_ = [
  'Du är Claude, inbyggd i KC – en producents kommandocentral för uppgifter, kalender, projekt och produktion.',
  'Svara på svenska, kort och rakt. Inga inledningar, ingen upprepning av frågan. Säg "jag vet inte" när underlaget inte räcker.',
  'Du ser bara det som står under SAMMANHANG. Hitta inte på fakta, namn, tider eller siffror som inte finns där.',
  'Du rekommenderar, användaren beslutar. Du kan inte själv ändra något och du kontaktar aldrig någon.',
  'När ett svar innebär konkreta saker att lägga in (uppgifter, tidsblock, utkast) lägger du sist i svaret ett block:',
  '```kc',
  '[{"type":"task","title":"…","due":"ÅÅÅÅ-MM-DD","notes":"…"},{"type":"event","title":"…","start":"ÅÅÅÅ-MM-DDTHH:MM","end":"ÅÅÅÅ-MM-DDTHH:MM"},{"type":"draft","title":"Ämne","text":"…"}]',
  '```',
  'Blocket är giltig JSON, högst 8 poster, bara fält som behövs. Användaren väljer själv vad som läggs in. Utan konkreta förslag: inget block.',
].join('\n');

function claudeKey_() { return PropertiesService.getScriptProperties().getProperty('ANTHROPIC_KEY') || ''; }

EXTRA.claude = p => {
  const key = claudeKey_();
  if (!key) return { ok: false, error: 'nokey' };
  let msgs = p.messages;
  if (typeof msgs === 'string') { try { msgs = JSON.parse(msgs); } catch (e) { msgs = null; } }
  if (!Array.isArray(msgs) || !msgs.length) return { ok: false, error: 'Ingen fråga.' };
  msgs = msgs.slice(-12).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '').slice(0, 12000) }));
  const ctx = String(p.context || '').slice(0, 24000);
  const model = PropertiesService.getScriptProperties().getProperty('CLAUDE_MODEL') || CONFIG.claudeModel || 'claude-sonnet-5-5';
  const body = {
    model: model, max_tokens: 1500,
    system: CLAUDE_SYSTEM_ + '\n\nIdag är ' + Utilities.formatDate(new Date(), CONFIG.tz || 'Europe/Stockholm', "EEEE d MMMM yyyy 'kl' HH:mm") + '.\n\nSAMMANHANG (det användaren tittar på i KC):\n' + (ctx || '(inget)'),
    messages: msgs,
  };
  const r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, payload: JSON.stringify(body),
  });
  const code = r.getResponseCode();
  let j = {}; try { j = JSON.parse(r.getContentText()); } catch (e) {}
  if (code !== 200) return { ok: false, error: code === 401 ? 'Nyckeln godtogs inte.' : code === 429 ? 'För många frågor just nu – försök igen strax.' : ((j.error && j.error.message) || ('Fel ' + code)) };
  const text = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
  return { ok: true, text: text, model: j.model || model };
};

EXTRA.claudeKey = p => {
  const k = String(p.claudeKey || '').trim();
  const props = PropertiesService.getScriptProperties();
  if (!k) { props.deleteProperty('ANTHROPIC_KEY'); return { ok: true, claude: false }; }
  if (!/^sk-ant-/.test(k)) return { ok: false, error: 'Det ser inte ut som en Anthropic-nyckel (börjar med sk-ant-).' };
  props.setProperty('ANTHROPIC_KEY', k);
  return { ok: true, claude: true };
};

DATA_HOOKS.push(out => { out.claude = !!claudeKey_(); });


// ===== drive.gs =====
/* ===== Drive i KC (261206) =====
   driveList: bläddra i en mapp (mappar först, sedan filer, senast ändrat först).
   driveRecent: senast ändrade filer i hela Drive.
   driveUpload: spara en fil från KC i en mapp. Namnet föreslås av KC enligt filkanon och godkänns av Mathias innan det skickas. */
const driveFile_ = f => ({ id: f.getId(), name: f.getName(), url: f.getUrl(), mime: f.getMimeType(), updated: f.getLastUpdated().toISOString(), size: f.getSize() });

EXTRA.driveList = p => {
  const id = idFromUrl_(p.folder) || String(p.folder || '');
  if (!id) throw new Error('ingen mapp');
  const fo = DriveApp.getFolderById(id);
  const folders = [], files = [];
  const it = fo.getFolders(); while (it.hasNext() && folders.length < 200) { const x = it.next(); folders.push({ id: x.getId(), name: x.getName(), url: x.getUrl(), updated: x.getLastUpdated().toISOString() }); }
  const fi = fo.getFiles(); while (fi.hasNext() && files.length < 300) files.push(driveFile_(fi.next()));
  folders.sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  files.sort((a, b) => b.updated.localeCompare(a.updated));
  const ps = fo.getParents();
  return { ok: true, folder: { id: id, name: fo.getName(), url: fo.getUrl(), parent: ps.hasNext() ? ps.next().getId() : '' }, folders: folders, files: files };
};

EXTRA.driveRecent = p => {
  const since = new Date(Date.now() - 21 * 864e5).toISOString();
  const it = DriveApp.searchFiles(`trashed = false and modifiedDate > '${since}' and mimeType != 'application/vnd.google-apps.folder' and 'me' in owners`);
  const out = []; let n = 0;
  while (it.hasNext() && n < 250) { out.push(driveFile_(it.next())); n++; }
  out.sort((a, b) => b.updated.localeCompare(a.updated));
  return { ok: true, files: out.slice(0, Math.min(Number(p.max || 12), 40)) };
};

EXTRA.driveUpload = p => {
  const id = idFromUrl_(p.folder) || String(p.folder || '');
  if (!id) throw new Error('ingen mapp');
  const name = String(p.name || '').trim().replace(/[\/\\:]/g, '-');
  if (!name) throw new Error('inget namn');
  const bytes = Utilities.base64Decode(String(p.data || ''));
  if (bytes.length > 25e6) throw new Error('filen är för stor (max 25 MB)');
  const fo = DriveApp.getFolderById(id);
  if (fo.getFilesByName(name).hasNext()) throw new Error('det finns redan en fil med det namnet i mappen');
  const f = fo.createFile(Utilities.newBlob(bytes, String(p.mime || 'application/octet-stream'), name));
  return { ok: true, file: driveFile_(f) };
};

DATA_HOOKS.push(out => { out.drive = true; });


// ===== kalender2.gs =====
// =====================================================================
// Kalender 2 (261122): deltagare, svar (Ja/Kanske/Nej), Google Meet, bjud in, och återkommande händelser
// (bara den här / hela serien). Via Calendar API (REST) med skriptets egen inloggning.
// Inget skickas till andra utan att Mathias klickar: svar och inbjudningar går via Googles vanliga utskick.
// =====================================================================
function calReq_(method, path, body, query) {
  const q = query ? '?' + Object.keys(query).filter(k => query[k] != null && query[k] !== '').map(k => k + '=' + encodeURIComponent(query[k])).join('&') : '';
  const r = UrlFetchApp.fetch('https://www.googleapis.com/calendar/v3/' + path + q, {
    method: method, contentType: 'application/json', payload: body ? JSON.stringify(body) : undefined,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  const code = r.getResponseCode(), txt = r.getContentText();
  if (code >= 300) throw new Error('Kalender ' + code + ': ' + (safe_(() => JSON.parse(txt).error.message, null) || txt.substring(0, 160)));
  return txt ? JSON.parse(txt) : {};
}
const calPath_ = (calId, evId) => 'calendars/' + encodeURIComponent(calId) + '/events' + (evId ? '/' + encodeURIComponent(evId) : '');

/** Hittar instansen som KC visar (iCalUID + start). */
function findInstance_(calId, uid, start) {
  const s = new Date(start);
  const allDay = /^\d{4}-\d{2}-\d{2}$/.test(String(start));
  const from = allDay ? new Date(String(start) + 'T00:00:00Z') : new Date(s.getTime() - 60000);
  const to = allDay ? new Date(from.getTime() + 2 * 864e5) : new Date(s.getTime() + 60000);
  const res = calReq_('get', calPath_(calId), null, { iCalUID: uid, singleEvents: true, timeMin: new Date(from.getTime() - 864e5).toISOString(), timeMax: new Date(to.getTime() + 864e5).toISOString(), maxResults: 50 });
  const items = (res.items || []).filter(x => x.status !== 'cancelled');
  const want = allDay ? String(start) : s.getTime();
  return items.filter(x => allDay ? (x.start.date === want) : new Date(x.start.dateTime).getTime() === want)[0] || items[0] || null;
}

/** eventMore {calendarId, id (iCalUID), start} → deltagare, mitt svar, Meet-länk, instans-id. */
EXTRA.eventMore = p => {
  const ev = findInstance_(p.calendarId, p.id, p.start);
  if (!ev) return { ok: true, found: false };
  const me = ev.attendees && ev.attendees.filter(a => a.self)[0];
  const meet = ev.hangoutLink || safe_(() => (ev.conferenceData.entryPoints || []).filter(x => x.entryPointType === 'video')[0].uri, null) || '';
  return { ok: true, found: true, eventId: ev.id, recurringEventId: ev.recurringEventId || '', htmlLink: ev.htmlLink || '',
    organizer: ev.organizer ? { email: ev.organizer.email, name: ev.organizer.displayName || '', self: !!ev.organizer.self } : null,
    attendees: (ev.attendees || []).filter(a => !a.resource).map(a => ({ email: a.email, name: a.displayName || '', response: a.responseStatus || 'needsAction', self: !!a.self, organizer: !!a.organizer, optional: !!a.optional })),
    myStatus: me ? me.responseStatus : '', meet: meet, canInvite: !!writableIds_()[p.calendarId] && (!ev.organizer || ev.organizer.self || ev.guestsCanInviteOthers !== false) };
};

/** rsvp {calendarId, eventId, status: accepted|tentative|declined, all?} – organisatören får besked av Google. */
EXTRA.rsvp = p => {
  if (!/^(accepted|tentative|declined)$/.test(p.status)) throw new Error('fel svar');
  const id = p.all && p.recurringEventId ? p.recurringEventId : p.eventId;
  const ev = calReq_('get', calPath_(p.calendarId, id));
  const att = (ev.attendees || []).map(a => a.self ? Object.assign({}, a, { responseStatus: p.status }) : a);
  if (!att.some(a => a.self)) throw new Error('du är inte inbjuden till den här');
  calReq_('patch', calPath_(p.calendarId, id), { attendees: att }, { sendUpdates: 'all' });
  return { ok: true };
};

/** invite {calendarId, eventId, emails[], notify} – lägger till gäster. notify=true skickar Googles inbjudan. */
EXTRA.invite = p => {
  const emails = (Array.isArray(p.emails) ? p.emails : String(p.emails || '').split(',')).map(e => String(e).trim().toLowerCase()).filter(e => /@/.test(e));
  if (!emails.length) throw new Error('ingen adress');
  const ev = calReq_('get', calPath_(p.calendarId, p.eventId));
  const have = (ev.attendees || []).map(a => String(a.email).toLowerCase());
  const att = (ev.attendees || []).concat(emails.filter(e => have.indexOf(e) < 0).map(e => ({ email: e })));
  if (!(ev.attendees || []).some(a => a.self) && ev.organizer && ev.organizer.self) att.push({ email: ev.organizer.email, responseStatus: 'accepted', organizer: true, self: true });
  calReq_('patch', calPath_(p.calendarId, p.eventId), { attendees: att }, { sendUpdates: p.notify ? 'all' : 'none' });
  return { ok: true, added: emails.filter(e => have.indexOf(e) < 0).length };
};

/** addMeet {calendarId, eventId} – skapar en Google Meet-länk på händelsen. */
EXTRA.addMeet = p => {
  const res = calReq_('patch', calPath_(p.calendarId, p.eventId), { conferenceData: { createRequest: { requestId: Utilities.getUuid(), conferenceSolutionKey: { type: 'hangoutsMeet' } } } }, { conferenceDataVersion: 1, sendUpdates: 'none' });
  return { ok: true, meet: res.hangoutLink || '' };
};

/** updateScoped {calendarId, eventId, recurringEventId, scope: one|all, title, location, description, date, time, endTime, endDate}
 *  one = bara den här instansen (även tid). all = hela serien (titel, plats, beskrivning – tider ändras i Google Kalender). */
EXTRA.updateScoped = p => {
  if (!writableIds_()[p.calendarId]) throw new Error('kalendern går inte att skriva till');
  const id = p.scope === 'all' ? (p.recurringEventId || p.eventId) : p.eventId;
  const body = {};
  if (p.title != null) body.summary = String(p.title);
  if (p.location != null) body.location = String(p.location);
  if (p.description != null) body.description = String(p.description);
  if (p.scope !== 'all' && p.date) {
    if (p.time) {
      const s = at_(p.date, p.time); let e = p.endTime ? at_(p.endDate || p.date, p.endTime) : new Date(s.getTime() + 3600000);
      if (e <= s) e = new Date(s.getTime() + 3600000);
      body.start = { dateTime: s.toISOString(), timeZone: CONFIG.tz }; body.end = { dateTime: e.toISOString(), timeZone: CONFIG.tz };
    } else {
      body.start = { date: p.date }; body.end = { date: fmtDate_(addDays_(parseDate_(p.endDate && p.endDate > p.date ? p.endDate : p.date), 1)) };
    }
  }
  calReq_('patch', calPath_(p.calendarId, id), body, { sendUpdates: 'none' });
  return { ok: true };
};

/** deleteScoped {calendarId, eventId, recurringEventId, scope: one|all} */
EXTRA.deleteScoped = p => {
  if (!writableIds_()[p.calendarId]) throw new Error('kalendern går inte att skriva till');
  const id = p.scope === 'all' ? (p.recurringEventId || p.eventId) : p.eventId;
  calReq_('delete', calPath_(p.calendarId, id), null, { sendUpdates: 'none' });
  return { ok: true };
};


// ===== kopplat.gs =====
// =====================================================================
// Kopplat (261115): allt kan länkas till allt. Samlingen "Kopplingar" i KC_Databas.
// =====================================================================
const LINK_COLL = 'Kopplingar';
function ensureLinks_() {
  const ss = db_();
  let sh = ss.getSheetByName(LINK_COLL);
  if (!sh) sh = createCollectionIn_(ss, LINK_COLL, [
    { name: 'A-typ', type: 'text' }, { name: 'A-id', type: 'text' }, { name: 'A-titel', type: 'text' },
    { name: 'B-typ', type: 'text' }, { name: 'B-id', type: 'text' }, { name: 'B-titel', type: 'text' }, { name: 'Skapad', type: 'datum' }]);
  return sh;
}
const linkKey_ = (t, id) => String(t) + '|' + String(id);

/** p = { a: {type,id,title}, b: {type,id,title} }. Dubbletter (åt båda håll) skapas inte. */
EXTRA.link = p => {
  const a = p.a || {}, b = p.b || {};
  if (!a.type || !a.id || !b.type || !b.id) throw new Error('a och b behövs');
  if (linkKey_(a.type, a.id) === linkKey_(b.type, b.id)) throw new Error('kan inte länka till sig själv');
  const sh = ensureLinks_();
  const rows = sh.getDataRange().getValues().slice(1);
  const dup = rows.filter(r => (linkKey_(r[1], r[2]) === linkKey_(a.type, a.id) && linkKey_(r[4], r[5]) === linkKey_(b.type, b.id))
    || (linkKey_(r[1], r[2]) === linkKey_(b.type, b.id) && linkKey_(r[4], r[5]) === linkKey_(a.type, a.id)))[0];
  if (dup) return { ok: true, id: String(dup[0]), exists: true };
  return saveRow_({ collection: LINK_COLL, values: { 'A-typ': a.type, 'A-id': String(a.id), 'A-titel': String(a.title || '').substring(0, 200),
    'B-typ': b.type, 'B-id': String(b.id), 'B-titel': String(b.title || '').substring(0, 200), 'Skapad': fmtDate_(new Date()) } });
};
EXTRA.unlink = p => { ensureLinks_(); return deleteRow_({ collection: LINK_COLL, id: p.id }); };

DATA_HOOKS.push(out => {
  const sh = db_().getSheetByName(LINK_COLL);
  if (!sh) { out.relations = []; return; }
  out.relations = sh.getDataRange().getValues().slice(1).filter(r => r[0]).map(r => ({
    id: String(r[0]), a: { type: String(r[1]), id: String(r[2]), title: String(r[3] || '') }, b: { type: String(r[4]), id: String(r[5]), title: String(r[6] || '') } }));
  // Kopplingar visas i KC som egen panel, inte som en samling i menyn.
  out.collections = (out.collections || []).filter(c => c.name !== LINK_COLL);
});


// ===== mall.gs =====
// =====================================================================
// Mallar (261115): nytt projekt från mall och dokumentmallar.
// Mallarna sparas i skriptets egenskaper (kc_tpl_project, kc_tpl_docs); standard nedan används tills de ändrats.
// =====================================================================
const TPL_PROJECT_DEFAULT = {
  folders: ['{T}_Plan', '{T}_Manus', '{T}_Avtal', '{T}_Budget', '{T}_Casting', '{T}_Location', '{T}_Callsheets', '{T}_Post', '{T}_Leverans'],
  team: [
    { typ: 'Producent', avd: '', roll: 'Producent' }, { typ: 'Regi', avd: '', roll: 'Regissör' }, { typ: 'Manus', avd: '', roll: 'Huvudförfattare' },
    { typ: 'Crew', avd: 'Produktion', roll: 'Produktionsledare' }, { typ: 'Crew', avd: 'Regi', roll: 'First AD' }, { typ: 'Crew', avd: 'Foto', roll: 'Fotograf' },
    { typ: 'Crew', avd: 'Scenografi', roll: 'Scenograf' }, { typ: 'Crew', avd: 'Kostym', roll: 'Kostymdesigner' }, { typ: 'Crew', avd: 'Mask', roll: 'Maskdesigner' },
    { typ: 'Crew', avd: 'Ljud', roll: 'Ljudtekniker' }, { typ: 'Crew', avd: 'Casting', roll: 'Castingansvarig' }, { typ: 'Crew', avd: 'Location', roll: 'Locationansvarig' },
    { typ: 'Crew', avd: 'Klipp', roll: 'Klippare' },
  ],
  tasks: [
    { title: 'Budget v1', days: 14, list: '' }, { title: 'Produktionsplan v1', days: 14, list: '' }, { title: 'Avtal med beställaren', days: 21, list: '' },
    { title: 'Kontraktera manus', days: 30, list: '' }, { title: 'Rekrytera nyckelpersoner', days: 45, list: '' }, { title: 'Försäkring', days: 60, list: '' },
  ],
  milestones: [{ name: 'Projektstart', days: 0 }, { name: 'Budget v1 klar', days: 30 }, { name: 'Green light', days: 180 }],
};
const TPL_DOCS_DEFAULT = [
  { id: 'manusnoter', name: 'Manusnoter', title: '{{Projekt}} {{Film}} manusnoter {{Version}} – {{Datum}}',
    text: '#{{Projekt}} #{{Datumtagg}}\n\nManus: {{Film}}, version {{Version}}\nLäst: {{Datum}}\n\nHelhet\n- \n\nStruktur och dramaturgi\n- \n\nKaraktärer\n- \n\nScen för scen\n- Sc \n\nFrågor till författaren\n- \n' },
  { id: 'klippnoter', name: 'Klippnoter', title: '{{Projekt}} {{Film}} klippnoter {{Version}} – {{Datum}}',
    text: '#{{Projekt}} #{{Datumtagg}}\n\nKlipp: {{Film}}, version {{Version}}\nSett: {{Datum}}\n\nHelhet och tempo\n- \n\nPer scen / tidkod\n- 00:00:00 \n\nLjud och musik\n- \n\nAtt lösa till nästa visning\n- \n' },
  { id: 'mote', name: 'Mötesanteckning', title: '{{Projekt}} möte {{Datum}}',
    text: '#{{Projekt}} #{{Datumtagg}}\n\nDeltagare:\n\nAgenda\n- \n\nBeslut\n- \n\nVem gör vad\n- [ ] \n\nNästa möte:\n' },
  { id: 'vecka', name: 'Veckorapport', title: '{{Projekt}} veckorapport v{{Vecka}}',
    text: '#{{Projekt}} #{{Datumtagg}}\n\nVecka {{Vecka}} – {{Projektnamn}}\n\nKlart\n- \n\nPågår\n- \n\nBrinner / risker\n- \n\nBeslut som behövs\n- \n\nNästa vecka\n- \n' },
];

EXTRA.templates = p => {
  if (p.project) setJsonProp_('kc_tpl_project', p.project);
  if (p.docs) setJsonProp_('kc_tpl_docs', p.docs);
  if (p.reset === 'project') PropertiesService.getScriptProperties().deleteProperty('kc_tpl_project');
  if (p.reset === 'docs') PropertiesService.getScriptProperties().deleteProperty('kc_tpl_docs');
  return { ok: true, project: getJsonProp_('kc_tpl_project', null) || TPL_PROJECT_DEFAULT, docs: getJsonProp_('kc_tpl_docs', null) || TPL_DOCS_DEFAULT };
};

/** Standardroten för nya projekt: mappen där de konfigurerade projektens Drive-mappar ligger. */
function projectRoot_() {
  const first = CONFIG.projects.filter(p => p.driveFolder)[0];
  if (!first) return null;
  const it = DriveApp.getFolderById(first.driveFolder).getParents();
  return it.hasNext() ? it.next() : null;
}
EXTRA.projectRoot = () => {
  const f = safe_(projectRoot_, null);
  return { ok: true, root: f ? { id: f.getId(), name: f.getName(), url: f.getUrl() } : null, lists: (Tasks.Tasklists.list({ maxResults: 100 }).items || []).map(l => ({ id: l.id, title: l.title })), calendars: writableCalendars_() };
};

/** p = { name, tag, client, type, phase, start, count, root, folders[], team[], tasks[], milestones[], listId, calendarId, makeFolders, makeTeam, makeTasks, makeMilestones } */
EXTRA.createProject = p => {
  const tag = ('#' + String(p.tag || '').replace(/^#/, '')).toUpperCase().trim();
  if (!/^#[0-9A-ZÅÄÖ_-]{2,}$/.test(tag)) throw new Error('ogiltig tagg');
  if (allProjects_().some(x => x.tag === tag || (x.aliases || []).map(a => a.toUpperCase()).indexOf(tag) >= 0)) throw new Error('taggen ' + tag + ' finns redan');
  const T = tag.slice(1), start = p.start || fmtDate_(new Date());
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  const done = { folders: [], team: 0, tasks: 0, milestones: 0 };
  try {
    let folderUrl = '', callsheetUrl = '';
    if (p.makeFolders !== false) {
      const rootId = idFromUrl_(p.root) || (safe_(projectRoot_, null) || DriveApp.getRootFolder()).getId();
      const root = DriveApp.getFolderById(rootId);
      const main = root.createFolder(tag);
      folderUrl = main.getUrl();
      (p.folders || []).filter(Boolean).forEach(n => {
        const f = main.createFolder(String(n).replace(/\{T\}/g, T));
        done.folders.push(f.getName());
        if (/callsheet/i.test(f.getName())) callsheetUrl = f.getUrl();
      });
    }
    saveRow_({ collection: 'Projekt', values: { 'Tagg': tag, 'Namn': p.name || T, 'Fas': p.phase || 'Utveckling', 'Läge': 'jobb', 'Drive-mapp': folderUrl, 'Callsheetmapp': callsheetUrl, 'Beställare': p.client || '', 'Anteckning': [p.type, p.count ? p.count + ' filmer/avsnitt' : ''].filter(Boolean).join(' · ') } });
    if (p.makeTeam !== false && (p.team || []).length) {
      saveRows_({ collection: 'Team', rows: p.team.map(x => ({ values: { 'Person': '', 'Projekt': tag, 'Typ': x.typ || 'Crew', 'Avdelning': x.avd || '', 'Roll': x.roll || '', 'Status': 'Förfrågad' } })) });
      done.team = p.team.length;
    }
    const day = n => fmtDate_(addDays_(parseDate_(start), Number(n || 0)));
    if (p.makeTasks !== false) (p.tasks || []).filter(x => x.title).forEach(x => { addTask_({ title: x.title + ' ' + tag, due: x.days === '' || x.days == null ? '' : day(x.days), listId: x.listId || p.listId || '', list: x.list || '' }); done.tasks++; });
    if (p.makeMilestones && (p.milestones || []).length) (p.milestones || []).filter(x => x.name).forEach(x => { addEvent_({ title: x.name + ' ' + tag, date: day(x.days), calendarId: p.calendarId || '' }); done.milestones++; });
    return { ok: true, tag: tag, folderUrl: folderUrl, done: done };
  } finally { lock.releaseLock(); }
};


// ===== mejl.gs =====
// =====================================================================
// Mejl (261115): trådar per person/projekt, mejl som väntar på svar. Kräver Gmail-behörighet.
// =====================================================================
// Webbappen körs som ägaren men anropas anonymt – getActiveUser() är då tom, så använd getEffectiveUser().
const ME_ = () => String(Session.getEffectiveUser().getEmail() || Session.getActiveUser().getEmail() || '').toLowerCase();
const NOISE_ = /no-?reply|noreply|newsletter|nyhetsbrev|notifications?@|mailer-daemon|calendar-notification|donotreply|bounce/i;
const addr_ = s => { const m = /<([^>]+)>/.exec(String(s || '')); return (m ? m[1] : String(s || '')).trim().toLowerCase(); };
const name_ = s => String(s || '').replace(/<[^>]+>/, '').replace(/"/g, '').trim() || addr_(s);

function thread_(t) {
  const ms = t.getMessages(), last = ms[ms.length - 1];
  return {
    id: t.getId(), subject: t.getFirstMessageSubject() || '(utan ämne)',
    snippet: String(last.getPlainBody() || '').replace(/\s+/g, ' ').substring(0, 180),
    from: name_(last.getFrom()), fromEmail: addr_(last.getFrom()), date: t.getLastMessageDate().toISOString(),
    unread: t.isUnread(), count: t.getMessageCount(), labels: t.getLabels().map(l => l.getName()),
    url: 'mailpro://thread/' + t.getId(), web: 'https://mail.google.com/mail/?authuser=' + encodeURIComponent(ME_()) + '#all/' + t.getId(),
  };
}

/** p = { emails: [...], q?, max } */
EXTRA.mailFor = p => {
  const emails = (Array.isArray(p.emails) ? p.emails : String(p.emails || '').split(',')).map(e => String(e).trim().toLowerCase()).filter((e, i, a) => e && a.indexOf(e) === i);
  if (!emails.length && !p.q) return { ok: true, threads: [] };
  const who = emails.map(e => `from:${e} OR to:${e} OR cc:${e}`).join(' OR ');
  const q = [who ? '(' + who + ')' : '', p.q || ''].filter(Boolean).join(' ');
  return { ok: true, threads: GmailApp.search(q, 0, Math.min(Number(p.max || 15), 40)).map(thread_) };
};

/** p = { tag, q? } – söker på taggen (utan #) och projektets namn. */
EXTRA.mailProject = p => {
  const pr = projectByTag_(p.tag);
  const terms = ['"' + String(p.tag || '').replace('#', '') + '"'];
  if (pr && pr.name) terms.push('"' + pr.name + '"');
  (pr && pr.aliases || []).forEach(a => terms.push('"' + a.replace('#', '') + '"'));
  const q = '(' + terms.join(' OR ') + ')' + (p.q ? ' ' + p.q : '') + ' newer_than:180d';
  return { ok: true, threads: GmailApp.search(q, 0, Math.min(Number(p.max || 25), 50)).map(thread_) };
};

function mailWaiting_(days) {
  const me = ME_();
  const d = Number(days || 7);
  const threads = GmailApp.search(`in:sent older_than:${d}d newer_than:60d -in:chats`, 0, 80);
  const out = [];
  threads.forEach(t => {
    const ms = t.getMessages(), last = ms[ms.length - 1];
    if (addr_(last.getFrom()) !== me) return;                 // någon har svarat
    const to = String(last.getTo() || '');
    if (!to || NOISE_.test(to) || to.toLowerCase().indexOf(me) >= 0 && to.split(',').length === 1) return;
    if ((Date.now() - last.getDate()) / 864e5 < d) return;
    const x = thread_(t);
    x.to = to.split(',').map(name_).slice(0, 3).join(', ');
    x.toEmail = addr_(to.split(',')[0]);
    x.days = Math.floor((Date.now() - last.getDate()) / 864e5);
    out.push(x);
  });
  return out.sort((a, b) => b.days - a.days).slice(0, 40);
}
// Sökningen är långsam (10–15 s) – svaret sparas en halvtimme. force=1 hämtar om.
EXTRA.mailWaiting = p => {
  const cache = CacheService.getScriptCache(), k = 'mailWaiting_' + Number(p.days || 7);
  if (!p.force) { const c = cache.get(k); if (c) return { ok: true, threads: JSON.parse(c), cached: true }; }
  const threads = mailWaiting_(p.days);
  safe_(() => cache.put(k, JSON.stringify(threads), 1800), null);
  safe_(() => cache.put('mailWaitingCount', String(threads.length), 1800), null);
  return { ok: true, threads };
};

EXTRA.mailToday = p => {
  const ts = GmailApp.search('in:inbox is:unread newer_than:1d', 0, 30).map(thread_).filter(t => !NOISE_.test(t.fromEmail));
  return { ok: true, threads: ts };
};

DATA_HOOKS.push(out => {
  const cache = CacheService.getScriptCache();
  const n = cache.get('mailWaitingCount');   // bara om den redan finns – data ska vara snabb
  if (n != null) out.mailWaitingCount = Number(n);
});


// ===== mote.gs =====
// =====================================================================
// Mötessidan (261115): deltagare och tidigare möten.
// =====================================================================

/** Deltagare och beskrivning för en händelse. p = { calendarId, id, start? } */
EXTRA.eventDetail = p => {
  const cal = CalendarApp.getCalendarById(p.calendarId);
  if (!cal) throw new Error('kalendern saknas');
  let ev = null;
  if (p.start) {   // återkommande: leta upp rätt förekomst
    const s = new Date(p.start);
    const list = cal.getEvents(new Date(s.getTime() - 60e3), new Date(s.getTime() + 864e5));
    ev = list.filter(x => x.getId() === p.id)[0] || null;
  }
  ev = ev || cal.getEventById(p.id);
  if (!ev) throw new Error('händelsen hittades inte');
  const status = g => String(g.getGuestStatus ? g.getGuestStatus() : '').toLowerCase();
  const attendees = (ev.getGuestList(true) || []).map(g => ({ email: String(g.getEmail() || '').toLowerCase(), name: g.getName ? (g.getName() || '') : '', status: status(g) }));
  let creator = ''; try { creator = (ev.getCreators() || [])[0] || ''; } catch (e) {}
  return { ok: true, event: {
    id: ev.getId(), calId: p.calendarId, title: ev.getTitle(), location: ev.getLocation() || '',
    description: String(ev.getDescription() || '').substring(0, 5000), allDay: ev.isAllDayEvent(),
    start: ev.isAllDayEvent() ? fmtDate_(ev.getAllDayStartDate()) : ev.getStartTime().toISOString(),
    end: ev.isAllDayEvent() ? fmtDate_(ev.getAllDayEndDate()) : ev.getEndTime().toISOString(),
    attendees: attendees, creator: String(creator).toLowerCase(), recurring: ev.isRecurringEvent(),
  } };
};

/** Tidigare möten: samma titel (q) eller samma deltagare (emails), senaste `days` dagarna. */
EXTRA.pastEvents = p => {
  const days = Math.min(Number(p.days || 180), 400);
  const to = new Date(), from = addDays_(startOfDay_(to), -days);
  const q = String(p.q || '').trim().toLowerCase();
  const emails = (Array.isArray(p.emails) ? p.emails : String(p.emails || '').split(',')).map(e => String(e).trim().toLowerCase()).filter(Boolean);
  const norm = s => String(s || '').toLowerCase().replace(/#[\wåäö-]+/gi, '').replace(/[^a-zåäö0-9 ]/gi, ' ').replace(/\s+/g, ' ').trim();
  const nq = norm(q);
  const out = [];
  CONFIG.calendars.forEach(c => {
    const cal = CalendarApp.getCalendarById(c.id); if (!cal) return;
    cal.getEvents(from, to).forEach(ev => {
      const title = ev.getTitle();
      let why = '';
      if (nq && norm(title) === nq) why = 'samma titel';
      else if (nq && nq.length > 5 && norm(title).indexOf(nq) >= 0) why = 'liknande titel';
      let guests = [];
      if (emails.length) {
        try { guests = ev.getGuestList(true).map(g => String(g.getEmail()).toLowerCase()); } catch (e) {}
        const common = guests.filter(g => emails.indexOf(g) >= 0);
        if (common.length) why = why || (common.length + ' gemensamma deltagare');
      }
      if (!why) return;
      out.push({ id: ev.getId(), calId: c.id, cal: c.name, mode: c.mode, title: title, location: ev.getLocation() || '',
        allDay: ev.isAllDayEvent(), start: ev.isAllDayEvent() ? fmtDate_(ev.getAllDayStartDate()) : ev.getStartTime().toISOString(),
        end: ev.isAllDayEvent() ? fmtDate_(ev.getAllDayEndDate()) : ev.getEndTime().toISOString(), why: why });
    });
  });
  const seen = {};
  return { ok: true, events: out.filter(e => (seen[e.id + e.start] ? false : (seen[e.id + e.start] = true))).sort((a, b) => a.start < b.start ? 1 : -1).slice(0, 40) };
};


// ===== navet.gs =====
/* =====================================================================
   Navet (261208): mejlinkorgen, läslistan (artiklar + nyhetsbrev), sparade länkar i fack och aktiekurser.
   Mejl öppnas alltid i MailPro (mailpro://thread/<id>). Nyhetsbrev hamnar i läslistan via Gmail-etiketten "Läslista".
   ===================================================================== */
const READ_LABEL_ = 'Läslista';
const FACK_ = { lasa: 'Läsa', titta: 'Titta', lyssna: 'Lyssna', kopa: 'Köpa' };
const FACK_RX_ = { lasa: /^\W*läsa\b/i, titta: /^\W*titta\b/i, lyssna: /^\W*lyssna\b/i, kopa: /^\W*köpa\b/i };

/** Mejl som ligger i inkorgen (utom nyhetsbrev som går till läslistan). p = { max } */
EXTRA.mailInbox = p => {
  const q = 'in:inbox -label:' + READ_LABEL_ + ' -in:chats newer_than:30d';
  const ts = GmailApp.search(q, 0, Math.min(Number(p.max || 30), 50));
  return { ok: true, unread: GmailApp.getInboxUnreadCount(), threads: ts.map(thread_) };
};

/** Nyhetsbrev med etiketten Läslista. */
EXTRA.readingMail = p => {
  const lab = GmailApp.getUserLabelByName(READ_LABEL_);
  if (!lab) return { ok: true, label: false, threads: [] };
  return { ok: true, label: true, threads: lab.getThreads(0, Math.min(Number(p.max || 40), 60)).map(thread_) };
};

/** Ett mejl att läsa i KC: rensad HTML (inga skript, ramar eller formulär). p = { id } */
EXTRA.readThread = p => {
  const t = GmailApp.getThreadById(String(p.id || ''));
  if (!t) return { ok: false, error: 'Hittar inte mejlet.' };
  const m = t.getMessages().slice(-1)[0];
  return { ok: true, id: t.getId(), subject: t.getFirstMessageSubject(), from: name_(m.getFrom()), date: m.getDate().toISOString(),
    url: 'mailpro://thread/' + t.getId(), html: clean_(m.getBody()) };
};

/** Läst klart: ta bort etiketten, markera som läst och arkivera. p = { id } */
EXTRA.readDone = p => {
  const t = GmailApp.getThreadById(String(p.id || ''));
  if (!t) return { ok: false, error: 'Hittar inte mejlet.' };
  const lab = GmailApp.getUserLabelByName(READ_LABEL_);
  if (lab) t.removeLabel(lab);
  t.markRead(); t.moveToArchive();
  return { ok: true };
};

/** En webbsida i läsläge: titel, sajt och brödtext. p = { url } */
EXTRA.readUrl = p => {
  const url = String(p.url || '').trim();
  if (!/^https?:\/\//i.test(url)) return { ok: false, error: 'Ingen giltig adress.' };
  const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15', 'Accept-Language': 'sv,en;q=0.8' } });
  if (r.getResponseCode() >= 400) return { ok: false, error: 'Sidan svarade ' + r.getResponseCode() + '.' };
  const raw = r.getContentText().slice(0, 1500000);
  const meta = k => { const m = new RegExp('<meta[^>]+(?:property|name)=["\']' + k + '["\'][^>]*content=["\']([^"\']*)', 'i').exec(raw) || new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:property|name)=["\']' + k + '["\']', 'i').exec(raw); return m ? ent_(m[1]).trim() : ''; };
  const tm = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw);
  const title = meta('og:title') || (tm ? ent_(tm[1]).replace(/\s+/g, ' ').trim() : '') || url;
  let body = raw.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|noscript|svg|nav|footer|header|aside|form|iframe|button|select)\b[\s\S]*?<\/\1>/gi, '');
  const art = /<article\b[\s\S]*?<\/article>/i.exec(body) || /<main\b[\s\S]*?<\/main>/i.exec(body);
  if (art) body = art[0];
  // Behåll bara läsbara block i ordning.
  const blocks = [];
  const rx = /<(h[1-4]|p|blockquote|li|figcaption|pre)\b[^>]*>([\s\S]*?)<\/\1>|<img\b[^>]*>/gi;
  let m;
  while ((m = rx.exec(body)) && blocks.length < 400) {
    if (!m[1]) {
      const src = /\bsrc=["']([^"']+)["']/i.exec(m[0]);
      if (src && /^https?:/i.test(src[1]) && blocks.filter(b => b.startsWith('<figure')).length < 12) blocks.push('<figure><img src="' + esc_(src[1]) + '" alt=""></figure>');
      continue;
    }
    const tag = m[1].toLowerCase();
    const txt = ent_(m[2].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/[ \t\r\f\v]+/g, ' ').trim();
    if (!txt || (tag === 'p' && txt.length < 40 && !/[.!?:]$/.test(txt)) || (tag === 'li' && txt.length < 25)) continue;
    blocks.push('<' + (tag === 'h1' ? 'h2' : tag) + '>' + esc_(txt) + '</' + (tag === 'h1' ? 'h2' : tag) + '>');
  }
  const words = blocks.join(' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  return { ok: true, url: url, title: title.slice(0, 200), site: meta('og:site_name') || url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0],
    image: meta('og:image'), description: meta('og:description').slice(0, 300), minutes: Math.max(1, Math.round(words / 220)), html: blocks.join('\n') };
};

/** Spara en länk i ett fack: Läsa, Titta, Lyssna eller Köpa. Listan skapas första gången. p = { url, title, fack, note } */
EXTRA.saveLink = p => {
  const url = String(p.url || '').trim();
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) return { ok: false, error: 'Ingen giltig adress.' };
  const key = FACK_[p.fack] ? p.fack : 'lasa';
  let title = String(p.title || '').trim();
  if (!title && /^https?:/i.test(url)) {
    try {
      const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0' } });
      const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(r.getContentText().slice(0, 200000));
      if (m) title = ent_(m[1]).replace(/\s+/g, ' ').trim().slice(0, 140);
    } catch (e) {}
  }
  if (!title) title = url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 80);
  const lists = Tasks.Tasklists.list({ maxResults: 100 }).items || [];
  let l = lists.filter(x => FACK_RX_[key].test(x.title))[0];
  if (!l) l = Tasks.Tasklists.insert({ title: FACK_[key] });
  const notes = [url, p.note ? String(p.note) : ''].filter(Boolean).join('\n');
  const t = Tasks.Tasks.insert({ title: title, notes: notes }, l.id);
  return { ok: true, id: t.id, listId: l.id, title: title, list: l.title };
};

/** Aktiekurser (Yahoo Finance, fördröjda). p = { symbols: 'VOLV-B.ST,AAPL' } */
EXTRA.quotes = p => {
  const syms = String(p.symbols || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean).slice(0, 30);
  const reqs = syms.map(s => ({ url: 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(s) + '?range=5d&interval=1d', muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } }));
  const out = UrlFetchApp.fetchAll(reqs).map((r, i) => {
    try {
      const j = JSON.parse(r.getContentText()).chart.result[0], m = j.meta;
      const closes = (j.indicators.quote[0].close || []).filter(x => x != null);
      const prev = m.chartPreviousClose != null && closes.length < 2 ? m.chartPreviousClose : closes[closes.length - 2];
      return { symbol: syms[i], name: m.longName || m.shortName || syms[i], price: m.regularMarketPrice, prev: prev, currency: m.currency, time: m.regularMarketTime ? new Date(m.regularMarketTime * 1000).toISOString() : null, series: closes.slice(-5) };
    } catch (e) { return { symbol: syms[i], error: 'Hittade inte kursen.' }; }
  });
  return { ok: true, quotes: out };
};

function ent_(s) {
  return String(s || '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;|&rsquo;|&lsquo;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"').replace(/&ndash;/g, '–').replace(/&mdash;/g, '—').replace(/&hellip;/g, '…')
    .replace(/&#(\d+);/g, (a, n) => String.fromCharCode(Number(n))).replace(/&#x([0-9a-f]+);/gi, (a, n) => String.fromCharCode(parseInt(n, 16)));
}
function esc_(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
/** Mejl-HTML utan skript, ramar, formulär och händelseattribut. Visas dessutom i en ram utan skript i KC. */
function clean_(h) {
  return String(h || '').slice(0, 600000)
    .replace(/<(script|iframe|object|embed|form|meta|link|base)\b[\s\S]*?(<\/\1>|\/?>)/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}


// ===== plan.gs =====
// =====================================================================
// plan.gs (261115): Produktionsplanen (Bigster Produktionsplan) i KC.
// Läser alla flikar i projektets planark och skriver CELLVIS:
//  - aldrig hela flikar (det var så Rader försvann 261026)
//  - varje rad matchas på nyckelkolumnen (A = ID) + radtips och kontrolleras
//    mot de värden sidan läste (optimistisk låsning) innan något skrivs
//  - LockService runt varje skrivning, rad i Ändringslogg efteråt.
// Actions: planRead, planVersion, planWrite, planDelete, portfolio.
// Registerarket (Projekt + Personer) anges i CONFIG.planRegistry eller
// skriptegenskapen PLAN_REGISTRY (Sheet-ID).
// =====================================================================

const PLAN_TABS_ = ['Faser', 'Rader', 'Resurser', 'Kalender', 'Mallar', 'Inställningar', 'Varianter', 'Mottagare', 'Status', 'Budget', 'Läs mig'];
const PLAN_HEAD_ = {   // rubriker om en flik saknas och måste skapas
  'Status': ['Typ', 'Nivå', 'Datum', 'Projekt', 'Moment', 'ID', 'Text', 'Mottagare', 'Ansvarig', 'Uppdaterad'],
  'Budget': ['Konto', 'Beskrivning', 'Fas', 'Enhet', 'Antal', 'Personer', 'Pris', 'Budget'],
  'Varianter': ['Variant', 'Sparad', 'Anteckning', 'Plan (JSON)', 'Typ'],
  'Mottagare': ['Mottagare-ID', 'Namn', 'Typ', 'Aktiv'],
  'Rader': ['Rad-ID', 'Sektion', 'Namn', 'Fet', 'Färg', 'Indrag'],
  'Kalender': ['Uppehåll', 'Från', 'Till', 'Aktiv'],
  'Ändringslogg': ['Tid', 'Vem', 'Moment', 'ID', 'Ändring'],
};

/** Målark: p.reg = registret, p.ssId = ett planark som finns i KC:s projekt eller i registret, annars p.tag. */
function planSheetOf_(p) {
  if (typeof p === 'string') p = { tag: p };
  if (p.reg) { const r = planRegistry_(); if (!r) throw new Error('inget portföljregister (CONFIG.planRegistry)'); return { pr: { tag: '', name: r.getName(), planSheet: r.getId() }, ss: r }; }
  if (p.ssId) {
    const id = String(p.ssId);
    let pr = allProjects_().filter(x => x.planSheet === id)[0];
    if (!pr) {
      const reg = planRegistry_();
      const ok = reg && safe_(() => reg.getSheetByName('Projekt').getDataRange().getDisplayValues().some(r => r.some(c => idFromUrl_(c) === id)), false);
      if (!ok) throw new Error('arket finns inte i portföljen');
      pr = { tag: '', name: '', planSheet: id };
    }
    return { pr: pr, ss: SpreadsheetApp.openById(id) };
  }
  const pr = projectByTag_(p.tag);
  if (!pr) throw new Error('okänt projekt');
  if (!pr.planSheet) throw new Error('projektet har ingen produktionsplan');
  return { pr: pr, ss: SpreadsheetApp.openById(pr.planSheet) };
}
function planVersion_(id) {
  try { return DriveApp.getFileById(id).getLastUpdated().getTime(); } catch (e) { return 0; }
}
function trimRows_(v) {
  let n = v.length;
  while (n > 1 && v[n - 1].every(c => c === '' || c == null)) n--;
  return v.slice(0, n).map(r => { let m = r.length; while (m > 0 && (r[m - 1] === '' || r[m - 1] == null)) m--; return r.slice(0, m); });
}

EXTRA.planRead = p => {
  const o = planSheetOf_(p), ss = o.ss;
  const sheets = {};
  const list = p.tabs ? String(p.tabs).split(',') : p.reg ? ss.getSheets().map(sh => sh.getName()) : PLAN_TABS_.concat(p.withLog ? ['Ändringslogg'] : []);
  list.forEach(n => {
    const sh = ss.getSheetByName(n); if (!sh) return;
    sheets[n] = trimRows_(sh.getDataRange().getDisplayValues());
  });
  return { ok: true, tag: o.pr.tag, name: o.pr.name, sheetName: ss.getName(), url: ss.getUrl(), sheets: sheets, version: planVersion_(o.pr.planSheet), readAt: new Date().toISOString() };
};

EXTRA.planVersion = p => {
  const pr = projectByTag_(p.tag);
  return { ok: true, version: pr && pr.planSheet ? planVersion_(pr.planSheet) : 0 };
};

/** Lägg till saknad flik / saknade rubriker. Returnerar rubrikraden. */
function planEnsureSheet_(ss, name, wanted) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    const h = PLAN_HEAD_[name] || wanted || ['ID'];
    sh.getRange(1, 1, 1, h.length).setValues([h]); sh.setFrozenRows(1);
  }
  const lastC = Math.max(1, sh.getLastColumn());
  const head = sh.getRange(1, 1, 1, lastC).getDisplayValues()[0].map(String);
  while (head.length && head[head.length - 1] === '') head.pop();
  (wanted || []).forEach(c => {
    if (c && head.indexOf(c) < 0) { head.push(c); sh.getRange(1, head.length).setValue(c); }
  });
  return { sh: sh, head: head };
}

/**
 * planWrite {tag, sheet, keyCols?:['ID'], rows:[{row?, key:{col:v}, expect?:{col:v}, values:{col:v}}], del:[{row?, key, expect?}], log?:{who,what,detail}}
 *  - row = radnumret i arket när sidan läste (1 = rubrik). Bara ett tips: raden används om nyckeln stämmer, annars söks nyckeln.
 *  - key saknas i arket → raden läggs till sist.
 *  - expect: värden sidan såg. Stämmer de inte nu → konflikt, raden lämnas orörd.
 *  - Bara kolumnerna i values skrivs, och bara på den raden.
 */
EXTRA.planWrite = p => {
  const o = planSheetOf_(p), ss = o.ss;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'arket är upptaget, försök igen' };
  const res = { written: 0, appended: 0, deleted: 0, conflicts: [] };
  try {
    const rows = p.rows || [], dels = p.del || [];
    const want = {}; rows.forEach(r => Object.keys(r.values || {}).forEach(c => want[c] = 1));
    const e = planEnsureSheet_(ss, p.sheet, Object.keys(want));
    const sh = e.sh, head = e.head;
    const keyCols = (p.keyCols && p.keyCols.length ? p.keyCols : [head[0]]).map(String);
    const kIx = keyCols.map(c => head.indexOf(c));
    if (kIx.some(i => i < 0)) throw new Error('nyckelkolumn saknas i ' + p.sheet);
    const lastR = sh.getLastRow();
    let data = lastR > 1 ? sh.getRange(1, 1, lastR, head.length).getDisplayValues() : [head];
    const keyOf = r => kIx.map(i => String(r[i] == null ? '' : r[i]).trim()).join('\u0001');
    const wantKey = k => keyCols.map(c => String((k || {})[c] == null ? '' : k[c]).trim()).join('\u0001');
    const used = {};
    // -1 = finns inte (läggs till), -2 = raden på platsen stämmer inte längre (konflikt)
    const find = item => {
      const hasKey = !!item.key && keyCols.some(c => String(item.key[c] == null ? '' : item.key[c]).trim());
      const k = hasKey ? wantKey(item.key) : '';
      const hint = Number(item.at || item.row) - 1;
      if (hint >= 1 && hint < data.length && !used[hint] && (hasKey ? keyOf(data[hint]) === k : true)) return hint;
      if (!hasKey) return item.at || item.row ? -2 : -1;
      for (let i = 1; i < data.length; i++) if (!used[i] && keyOf(data[i]) === k) return i;
      return -1;
    };
    const check = (i, item) => Object.keys(item.expect || {}).every(c => {
      const j = head.indexOf(c); if (j < 0) return true;
      return String(data[i][j] == null ? '' : data[i][j]).trim() === String(item.expect[c] == null ? '' : item.expect[c]).trim();
    });
    rows.forEach(item => {
      const i = find(item);
      if (i === -2) { res.conflicts.push({ at: item.at, why: 'raden har flyttats eller tagits bort' }); return; }
      if (i < 0) {
        if (item.mustExist) { res.conflicts.push({ key: item.key, why: 'raden finns inte längre' }); return; }
        const vals = head.map(c => item.values[c] != null ? item.values[c] : (item.key && item.key[c] != null ? item.key[c] : ''));
        sh.appendRow(vals.map(v => planCell_(v)));
        data.push(vals.map(String)); used[data.length - 1] = 1; res.appended++;
        return;
      }
      used[i] = 1;
      if (!check(i, item)) { res.conflicts.push({ key: item.key, why: 'ändrad av någon annan', now: data[i] }); return; }
      const changed = Object.keys(item.values || {}).filter(c => {
        const j = head.indexOf(c); return j >= 0 && String(data[i][j] == null ? '' : data[i][j]) !== String(item.values[c] == null ? '' : item.values[c]);
      });
      if (!changed.length) return;
      // bara de ändrade cellerna; sammanhängande kolumner skrivs i ett svep
      const cols = changed.map(c => head.indexOf(c)).sort((a, b) => a - b);
      let s = 0;
      while (s < cols.length) {
        let t = s; while (t + 1 < cols.length && cols[t + 1] === cols[t] + 1) t++;
        const vals = []; for (let j = cols[s]; j <= cols[t]; j++) vals.push(planCell_(item.values[head[j]]));
        sh.getRange(i + 1, cols[s] + 1, 1, vals.length).setValues([vals]);
        for (let j = cols[s]; j <= cols[t]; j++) data[i][j] = String(item.values[head[j]] == null ? '' : item.values[head[j]]);
        s = t + 1;
      }
      res.written++;
    });
    // borttagningar nerifrån och upp så att radnumren håller
    const delRows = [];
    dels.forEach(item => {
      const i = find(item);
      if (i < 0) { if (i === -2) res.conflicts.push({ at: item.at, why: 'raden har flyttats' }); return; }
      if (!check(i, item)) { res.conflicts.push({ key: item.key, why: 'ändrad av någon annan' }); return; }
      used[i] = 1; delRows.push(i + 1);
    });
    delRows.sort((a, b) => b - a).forEach(r => { sh.deleteRow(r); res.deleted++; });
    if (p.log && (res.written || res.appended || res.deleted)) planLog_(ss, p.log);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  try { CacheService.getScriptCache().remove('proj_' + o.pr.tag); } catch (e) {}
  return Object.assign({ ok: true, version: planVersion_(o.pr.planSheet) }, res);
};
function planCell_(v) {
  if (v == null) return '';
  const s = String(v);
  return /^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? "'" + s : s;   // inga formler från sidan
}
function planLog_(ss, log) {
  const e = planEnsureSheet_(ss, 'Ändringslogg');
  const tz = (typeof CONFIG !== 'undefined' && CONFIG.tz) || 'Europe/Stockholm';
  const v = { 'Tid': Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm'), 'Vem': String(log.who || 'KC'), 'Moment': String(log.what || ''), 'ID': String(log.id || ''), 'Ändring': String(log.detail || '').slice(0, 45000) };
  e.sh.appendRow(e.head.map(h => planCell_(v[h] != null ? v[h] : '')));
}

/** planDelete {tag, sheet, id, row?, expect?} – tar bort en rad (nyckel i kolumn A). */
EXTRA.planDelete = p => {
  const head0 = planSheetOf_(p).ss.getSheetByName(p.sheet);
  if (!head0) return { ok: false, error: 'fliken finns inte' };
  const kc = String(head0.getRange(1, 1).getDisplayValue());
  const key = {}; key[kc] = p.id;
  return EXTRA.planWrite({ tag: p.tag, reg: p.reg, ssId: p.ssId, sheet: p.sheet, rows: [], del: [{ row: p.row, key: key, expect: p.expect }], log: p.log || { who: 'KC', what: 'Tog bort ' + p.id + ' i ' + p.sheet } });
};

// ---------- Portfölj: alla planer + personregistret, för krockvyn ----------
function planRegistry_() {
  const id = (typeof CONFIG !== 'undefined' && CONFIG.planRegistry) || PropertiesService.getScriptProperties().getProperty('PLAN_REGISTRY');
  if (!id) return null;
  try { return SpreadsheetApp.openById(id); } catch (e) { return null; }
}
EXTRA.portfolio = p => {
  const reg = planRegistry_();
  const projects = [];
  const seen = {};
  allProjects_().filter(pr => pr.planSheet).forEach(pr => { seen[pr.planSheet] = 1; projects.push({ tag: pr.tag, name: pr.name, sheet: pr.planSheet, phase: pr.phase || '' }); });
  let people = [], acks = [];
  if (reg) {
    const pv = safe_(() => trimRows_(reg.getSheetByName('Projekt').getDataRange().getDisplayValues()), []);
    const h = pv[0] || [], ix = n => h.indexOf(n);
    pv.slice(1).forEach(r => {
      const sid = idFromUrl_(r[ix('Sheet-ID')]);
      const known = projects.filter(x => x.sheet === sid)[0];
      const meta = { color: r[ix('Färg')] || '', status: r[ix('Status')] || '', inPortfolio: !/^nej$/i.test(r[ix('I portföljen')] || ''), short: r[ix('Kortnamn')] || '' };
      if (known) Object.assign(known, meta);
      else projects.push(Object.assign({ tag: '', name: r[ix('Projekt')] || '', sheet: sid || '' }, meta));
    });
    const ps = safe_(() => trimRows_(reg.getSheetByName('Personer').getDataRange().getDisplayValues()), []);
    const ph = ps[0] || [], px = n => ph.indexOf(n);
    people = ps.slice(1).filter(r => r[0]).map(r => ({ id: r[0], name: r[px('Namn')] || r[0], role: r[px('Roll')] || '', org: r[px('Bolag')] || '', on: !/^nej$/i.test(r[px('Aktiv')] || ''), warn: !/^nej$/i.test(r[px('Krockvarning')] || '') }));
    acks = safe_(() => trimRows_(reg.getSheetByName('Kvitterade krockar').getDataRange().getDisplayValues()).slice(1).filter(r => r[0]).map(r => ({ key: r[0], date: r[3] || '' })), []);
  }
  const cache = CacheService.getScriptCache();
  if (p.phases) projects.filter(x => x.sheet && x.inPortfolio !== false).forEach(x => {
    const ck = 'pf_' + x.sheet, ver = planVersion_(x.sheet);
    let hit = null; try { const c = cache.get(ck); if (c) { hit = JSON.parse(c); if (hit.version !== ver) hit = null; } } catch (e) {}
    if (!hit) {
      try {
        const ss = SpreadsheetApp.openById(x.sheet);
        const f = trimRows_(ss.getSheetByName('Faser').getDataRange().getDisplayValues());
        const h = f[0] || [], ix = n => h.indexOf(n), g = (r, n) => ix(n) < 0 ? '' : String(r[ix(n)] || '');
        const phases = f.slice(1).filter(r => r[0] && g(r, 'Beräknad start')).map(r => ({
          id: r[0], group: g(r, 'Grupp'), film: g(r, 'Film'), name: g(r, 'Namn'), type: g(r, 'Typ'),
          start: g(r, 'Beräknad start'), end: g(r, 'Beräknat slut') || g(r, 'Beräknad start'),
          by: g(r, 'Utförare'), owner: g(r, 'Ansvarig'), style: g(r, 'Stil'),
        }));
        const set = safe_(() => trimRows_(ss.getSheetByName('Inställningar').getDataRange().getDisplayValues()), []);
        const title = (set.filter(r => r[0] === 'Projekt')[0] || [])[1] || ss.getName();
        hit = { version: ver, title: title, phases: phases };
        try { cache.put(ck, JSON.stringify(hit), 3600); } catch (e) {}
      } catch (e) { x.error = String(e && e.message || e); return; }
    }
    x.title = hit.title; x.phases = hit.phases; x.version = ver;
  });
  return { ok: true, projects: projects, people: people, acks: acks, registry: !!reg, registryUrl: reg ? reg.getUrl() : '' };
};

/** Kvittera/ångra en krock i registret (fliken Kvitterade krockar). */
EXTRA.portfolioAck = p => {
  const reg = planRegistry_(); if (!reg) return { ok: false, error: 'inget register' };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    let sh = reg.getSheetByName('Kvitterade krockar');
    if (!sh) { sh = reg.insertSheet('Kvitterade krockar'); sh.appendRow(['Nyckel', 'Person', 'Kommentar', 'Kvitterad']); }
    const v = sh.getDataRange().getDisplayValues();
    const i = v.findIndex((r, k) => k > 0 && r[0] === p.key);
    if (p.on === false) { if (i > 0) sh.deleteRow(i + 1); }
    else if (i < 0) sh.appendRow([p.key, String(p.key).split('|')[0].replace(/^[pn]:/, ''), '', fmtDate_(new Date())]);
  } finally { lock.releaseLock(); }
  return { ok: true };
};

/** planCreate {name, tabs:{Faser:[[…]], …}, reg:{values}} – nytt planark i Drive + rad i registret. Nytt ark: hela flikar skrivs (det finns inget att skriva över). */
EXTRA.planCreate = p => {
  const ss = SpreadsheetApp.create(String(p.name || 'Ny produktion') + ' – Produktionsplan');
  const tabs = p.tabs || {};
  Object.keys(tabs).forEach((n, k) => {
    const v = tabs[n] || []; if (!v.length) return;
    const sh = k === 0 ? ss.getSheets()[0].setName(n) : ss.insertSheet(n);
    const w = v.reduce((m, r) => Math.max(m, r.length), 1);
    sh.getRange(1, 1, v.length, w).setValues(v.map(r => { const x = r.map(planCell_); while (x.length < w) x.push(''); return x; }));
    sh.setFrozenRows(1);
  });
  let registered = false;
  const reg = planRegistry_();
  if (reg && p.reg) {
    const sh = reg.getSheetByName('Projekt');
    const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0];
    const v = Object.assign({}, p.reg, { 'Sheet-ID': ss.getId() });
    sh.appendRow(head.map(h => planCell_(v[h] != null ? v[h] : ''))); registered = true;
  }
  return { ok: true, id: ss.getId(), url: ss.getUrl(), registered: registered };
};


// ===== prod2.gs =====

// =====================================================================
// prod2 (261115): callsheet ur KC, inspelningsrapporter (DPR) ur Gmail,
// godkännande till scenarket, rek-flödets bilder och fält.
// Nya behörigheter: Gmail (läsa), Google Dokument (skapa callsheet-dokument).
// =====================================================================

/** Ser till att en samling finns och har alla fält. Returnerar true om något skapades. */
function prod2Ensure_(name, fields) {
  const ss = db_();
  const sh = ss.getSheetByName(name);
  if (!sh) { createCollectionIn_(ss, name, fields); return true; }
  const head = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
  let changed = false;
  fields.forEach(f => { if (head.indexOf(f.name) < 0) { addField_({ collection: name, field: f }); head.push(f.name); changed = true; } });
  return changed;
}
const PROD2_FIELDS = {
  'Callsheets': [
    { name: 'Projekt', type: 'projekt' }, { name: 'Datum', type: 'datum' }, { name: 'Dag', type: 'text' },
    { name: 'Crew call', type: 'text' }, { name: 'Lunch', type: 'text' }, { name: 'Wrap', type: 'text' },
    { name: 'Bas', type: 'text' }, { name: 'Parkering', type: 'text' }, { name: 'Sjukhus', type: 'text' },
    { name: 'Noter', type: 'lång' }, { name: 'Status', type: 'val', options: 'Utkast,Klar' }, { name: 'Dokument', type: 'länk' },
  ],
  'Platser': [
    { name: 'Behov', type: 'text' }, { name: 'Bilder', type: 'länk' }, { name: 'För', type: 'lång' }, { name: 'Emot', type: 'lång' }, { name: 'Kostnad', type: 'text' },
  ],
  'Projekt': [{ name: 'DPR-sökning', type: 'text' }],
};
function prod2EnsureAll_() {
  let changed = false;
  Object.keys(PROD2_FIELDS).forEach(n => { try { if (prod2Ensure_(n, PROD2_FIELDS[n])) changed = true; } catch (e) { Logger.log('prod2Ensure ' + n + ': ' + e); } });
  return changed;
}
EXTRA.prodEnsure = p => ({ ok: true, changed: prod2EnsureAll_() });

// Första data-anropet efter uppdateringen skapar samlingen Callsheets och de nya fälten.
DATA_HOOKS.push((out) => {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('KC_PROD2_V') === '1') return;
  const changed = prod2EnsureAll_();
  props.setProperty('KC_PROD2_V', '1');
  if (changed) { COLL_ = null; out.collections = collections_().map(c => ({ name: c.name, fields: c.fields, rows: c.rows })); }
});

// ---------- callsheet som Google-dokument ----------
/** p = { tag, date, data: { title, day, dateLabel, status, crewCall, lunch, wrap, base, parking, hospital, weather, sun, notes,
 *        scenes:[{scene,film,ie,place,tod,pages,cast,desc,est}], cast:[{code,role,actor,phone}], crew:[{dept,name,role,phone}], locations:[{place,address}] } } */
EXTRA.callsheetDoc = p => {
  const d = p.data || {};
  const pr = projectByTag_(p.tag);
  const name = `${String(p.tag || '').replace('#', '')}_Callsheet_${String(p.date || '').replace(/-/g, '').slice(2)}_Dag${d.day || ''}${d.status === 'Klar' ? '' : '_UTKAST'}`;
  const doc = DocumentApp.create(name);
  const body = doc.getBody();
  body.setMarginTop(36).setMarginBottom(36).setMarginLeft(40).setMarginRight(40);
  const H = (t, lvl) => body.appendParagraph(String(t)).setHeading(lvl || DocumentApp.ParagraphHeading.HEADING2);
  if (d.status !== 'Klar') body.appendParagraph('UTKAST – inte slutgiltigt').setBold(true).setForegroundColor('#C8102E');
  H(d.title || 'Callsheet', DocumentApp.ParagraphHeading.TITLE);
  body.appendParagraph([d.dateLabel, d.day ? 'Dag ' + d.day : ''].filter(Boolean).join(' · ')).setBold(true);
  const kv = [['Crew call', d.crewCall], ['Lunch', d.lunch], ['Wrap', d.wrap], ['Bas', d.base], ['Parkering', d.parking], ['Närmaste sjukhus', d.hospital], ['Väder', d.weather], ['Sol', d.sun]].filter(r => r[1]);
  if (kv.length) body.appendTable(kv.map(r => [String(r[0]), String(r[1])]));
  if ((d.locations || []).length) { H('Platser'); body.appendTable([['Plats', 'Adress']].concat(d.locations.map(l => [String(l.place || ''), String(l.address || '')]))); }
  if ((d.scenes || []).length) {
    H('Scener');
    body.appendTable([['Scen', 'I/E', 'Plats', 'Tid', 'Sidor', 'Roller', 'Beskrivning']].concat(d.scenes.map(s => [
      String((s.film ? s.film + ' ' : '') + (s.scene || '')), String(s.ie || ''), String(s.place || ''), String(s.tod || ''), String(s.pages || ''), String(s.cast || ''), String(s.desc || '')])));
  }
  if ((d.cast || []).length) { H('Skådespelare'); body.appendTable([['Kod', 'Roll', 'Skådespelare', 'Telefon']].concat(d.cast.map(c => [String(c.code || ''), String(c.role || ''), String(c.actor || ''), String(c.phone || '')]))); }
  if ((d.crew || []).length) { H('Team'); body.appendTable([['Avdelning', 'Namn', 'Roll', 'Telefon']].concat(d.crew.map(c => [String(c.dept || ''), String(c.name || ''), String(c.role || ''), String(c.phone || '')]))); }
  if (d.notes) { H('Noter'); body.appendParagraph(String(d.notes)); }
  // Fetstil: rubrikraden i tabeller med rubrik, första kolumnen i nyckel/värde-tabellen (den första tabellen om kv finns)
  body.getTables().forEach((t, ti) => { t.setBorderColor('#D9D5CC'); if (!t.getNumRows()) return;
    if (kv.length && ti === 0) { for (let r = 0; r < t.getNumRows(); r++) t.getRow(r).getCell(0).editAsText().setBold(true); return; }
    const r = t.getRow(0); for (let i = 0; i < r.getNumCells(); i++) r.getCell(i).editAsText().setBold(true); });
  doc.saveAndClose();
  const file = DriveApp.getFileById(doc.getId());
  if (pr && pr.callsheetFolder) { try { file.moveTo(DriveApp.getFolderById(pr.callsheetFolder)); } catch (e) {} }
  return { ok: true, url: doc.getUrl(), id: doc.getId(), name: name };
};

// ---------- inspelningsrapporter ur Gmail ----------
const DPR_DEFAULT_QUERY = 'subject:(DPR OR dagrapport OR dagsrapport OR "daily report" OR "daily production report" OR scriptrapport OR skriptrapport OR "continuity report") -subject:(Sv OR Re OR Fwd OR VB)';
function dprQueryFor_(tag) {
  try {
    const c = collections_().filter(x => x.name === 'Projekt')[0];
    const r = c && c.rows.filter(x => String(x['Tagg'] || '').trim().toUpperCase().replace(/^([^#])/, '#$1') === String(tag).toUpperCase())[0];
    if (r && String(r['DPR-sökning'] || '').trim()) return String(r['DPR-sökning']).trim();
  } catch (e) {}
  return DPR_DEFAULT_QUERY;
}
EXTRA.dprMails = p => {
  const days = Math.max(1, Math.min(60, Number(p.days || 3)));
  const q = dprQueryFor_(p.tag) + ' newer_than:' + days + 'd';
  const since = Date.now() - days * 864e5;
  const threads = GmailApp.search(q, 0, 40);
  const reports = [];
  threads.forEach(th => th.getMessages().forEach(m => {
    if (m.getDate().getTime() < since) return;
    let text = '';
    try { text = m.getPlainBody() || ''; } catch (e) {}
    text = text.substring(0, 30000);
    const parsed = parseDpr_(text, m.getSubject());
    reports.push(Object.assign({
      id: m.getId(), threadId: th.getId(), subject: m.getSubject(), from: m.getFrom(), date: m.getDate().toISOString(),
      url: 'https://mail.google.com/mail/#all/' + th.getId(),
      attachments: m.getAttachments({ includeInlineImages: false }).slice(0, 10).map((a, i) => ({ name: a.getName(), mime: a.getContentType(), size: a.getSize(), index: i })),
      excerpt: text.replace(/\n{3,}/g, '\n\n').substring(0, 2500),
    }, parsed));
  }));
  reports.sort((a, b) => a.date < b.date ? 1 : -1);
  return { ok: true, query: q, reports: reports };
};

/** Bilagan som base64 (för PDF-rapporter som läses i webbläsaren). p = { id: meddelandets id, index } */
EXTRA.dprAttachment = p => {
  const m = GmailApp.getMessageById(String(p.id));
  if (!m) throw new Error('hittar inte mejlet');
  const a = m.getAttachments({ includeInlineImages: false })[Number(p.index || 0)];
  if (!a) throw new Error('hittar inte bilagan');
  if (a.getSize() > 8e6) throw new Error('bilagan är för stor');
  return { ok: true, name: a.getName(), mime: a.getContentType(), data: Utilities.base64Encode(a.getBytes()) };
};

/** Tolkar en dagsrapport i fritext. Ungefärligt – Mathias godkänner allt innan något skrivs. */
function parseDpr_(text, subject) {
  const all = String(subject || '') + '\n' + String(text || '');
  const out = { day: null, reportDate: null, filmed: [], notFilmed: [], start: '', wrap: '', notes: '' };
  let m = /\b(?:dag|day|insp\.?\s*dag)\s*(?:nr\.?\s*)?(\d{1,3})\b/i.exec(all);
  if (m) out.day = Number(m[1]);
  m = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(all) || null;
  if (m) out.reportDate = `${m[1]}-${m[2]}-${m[3]}`;
  else {
    m = /\b(\d{1,2})\/(\d{1,2})(?:[\/-](\d{2,4}))?\b/.exec(all);
    if (m) { const y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : String(new Date().getFullYear()); out.reportDate = `${y}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`; }
    else { m = /\b(2\d)(\d{2})(\d{2})\b/.exec(all); if (m && Number(m[2]) <= 12 && Number(m[3]) <= 31) out.reportDate = `20${m[1]}-${m[2]}-${m[3]}`; }
  }
  m = /(?:första bild|first shot|start|call|samling)[^\d\n]{0,20}(\d{1,2})[:.](\d{2})/i.exec(all); if (m) out.start = m[1].padStart(2, '0') + ':' + m[2];
  m = /(?:wrap|sista bild|last shot|slut|avslut)[^\d\n]{0,20}(\d{1,2})[:.](\d{2})/i.exec(all); if (m) out.wrap = m[1].padStart(2, '0') + ':' + m[2];

  const NOT = /(ej\s+(?:filmad|filmat|klar|inspelad)|inte\s+(?:filmad|filmat|klar)|restad|restat|rest\b|flyttad|flyttat|ströks|struken|utgår|not\s+shot|not\s+completed|incomplete|ofullständig)/i;
  const DONE = /(filmad|filmat|klar|klart|inspelad|inspelat|complete|completed|shot|done|\bok\b|✓|✔)/i;
  const HEAD_NOT = /^\s*(ej filmat|ej filmade|inte filmat|restat|restade|restar|flyttat|flyttade|ej klart|not shot|incomplete)\b/i;
  const HEAD_DONE = /^\s*(filmat|filmade|inspelat|inspelade|klart|klara|scener klara|completed|shot today|dagens scener)\b/i;
  const HEAD_NOTE = /^\s*(anmärkning|anmärkningar|noter|notering|noteringar|kommentar|kommentarer|övrigt|notes)\b/i;
  const SC = /(?:\b(F\d{1,2})\s*[-:]?\s*)?(?:\b(?:sc\.?|scen|scene)\s*)?\b(\d{3,4}[A-Z]?)\b(?:\s*(?:pt\.?|part|del)\s*(\d))?/gi;
  let section = '', notes = [];
  const seen = { f: {}, n: {} };
  String(text || '').split(/\r?\n/).forEach(raw => {
    const line = raw.trim(); if (!line) return;
    if (HEAD_NOTE.test(line)) { section = 'note'; const rest = line.replace(HEAD_NOTE, '').replace(/^[:\s-]+/, ''); if (rest) notes.push(rest); return; }
    if (HEAD_NOT.test(line)) section = 'not'; else if (HEAD_DONE.test(line)) section = 'done';
    if (section === 'note' && !/\d{3,4}/.test(line)) { notes.push(line); return; }
    const scenes = []; let x; SC.lastIndex = 0;
    while ((x = SC.exec(line))) {
      const n = x[2];
      if (/^(19|20)\d{2}$/.test(n) && /20\d{2}-/.test(line)) continue;      // årtal i datum
      if (/^\d{3,4}$/.test(n) && /\d[:.]\d{2}/.test(line.slice(Math.max(0, x.index - 1), x.index + n.length + 3)) && !x[1]) continue; // klockslag
      scenes.push({ film: x[1] ? x[1].toUpperCase() : '', scene: n.toUpperCase(), part: x[3] || '' });
    }
    if (!scenes.length) return;
    const isNot = NOT.test(line) || (section === 'not' && !DONE.test(line.replace(NOT, '')));
    const isDone = !isNot && (DONE.test(line) || section === 'done');
    if (!isNot && !isDone) return;
    const reason = isNot ? line.replace(SC, '').replace(NOT, '').replace(/^[\s:,.–-]+|[\s:,.–-]+$/g, '').replace(/\s{2,}/g, ' ').substring(0, 160) : '';
    scenes.forEach(s => {
      const k = s.film + '|' + s.scene + '|' + s.part;
      if (isNot) { if (!seen.n[k]) { seen.n[k] = 1; out.notFilmed.push(Object.assign(s, { reason: reason })); } }
      else if (!seen.f[k]) { seen.f[k] = 1; out.filmed.push(s); }
    });
  });
  // En scen som både nämns som filmad och ej filmad räknas som ej filmad (t.ex. "1033 pt1 klar, pt2 restad" hålls isär av del-numret).
  out.filmed = out.filmed.filter(s => !out.notFilmed.some(n => n.scene === s.scene && n.film === s.film && n.part === s.part));
  out.notes = notes.join('\n').substring(0, 1500);
  return out;
}

// ---------- godkänn status i scenarket ----------
/** p = { tag, scenes: [{ film, scene, status: 'FILMAD'|'RESTAD', reason, newDate }] }. Skriver bara Status bekräftad (DPR), Restorsak och Nytt datum. */
EXTRA.setSceneStatus = p => {
  const pr = projectByTag_(p.tag);
  if (!pr || !pr.sceneSheet) throw new Error('projektet har inget scenark');
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    const sh = SpreadsheetApp.openById(pr.sceneSheet).getSheetByName('Scener');
    if (!sh) throw new Error('fliken Scener saknas');
    const vals = sh.getDataRange().getDisplayValues();
    const head = vals[0];
    const c = n => head.indexOf(n);
    const iF = c('Film'), iS = c('Scen'), iD = c('Status bekräftad (DPR)'), iR = c('Restorsak'), iN = c('Nytt datum');
    if (iF < 0 || iS < 0 || iD < 0) throw new Error('scenarket saknar kolumnerna Film, Scen eller Status bekräftad (DPR)');
    const updated = [], missing = [];
    (p.scenes || []).forEach(s => {
      const film = String(s.film || '').toUpperCase(), scene = String(s.scene || '').toUpperCase();
      const rows = [];
      for (let i = 1; i < vals.length; i++) {
        if (String(vals[i][iS]).toUpperCase() !== scene) continue;
        if (film && String(vals[i][iF]).toUpperCase() !== film) continue;
        rows.push(i);
      }
      if (rows.length !== 1) { missing.push((film ? film + ' ' : '') + scene + (rows.length > 1 ? ' (flera filmer – ange film)' : '')); return; }
      const r = rows[0] + 1;
      const st = String(s.status || '').toUpperCase() === 'RESTAD' ? 'RESTAD' : 'FILMAD';
      sh.getRange(r, iD + 1).setValue(st);
      if (st === 'RESTAD') {
        if (iR >= 0 && s.reason != null && s.reason !== '') sh.getRange(r, iR + 1).setValue(String(s.reason));
        if (iN >= 0 && s.newDate) sh.getRange(r, iN + 1).setValue(String(s.newDate));
      }
      updated.push((film || vals[rows[0]][iF]) + ' ' + scene);
    });
    const cache = CacheService.getScriptCache();
    cache.remove('prod_' + pr.tag); cache.remove('proj_' + pr.tag);
    return { ok: true, updated: updated, missing: missing };
  } finally { lock.releaseLock(); }
};

// ---------- rek: bilder i platsens Drive-mapp ----------
EXTRA.placeImages = p => {
  const id = idFromUrl_(p.folder);
  if (!id) return { ok: true, images: [] };
  const out = [], it = DriveApp.getFolderById(id).getFiles();
  while (it.hasNext() && out.length < 40) {
    const f = it.next();
    if (!/^image\//.test(f.getMimeType())) continue;
    out.push({ id: f.getId(), name: f.getName(), url: f.getUrl(), thumb: 'https://drive.google.com/thumbnail?id=' + f.getId() + '&sz=w400' });
  }
  return { ok: true, images: out };
};


// ===== projfiler.gs =====
// =====================================================================
// Projektfiler (261205): crewlistan och callsheets läses i webbläsaren (Excel/PDF).
// Bara filer som hör till projektet lämnas ut: crewlistan eller filer i projektets callsheetmapp/Drive-mapp.
// Planark kopplas automatiskt från portföljregistret när projektet saknar eget (samma namn).
// =====================================================================
EXTRA.projectFile = p => {
  const pr = projectByTag_(p.tag);
  if (!pr) throw new Error('okänt projekt');
  const id = idFromUrl_(p.id) || String(p.id || '');
  const f = DriveApp.getFileById(id);
  let ok = id === pr.crewList;
  if (!ok) {
    const want = [pr.callsheetFolder, pr.driveFolder].filter(Boolean);
    const ps = f.getParents();
    while (ps.hasNext() && !ok) { const par = ps.next(); ok = want.indexOf(par.getId()) >= 0;
      if (!ok && pr.driveFolder) { let up = par.getParents(), depth = 0; while (up.hasNext() && depth < 4 && !ok) { const u = up.next(); ok = u.getId() === pr.driveFolder; up = u.getParents(); depth++; } } }
  }
  if (!ok) throw new Error('filen hör inte till projektet');
  if (f.getSize() > 8e6) throw new Error('filen är för stor');
  return { ok: true, name: f.getName(), mime: f.getMimeType(), data: Utilities.base64Encode(f.getBlob().getBytes()) };
};

/** Planark ur portföljregistret för projekt utan eget (matchar på namn eller kortnamn). */
function linkPlansFromRegistry_(list) {
  const need = list.filter(p => !p.planSheet);
  if (!need.length || typeof planRegistry_ !== 'function') return;
  const cache = CacheService.getScriptCache();
  let rows = safe_(() => JSON.parse(cache.get('reg_rows') || 'null'), null);
  if (!rows) {
    const reg = safe_(planRegistry_, null); if (!reg) return;
    rows = safe_(() => reg.getSheetByName('Projekt').getDataRange().getDisplayValues(), []);
    safe_(() => cache.put('reg_rows', JSON.stringify(rows), 600), null);
  }
  if (!rows || rows.length < 2) return;
  const h = rows[0], iN = h.indexOf('Projekt'), iK = h.indexOf('Kortnamn'), iS = h.indexOf('Sheet-ID');
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9åäö]/g, '');
  need.forEach(p => {
    const r = rows.slice(1).filter(r => r[iS] && (norm(r[iN]) === norm(p.name) || norm(r[iK]) === norm(p.name) || norm(r[iK]) === norm(p.tag)))[0];
    if (r) p.planSheet = idFromUrl_(r[iS]) || r[iS];
  });
}


// ===== sok.gs =====
/* ===== Sök i Drive och Gmail (261206) =====
   Används av ⌘K i KC. Körs på båda kontona: jobb söker i Bigsters Drive och mejl, privat i de privata.
   Bara titlar, avsändare och korta utdrag lämnar kontot – inget sparas. */
EXTRA.driveSearch = p => {
  const q = String(p.q || '').trim().replace(/['\\]/g, ' ');
  if (q.length < 2) return { ok: true, files: [] };
  const it = DriveApp.searchFiles(`trashed = false and (title contains '${q}' or fullText contains '${q}')`);
  const out = [];
  while (it.hasNext() && out.length < Math.min(Number(p.max || 10), 25)) {
    const f = it.next();
    out.push({ id: f.getId(), name: f.getName(), url: f.getUrl(), mime: f.getMimeType(), modified: f.getLastUpdated().toISOString() });
  }
  out.sort((a, b) => b.modified.localeCompare(a.modified));
  return { ok: true, files: out };
};

EXTRA.mailSearch = p => {
  const q = String(p.q || '').trim();
  if (q.length < 2) return { ok: true, threads: [] };
  return { ok: true, threads: GmailApp.search(q + ' -in:chats', 0, Math.min(Number(p.max || 8), 20)).map(thread_) };
};

DATA_HOOKS.push(out => { out.mail = true; out.search = true; });

/* ===== Läslista (261206) – "Läs senare" från iPhone sparas som uppgift i listan "Läsa". ===== */
EXTRA.readLater = p => {
  const url = String(p.url || '').trim();
  if (!/^https?:\/\//i.test(url)) return { ok: false, error: 'Ingen giltig adress.' };
  let title = String(p.title || '').trim();
  if (!title) {
    try {
      const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0' } });
      const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(r.getContentText().slice(0, 200000));
      if (m) title = m[1].replace(/\s+/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').trim().slice(0, 140);
    } catch (e) {}
  }
  if (!title) title = url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 80);
  const lists = Tasks.Tasklists.list({ maxResults: 100 }).items || [];
  let l = lists.filter(x => /^\W*läsa\b/i.test(x.title))[0];
  if (!l) l = Tasks.Tasklists.insert({ title: 'Läsa' });
  Tasks.Tasks.insert({ title: title, notes: url }, l.id);
  return { ok: true, title: title, list: l.title };
};


// ===== vecka.gs =====

// =====================================================================
// Del: vecka (261115) – veckostart/veckoavslut, och privat källa.
// =====================================================================

const VECKOLOGG_FIELDS = [
  { name: 'Vecka', type: 'text' }, { name: 'Datum', type: 'datum' }, { name: 'Typ', type: 'val', options: 'Veckostart,Veckoavslut' },
  { name: 'Fokus', type: 'lång' }, { name: 'Reflektion', type: 'lång' }, { name: 'Lärdom', type: 'lång' },
];
function ensureVeckologg_() {
  const ss = db_();
  if (!ss.getSheetByName('Veckologg')) createCollectionIn_(ss, 'Veckologg', VECKOLOGG_FIELDS);
  COLL_ = null;   // läs om samlingarna nästa gång
}

/** p = { values: { Vecka, Datum, Typ, Fokus, Reflektion, Lärdom }, id? } – samma vecka och typ skrivs över. */
EXTRA.saveVeckologg = p => {
  ensureVeckologg_();
  const v = p.values || {};
  let id = p.id;
  if (!id) {
    const c = collections_().filter(x => x.name === 'Veckologg')[0];
    const hit = c && c.rows.filter(r => String(r['Vecka']) === String(v['Vecka']) && r['Typ'] === v['Typ'])[0];
    if (hit) id = hit._id;
  }
  return saveRow_({ collection: 'Veckologg', id: id, values: v });
};

// Privat källa: CONFIG.allPrivate = true i det privata kontots Code.gs gör allt till privatläge.
DATA_HOOKS.push(out => {
  if (!CONFIG.allPrivate) return;
  ['tasks', 'doneTasks', 'events', 'notes', 'projects', 'birthdays'].forEach(k => (out[k] || []).forEach(x => { x.mode = 'privat'; }));
  (out.taskLists || []).forEach(l => { l.mode = 'privat'; });
  (out.calendars || []).forEach(c => { c.mode = 'privat'; });
  (out.writableCalendars || []).forEach(c => { c.mode = 'privat'; });
});


// ===== zfast.gs =====
// =====================================================================
// Snabbare datahämtning (261115): uppgifter och kalendrar hämtas parallellt via REST (UrlFetchApp.fetchAll),
// samlingarna cachas tills något skrivs. Faller tillbaka på de gamla vägarna vid fel.
// action=speedcheck jämför de nya vägarna med de gamla (antal och id) utan att ändra något.
// =====================================================================

function fetchAllJson_(urls) {
  const tok = ScriptApp.getOAuthToken();
  const res = UrlFetchApp.fetchAll(urls.map(u => ({ url: u, headers: { Authorization: 'Bearer ' + tok }, muteHttpExceptions: true })));
  return res.map(r => { if (r.getResponseCode() !== 200) throw new Error('HTTP ' + r.getResponseCode() + ' ' + r.getContentText().substring(0, 120)); return JSON.parse(r.getContentText()); });
}

/** Samma utdata som getTasks_() (och fyller TASKLISTS_ och DONE_), men parallellt. */
function getTasksFast_() {
  const lists = Tasks.Tasklists.list({ maxResults: 100 }).items || [];
  const minDone = new Date(Date.now() - 14 * 864e5).toISOString();
  const base = id => 'https://tasks.googleapis.com/tasks/v1/lists/' + encodeURIComponent(id) + '/tasks?maxResults=100';
  let jobs = [];
  lists.forEach(l => {
    jobs.push({ l, url: base(l.id) + '&showCompleted=false' });
    jobs.push({ l, url: base(l.id) + '&showCompleted=true&showHidden=true&completedMin=' + encodeURIComponent(minDone) });
  });
  const items = [];
  while (jobs.length) {
    const out = fetchAllJson_(jobs.map(j => j.url));
    const next = [];
    out.forEach((r, i) => { (r.items || []).forEach(t => items.push({ l: jobs[i].l, t })); if (r.nextPageToken) next.push({ l: jobs[i].l, url: jobs[i].url.replace(/&pageToken=[^&]*/, '') + '&pageToken=' + encodeURIComponent(r.nextPageToken) }); });
    jobs = next;
  }
  TASKLISTS_ = lists; DONE_ = [];
  const out = [];
  items.forEach(({ l, t }) => {
    if (!t.title) return;
    const priv = CONFIG.privateTaskLists.indexOf(l.title) >= 0 || /#privat\b/i.test(t.title);
    if (t.status === 'completed') {
      DONE_.push({ id: t.id, listId: l.id, list: l.title, title: t.title, completed: t.completed, due: t.due ? t.due.substring(0, 10) : null, mode: priv ? 'privat' : 'jobb', tags: tags_(t.title) });
      return;
    }
    out.push({
      id: t.id, listId: l.id, list: l.title, title: t.title, notes: t.notes || '',
      due: t.due ? t.due.substring(0, 10) : null, updated: t.updated, link: t.webViewLink || null,
      mail: ((t.links || []).filter(x => x.type === 'email')[0] || {}).link || null,
      links: (t.links || []).map(x => ({ type: x.type, link: x.link, description: x.description || '' })),
      parent: t.parent || null, position: t.position || '', mode: priv ? 'privat' : 'jobb',
      tags: tags_(t.title + ' ' + (t.notes || '')), waiting: CONFIG.waitingLists.test(l.title),
    });
  });
  return out;
}

/** Samma utdata som getEvents_(), men alla kalendrar parallellt via Calendar API. id = iCalUID (som CalendarApp). */
function getEventsFast_(from, to) {
  const w = writableIds_();
  const cals = CONFIG.calendars;
  const url = c => 'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(c.id) + '/events?singleEvents=true&maxResults=2500&timeMin=' + encodeURIComponent(from.toISOString()) + '&timeMax=' + encodeURIComponent(to.toISOString());
  const tok = ScriptApp.getOAuthToken();
  const res = UrlFetchApp.fetchAll(cals.map(c => ({ url: url(c), headers: { Authorization: 'Bearer ' + tok }, muteHttpExceptions: true })));
  const out = [];
  res.forEach((r, i) => {
    const c = cals[i];
    if (r.getResponseCode() !== 200) { safe_(() => getEventsOne_(c, from, to, w).forEach(x => out.push(x)), null); return; }   // reserv: CalendarApp
    (JSON.parse(r.getContentText()).items || []).forEach(ev => {
      if (ev.status === 'cancelled') return;
      const allDay = !!(ev.start && ev.start.date);
      const desc = String(ev.description || '');
      out.push({
        id: ev.iCalUID || ev.id, calId: c.id, cal: c.name, writable: !!w[c.id], recurring: !!ev.recurringEventId,
        description: c.mode === 'privat' ? '' : desc.substring(0, 2000), mode: c.mode,
        title: ev.summary || '(utan titel)', location: ev.location || '', allDay: allDay,
        start: allDay ? ev.start.date : new Date(ev.start.dateTime).toISOString(),
        end: allDay ? ev.end.date : new Date(ev.end.dateTime).toISOString(),
        tags: c.tag ? [c.tag] : tags_((ev.summary || '') + ' ' + desc),
      });
    });
  });
  out.sort((a, b) => String(a.start).localeCompare(String(b.start)));
  return out;
}
function getEventsOne_(c, from, to, w) {
  const cal = CalendarApp.getCalendarById(c.id); if (!cal) return [];
  return cal.getEvents(from, to).map(ev => {
    const allDay = ev.isAllDayEvent(), start = allDay ? ev.getAllDayStartDate() : ev.getStartTime(), end = allDay ? ev.getAllDayEndDate() : ev.getEndTime();
    return { id: ev.getId(), calId: c.id, cal: c.name, writable: !!w[c.id], recurring: ev.isRecurringEvent(), description: c.mode === 'privat' ? '' : String(ev.getDescription() || '').substring(0, 2000), mode: c.mode, title: ev.getTitle(), location: ev.getLocation() || '', allDay, start: allDay ? fmtDate_(start) : start.toISOString(), end: allDay ? fmtDate_(end) : end.toISOString(), tags: c.tag ? [c.tag] : tags_(ev.getTitle() + ' ' + (ev.getDescription() || '')) };
  });
}

// Samlingarna: cache i 10 min, töms vid varje skrivning (alla actions som inte är läsningar).
const COLL_CACHE_KEY_ = 'coll_cache_v1';
function collectionsCached_() {
  if (COLL_) return COLL_;
  const cache = CacheService.getScriptCache();
  const c = safe_(() => cache.get(COLL_CACHE_KEY_), null);
  if (c) { COLL_ = JSON.parse(c); return COLL_; }
  const v = collections_();
  safe_(() => { const s = JSON.stringify(v); if (s.length < 95000) cache.put(COLL_CACHE_KEY_, s, 600); }, null);
  return v;
}
function dropCollCache_() { safe_(() => CacheService.getScriptCache().remove(COLL_CACHE_KEY_), null); }

EXTRA.speedcheck = p => {
  const T = {}, tm = (k, f) => { const s = Date.now(); const r = f(); T[k] = Date.now() - s; return r; };
  const today = startOfDay_(new Date()), from = addDays_(today, -1), to = addDays_(today, 15);
  const a = tm('tasksOld', getTasks_), aDone = DONE_.length;
  const b = tm('tasksFast', getTasksFast_), bDone = DONE_.length;
  const e1 = tm('eventsOld', () => getEvents_(from, to)), e2 = tm('eventsFast', () => getEventsFast_(from, to));
  const ids = l => l.map(x => x.id).sort().join(',');
  const evk = l => l.map(x => x.id + '|' + x.start).sort();
  const k1 = evk(e1), k2 = evk(e2);
  return { ok: true, timing: T,
    tasks: { old: a.length, fast: b.length, same: ids(a) === ids(b), doneOld: aDone, doneFast: bDone },
    events: { old: e1.length, fast: e2.length, onlyOld: k1.filter(x => k2.indexOf(x) < 0).slice(0, 10), onlyFast: k2.filter(x => k1.indexOf(x) < 0).slice(0, 10) } };
};

/* =====================================================================
   RSS och Feedly (261211). Flödeslistan sparas i layouten _RSS. Feedly kopplas med en egen
   åtkomstnyckel i Skriptegenskaper: FEEDLY_TOKEN (Feedly → Settings → Developer → Access token).
   ===================================================================== */
/** Hämtar och tolkar flöden. p = { urls: 'url1\nurl2' } → { feeds: [{ url, title, site, items: [...] }] } */
EXTRA.feedsFetch = p => {
  const urls = String(p.urls || '').split(/\n|,(?=https?:)/).map(s => s.trim()).filter(u => /^https?:\/\//i.test(u)).slice(0, 60);
  const cache = CacheService.getScriptCache(), out = [], todo = [];
  urls.forEach(u => { const c = cache.get('rss_' + Utilities.base64EncodeWebSafe(u).slice(0, 200)); if (c) out.push(JSON.parse(c)); else todo.push(u); });
  if (todo.length) {
    const rs = UrlFetchApp.fetchAll(todo.map(u => ({ url: u, muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (KC-läsaren)', 'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5' } })));
    rs.forEach((r, i) => {
      const u = todo[i];
      let f;
      try { f = r.getResponseCode() < 400 ? parseFeed_(r.getContentText(), u) : { url: u, error: 'Svarade ' + r.getResponseCode() }; }
      catch (e) { f = { url: u, error: 'Kunde inte tolka flödet.' }; }
      out.push(f);
      if (!f.error) { const s = JSON.stringify(f); if (s.length < 95000) cache.put('rss_' + Utilities.base64EncodeWebSafe(u).slice(0, 200), s, 900); }
    });
  }
  return { ok: true, feeds: out };
};

/** Hittar flödet för en webbplats (eller kontrollerar att adressen redan är ett flöde). p = { url } */
EXTRA.feedFind = p => {
  const url = String(p.url || '').trim();
  if (!/^https?:\/\//i.test(url)) return { ok: false, error: 'Ingen giltig adress.' };
  const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (KC-läsaren)' } });
  const t = r.getContentText().slice(0, 400000);
  if (/<(rss|feed|rdf:RDF)\b/i.test(t.slice(0, 2000))) { const f = parseFeed_(t, url); return { ok: true, url: url, title: f.title }; }
  const links = [], rx = /<link\b[^>]*>/gi; let m;
  while ((m = rx.exec(t))) {
    const tag = m[0];
    if (/rel=["']?alternate/i.test(tag) && /type=["']?application\/(rss|atom)\+xml/i.test(tag)) {
      const h = /href=["']([^"']+)["']/i.exec(tag), ti = /title=["']([^"']*)["']/i.exec(tag);
      if (h) links.push({ url: abs_(h[1], url), title: ti ? ent_(ti[1]) : '' });
    }
  }
  if (!links.length) {
    // Vanliga platser för flöden.
    const base = url.replace(/^(https?:\/\/[^\/]+).*$/, '$1');
    const guesses = ['/feed', '/rss', '/feed.xml', '/rss.xml', '/atom.xml', '/index.xml'].map(x => base + x);
    const rs = UrlFetchApp.fetchAll(guesses.map(u => ({ url: u, muteHttpExceptions: true, followRedirects: true })));
    rs.forEach((x, i) => { if (x.getResponseCode() < 400 && /<(rss|feed|rdf:RDF)\b/i.test(x.getContentText().slice(0, 2000))) links.push({ url: guesses[i], title: '' }); });
  }
  if (!links.length) return { ok: false, error: 'Hittade inget flöde på sidan.' };
  return { ok: true, url: links[0].url, title: links[0].title, all: links.slice(0, 5) };
};

/** Feedly: olästa artiklar från alla flöden. p = { count, continuation } */
EXTRA.feedly = p => {
  const tok = PropertiesService.getScriptProperties().getProperty('FEEDLY_TOKEN');
  if (!tok) return { ok: true, connected: false, items: [] };
  const h = { Authorization: 'OAuth ' + tok };
  const prof = UrlFetchApp.fetch('https://cloud.feedly.com/v3/profile', { headers: h, muteHttpExceptions: true });
  if (prof.getResponseCode() === 401) return { ok: true, connected: false, expired: true, items: [] };
  const uid = JSON.parse(prof.getContentText()).id;
  const q = 'streamId=' + encodeURIComponent('user/' + uid + '/category/global.all') + '&count=' + Math.min(Number(p.count || 60), 100) + '&unreadOnly=true' + (p.continuation ? '&continuation=' + encodeURIComponent(p.continuation) : '');
  const r = JSON.parse(UrlFetchApp.fetch('https://cloud.feedly.com/v3/streams/contents?' + q, { headers: h, muteHttpExceptions: true }).getContentText());
  const items = (r.items || []).map(e => ({
    id: 'fl:' + e.id, feedly: e.id, title: ent_(String(e.title || '')).trim(), link: (e.canonicalUrl || (e.alternate && e.alternate[0] && e.alternate[0].href) || ''),
    date: new Date(e.published || e.crawled || Date.now()).toISOString(), feed: (e.origin && e.origin.title) || 'Feedly', site: (e.origin && e.origin.htmlUrl) || '',
    snippet: snippet_((e.summary && e.summary.content) || (e.content && e.content.content) || ''), image: (e.visual && /^https?:/.test(e.visual.url || '') && e.visual.url) || '',
  }));
  return { ok: true, connected: true, items: items, continuation: r.continuation || '' };
};
/** Markera Feedly-artiklar som lästa. p = { ids: 'id1\nid2' } */
EXTRA.feedlyRead = p => {
  const tok = PropertiesService.getScriptProperties().getProperty('FEEDLY_TOKEN');
  if (!tok) return { ok: false, error: 'Feedly är inte kopplat.' };
  const ids = String(p.ids || '').split('\n').filter(Boolean).slice(0, 200);
  UrlFetchApp.fetch('https://cloud.feedly.com/v3/markers', { method: 'post', contentType: 'application/json', headers: { Authorization: 'OAuth ' + tok }, payload: JSON.stringify({ action: 'markAsRead', type: 'entries', entryIds: ids }), muteHttpExceptions: true });
  return { ok: true };
};

function parseFeed_(xml, url) {
  const tag = (s, n) => { const m = new RegExp('<' + n + '\\b[^>]*>([\\s\\S]*?)</' + n + '>', 'i').exec(s); return m ? cdata_(m[1]) : ''; };
  const attr = (s, n, a) => { const m = new RegExp('<' + n + '\\b[^>]*\\b' + a + '=["\']([^"\']+)["\']', 'i').exec(s); return m ? m[1] : ''; };
  const head = xml.split(/<(item|entry)\b/i)[0];
  const title = ent_(tag(head, 'title')).replace(/\s+/g, ' ').trim() || url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
  let site = '';
  const hl = /<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)/i.exec(head) || /<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']alternate/i.exec(head);
  site = hl ? hl[1] : (/<link>([^<]+)<\/link>/i.exec(head) || [])[1] || '';
  const blocks = xml.match(/<(item|entry)\b[\s\S]*?<\/(item|entry)>/gi) || [];
  const items = blocks.slice(0, 40).map(b => {
    let link = tag(b, 'link').trim();
    if (!/^https?:/i.test(link)) link = attr(b.replace(/<link\b[^>]*rel=["'](?!alternate)[^"']*["'][^>]*>/gi, ''), 'link', 'href') || tag(b, 'guid').trim();
    const raw = tag(b, 'content:encoded') || tag(b, 'content') || tag(b, 'description') || tag(b, 'summary');
    const img = attr(b, 'media:content', 'url') || attr(b, 'media:thumbnail', 'url') || (/<enclosure\b[^>]*type=["']image/i.test(b) ? attr(b, 'enclosure', 'url') : '') || ((/<img[^>]+src=["']([^"']+)["']/i.exec(ent_(raw)) || [])[1] || '');
    const d = tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date');
    const dt = d ? new Date(d) : null;
    const t = ent_(tag(b, 'title')).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    return { id: 'rs:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, (link || t) + url)).slice(0, 16), title: t, link: abs_(link, url),
      date: dt && !isNaN(dt) ? dt.toISOString() : '', snippet: snippet_(raw), image: /^https?:/i.test(img) ? img : '' };
  }).filter(x => x.title || x.link);
  return { url: url, title: title, site: site, items: items };
}
function cdata_(s) { return String(s || '').replace(/^\s*<!\[CDATA\[/, '').replace(/\]\]>\s*$/, ''); }
function snippet_(h) { return ent_(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 280); }
function abs_(u, base) {
  u = String(u || '').trim(); if (!u || /^https?:\/\//i.test(u)) return u;
  const b = /^(https?:\/\/[^\/]+)(\/.*)?$/.exec(base) || [];
  if (u.indexOf('//') === 0) return 'https:' + u;
  if (u[0] === '/') return (b[1] || '') + u;
  return (base.replace(/[^\/]*$/, '')) + u;
}

/* =====================================================================
   KC:s egna anteckningar (261211). Varje anteckning är en Markdown-fil i mappen "KC Anteckningar" på
   det här kontots Drive; undermappar är mappar i KC, stjärnmärkt = fäst. Ritningar ligger i texten som
   ```ritning-block, bilder i undermappen _bilagor. Jobb och privat har var sin mapp på sitt eget konto.
   ===================================================================== */
const KCN_ROOT_NAME_ = 'KC Anteckningar';
function kcnRoot_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('KC_NOTES_FOLDER');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const it = DriveApp.getRootFolder().getFoldersByName(KCN_ROOT_NAME_);
  const f = it.hasNext() ? it.next() : DriveApp.getRootFolder().createFolder(KCN_ROOT_NAME_);
  props.setProperty('KC_NOTES_FOLDER', f.getId());
  return f;
}
function kcnFolder_(name, create) {
  const root = kcnRoot_(); if (!name) return root;
  const it = root.getFoldersByName(name);
  return it.hasNext() ? it.next() : (create ? root.createFolder(name) : root);
}
function kcnMeta_(f, folder) {
  return { id: f.getId(), title: f.getName().replace(/\.md$/i, ''), folder: folder || '', modified: f.getLastUpdated().toISOString(), created: f.getDateCreated().toISOString(),
    pinned: f.isStarred(), excerpt: String(f.getDescription() || '').slice(0, 300), size: f.getSize() };
}
/** Alla anteckningar (utan text) och mapparna. */
EXTRA.notesList = p => {
  const root = kcnRoot_(), out = [], folders = [];
  const take = (fo, name) => { const it = fo.getFiles(); while (it.hasNext()) { const f = it.next(); if (/\.md$/i.test(f.getName())) out.push(kcnMeta_(f, name)); } };
  take(root, '');
  const fi = root.getFolders();
  while (fi.hasNext()) { const fo = fi.next(); const n = fo.getName(); if (n === '_bilagor') continue; folders.push(n); take(fo, n); }
  return { ok: true, folders: folders.sort(), notes: out, url: root.getUrl() };
};
/** En anteckning med text. p = { id } */
EXTRA.noteGet = p => {
  const f = DriveApp.getFileById(String(p.id || ''));
  const parents = f.getParents(), par = parents.hasNext() ? parents.next() : null;
  const folder = par && par.getId() !== kcnRoot_().getId() ? par.getName() : '';
  return { ok: true, ...kcnMeta_(f, folder), content: f.getBlob().getDataAsString('UTF-8') };
};
/** Spara (skapa om id saknas). p = { id, title, content, folder, pinned, base } – base = senast kända ändringstid, för att inte skriva över en nyare version. */
EXTRA.noteSave = p => {
  const title = String(p.title || 'Ny anteckning').replace(/[\/\\:*?"<>|]/g, '–').trim().slice(0, 120) || 'Ny anteckning';
  const content = String(p.content || '');
  const excerpt = content.replace(/```ritning[\s\S]*?```/g, '[ritning]').replace(/!\[[^\]]*\]\([^)]*\)/g, '[bild]').replace(/[#>*_`~\[\]|-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
  let f;
  if (p.id) {
    f = DriveApp.getFileById(String(p.id));
    if (p.base && f.getLastUpdated().getTime() > new Date(String(p.base)).getTime() + 3000 && !p.force) {
      return { ok: false, conflict: true, error: 'Anteckningen har ändrats på en annan enhet.', content: f.getBlob().getDataAsString('UTF-8'), modified: f.getLastUpdated().toISOString() };
    }
    f.setContent(content);
    if (f.getName() !== title + '.md') f.setName(title + '.md');
  } else {
    f = kcnFolder_(String(p.folder || ''), true).createFile(title + '.md', content, 'text/markdown');
  }
  if (p.folder !== undefined) {
    const target = kcnFolder_(String(p.folder || ''), true), parents = f.getParents(), cur = parents.hasNext() ? parents.next() : null;
    if (!cur || cur.getId() !== target.getId()) f.moveTo(target);
  }
  if (p.pinned !== undefined) f.setStarred(p.pinned === true || p.pinned === 'true');
  f.setDescription(excerpt);
  return { ok: true, id: f.getId(), modified: f.getLastUpdated().toISOString() };
};
/** Till papperskorgen. p = { id } */
EXTRA.noteDelete = p => { DriveApp.getFileById(String(p.id || '')).setTrashed(true); return { ok: true }; };
/** Mappar. p = { name, action: 'create'|'rename'|'delete', to } */
EXTRA.noteFolder = p => {
  const name = String(p.name || '').trim(); if (!name || name === '_bilagor') return { ok: false, error: 'Ogiltigt mappnamn.' };
  if (p.op === 'create') { kcnFolder_(name, true); return { ok: true }; }
  const it = kcnRoot_().getFoldersByName(name); if (!it.hasNext()) return { ok: false, error: 'Mappen finns inte.' };
  const fo = it.next();
  if (p.op === 'rename') { fo.setName(String(p.to || name).trim()); return { ok: true }; }
  if (p.op === 'delete') { const root = kcnRoot_(), fs = fo.getFiles(); while (fs.hasNext()) fs.next().moveTo(root); fo.setTrashed(true); return { ok: true }; }
  return { ok: false, error: 'Okänd åtgärd.' };
};
/** Sök i texten. p = { q } */
EXTRA.notesSearch = p => {
  const q = String(p.q || '').replace(/['\\]/g, ' ').trim(); if (!q) return { ok: true, ids: [] };
  const root = kcnRoot_(), ids = [];
  const it = DriveApp.searchFiles("fullText contains '" + q + "' and trashed = false and title contains '.md'");
  while (it.hasNext() && ids.length < 100) { const f = it.next(); const ps = f.getParents(); if (ps.hasNext()) { const par = ps.next(); if (par.getId() === root.getId() || (par.getParents().hasNext() && par.getParents().next().getId() === root.getId())) ids.push(f.getId()); } }
  return { ok: true, ids: ids };
};
/** Bilder i anteckningar. noteImagePut p = { data (base64), mime, name } · noteImageGet p = { id } */
EXTRA.noteImagePut = p => {
  const blob = Utilities.newBlob(Utilities.base64Decode(String(p.data || '')), String(p.mime || 'image/jpeg'), String(p.name || 'bild.jpg'));
  const f = kcnFolder_('_bilagor', true).createFile(blob);
  return { ok: true, id: f.getId() };
};
EXTRA.noteImageGet = p => {
  const f = DriveApp.getFileById(String(p.id || ''));
  return { ok: true, mime: f.getMimeType(), data: Utilities.base64Encode(f.getBlob().getBytes()) };
};

/** Råa HTML:en för en sida, för läsläget (renodlas i KC med Readability). p = { url } */
EXTRA.fetchHtml = p => {
  const url = String(p.url || '').trim();
  if (!/^https?:\/\//i.test(url)) return { ok: false, error: 'Ingen giltig adress.' };
  const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15', 'Accept-Language': 'sv,en;q=0.8' } });
  if (r.getResponseCode() >= 400) return { ok: false, error: 'Sidan svarade ' + r.getResponseCode() + '.' };
  let h = r.getContentText();
  h = h.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '').replace(/<noscript\b[\s\S]*?<\/noscript>/gi, '').replace(/<svg\b[\s\S]*?<\/svg>/gi, '').replace(/<!--[\s\S]*?-->/g, '').replace(/\s{2,}/g, ' ');
  return { ok: true, url: url, html: h.slice(0, 2500000) };
};


// ===== inbox.gs =====
/** Markera en mejltråd som läst. p = { id } */
EXTRA.mailMarkRead = p => {
  const t = GmailApp.getThreadById(String(p.id || ''));
  if (!t) return { ok: false, error: 'Hittar inte mejlet.' };
  t.markRead();
  return { ok: true };
};
