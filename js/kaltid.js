/* KC – kalenderns smarta information och statistik (jan 2027), med Google Kalenders Tidsinsikter som förlaga.
   Räknar på händelserna i de kalendrar som syns och som är Mathias egna. Deltagare, svar och egna färger kommer från Kalender.gs (kalInfo);
   saknas den räknas tiden ändå, men utan personer och mötessorter. Används av både Mac och telefon. */
import { S, api, sources, emit, esc, ymd, parseYmd, addDays, monday, todayStr, hhmm, DAYS, MONTHS, week, cleanTitle, isDateTag, tagColor, cfgProject, evColor, calColorOf, initials, EGEN_FARG, evNyckel, isWorkday } from './core.js';

// ---------- det som Kalender.gs vet ----------
const INFO = new Map(), TACKT = []; let SAKNAS = 0;
/** Googles elva händelsefärger, som de visas i Google Kalender. */
const EV_FARG = { 1: '#7986CB', 2: '#33B679', 3: '#8E24AA', 4: '#E67C73', 5: '#F6BF26', 6: '#F4511E', 7: '#039BE5', 8: '#616161', 9: '#3F51B5', 10: '#0B8043', 11: '#D50000' };
export const infoOf = e => INFO.get(evNyckel(e)) || (e._copies || []).map(x => INFO.get(evNyckel(x))).find(Boolean) || null;
export const harInfo = () => TACKT.length > 0;
export const gsFinns = () => Date.now() - SAKNAS > 36e5;
export const gsSaknas = () => { SAKNAS = Date.now(); };
export const arOkand = err => /okänd action/i.test(err?.message || '');
export async function hamtaInfo(from, to, pa = false) {
  if (!S.data || !gsFinns()) return;
  if (!pa && TACKT.some(([a, b]) => a <= from && b >= to)) return;
  const iv = [ymd(addDays(parseYmd(from), -7)), ymd(addDays(parseYmd(to), 7))]; TACKT.push(iv);
  let nytt = 0;
  await Promise.all(sources().filter(s => !s.native).map(async s => {
    try {
      const r = await api('kalInfo', { from: iv[0], to: iv[1] }, false, s.id);
      (r.info || []).forEach(x => { const k = `${x.c}|${x.i}|${x.s}`, f = EV_FARG[x.k], fore = INFO.get(k); if (JSON.stringify(fore) !== JSON.stringify(x)) { INFO.set(k, x); nytt++; } if (f) EGEN_FARG.set(k, f); else EGEN_FARG.delete(k); });
    } catch (err) { if (arOkand(err)) { if (s.id === 'jobb') gsSaknas(); } const i = TACKT.indexOf(iv); if (i >= 0) TACKT.splice(i, 1); }
  }));
  if (nytt) emit('render');
}
/** Efter ett svar på en inbjudan, så att blocket ändras direkt. */
export function satSvar(e, r) { const k = evNyckel(e), x = INFO.get(k); if (x) { x.r = r; emit('render'); } }

// ---------- räkna ----------
const ARB = [8, 18];
const min = iso => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };
const tag = e => (e.tags || []).find(t => !isDateTag(t) && t !== '#PRIVAT') || '';
const union = l => { let s = 0, slut = -1; l.slice().sort((a, b) => a[0] - b[0]).forEach(([a, b]) => { const x = Math.max(a, slut); if (b > x) { s += b - x; slut = b; } }); return s; };
/** Är kalendern en kollegas? Id:t är då en annan persons adress på samma domän som jobbkalendern (gruppkalendrar, familjens och egna har andra id:n). */
const doman = id => String(id || '').toLowerCase().split('@')[1] || '';
export function kollegas(id) {
  const c = (S.data?.calendars || []).find(x => x.id === id); if (!c?.extra) return false;
  const d = doman(id); return !!d && !/^(gmail|googlemail)\.com$|calendar\.google\.com$/.test(d) && S.data.calendars.some(x => !x.extra && x.id !== id && doman(x.id) === d);
}
/** En dags händelser som räknas: mina kalendrar (inte kollegors, om mötet inte också ligger i en av mina), inte avböjda, inte "ledig" och kortare än åtta timmar (samma gräns som Google). */
export function raknas(list, s) {
  return list.filter(e => e.writable && [e, ...(e._copies || [])].some(x => !kollegas(x.calId)) && !e.allDay && new Date(e.end) - new Date(e.start) < 8 * 36e5).map(e => ({ e, i: infoOf(e) })).filter(({ i }) => !(i && (i.f || i.r === 'declined')))
    .map(({ e, i }) => ({ e, i, a: ymd(new Date(e.start)) < s ? 0 : min(e.start), b: ymd(new Date(e.end)) > s ? 1440 : min(e.end) })).filter(x => x.b > x.a);
}
const fokus = x => x.i?.t === 'focusTime' || /\bfokus(tid)?\b/i.test(x.e.title);
const mote = x => !fokus(x) && (harInfo() ? x.i?.n > 0 && x.i.r !== 'needsAction' : true);
const sort = x => fokus(x) ? 'fokus' : x.i?.r === 'needsAction' ? 'svar' : x.i?.n === 1 ? 'en' : x.i?.n > 1 ? 'flera' : 'eget';
export const SORT = { flera: ['Möten med flera', '#3F51B5'], en: ['Möten på tu man hand', '#039BE5'], fokus: ['Fokustid', '#8E24AA'], svar: ['Inte besvarade', '#F4511E'], eget: ['Utan deltagare', '#8A8A90'] };

/** Allt som sidan visar. dagar = ['2027-01-04', …], pa = s => händelser den dagen. */
export function rakna(dagar, pa) {
  const ut = { tot: 0, mote: 0, arb: 0, ledigt: 0, dagar: [], proj: {}, kal: {}, sort: {}, folk: {}, krock: [], svar: [], lucka: null };
  const t = todayStr(), nu = new Date(), nuM = nu.getHours() * 60 + nu.getMinutes(), lagg = (o, k, m, x) => { (o[k] ||= { m: 0, ...x }).m += m; };
  dagar.forEach(s => {
    const l = raknas(pa(s), s), d = parseYmd(s), m = union(l.map(x => [x.a, x.b]));
    ut.tot += m; ut.mote += union(l.filter(mote).map(x => [x.a, x.b]));
    const del = {}; l.forEach(x => { const n = x.b - x.a, c = evColor(x.e), p = tag(x.e); del[c] = (del[c] || 0) + n;
      lagg(ut.proj, p, n, { namn: p ? cfgProject(p)?.name || p.slice(1) : 'Utan projekt', farg: p ? tagColor(p) : '#8A8A90', href: p ? 'projekt/' + encodeURIComponent(p) : '' });
      lagg(ut.kal, x.e.calId || x.e.cal, n, { namn: x.e.cal, farg: calColorOf({ id: x.e.calId, name: x.e.cal, _src: x.e._src }) });
      lagg(ut.sort, sort(x), n, { namn: SORT[sort(x)][0], farg: SORT[sort(x)][1] });
      if (mote(x)) (x.i?.g || []).filter(g => g[2]).forEach(g => lagg(ut.folk, String(g[0]).toLowerCase(), n, { epost: g[0], namn: g[1] }));
      if (x.i?.r === 'needsAction' && new Date(x.e.end) > nu) ut.svar.push(x.e); });
    ut.dagar.push({ s, m, del });
    if (isWorkday(d)) {
      const i = l.map(x => [Math.max(x.a, ARB[0] * 60), Math.min(x.b, ARB[1] * 60)]).filter(x => x[1] > x[0]), u = union(i); ut.arb += u; ut.ledigt += (ARB[1] - ARB[0]) * 60 - u;
      if (s >= t) { let c = Math.max(ARB[0] * 60, s === t ? Math.ceil(nuM / 15) * 15 : 0); [...i.sort((a, b) => a[0] - b[0]), [ARB[1] * 60, ARB[1] * 60]].forEach(([a, b]) => { if (a - c >= 60 && (!ut.lucka || a - c > ut.lucka.b - ut.lucka.a)) ut.lucka = { s, a: c, b: a }; c = Math.max(c, b); }); }
    }
    if (s >= t) l.forEach((x, i) => l.slice(i + 1).forEach(y => { if (x.a < y.b && y.a < x.b && new Date(x.e.end) > nu) ut.krock.push([x.e, y.e, s]); }));
  });
  return ut;
}
/** Perioden som statistiken gäller: månaden i månadsvyn, annars veckan. Med de tre perioderna före, för snittet. */
export function period(mode, date) {
  const d = parseYmd(date), rad = (a, b) => { const l = []; for (let x = a; x < b; x = addDays(x, 1)) l.push(ymd(x)); return l; };
  if (mode === 'manad' || mode === 'ar') { const m = k => new Date(d.getFullYear(), d.getMonth() + k, 1); return { namn: MONTHS[d.getMonth()], ord: 'månaderna', dagar: rad(m(0), m(1)), fore: [1, 2, 3].map(k => rad(m(-k), m(1 - k))) }; }
  const v = k => addDays(monday(d), 7 * k); return { namn: 'vecka ' + week(d), ord: 'veckorna', dagar: rad(v(0), v(1)), fore: [1, 2, 3].map(k => rad(v(-k), v(1 - k))) };
}
export const tim = m => { m = Math.round(m); const h = Math.floor(m / 60), r = Math.round((m % 60) / 15) * 15; return h < 1 && r < 60 ? `${m} min` : r === 60 ? `${h + 1} tim` : `${h}${({ 15: '¼', 30: '½', 45: '¾' })[r] || ''} tim`; };

// ---------- visa ----------
const kl = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const dagN = s => { const d = parseYmd(s); return s === todayStr() ? 'i dag' : `${DAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`; };
const evA = e => `data-ktev="${esc(e.id)}" data-evs="${esc(e.start)}"`;
export function tidHtml(mode, date, pa, flik = 'proj') {
  const p = period(mode, date), r = rakna(p.dagar, pa), fore = p.fore.map(l => rakna(l, pa)), harFore = fore.some(x => x.tot), info = harInfo();
  const nu = info ? r.mote : r.tot, snitt = fore.reduce((a, x) => a + (info ? x.mote : x.tot), 0) / 3, diff = nu - snitt;
  const jmf = !harFore ? '' : Math.abs(diff) < 30 ? `Som snittet de tre senaste ${p.ord}.` : `${tim(Math.abs(diff))} ${diff > 0 ? 'mer' : 'mindre'} än snittet de tre senaste ${p.ord}.`;
  const max = Math.max(...r.dagar.map(d => Object.values(d.del).reduce((a, b) => a + b, 0)), 240), manad = r.dagar.length > 7;
  const stap = `<div class="kt-st ${manad ? 'man' : ''}" style="--n:${r.dagar.length}">${r.dagar.map(d => `<a href="#/kalender/dag/${d.s}" class="${d.s === todayStr() ? 'idag' : ''}" title="${esc(dagN(d.s))}: ${d.m ? tim(d.m) : 'inget bokat'}"><span>${Object.entries(d.del).map(([c, m]) => `<i style="background:${c};height:${(m / max * 100).toFixed(1)}%"></i>`).join('')}</span><small>${manad ? (parseYmd(d.s).getDay() === 1 ? parseYmd(d.s).getDate() : '') : DAYS[parseYmd(d.s).getDay()][0].toUpperCase()}</small></a>`).join('')}</div>`;
  const FL = [['proj', 'Projekt'], ['kal', 'Kalender'], ...(info ? [['sort', 'Sort']] : [])]; if (!FL.some(f => f[0] === flik)) flik = 'proj';
  const rad = Object.values(r[flik]).sort((a, b) => b.m - a.m), topp = rad[0]?.m || 1;
  const folk = Object.values(r.folk).sort((a, b) => b.m - a.m).slice(0, 5), namn = f => f.namn || f.epost.split('@')[0].replace(/[._]+/g, ' ').replace(/(^|\s)\S/g, x => x.toUpperCase());
  const obs = [...r.krock.slice(0, 3).map(([a, b, s]) => `<button type="button" ${evA(b)}><i class="kr"></i><span><b>Krock ${esc(dagN(s))}</b>${esc(cleanTitle(a.title))} och ${esc(cleanTitle(b.title))}</span></button>`),
    ...r.svar.slice(0, 3).map(e => `<button type="button" ${evA(e)}><i class="sv"></i><span><b>Väntar på ditt svar</b>${esc(cleanTitle(e.title))}, ${esc(dagN(ymd(new Date(e.start))))} ${hhmm(e.start)}</span></button>`),
    r.lucka ? `<button type="button" data-ktlucka="${r.lucka.s}|${r.lucka.a}|${r.lucka.b}"><i class="lu"></i><span><b>Längsta lediga luckan</b>${esc(dagN(r.lucka.s))} ${kl(r.lucka.a)}–${kl(r.lucka.b)}, ${tim(r.lucka.b - r.lucka.a)}</span></button>` : ''].filter(Boolean);
  if (!r.tot) return `<div class="ktb"><p class="kt-tom">Inget bokat ${mode === 'manad' || mode === 'ar' ? 'i' : 'under'} ${esc(p.namn)}.</p>${obs.length ? `<div class="kt-obs">${obs.join('')}</div>` : ''}</div>`;
  return `<div class="ktb"><div class="kt-h"><b>${tim(nu)}</b><span>${info ? 'i möten' : 'bokat'} ${mode === 'manad' || mode === 'ar' ? 'i' : ''} ${esc(p.namn)}</span></div>${jmf ? `<p class="kt-j">${jmf}</p>` : ''}
    ${stap}
    <dl class="kt-nt"><div><dt>Bokat</dt><dd>${tim(r.tot)}</dd></div><div><dt>Ledigt vardagar ${ARB[0]}–${ARB[1]}</dt><dd>${tim(r.ledigt)}</dd></div></dl>
    ${obs.length ? `<h4>Att se över</h4><div class="kt-obs">${obs.join('')}</div>` : ''}
    <div class="kt-fl" role="group" aria-label="Dela upp tiden efter">${FL.map(([k, l]) => `<button type="button" data-ktflik="${k}" class="${k === flik ? 'on' : ''}" aria-pressed="${k === flik}">${l}</button>`).join('')}</div>
    <ul class="kt-l">${rad.slice(0, 7).map(x => `<li style="--c:${x.farg}">${x.href ? `<a href="#/${x.href}">` : '<div>'}<span>${esc(x.namn)}</span><em>${tim(x.m)}</em><i style="width:${Math.max(2, x.m / topp * 100).toFixed(1)}%"></i>${x.href ? '</a>' : '</div>'}</li>`).join('')}</ul>
    ${folk.length ? `<h4>Du träffar mest</h4><ul class="kt-f">${folk.map(f => `<li title="${esc(f.epost)}"><span class="hd-av" style="--ac:${tagColor('p:' + f.epost)}">${esc(initials(namn(f)))}</span><b>${esc(namn(f))}</b><em>${tim(f.m)}</em></li>`).join('')}</ul>` : ''}</div>`;
}
