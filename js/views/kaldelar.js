/* KC – kalenderns delar på Mac (jan 2027), med Apple Kalender och Fantastical som förlagor:
   sidospalten (liten månad, Kommande, Kalendrar, Tid), månaden med hela band över dagarna, och året. */
import { S, esc, ymd, parseYmd, addDays, monday, week, todayStr, hhmm, DAYS, MONTHS, holidayOn, wxGlyph, WX, cleanTitle, tagColor, inkOn, visible, joinChip } from '../core.js';
import { icon } from '../icons.js';
import { pref } from '../ui.js';
import { timedOn, allDayOn, birthdaysOn, shootOn, edge, stil, markt } from './kalender.js';
import { tidHtml } from '../kaltid.js';

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const we = d => d.getDay() % 6 === 0;
/** Dagens väder: tecken och högsta temperatur. data-vader öppnar väderrutan (js/vader.js). */
export function vader(s, cls = 'kvx') {
  const w = (S.weather?.days || []).find(x => x.date === s); if (!w) return '';
  return `<button type="button" class="${cls}" data-vader="${s}" title="${esc(WX(w.code))}, ${Math.round(w.min)}° till ${Math.round(w.max)}°${w.upp ? `. Sol ${w.upp}–${w.ner}` : ''}"><i>${wxGlyph(w.code)}</i>${Math.round(w.max)}°</button>`;
}
/** Soltiderna som minuter, för den mörka tonen i rutnätet. */
export function sol(s) { const w = (S.weather?.days || []).find(x => x.date === s), m = t => { const r = /^(\d\d?)[.:](\d\d)/.exec(t || ''); return r ? +r[1] * 60 + +r[2] : null; }; const a = m(w?.upp), b = m(w?.ner); return a !== null && b !== null && b > a ? [a, b] : null; }

// ---------- sidospalten ----------
let MAN = '';   // månaden man bläddrat till i den lilla månaden, tills man byter dag
let MANFOR = '';
export const bladdra = (n, date) => { const d = parseYmd(MAN || date); MAN = ymd(new Date(d.getFullYear(), d.getMonth() + n, 1)); MANFOR = date; };
const prickar = s => [...new Set([...shootOn(s).map(({ p }) => tagColor(p.tag)), ...allDayOn(s).map(edge), ...timedOn(s).map(edge)])].slice(0, 3).map(c => `<i style="background:${c}"></i>`).join('');
export function miniManad(date, mode, r, maal = mode) {
  if (MANFOR !== date) { MAN = ''; MANFOR = date; }
  const d = parseYmd(MAN || date), f = new Date(d.getFullYear(), d.getMonth(), 1), st = monday(f), t = todayStr(), a = ymd(r.from), b = ymd(r.to), n = Math.ceil((Math.round((f - st) / 864e5) + new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()) / 7);
  const band = mode === 'vecka' || mode === 'agenda';
  return `<div class="km-m"><header><b>${cap(MONTHS[d.getMonth()])} <span>${d.getFullYear()}</span></b><button type="button" data-kmini="-1" aria-label="Föregående månad">${icon('left', 14)}</button><button type="button" data-kmini="1" aria-label="Nästa månad">${icon('right', 14)}</button></header>
    <div class="km-g"><small></small>${['M', 'T', 'O', 'T', 'F', 'L', 'S'].map(x => `<small>${x}</small>`).join('')}${Array.from({ length: n * 7 }, (_, i) => { const x = addDays(st, i), s = ymd(x), inne = band && s >= a && s < b;
    return (i % 7 ? '' : `<a class="v" href="#/kalender/vecka/${s}" title="Vecka ${week(x)}">${week(x)}</a>`) + `<a href="#/kalender/${maal}/${s}" class="${x.getMonth() !== d.getMonth() ? 'ut' : ''} ${s === t ? 'idag' : ''} ${inne ? 'inne' : ''} ${inne && (s === a || i % 7 === 0) ? 'f' : ''} ${inne && (i % 7 === 6 || ymd(addDays(x, 1)) === b) ? 'l' : ''} ${!inne && s === date && mode !== 'ar' ? 'vald-d' : ''} ${we(x) || holidayOn(s)?.red ? 'helg' : ''}" ${s === date ? 'aria-current="date"' : ''} aria-label="${x.getDate()} ${MONTHS[x.getMonth()]}"><b>${x.getDate()}</b><u>${prickar(s)}</u></a>`; }).join('')}</div></div>`;
}
const dagNamn = s => { const n = Math.round((parseYmd(s) - parseYmd(todayStr())) / 864e5), d = parseYmd(s); return `${n === 0 ? 'I dag' : n === 1 ? 'I morgon' : cap(DAYS[d.getDay()])}<span>${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}</span>`; };
const evRad = (e, s) => `<button type="button" class="ks-e ${markt(e)} ${new Date(e.end) < new Date() && !e.allDay ? 'past' : ''}" data-ev="${esc(e.id)}" data-evs="${esc(e.start)}" style="${stil(e)}"><i></i><span><b>${esc(cleanTitle(e.title))}</b><small>${e.allDay ? 'Hela dagen' : ymd(new Date(e.start)) < s ? 'till ' + hhmm(e.end) : hhmm(e.start) + '–' + hhmm(e.end)}${e.location && !/^https?:/.test(e.location) ? ', ' + esc(e.location.split(/[,\n]/)[0]) : ''}</small></span>${joinChip(e)}</button>`;
function kommande(r, mode) {
  const t = todayStr(), a = mode === 'manad' || mode === 'ar' ? (ymd(r.from) > t ? ymd(r.from) : t) : ymd(r.from) <= t && ymd(r.to) > t ? t : ymd(r.from);
  let ut = '', n = 0;
  for (let i = 0; i < 21 && n < 40; i++) {
    const s = ymd(addDays(parseYmd(a), i)), l = [...allDayOn(s), ...timedOn(s).sort((x, y) => String(x.start).localeCompare(String(y.start)))], sh = shootOn(s), bd = birthdaysOn(s), hd = holidayOn(s);
    if (!l.length && !sh.length && !bd.length && !hd && s !== t) continue;
    n += l.length + 1;
    ut += `<section><header><a href="#/kalender/dag/${s}">${dagNamn(s)}</a>${vader(s)}</header>${hd ? `<p class="${hd.red ? 'rod' : ''}">${esc(hd.name)}</p>` : ''}${sh.map(({ p, x }) => `<a class="ks-e insp" href="#/projekt/${encodeURIComponent(p.tag)}/produktion/dagar/${s}" style="--tc:${tagColor(p.tag)};--ti:${inkOn(tagColor(p.tag))}"><i></i><span><b>${esc(p.name)}, dag ${x.day}</b><small>${esc([x.hours, x.note].filter(Boolean).join(', ') || 'Inspelning')}</small></span></a>`).join('')}${l.map(e => evRad(e, s)).join('')}${bd.map(b => `<p>${icon('gift', 13)} ${esc(b.title)} fyller år</p>`).join('')}${l.length || sh.length || bd.length || hd ? '' : '<p>Inget inplanerat.</p>'}</section>`;
  }
  return `<div class="ks-k">${ut || '<p class="kt-tom">Inget de närmaste tre veckorna.</p>'}</div>`;
}
export const SIDFLIK = [['kommande', 'Kommande'], ['kalendrar', 'Kalendrar'], ['tid', 'Tid']];
/** I Lista syns allt kommande redan, så där visar spalten tiden i stället. */
export const sidFlik = mode => { const f = pref('k_sidflik', 'kommande'); return !SIDFLIK.some(x => x[0] === f) || f === 'kommande' ? (mode === 'agenda' ? 'tid' : 'kommande') : f; };
export function sidaHtml({ mode, date, r, sets, panel }) {
  const f = sidFlik(mode);
  return `<aside class="ks" aria-label="Kalenderns sidospalt">${miniManad(date, mode, r)}${sets}
    <div class="ks-f" role="group" aria-label="Visa i spalten">${SIDFLIK.filter(x => mode !== 'agenda' || x[0] !== 'kommande').map(([k, l]) => `<button type="button" data-ksid="${k}" class="${f === k ? 'on' : ''}" aria-pressed="${f === k}">${l}</button>`).join('')}</div>
    <div class="ks-r" data-krulla="${f}">${f === 'kalendrar' ? `<div class="kpanel i-sida">${panel()}</div>` : f === 'tid' ? tidHtml(mode, date, timedOn, pref('k_tidflik', 'proj')) : kommande(r, mode)}</div></aside>`;
}

// ---------- månad ----------
/** Veckorna delar på höjden. Flerdagshändelser är ett band, resten fyller platserna som blir över. */
export function manadHtml(r, date, doljHelg, hojd) {
  const t = todayStr(), vis = x => !doljHelg || !we(x), dn = ['Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör', 'Sön'].filter((_, i) => !doljHelg || i < 5), K = dn.length;
  const nv = Math.ceil((Math.round((new Date(parseYmd(date).getFullYear(), r.month, 1) - r.from) / 864e5) + new Date(parseYmd(date).getFullYear(), r.month + 1, 0).getDate()) / 7);
  const rad = Math.max(96, Math.floor((hojd - 32) / nv)), plats = Math.max(2, Math.floor((rad - 34) / 21));
  let ut = '';
  for (let w = 0; w < nv; w++) {
    const wd = r.days.slice(w * 7, w * 7 + 7).filter(vis), ds = wd.map(ymd), rows = [], post = [];
    const lagg = (a, b, html) => { let i = 0; while (rows[i]?.some(z => a <= z[1] && b >= z[0])) i++; (rows[i] ||= []).push([a, b]); post.push({ a, b, i, html }); };
    ds.forEach((s, i) => { const h = holidayOn(s); if (h) lagg(i, i, c => `<div class="kml holi ${h.red ? 'red' : ''}" style="${c}">${esc(h.name)}</div>`); });
    ds.forEach((s, i) => shootOn(s).forEach(({ p, x }) => lagg(i, i, c => `<a class="kml shoot" href="#/projekt/${encodeURIComponent(p.tag)}/produktion/dagar/${s}" style="${c};--tc:${tagColor(p.tag)};--ti:${inkOn(tagColor(p.tag))}" title="${esc(p.name)}, inspelningsdag ${x.day}">Dag ${x.day}${x.note ? ' · ' + esc(x.note) : ''}</a>`)));
    const sett = new Map(); ds.forEach((s, i) => allDayOn(s).forEach(e => { const k = e.id + '|' + e.start, o = sett.get(k); if (o) o.b = i; else sett.set(k, { e, a: i, b: i }); }));
    const ev = (e, c, cls) => `<div class="kml ${cls} ${markt(e)}" data-ev="${esc(e.id)}" data-evs="${esc(e.start)}" title="${esc(e.title)}" style="${c};${stil(e)}">`;
    [...sett.values()].sort((x, y) => x.a - y.a || y.b - x.b).forEach(({ e, a, b }) => lagg(a, b, c => ev(e, c, `ad ${e.start < ds[a] ? 'fran' : ''} ${ymd(addDays(parseYmd(e.end), -1)) > ds[b] ? 'till' : ''}`) + `${esc(cleanTitle(e.title))}</div>`));
    ds.forEach((s, i) => birthdaysOn(s).forEach(b => lagg(i, i, c => `<div class="kml bday" style="${c}">${icon('gift', 12)}${esc(b.title)}</div>`)));
    ds.forEach((s, i) => timedOn(s).sort((a, b) => a.start.localeCompare(b.start)).forEach(e => lagg(i, i, c => ev(e, c, `tid ${new Date(e.end) < new Date() ? 'past' : ''}`) + `<i></i><b>${esc(cleanTitle(e.title))}</b><span>${hhmm(e.start)}</span></div>`)));
    const over = ds.map((_, i) => post.filter(x => x.a <= i && x.b >= i && x.i >= plats).length);
    const gom = x => x.i >= plats || (x.i === plats - 1 && over.slice(x.a, x.b + 1).some(Boolean));
    const dolda = ds.map((_, i) => post.filter(x => x.a <= i && x.b >= i && gom(x)).length);
    ut += `<div class="kmv" style="height:${rad}px"><a class="kmw" href="#/kalender/vecka/${ds[0]}" title="Vecka ${week(wd[0])}">${week(wd[0])}</a>${wd.map((x, i) => { const s = ds[i], upp = (S.data?.tasks || []).filter(visible).filter(y => y.due === s && !S.done[y.id]).length, h = holidayOn(s);
      return `<div class="kmc ${x.getMonth() !== r.month ? 'out' : ''} ${s === t ? 'today' : ''} ${we(x) ? 'we' : ''} ${h?.red ? 'red' : ''}" style="grid-column:${i + 2}" data-date="${s}" data-mday="1"><div class="kmd">${vader(s, 'kmwx')}${upp ? `<span class="kmt" title="${upp} uppgifter den här dagen">${icon('check', 11)}${upp}</span>` : ''}<a href="#/kalender/dag/${s}"><b>${x.getDate() === 1 ? `1 ${MONTHS[x.getMonth()].slice(0, 3)}` : x.getDate()}</b></a></div></div>`; }).join('')}
      ${post.filter(x => !gom(x)).map(x => x.html(`grid-column:${x.a + 2}/${x.b + 3};grid-row:${x.i + 2}`)).join('')}${dolda.map((n, i) => n ? `<a class="kml more" href="#/kalender/dag/${ds[i]}" style="grid-column:${i + 2};grid-row:${plats + 1}">${n} till</a>` : '').join('')}</div>`;
  }
  return `<div class="kmonth ny" style="--mcols:${K};--mp:${plats}"><div class="kmhr"><span></span>${dn.map(x => `<div class="kmh">${x}</div>`).join('')}</div>${ut}</div>`;
}

// ---------- år ----------
/** Tolv månader. Tonen visar hur mycket som är bokat, och inspelningsdagarna har projektets färg. */
export function arHtml(date) {
  const Y = parseYmd(date).getFullYear(), t = todayStr(), proj = new Map();
  const man = Array.from({ length: 12 }, (_, m) => {
    const f = new Date(Y, m, 1), st = monday(f), n = new Date(Y, m + 1, 0).getDate(), fore = Math.round((f - st) / 864e5);
    const d = Array.from({ length: n }, (_, i) => { const x = new Date(Y, m, i + 1), s = ymd(x), sh = shootOn(s)[0], l = timedOn(s), min = l.reduce((a, e) => a + Math.min(600, (new Date(e.end) - new Date(e.start)) / 6e4), 0), niv = Math.min(4, Math.ceil(min / 120)); if (sh) proj.set(sh.p.tag, sh.p);
      return `<a href="#/kalender/dag/${s}" ${i ? '' : `style="grid-column:${fore + 1}"`} class="n${niv} ${s === t ? 'idag' : ''} ${we(x) || holidayOn(s)?.red ? 'helg' : ''} ${allDayOn(s).length ? 'hel' : ''}" title="${i + 1} ${MONTHS[m]}${holidayOn(s) ? ', ' + esc(holidayOn(s).name) : ''}${l.length ? `, ${l.length} ${l.length === 1 ? 'händelse' : 'händelser'}` : ''}${sh ? `, ${esc(sh.p.name)} dag ${sh.x.day}` : ''}"><b ${sh ? `class="insp" style="--tc:${tagColor(sh.p.tag)};--ti:${inkOn(tagColor(sh.p.tag))}"` : ''}>${i + 1}</b></a>`; }).join('');
    return `<section class="${t.slice(0, 7) === ymd(f).slice(0, 7) ? 'nu' : ''}"><h3><a href="#/kalender/manad/${ymd(f)}">${cap(MONTHS[m])}</a></h3><div class="ky-g">${['M', 'T', 'O', 'T', 'F', 'L', 'S'].map(x => `<small>${x}</small>`).join('')}${d}</div></section>`;
  }).join('');
  return `<div class="ky"><div class="ky-in">${man}</div><footer><span>Mindre bokat</span><i class="n1"></i><i class="n2"></i><i class="n3"></i><i class="n4"></i><span>Mer</span>${[...proj.values()].map(p => `<em><i style="background:${tagColor(p.tag)}"></i>${esc(p.name)}, inspelning</em>`).join('')}</footer></div>`;
}
