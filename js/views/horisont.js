/* HORISONT – överblick först: projektens tidslinje och veckokort. Klick på en vecka visar dagarna. */
import {
  S, esc, ymd, parseYmd, addDays, week, monday, DAYS, MONTHS, eventsOnce as events, tasks, notes, tagDate, cfgProjects, visible, activeProjects, evOnDay, eventsByDay, ensureRange, tagHtml, tagColor, emit, cleanTitle, hhmm,
} from '../core.js';
import { taskRow, eventRow, noteRow, head, pref, setPref } from '../ui.js';

let weeks = 8, openWeek = null;
const SPAN = 13; // veckor i tidslinjen

function ctxData() {
  const f = pref('h_filter', '');
  const match = x => !f || (x.tags || []).includes(f);
  return {
    f, evs: events().filter(match), ts: tasks().filter(match), ns: notes().filter(match),
    get byDay() { return this._bd ||= eventsByDay(this.evs); },
    cps: cfgProjects().filter(visible).filter(p => !f || p.tag === f).filter(p => !activeProjects().every(a => a.tag !== p.tag)),
  };
}

function dayParts(c, s) {
  const de = (c.byDay.get(s) || []).filter(e => evOnDay(e, s)), dt = c.ts.filter(x => x.due === s), dn = c.ns.filter(n => (n.tags || []).some(g => tagDate(g) === s));
  const marks = c.cps.flatMap(p => [
    ...(p.shootDays || []).filter(x => x.date === s).map(x => ({ p, kind: 'shoot', name: `Inspelning dag ${x.day}`, x })),
    ...(p.deadlines || []).filter(x => x.date === s).map(x => ({ p, kind: 'deadline', name: x.name, x })),
    ...(p.phases || []).filter(x => x.milestone && x.start === s).map(x => ({ p, kind: 'milestone', name: (x.film ? 'F' + x.film + ' ' : '') + x.name, x })),
  ]);
  return { de, dt, dn, marks, n: de.length + dt.length + dn.length + marks.length };
}

function dayHtml(c, d) {
  const s = ymd(d), { de, dt, dn, marks, n } = dayParts(c, s);
  if (!n) return '';
  const mk = marks.map(m => m.kind === 'shoot'
    ? `<a class="item" href="#/projekt/${encodeURIComponent(m.p.tag)}/produktion/dagar/${s}"><div class="time">Dag ${m.x.day}</div><div class="main"><div class="title">${esc(m.x.note || 'Inspelning')}<span class="tags">${tagHtml([m.p.tag])}</span></div><div class="sub">${esc(m.x.hours || '')}${m.x.strips ? '<i class="sep">·</i>' + m.x.strips + ' scener' : ''}</div></div></a>`
    : `<div class="item"><div class="glyph" style="color:${tagColor(m.p.tag)}">◆</div><div class="main"><div class="title">${esc(m.name)}<span class="tags">${tagHtml([m.p.tag])}</span></div><div class="sub">${m.kind === 'deadline' ? esc(m.x.text || 'Deadline') : 'Milstolpe'}</div></div></div>`);
  return `<div class="hday"><a class="dayh" href="#/kalender/dag/${s}"><span class="d">${d.getDate()} ${MONTHS[d.getMonth()]}</span><span class="w2">${DAYS[d.getDay()]}</span></a>${mk.join('')}${de.map(e => eventRow(e)).join('')}${dt.map(x => taskRow(x)).join('')}${dn.map(noteRow).join('')}</div>`;
}

// ---------- projektens tidslinje ----------
function timeline(c) {
  const ps = c.cps.filter(p => (p.phases || []).length || (p.deadlines || []).length || (p.shootDays || []).length);
  if (!ps.length) return '';
  const start = monday(new Date()), end = addDays(start, SPAN * 7), total = SPAN * 7;
  const pos = s => Math.max(0, Math.min(100, (parseYmd(s) - start) / 864e5 / total * 100));
  const inWin = (a, b) => b >= ymd(start) && a < ymd(end);
  const todayX = pos(ymd(new Date()));
  const months = []; for (let d = new Date(start); d < end; d = addDays(d, 1)) if (d.getDate() === 1 || (+d === +start && d.getDate() < 22)) months.push(d);
  const rows = ps.map(p => {
    const col = tagColor(p.tag);
    const items = (p.phases || []).filter(x => !x.milestone && !x.background && x.start && inWin(x.start, x.end || x.start)).slice(0, 24)
      .map(x => ({ x, a: pos(x.start), b: pos(ymd(addDays(parseYmd(x.end || x.start), 1))) })).sort((m, n) => m.a - n.a);
    const lanes = [];
    items.forEach(it => { let i = lanes.findIndex(e => e <= it.a + .05); if (i < 0) { i = lanes.length; lanes.push(0); } lanes[i] = Math.max(it.b, it.a + .8); it.lane = Math.min(i, 3); });
    const nl = Math.max(1, Math.min(4, lanes.length));
    const bars = items.map(({ x, a, b, lane }) => `<i class="hz-bar" style="left:${a}%;width:calc(${Math.max(.8, b - a)}% - 2px);top:${3 + lane * 19}px" title="${esc((x.film ? 'F' + x.film + ' ' : '') + x.name)} · ${esc(x.start)} – ${esc(x.end || '')}">${b - a > 5 ? `<span>${esc((x.film ? 'F' + x.film + ' ' : '') + x.name)}</span>` : ''}</i>`).join('');
    const sd = (p.shootDays || []).filter(x => inWin(x.date, x.date));
    const shoot = sd.length ? (() => { const a = pos(sd[0].date), b = pos(ymd(addDays(parseYmd(sd[sd.length - 1].date), 1))); return `<i class="hz-bar shoot" style="left:${a}%;width:${Math.max(.8, b - a)}%" title="Inspelning ${sd.length} dagar"><span>Inspelning</span></i>`; })() : '';
    const dots = [...(p.deadlines || []).map(x => ({ d: x.date, n: x.name })), ...(p.phases || []).filter(x => x.milestone).map(x => ({ d: x.start, n: (x.film ? 'F' + x.film + ' ' : '') + x.name }))]
      .filter(x => x.d && inWin(x.d, x.d)).map(x => `<b class="hz-dot" style="left:${pos(x.d)}%" title="${esc(x.n)} · ${esc(x.d)}"></b>`).join('');
    return `<a class="hz-row" href="#/projekt/${encodeURIComponent(p.tag)}/plan" style="--tc:${col};--hl:${nl}"><span class="hz-name"><i></i>${esc(p.name)}</span><span class="hz-track">${bars}${shoot}${dots}</span></a>`;
  }).join('');
  return `<section class="hz"><div class="hz-head"><span class="hz-name"></span><span class="hz-track">${months.map(m => `<span class="hz-m" style="left:${pos(ymd(m))}%">${MONTHS[m.getMonth()].slice(0, 3)}</span>`).join('')}</span></div>
    <div class="hz-body"><i class="hz-today" style="left:calc(var(--hzname) + (100% - var(--hzname)) * ${todayX / 100})"></i>${rows}</div></section>`;
}

// ---------- veckokort ----------
function weekCard(c, m) {
  const days = [...Array(7)].map((_, i) => addDays(m, i)), t = ymd(new Date());
  const parts = days.map(d => dayParts(c, ymd(d)));
  const max = Math.max(4, ...parts.map(p => p.n));
  const n = parts.reduce((a, p) => a + p.n, 0);
  const evN = parts.reduce((a, p) => a + p.de.filter(e => !e.allDay).length, 0), tN = parts.reduce((a, p) => a + p.dt.length, 0);
  const hl = [
    ...parts.flatMap((p, i) => p.marks.map(mk => ({ i, html: `<span class="hw-dot" style="--tc:${tagColor(mk.p.tag)}">◆</span>${esc(mk.name)}` }))),
    ...parts.flatMap((p, i) => p.de.filter(e => e.allDay && !/fyller år/i.test(e.title)).map(e => ({ i, html: `<span class="hw-dot" style="--tc:${tagColor(e.tags?.[0] || 'cal:' + (e.cal || ''))}">●</span>${esc(cleanTitle(e.title))}` }))),
  ].slice(0, 3);
  const k = ymd(m), on = openWeek === k, now = days.some(d => ymd(d) === t);
  const end = days[6];
  return `<button class="hw ${on ? 'on' : ''} ${now ? 'now' : ''}" data-hw="${k}">
    <div class="hw-h"><b>v${week(m)}</b><small>${m.getDate()}${m.getMonth() !== end.getMonth() ? ' ' + MONTHS[m.getMonth()].slice(0, 3) : ''}–${end.getDate()} ${MONTHS[end.getMonth()].slice(0, 3)}</small></div>
    <div class="hw-bars">${parts.map((p, i) => `<i class="${ymd(days[i]) === t ? 'td' : ''} ${p.marks.length ? 'mk' : ''}" style="height:${Math.round(8 + p.n / max * 40)}px" title="${DAYS[days[i].getDay()]}: ${p.n}"></i>`).join('')}</div>
    <div class="hw-l">${['M', 'T', 'O', 'T', 'F', 'L', 'S'].map(x => `<span>${x}</span>`).join('')}</div>
    <div class="hw-hl">${hl.map(h => `<div>${h.html}</div>`).join('') || `<div class="hw-calm">${n ? 'Inga milstolpar' : 'Lugn vecka'}</div>`}</div>
    <div class="hw-f">${evN} ${evN === 1 ? "möte" : "möten"} · ${tN} ${tN === 1 ? "uppgift" : "uppgifter"}</div></button>`;
}

export function render(el) {
  const c = ctxData();
  const first = monday(new Date());
  ensureRange(ymd(addDays(new Date(), 15)), ymd(addDays(first, weeks * 7)));
  const tagset = activeProjects().filter(visible).filter(p => p.cfg);
  const ms = [...Array(weeks)].map((_, i) => addDays(first, i * 7));
  if (openWeek === null) openWeek = ymd(first);
  let detail = '';
  if (openWeek) {
    const m = parseYmd(openWeek);
    const days = [...Array(7)].map((_, i) => addDays(m, i)).filter(d => ymd(d) >= ymd(new Date()));
    detail = `<div class="hw-detail"><div class="os-sec"><h3>Vecka ${week(m)}</h3><a href="#/kalender/vecka/${openWeek}">Öppna i kalendern</a></div>${days.map(d => dayHtml(c, d)).join('') || '<p class="empty">Inget inplanerat.</p>'}</div>`;
  }
  // detaljen läggs direkt efter raden med den öppna veckan
  const perRow = window.innerWidth >= 1100 ? 4 : 2;
  const idx = ms.findIndex(m => ymd(m) === openWeek);
  const cards = ms.map(m => weekCard(c, m));
  if (idx >= 0) cards.splice(Math.min(cards.length, (Math.floor(idx / perRow) + 1) * perRow), 0, detail);
  el.innerHTML = head('Horisont', `${weeks} veckor framåt`) +
    `<div class="chips filters"><button class="chip ${!c.f ? 'on' : ''}" data-hf="">Allt</button>${tagset.map(p => `<button class="chip ${c.f === p.tag ? 'on' : ''}" data-hf="${esc(p.tag)}">${esc(p.name)}</button>`).join('')}</div>` +
    timeline(c) +
    `<div class="hw-grid">${cards.join('')}</div><button class="btn more" data-hmore>Visa åtta veckor till</button>`;
  el.querySelectorAll('[data-hf]').forEach(b => b.onclick = () => { setPref('h_filter', b.dataset.hf); emit('render'); });
  el.querySelectorAll('[data-hw]').forEach(b => b.onclick = () => { openWeek = openWeek === b.dataset.hw ? '' : b.dataset.hw; emit('render'); });
  el.querySelector('[data-hmore]').onclick = () => { weeks += 8; emit('render'); };
}
export function context() { return 'Min horisont de kommande veckorna.'; }
