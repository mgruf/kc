/* KC på telefonen: kalendern. Dag, Lista, Vecka, Månad och År, alla en knapptryckning bort, och I dag alltid uppe till höger.
   Veckan är alltid liggande: vrids telefonen kommer den av sig själv, annars ritas den på tvären. */
import { S, go, $, events, cleanTitle, todayStr, ymd, parseYmd, addDays, monday, week, DAYS, MONTHS, ensureRange, tagColor, WX } from '../core.js';
import { openEvent, moveEvent, pref, setPref } from '../ui.js';
import { visaSet, timedOn, allDayOn, birthdaysOn, shootOn, layout, edge, evs, activeSet, openPanelSheet, markt } from '../views/kalender.js';
import { openDetail } from '../views/handelse.js';
import { vader } from '../views/kaldelar.js';
import { hamtaInfo, period, rakna, tim as timmar, tidHtml } from '../kaltid.js';
import { blad, seg, sokB, ic, akt, cap, kl, dagord, langdag, tim, esc, isLand, kvitto } from './bas.js';
import { produktioner } from './data.js';
import { faser } from './uppgifter.js';

const LAGE = [['dag', 'Dag'], ['lista', 'Lista'], ['vecka', 'Vecka'], ['manad', 'Månad'], ['ar', 'År']];
const ALIAS = { agenda: 'lista', dagar3: 'dag', '3dagar': 'dag' };
const min2 = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
const lutaMan = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth() + n, 1), last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); return new Date(x.getFullYear(), x.getMonth(), Math.min(d.getDate(), last)); };
/** Färgen så mörk att vit text går att läsa på den. */
export function ton(c) {
  const m = /^#([0-9a-f]{6})$/i.exec(c || ''); if (!m) return c || '#5C5C63';
  let [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)); const L = () => [r, g, b].map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
  while (L() > .183) { r *= .94; g *= .94; b *= .94; } return '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
}
let LAST = { mode: 'dag', day: '' };
export function context() { const d = LAST.day || todayStr(); return `Kalendern ${d}:\n` + timedOn(d).map(e => `${kl(e.start)} ${cleanTitle(e.title)}`).join('\n'); }

/** Förslag för + : dagen man tittar på, nästa hela timme i dag och annars 9. */
export function nyTid() { const d = LAST.day || todayStr(), h = d === todayStr() ? Math.min(new Date().getHours() + 1, 22) : 9; return { date: d, time: min2(h * 60), endTime: min2(h * 60 + 60) }; }
export function render(el, args) {
  visaSet(); const t0 = todayStr();
  let mode = ALIAS[args?.[0]] || args?.[0] || 'dag', day = /^\d{4}-\d\d-\d\d$/.test(args?.[1] || '') ? args[1] : t0;
  if (/^\d{4}-\d\d-\d\d$/.test(mode)) { day = mode; mode = 'dag'; } if (!LAGE.some(l => l[0] === mode)) mode = 'dag';
  if (S.data && mode !== 'ar') hamtaInfo(ymd(monday(parseYmd(day))), ymd(addDays(monday(parseYmd(day)), 21)));
  LAST = { mode, day }; document.documentElement.classList.toggle('mob-vecka', mode === 'vecka' || isLand());
  if (mode === 'vecka' || isLand()) return vecka(el, day);
  ({ dag, lista, manad, ar })[mode](el, day);
}
addEventListener('hashchange', () => { if (!/^#\/kalender/.test(location.hash)) document.documentElement.classList.remove('mob-vecka'); });

const huvud = (titel, mode, day, borta) => {
  const s = activeSet();
  return `<header class="m-top k-top"><div><h1>${titel}</h1><button type="button" class="k-set" data-m="k-set">${esc(s.id === 'alla' ? 'Alla kalendrar' : s.name)}${ic('down', 15)}</button></div><a class="k-idag ${borta ? 'on' : ''}" href="#/kalender/${mode}">I dag</a>${sokB}</header>${seg(LAGE.map(([k, l]) => [`kalender/${k}${day === todayStr() ? '' : '/' + day}`, l]), `kalender/${mode}${day === todayStr() ? '' : '/' + day}`)}`;
};
const PRICK = s => [...new Set([...allDayOn(s), ...timedOn(s)].map(edge))].slice(0, 3);
const remsa = (day, mode) => { const m = monday(parseYmd(day)); return `<div class="k-rem" data-svep="7">${Array.from({ length: 7 }, (_, i) => { const d = addDays(m, i), s = ymd(d); return `<a href="#/kalender/${mode}/${s}" class="${s === day ? 'on' : ''} ${s === todayStr() ? 'idag' : ''}" ${s === day ? 'aria-current="date"' : ''} aria-label="${langdag(s)}"><small>${DAYS[d.getDay()].slice(0, 3)}</small><b>${d.getDate()}</b><u>${PRICK(s).map(c => `<i style="--c:${c}"></i>`).join('')}</u></a>`; }).join('')}</div>`; };
const steg = (l, cur, mode) => `<div class="k-steg" style="--n:${l.length}">${l.map(([s, n, on]) => `<a href="#/kalender/${mode}/${s}" class="${on ? 'on' : ''}">${n}</a>`).join('')}</div>`;
const ek = e => `data-m="k-ev" data-id="${esc(e.id)}" data-s="${esc(e.start)}"`;
/** Heldagar, födelsedagar och inspelningsdagar: { t, c, e }. */
const hela = s => [...shootOn(s).map(({ p, x }) => ({ t: `${p.name}, inspelningsdag ${x.day || x.nr || x.n || ''}`.trim(), c: tagColor(p.tag), tag: p.tag })), ...allDayOn(s).map(e => ({ t: cleanTitle(e.title), c: edge(e), e })), ...birthdaysOn(s).map(b => ({ t: `${b.title}${b.age ? ' fyller ' + b.age : ', födelsedag'}`, c: '#B8357A' }))];
const helRad = x => `<button type="button" class="k-hel" style="--c:${x.c}" ${x.e ? ek(x.e) : x.tag ? `data-m="k-proj" data-id="${esc(x.tag)}"` : 'disabled'}>${esc(x.t)}</button>`;
akt({
  'k-ev': b => { if (Date.now() - DRAGEN > 400) visa(b.dataset.id, b.dataset.s, b); },
  'k-tid': b => tidBlad(b.dataset.l, LAST.day),
  'k-proj': b => go('projekt/' + encodeURIComponent(b.dataset.id)),
  'k-set': () => openPanelSheet(),
  'k-ny': (b, e) => { if (Date.now() - DRAGEN < 400) return; const d = b.dataset; let a = +d.a, z = +d.z; if (d.px) { const r = b.getBoundingClientRect(); const y = b.closest('.kvy.rot') ? r.right - e.clientX : e.clientY - r.top; a = Math.floor((+d.a + y / +d.px * 60) / 30) * 30; z = a + 60; } else z = Math.min(z, a + 60); openEvent(null, null, { date: d.d, time: min2(a), endTime: min2(Math.min(z, 1439)) }); },
});

const visa = (id, st, b) => { const l = [...evs(), ...events()], e = [...timedOn(ymd(new Date(st))), ...(/T/.test(st) ? [] : allDayOn(st))].find(x => x.id === id && x.start === st) || l.find(x => x.id === id && x.start === st); return e ? openDetail(e, b) : openEvent(id, st); };
// ---------- Din tid ----------
/** En rad med hur mycket som är bokat. Trycket öppnar hela statistiken, samma som i sidospalten på Mac. */
const tidRad = (mode, day) => { const p = period(mode, day), x = rakna(p.dagar, timedOn); return x.tot ? `<button type="button" class="k-tid" data-m="k-tid" data-l="${mode}"><span><b>${timmar(x.tot)}</b> bokat ${mode === 'manad' ? 'i ' : ''}${esc(p.namn)}</span><em>${x.krock.length ? `${x.krock.length} ${x.krock.length === 1 ? 'krock' : 'krockar'}` : x.svar.length ? `${x.svar.length} att svara på` : 'Din tid'}</em>${ic('chev', 18)}</button>` : ''; };
function tidBlad(mode, day) {
  const p = period(mode, day); ensureRange(p.fore[2][0], p.dagar.at(-1)); hamtaInfo(p.fore[2][0], p.dagar.at(-1));
  blad('<h2>Din tid</h2><div class="k-tidb"></div>', { bind: d => {
    const rita = () => { const b = d.querySelector('.k-tidb'); if (b) b.innerHTML = tidHtml(mode, day, timedOn, pref('k_tidflik', 'proj')); }; rita();
    [700, 2000].forEach(t => setTimeout(() => d.isConnected && rita(), t));   // tidigare veckor och deltagare kan komma in efteråt
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-ktflik], [data-ktev], [data-ktlucka], a[href]'); if (!b) return; const x = b.dataset;
      if (x.ktflik) { setPref('k_tidflik', x.ktflik); return rita(); }
      d.close(); if (x.ktev) visa(x.ktev, x.evs);
      if (x.ktlucka) { const [s, a, z] = x.ktlucka.split('|'); openEvent(null, null, { date: s, time: min2(+a), endTime: min2(Math.min(+z, +a + 60)) }); }
    });
  } });
}
/** Dagens väder och solens tider. Trycket öppnar väderrutan. */
const vRad = s => { const w = (S.weather?.days || []).find(x => x.date === s); return w ? `<button type="button" class="k-vrad" data-vader="${s}">${esc(WX(w.code))}, ${Math.round(w.min)}° till ${Math.round(w.max)}°${w.upp ? `<span>Sol ${esc(w.upp)}–${esc(w.ner)}</span>` : ''}</button>` : ''; };

// ---------- Dag ----------
const PX = 58;
function dag(el, day) {
  const t0 = todayStr(), its = layout(timedOn(day), day), now = new Date(), nu = now.getHours() * 60 + now.getMinutes(), idag = day === t0;
  const lo = Math.floor(Math.min(8 * 60, ...its.map(i => i.a)) / 60), hi = Math.ceil(Math.max(20 * 60, ...its.map(i => i.b), idag ? Math.min(nu + 30, 1440) : 0) / 60), y = m => (m / 60 - lo) * PX;
  // Lediga luckor mellan 9 och 17 på vardagar, minst en timme, bara framåt i tiden.
  const luckor = []; if (day >= t0 && ![0, 6].includes(parseYmd(day).getDay()) && !allDayOn(day).some(e => /semester|ledig/i.test(e.title))) { let cur = Math.max(540, idag ? Math.ceil(nu / 30) * 30 : 0); [...its.map(i => [i.a, i.b]).sort((a, b) => a[0] - b[0]), [1020, 1020]].forEach(([a, b]) => { if (Math.min(a, 1020) - cur >= 60) luckor.push([cur, Math.min(a, 1020)]); cur = Math.max(cur, b); }); }
  const h = hela(day), tom = !its.length;
  el.innerHTML = `<div class="mob">${huvud(langdag(day), 'dag', day, !idag)}${remsa(day, 'dag')}${vRad(day)}${h.length ? `<div class="k-hela">${h.map(helRad).join('')}</div>` : ''}
    <div class="k-dag" data-svep="1" style="height:${(hi - lo) * PX + 10}px"><button type="button" class="k-bg" data-m="k-ny" data-d="${day}" data-a="${lo * 60}" data-px="${PX}" aria-label="Lägg in något"></button>${Array.from({ length: hi - lo + 1 }, (_, i) => `<div class="k-h" style="top:${i * PX}px"><small>${String(lo + i).padStart(2, '0')}</small><i></i></div>`).join('')}
    <div class="k-yta">${tom ? '' : luckor.map(([a, b]) => `<button type="button" class="k-fri" data-m="k-ny" data-d="${day}" data-a="${a}" data-z="${b}" style="top:${y(a) + 3}px;height:${(b - a) / 60 * PX - 6}px"><b>${tim((b - a) / 60, true)} ledigt</b>${b - a >= 90 ? '<span>Tryck för att lägga in något</span>' : ''}</button>`).join('')}
    ${its.map(i => { const e = i.e, hh = Math.max((i.b - i.a) / 60 * PX - 3, 26), smal = i.n > 1; return `<button type="button" class="k-ev ${markt(e)} ${+new Date(e.end) < now ? 'forbi' : ''} ${hh < 44 ? 'lag' : ''}" ${ek(e)} ${e.writable && !e.recurring ? 'data-flytt' : ''} data-a="${i.a}" data-l="${i.b - i.a}" style="--c:${edge(e)};top:${y(i.a) + 1}px;height:${hh}px;left:${i.col / i.n * 100}%;width:calc(${100 / i.n}% - ${i.col < i.n - 1 ? 4 : 0}px)"><b>${esc(cleanTitle(e.title))}</b>${hh < 44 && smal ? '' : `<span>${kl(e.start)}${smal ? '' : ' till ' + kl(e.end)}${e.location && !smal ? ', ' + esc(e.location.split(/[,\n]/)[0]) : ''}</span>`}</button>`; }).join('')}</div>
    ${idag && nu >= lo * 60 ? `<u class="k-nu" style="top:${y(nu)}px"><b>${min2(nu).replace(':', '.')}</b></u>` : ''}</div></div>`;
  svep(el, day, 'dag'); flytta(el, day, lo);
  const m = monday(parseYmd(day)); ensureRange(ymd(m), ymd(addDays(m, 7)));
}

// ---------- Lista ----------
const rad = (e, s) => `<button type="button" class="k-r ${markt(e)} ${!e.allDay && +new Date(e.end) < Date.now() ? 'forbi' : ''}" ${ek(e)}><time>${e.allDay ? 'Hela' : ymd(new Date(e.start)) < s ? '…' : kl(e.start)}</time><i style="--c:${edge(e)}"></i><span>${esc(cleanTitle(e.title))}</span></button>`;
const dagGrupp = s => { const a = hela(s), t = timedOn(s).sort((x, y) => String(x.start).localeCompare(String(y.start))); if (!a.length && !t.length) return ''; return `<section class="k-dg"><h2><a href="#/kalender/dag/${s}">${s === todayStr() || Math.abs((parseYmd(s) - parseYmd(todayStr())) / 864e5) === 1 ? cap(dagord(s)) : langdag(s)}</a>${vader(s, 'k-vx')}</h2>${a.map(x => x.e ? rad(x.e, s) : `<div class="k-r"><time>Hela</time><i style="--c:${x.c}"></i><span>${esc(x.t)}</span></div>`).join('')}${t.map(e => rad(e, s)).join('')}</section>`; };
let ANTAL = 21;
function lista(el, day) {
  const d0 = parseYmd(day), l = Array.from({ length: ANTAL }, (_, i) => dagGrupp(ymd(addDays(d0, i)))).join('');
  el.innerHTML = `<div class="mob">${huvud(cap(MONTHS[d0.getMonth()]) + (d0.getFullYear() === new Date().getFullYear() ? '' : ' ' + d0.getFullYear()), 'lista', day, day !== todayStr())}${remsa(day, 'lista')}${tidRad('vecka', day)}${l || '<p class="m-txt">Inget i kalendern de närmaste tre veckorna.</p>'}<button type="button" class="m-mer luft" data-m="k-fler"><span>Visa tre veckor till</span>${ic('down', 18)}</button></div>`;
  svep(el, day, 'lista'); ensureRange(day, ymd(addDays(d0, ANTAL)));
}
akt({ 'k-fler': () => { ANTAL += 21; render($('#view'), S.route.args); } });
addEventListener('hashchange', () => { ANTAL = 21; });

// ---------- Månad ----------
function manad(el, day) {
  const d = parseYmd(day), m0 = new Date(d.getFullYear(), d.getMonth(), 1), st = monday(m0), t0 = todayStr(), n = Math.ceil((Math.round((m0 - st) / 864e5) + new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()) / 7);
  const g = dagGrupp(day);
  el.innerHTML = `<div class="mob">${huvud(cap(MONTHS[d.getMonth()]) + ' ' + d.getFullYear(), 'manad', day, day !== t0)}${steg([-2, -1, 0, 1, 2].map(k => { const x = k ? lutaMan(d, k) : d; return [ymd(k ? new Date(x.getFullYear(), x.getMonth(), 1) : x), MONTHS[x.getMonth()].slice(0, 3), !k]; }), 0, 'manad')}
    <div class="k-man" data-svep="man">${['M', 'T', 'O', 'T', 'F', 'L', 'S'].map(x => `<small>${x}</small>`).join('')}${Array.from({ length: n * 7 }, (_, i) => { const x = addDays(st, i), s = ymd(x); if (x.getMonth() !== d.getMonth()) return '<span></span>'; return `<a href="#/kalender/manad/${s}" class="${s === day ? 'on' : ''} ${s === t0 ? 'idag' : ''}" aria-label="${langdag(s)}"><b>${x.getDate()}</b><u>${PRICK(s).map(c => `<i style="--c:${c}"></i>`).join('')}</u></a>`; }).join('')}</div>
    ${tidRad('manad', day)}${g || `<section class="k-dg"><h2>${langdag(day)}${vader(day, 'k-vx')}</h2><p class="m-txt">Inget i kalendern.</p></section>`}</div>`;
  svep(el, day, 'manad'); ensureRange(ymd(st), ymd(addDays(st, n * 7)));
}

// ---------- År ----------
const AR = 38;
function ar(el, day) {
  const Y = parseYmd(day).getFullYear(), t0 = todayStr(), y0 = new Date(Y, 0, 1), y1 = new Date(Y + 1, 0, 1), now = new Date();
  const pos = s => { const d = parseYmd(s); if (d <= y0) return 0; if (d >= y1) return 12 * AR; return (d.getMonth() + (d.getDate() - 1) / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()) * AR; };
  const inne = x => x.start <= `${Y}-12-31` && x.end >= `${Y}-01-01`;
  const kol = produktioner().map(p => ({ n: p.name, c: ton(tagColor(p.tag)), tag: p.tag, f: faser(p).filter(inne).map(x => ({ n: x.name, a: x.fran, b: x.end, on: x.insp })) })).filter(k => k.f.length);
  // Privat: hela dagar i rad, minst tre, till exempel semester och lov.
  const sett = new Set(), pr = evs().filter(e => e.allDay && e.mode === 'privat').map(e => ({ n: cleanTitle(e.title), a: e.start, b: ymd(addDays(parseYmd(e.end), -1)) })).filter(x => (parseYmd(x.b) - parseYmd(x.a)) / 864e5 >= 2 && x.a <= `${Y}-12-31` && x.b >= `${Y}-01-01`).filter(x => { const k = x.n + x.a; return !sett.has(k) && sett.add(k); }).sort((a, b) => a.a.localeCompare(b.a));
  let sl = ''; const p2 = pr.filter(x => { if (x.a <= sl) return false; sl = x.b; return true; }); if (p2.length) kol.push({ n: 'Privat', c: '#00785A', f: p2 });
  el.innerHTML = `<div class="mob">${huvud(String(Y), 'ar', day, Y !== now.getFullYear())}${steg([-1, 0, 1].map(k => [k ? `${Y + k}-01-01` : day, String(Y + k), !k]), 0, 'ar')}
    <div class="k-ar" style="--n:${kol.length || 1}"><div class="k-arin"><div class="k-ah">${kol.map(k => k.tag ? `<a href="#/projekt/${encodeURIComponent(k.tag)}/plan">${esc(k.n)}</a>` : `<span>${esc(k.n)}</span>`).join('')}</div>
    <div class="k-ag" style="height:${12 * AR}px">${MONTHS.map((m, i) => `<a href="#/kalender/manad/${Y}-${String(i + 1).padStart(2, '0')}-01" class="${Y === now.getFullYear() && i === now.getMonth() ? 'nu' : ''}" style="top:${i * AR}px;height:${AR}px" aria-label="Öppna ${m}">${m.slice(0, 3)}</a>`).join('')}
    ${kol.map((k, c) => k.f.map(x => { const a = pos(x.a), h = Math.max(pos(ymd(addDays(parseYmd(x.b), 1))) - a - 3, 20); return `<div class="k-af ${x.on ? 'on' : ''} ${h > 28 ? '' : 'lag'}" style="--c:${k.c};--k:${c};top:${(a + 2).toFixed(0)}px;height:${h.toFixed(0)}px">${esc(x.n)}</div>`; }).join('')).join('')}
    ${Y === now.getFullYear() ? `<u style="top:${(pos(t0) + 2).toFixed(0)}px"></u>` : ''}</div></div></div>${kol.length ? '<p class="m-txt">Tryck på en månad för att öppna den.</p>' : '<p class="m-txt">Inga faser är inlagda för året. De kommer från produktionsplanen.</p>'}</div>`;
  svep(el, day, 'ar'); ensureRange(`${Y}-01-01`, `${Y}-12-31`);
}

// ---------- Vecka, liggande ----------
const VX = 142, VH = 46, V0 = 42;
let KV = null;   // var man står, så att en omritning inte flyttar vyn
function vecka(el, day) {
  const land = isLand(), m = monday(parseYmd(day)), key = ymd(m), st = addDays(m, -7), N = 21, t0 = todayStr(), now = new Date();
  const ds = Array.from({ length: N }, (_, i) => ymd(addDays(st, i))), L = ds.map(s => layout(timedOn(s), s)), alla = L.flat();
  const lo = Math.floor(Math.min(8 * 60, ...alla.map(i => i.a)) / 60), hi = Math.ceil(Math.max(19 * 60, ...alla.map(i => i.b)) / 60);
  // Hela dagar: en post per händelse över flera dagar, packade på så få rader som går.
  const hd = []; ds.forEach((s, i) => hela(s).forEach(x => { const k = (x.e?.id || x.tag || '') + x.t.replace(/\d+$/, ''), o = hd.find(y => y.k === k && y.b === i - 1); if (o) o.b = i; else hd.push({ ...x, k, a: i, b: i }); }));
  const rader = []; hd.forEach(x => { let r = 0; while (rader[r] >= x.a) r++; rader[r] = x.b; x.r = r; }); const hr = Math.min(rader.length, 3);
  const nuX = ds.indexOf(t0);
  el.innerHTML = `<div class="kvy ${land ? '' : 'rot'}"><header><a class="m-back" href="#/kalender/dag${day === t0 ? '' : '/' + day}" aria-label="Tillbaka till dagen">${ic('back', 24)}</a><h1></h1><span></span><a class="k-idag" href="#/kalender/vecka" data-m="k-vidag">I dag</a></header>
    <div class="kv-s"><div class="kv-in" style="width:${V0 + N * VX}px">
      <div class="kv-d">${ds.map((s, i) => `<a href="#/kalender/dag/${s}" class="${s === t0 ? 'idag' : ''}" style="left:${V0 + i * VX}px"><small>${DAYS[parseYmd(s).getDay()].slice(0, 3)}</small><b>${parseYmd(s).getDate()}</b></a>${vader(s, 'k-vx').replace('class=', `style="left:${V0 + (i + 1) * VX - 62}px" class=`)}`).join('')}<i class="kv-h0"></i>
      ${hr ? `<div class="kv-hel" style="height:${hr * 29}px">${hd.filter(x => x.r < hr).map(x => `<button type="button" style="--c:${x.c};left:${V0 + x.a * VX}px;width:${(x.b - x.a + 1) * VX - 6}px;top:${x.r * 29}px" ${x.e ? ek(x.e) : x.tag ? `data-m="k-proj" data-id="${esc(x.tag)}"` : 'disabled'}>${esc(x.t)}</button>`).join('')}</div>` : ''}</div>
      <div class="kv-g" style="height:${(hi - lo) * VH + 20}px"><div class="kv-t">${Array.from({ length: hi - lo + 1 }, (_, i) => `<small style="top:${i * VH}px">${String(lo + i).padStart(2, '0')}.00</small>`).join('')}</div>${Array.from({ length: hi - lo + 1 }, (_, i) => `<i class="kv-l" style="top:${i * VH + 8}px"></i>`).join('')}
      ${ds.map((s, i) => `<button type="button" class="kv-k ${[0, 6].includes(parseYmd(s).getDay()) ? 'helg' : ''}" data-m="k-ny" data-d="${s}" data-a="${lo * 60}" data-px="${VH}" aria-label="Lägg in något ${langdag(s)}" style="left:${V0 + i * VX - 3}px;width:${VX}px"></button>`).join('')}
      ${L.map((its, d) => its.map(i => { const e = i.e, w = (VX - 6) / i.n, h = Math.max((i.b - i.a) / 60 * VH - 3, 20); return `<button type="button" class="kv-ev ${markt(e)} ${h < 34 ? 'lag' : ''}" ${ek(e)} style="--c:${edge(e)};left:${(V0 + d * VX + i.col * w).toFixed(1)}px;width:${(w - (i.n > 1 ? 2 : 0)).toFixed(1)}px;top:${(i.a / 60 - lo) * VH + 9}px;height:${h}px"><b>${esc(cleanTitle(e.title))}</b>${h > 50 ? `<span>${esc((e.location || '').split(/[,\n]/)[0] || kl(e.start))}</span>` : ''}</button>`; }).join('')).join('')}
      ${nuX >= 0 ? `<u class="kv-nu" style="left:${V0 + nuX * VX - 3}px;width:${VX}px;top:${(now.getHours() + now.getMinutes() / 60 - lo) * VH + 8}px"></u>` : ''}</div></div></div></div>`;
  const s = el.querySelector('.kv-s'), dagNr = Math.round((parseYmd(day) - m) / 864e5);
  // Måndagen längst till vänster; en lördag eller söndag flyttar vyn två dagar så att helgen syns.
  if (KV?.key !== key) KV = { key, lo, x: KV?.flytt ?? (7 + (dagNr > 4 ? 2 : 0)) * VX, y: KV?.flytt !== undefined ? KV.y : Math.max(0, ((day === t0 ? Math.min(now.getHours() - 1, 12) : 8) - lo) * VH) };
  else if (KV.lo !== lo) { KV.y += (KV.lo - lo) * VH; KV.lo = lo; }
  s.scrollLeft = KV.x; s.scrollTop = KV.y;
  const rubrik = () => { const i = Math.round(s.scrollLeft / VX), d = parseYmd(ds[Math.max(0, Math.min(N - 1, i + 1))]); el.querySelector('.kvy h1').textContent = cap(MONTHS[d.getMonth()]) + (d.getFullYear() === now.getFullYear() ? '' : ' ' + d.getFullYear()); el.querySelector('.kvy header span').textContent = 'vecka ' + week(d); el.querySelector('.kvy .k-idag').classList.toggle('on', nuX < 0 || nuX < i || nuX > i + 5); return i; };
  rubrik(); let T;
  s.addEventListener('scroll', () => { KV.x = s.scrollLeft; KV.y = s.scrollTop; const i = rubrik(); clearTimeout(T); T = setTimeout(() => { if (!s.isConnected || (i >= 5 && i <= 12)) return; const mid = i < 5 ? addDays(m, -7) : addDays(m, 7); KV = { key: '', flytt: s.scrollLeft + (i < 5 ? 7 : -7) * VX, y: s.scrollTop }; const y = s.scrollTop; history.replaceState(null, '', '#/kalender/vecka/' + ymd(mid)); S.route.args = ['vecka', ymd(mid)]; vecka(el, ymd(mid)); const n = el.querySelector('.kv-s'); n.scrollTop = y; KV.y = y; }, 140); }, { passive: true });
  ensureRange(ds[0], ds.at(-1));
}
akt({ 'k-vidag': () => { KV = null; if (location.hash === '#/kalender/vecka') render($('#view'), []); else go('kalender/vecka'); } });

// ---------- svep och flytta ----------
/** Svep i sidled: en dag, en vecka, en månad eller ett år. */
function svep(el, day, mode) {
  const box = el.firstElementChild; let x = null, y = 0;
  box.addEventListener('touchstart', e => { const t = e.touches[0]; x = e.touches.length === 1 && t.clientX > 24 && !e.target.closest('.k-ar, .m-seg') ? t.clientX : null; y = t.clientY; }, { passive: true });
  box.addEventListener('touchend', e => {
    if (x === null || DRAR) return; const t = e.changedTouches[0], dx = t.clientX - x, dy = Math.abs(t.clientY - y); x = null; if (Math.abs(dx) < 60 || dy > Math.abs(dx) * .6) return;
    const n = dx < 0 ? 1 : -1, d = parseYmd(day), rem = e.target.closest('.k-rem'), ny = mode === 'manad' ? new Date(d.getFullYear(), d.getMonth() + n, 1) : mode === 'ar' ? new Date(d.getFullYear() + n, 0, 1) : addDays(d, n * (rem || mode === 'lista' ? 7 : 1));
    DRAGEN = Date.now(); go(`kalender/${mode}/${ymd(ny)}`);
  }, { passive: true });
}
let DRAR = null, DRAGEN = 0;
/** Håll in en händelse och dra den till en ny tid. Kvart för kvart. */
function flytta(el, day, lo) {
  el.querySelectorAll('[data-flytt]').forEach(b => {
    let T, y0 = 0, a0 = +b.dataset.a, a = a0;
    b.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; T = setTimeout(() => { DRAR = b; b.classList.add('dras'); navigator.vibrate?.(12); }, 380); }, { passive: true });
    b.addEventListener('touchmove', e => { const dy = e.touches[0].clientY - y0; if (DRAR !== b) { if (Math.abs(dy) > 8) clearTimeout(T); return; } e.preventDefault(); a = Math.max(0, Math.min(1440 - +b.dataset.l, a0 + Math.round(dy / PX * 4) * 15)); b.style.top = (a / 60 - lo) * PX + 1 + 'px'; const s = b.querySelector('span'); if (s) s.textContent = min2(a).replace(':', '.'); }, { passive: false });
    const slut = async () => { clearTimeout(T); if (DRAR !== b) return; DRAR = null; DRAGEN = Date.now(); b.classList.remove('dras'); if (a === a0) return; const e = events().find(x => x.id === b.dataset.id && x.start === b.dataset.s) || evs().find(x => x.id === b.dataset.id && x.start === b.dataset.s); if (e) { await moveEvent(e, day, min2(a)); kvitto('Flyttad till ' + min2(a).replace(':', '.')); } };
    b.addEventListener('touchend', slut); b.addEventListener('touchcancel', () => { clearTimeout(T); if (DRAR === b) { DRAR = null; b.classList.remove('dras'); b.style.top = (a0 / 60 - lo) * PX + 1 + 'px'; } });
    b.addEventListener('contextmenu', e => e.preventDefault());
  });
}
