/* KC – vädret: platsen, hämtningen, rutorna i Idag och väderrutan med timmar, 14 dagar, sol upp och sol ner.
   Prognosen kommer från Open-Meteo (ingen nyckel). Koordinaterna avrundas till ungefär en kilometer innan de skickas.
   Vilken knapp som helst med data-vader öppnar väderrutan, med data-vader="ÅÅÅÅ-MM-DD" på en viss dag. */
import { S, store, emit, esc, WX, DAYS, MONTHS, todayStr, parseYmd, hasApple, native } from './core.js';
import { svg, ic, cap, blad } from './mob/bas.js';
import { VI } from './mob/ikon.js';

// ---------- platsen ----------
/* vader_plats: lage 'min' (enhetens plats) eller 'vald', min {lat, lon, name, t}, vald {lat, lon, name}, senaste [de valda].
   Sparas per enhet, för telefonen och datorn kan vara på olika ställen. */
const HEM = { lat: 59.33, lon: 18.07, name: 'Stockholm' };
const P = () => ({ lage: 'min', senaste: [], ...store.get('vader_plats', {}) });
const spara = x => store.set('vader_plats', { ...P(), ...x });
const hem = () => S.data?.weather || HEM;
/** Platsen vädret galler. sort: 'min', 'vald' eller 'hem' (enhetens plats är inte känd). */
export function plats() {
  const p = P();
  if (p.lage === 'vald' && p.vald) return { ...p.vald, sort: 'vald' };
  return p.min ? { ...p.min, sort: 'min' } : { ...hem(), sort: 'hem' };
}
/* Närmaste ort räknas ut här, så att platsen inte skickas till ännu en tjänst. I appen ger telefonen eller datorn namnet. */
const ORTER = 'Stockholm,59.33,18.07;Göteborg,57.71,11.97;Malmö,55.61,13.0;Uppsala,59.86,17.64;Västerås,59.62,16.55;Örebro,59.27,15.21;Linköping,58.41,15.62;Helsingborg,56.05,12.69;Jönköping,57.78,14.16;Norrköping,58.59,16.18;Lund,55.71,13.19;Umeå,63.83,20.26;Gävle,60.67,17.14;Borås,57.72,12.94;Södertälje,59.2,17.63;Eskilstuna,59.37,16.51;Halmstad,56.67,12.86;Växjö,56.88,14.81;Karlstad,59.38,13.5;Sundsvall,62.39,17.31;Östersund,63.18,14.64;Trollhättan,58.28,12.29;Luleå,65.58,22.15;Kalmar,56.66,16.36;Falun,60.6,15.63;Kristianstad,56.03,14.15;Karlskrona,56.16,15.59;Skövde,58.39,13.85;Uddevalla,58.35,11.94;Varberg,57.11,12.25;Nyköping,58.75,17.01;Oxelösund,58.67,17.1;Trosa,58.9,17.55;Gnesta,59.05,17.31;Flen,59.06,16.59;Katrineholm,59.0,16.21;Strängnäs,59.38,17.03;Mariefred,59.26,17.22;Enköping,59.64,17.08;Norrtälje,59.76,18.7;Nynäshamn,58.9,17.95;Visby,57.64,18.3;Motala,58.54,15.04;Västervik,57.76,16.64;Oskarshamn,57.26,16.45;Kiruna,67.86,20.23;Gällivare,67.13,20.65;Skellefteå,64.75,20.95;Piteå,65.32,21.48;Örnsköldsvik,63.29,18.72;Härnösand,62.63,17.94;Sollefteå,63.17,17.27;Hudiksvall,61.73,17.11;Söderhamn,61.3,17.06;Bollnäs,61.35,16.39;Mora,61.01,14.54;Borlänge,60.49,15.44;Ludvika,60.15,15.19;Avesta,60.14,16.16;Sala,59.92,16.61;Köping,59.51,15.99;Arboga,59.39,15.84;Karlskoga,59.33,14.52;Kristinehamn,59.31,14.11;Arvika,59.66,12.59;Säffle,59.13,12.93;Åmål,59.05,12.7;Mariestad,58.71,13.82;Lidköping,58.51,13.16;Falköping,58.17,13.55;Alingsås,57.93,12.53;Kungsbacka,57.49,12.08;Falkenberg,56.91,12.49;Ängelholm,56.24,12.86;Landskrona,55.87,12.83;Trelleborg,55.38,13.16;Ystad,55.43,13.82;Simrishamn,55.56,14.35;Hässleholm,56.16,13.77;Ljungby,56.83,13.94;Värnamo,57.19,14.04;Nässjö,57.65,14.7;Vetlanda,57.43,15.08;Tranås,58.04,14.98;Mjölby,58.33,15.12;Finspång,58.71,15.77;Ronneby,56.21,15.28;Karlshamn,56.17,14.86;Strömstad,58.94,11.17;Lysekil,58.27,11.44;Åre,63.4,13.08;Sveg,62.03,14.37;Arvidsjaur,65.59,19.17;Lycksele,64.6,18.67;Vilhelmina,64.62,16.66;Märsta,59.62,17.85;Vallentuna,59.53,18.08;Åkersberga,59.48,18.3;Gustavsberg,59.33,18.39;Tumba,59.2,17.83;Nacka,59.31,18.16;Solna,59.36,18.0;Köpenhamn,55.68,12.57;Oslo,59.91,10.75;Helsingfors,60.17,24.94';
export function narmasteOrt(lat, lon) {
  let b = null;
  for (const o of ORTER.split(';')) { const [n, a, c] = o.split(','), km = Math.hypot((a - lat) * 111.2, (c - lon) * 111.2 * Math.cos(lat * Math.PI / 180)); if (!b || km < b.km) b = { n, km }; }
  return b.km <= 12 ? b.n : b.km <= 35 ? 'Nära ' + b.n : 'Min plats';
}
/** Kända orter som börjar på det skrivna. Söktjänsten hittar annars bara hela namn. */
export const kanda = q => ORTER.split(';').map(o => o.split(',')).filter(o => o[0].toLowerCase().startsWith(q.toLowerCase())).slice(0, 4).map(([name, lat, lon]) => ({ name, lat: +lat, lon: +lon, sub: '' }));
const r2 = x => Math.round(x * 100) / 100;
const medTid = (p, ms) => Promise.race([p, new Promise((_, nej) => setTimeout(() => nej(new Error('tid')), ms))]);
let HITTAR = null;
/** Hämtar enhetens plats. fraga = någon tryckte, då får webbläsaren fråga om lov. Ger '' eller vad som gick fel. */
function hittaPlats(fraga) { return HITTAR ||= _hitta(fraga).finally(() => { HITTAR = null; }); }
async function _hitta(fraga) {
  const klar = (lat, lon, name) => { spara({ min: { lat: r2(lat), lon: r2(lon), name: name || narmasteOrt(lat, lon), t: Date.now() } }); return ''; };
  if (hasApple()) {
    try { const r = await medTid(native('plats'), fraga ? 45e3 : 20e3); if (r.nekad) return 'nekad'; if (r.lat != null) return klar(r.lat, r.lon, r.name); } catch { /* äldre app utan plats: prova webbens */ }
  }
  if (!navigator.geolocation) return 'saknas';
  if (!fraga) { const s = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => null); if (s?.state !== 'granted') return 'ofragad'; }
  return new Promise(ja => navigator.geolocation.getCurrentPosition(
    x => ja(klar(x.coords.latitude, x.coords.longitude)),
    e => ja(e.code === 1 ? 'nekad' : 'saknas'), { maximumAge: 15 * 60e3, timeout: 15e3 }));
}
const FEL = {
  nekad: 'KC får inte använda din plats. Slå på det under Platstjänster i systemets inställningar, eller sök en ort.',
  saknas: 'Platsen gick inte att hämta just nu. Sök en ort i stället.',
};

// ---------- hämtningen ----------
const kl = s => s ? s.slice(11, 16).replace(':', '.') : '';
/** Open-Meteos svar till KC:s form. days börjar alltid med i dag. Ren funktion. */
export function tolka(j, pl, t = Date.now()) {
  const d = j.daily, c = j.current, h = j.hourly;
  // Polarnatt och midnattssol ger inga riktiga klockslag.
  const alla = d.time.map((date, i) => { const l = d.daylight_duration[i], sol = l > 0 && l < 86400; return { date, max: d.temperature_2m_max[i], min: d.temperature_2m_min[i], code: d.weather_code[i], regn: d.precipitation_probability_max[i], vind: d.wind_speed_10m_max[i], dag: l, upp: sol ? kl(d.sunrise[i]) : '', ner: sol ? kl(d.sunset[i]) : '' }; });
  const idag = new Date(t + j.utc_offset_seconds * 1000).toISOString().slice(0, 10), n = Math.max(0, alla.findIndex(x => x.date === idag));
  const days = alla.slice(n);
  return { v: 2, t, lat: pl.lat, lon: pl.lon, place: pl.name, off: j.utc_offset_seconds, temp: c.temperature_2m, code: c.weather_code, ljus: !!c.is_day, kanns: c.apparent_temperature, vind: c.wind_speed_10m, byar: c.wind_gusts_10m, max: days[0].max, min: days[0].min, igar: alla[n - 1]?.dag ?? null, days,
    tim: h.time.map((x, i) => [x.slice(0, 13), Math.round(h.temperature_2m[i]), h.weather_code[i], h.is_day[i], h.precipitation_probability[i] ?? 0]).filter(x => x[0] >= idag) };
}
let HAMTAR = '', FELT = false;
/** Hämtar vädret om det är äldre än en halvtimme eller galler en annan plats. */
export async function weather(tvinga = false) {
  const p = P();
  if (p.lage === 'min' && (!p.min || Date.now() - p.min.t > 20 * 60e3)) hittaPlats(false).then(f => { if (!f) hamta(); });
  return hamta(tvinga);
}
async function hamta(tvinga) {
  const pl = plats(), w = S.weather, nyckel = `${pl.lat},${pl.lon}`;
  if (pl.sort === 'hem' && !S.data) return;
  const samma = w && w.lat === pl.lat && w.lon === pl.lon;
  if (samma && w.place !== pl.name) { w.place = pl.name; store.set('weather', w); rita(); }
  if (!tvinga && samma && Date.now() - w.t < 30 * 60e3 || HAMTAR === nyckel) return;
  HAMTAR = nyckel;
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${pl.lat}&longitude=${pl.lon}&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,wind_gusts_10m&hourly=temperature_2m,weather_code,is_day,precipitation_probability&daily=temperature_2m_max,temperature_2m_min,weather_code,sunrise,sunset,daylight_duration,precipitation_probability_max,wind_speed_10m_max&wind_speed_unit=ms&timezone=auto&past_days=1&forecast_days=14`);
    if (!r.ok) throw new Error(r.status);
    const ny = tolka(await r.json(), pl), nu = plats();
    if (nu.lat !== pl.lat || nu.lon !== pl.lon) return;   // platsen byttes under tiden, nästa hämtning är redan på väg
    FELT = false; S.weather = ny; store.set('weather', ny);
  } catch { FELT = true; } finally { if (HAMTAR === nyckel) HAMTAR = ''; }
  rita();
}
let RITA = null;   // den öppna väderrutan
const rita = () => { RITA?.(); emit('render'); };

// ---------- delar som används på flera ställen ----------
export const grad = x => `${Math.round(x) < 0 ? '−' : ''}${Math.abs(Math.round(x))}°`;
const sort = (c, ljus = true) => c === 0 ? (ljus ? 'sol' : 'natt') : c <= 2 ? (ljus ? 'halv' : 'halvnatt') : c === 3 ? 'moln' : c <= 48 ? 'dimma' : c <= 67 ? 'regn' : c <= 77 ? 'sno' : c <= 82 ? 'regn' : c <= 86 ? 'sno' : 'aska';
export const vikon = (c, s = 24, ljus = true) => `<i class="vd-i" aria-hidden="true">${svg(VI[sort(c, ljus)], s, 1.7)}</i>`;
const solI = (upp, s = 20) => `<i class="vd-i vd-sol" aria-hidden="true">${svg(VI[upp ? 'upp' : 'ner'], s, 1.8)}</i>`;
/** Dagarna från och med i dag. Sparat väder kan vara gammalt. */
const dagar = () => (S.weather?.days || []).filter(x => x.date >= todayStr());
const platsNamn = () => S.weather?.place || plats().name;
const solText = d => d?.upp ? `<span>${solI(1)}<span>Sol upp <b>${d.upp}</b></span></span><span>${solI(0)}<span>Sol ner <b>${d.ner}</b></span></span>` : d?.dag === 0 ? '<span>Solen går inte upp i dag</span>' : d?.dag >= 86400 ? '<span>Solen går inte ner i dag</span>' : '';
const vdag = s => cap(DAYS[parseYmd(s).getDay()].slice(0, 3));
/** Klockslaget på platsen, "ÅÅÅÅ-MM-DDTTT:MM". */
const nuDar = () => new Date(Date.now() + (S.weather?.off ?? -new Date().getTimezoneOffset() * 60) * 1000).toISOString().slice(0, 16);
/** Timmarna för en dag, eller de närmaste 24 för i dag. Solens upp- och nedgång ligger på sin plats bland dem. */
export function timmar(w, dag, nu) {
  const idag = dag === nu.slice(0, 10), t = (w.tim || []).filter(x => idag ? x[0] >= nu.slice(0, 13) : x[0].startsWith(dag)).slice(0, 24);
  if (!t.length) return [];
  const ut = t.map((x, i) => ({ k: x[0] + ':00', tid: idag && !i ? 'Nu' : x[0].slice(11), temp: x[1], code: x[2], ljus: !!x[3], regn: x[4] }));
  const fran = idag ? nu : t[0][0], till = t[t.length - 1][0] + ':59';
  w.days.forEach(d => [['upp', 1], ['ner', 0]].forEach(([f, u]) => { const k = d[f] && `${d.date}T${d[f].replace('.', ':')}`; if (k && k > fran && k < till) ut.push({ k, tid: d[f], sol: u ? 'upp' : 'ner' }); }));
  return ut.sort((a, b) => a.k < b.k ? -1 : a.k > b.k ? 1 : a.sol ? 1 : -1);
}
const timRad = l => l.map(x => x.sol ? `<span class="vd-t sol"><small>${x.tid}</small>${solI(x.sol === 'upp', 24)}<em></em><b>${x.sol === 'upp' ? 'Upp' : 'Ner'}</b></span>` : `<span class="vd-t"><small>${x.tid}</small>${vikon(x.code, 24, x.ljus)}<em>${x.regn >= 10 ? x.regn + ' %' : ''}</em><b>${grad(x.temp)}</b></span>`).join('');

/** Rutan i Idag på Mac. z = s, m eller l. */
export function macRuta(z) {
  const w = S.weather, l = dagar(); if (!w || !l.length) return FELT ? '<p class="mk-tom">Vädret gick inte att hämta. KC provar igen nästa gång du öppnar det.</p>' : '';
  return `<button type="button" class="vd vd-ruta" data-vader aria-label="Öppna vädret för ${esc(platsNamn())}"><span class="vd-nu">${vikon(w.code, 40, w.ljus !== false)}<b>${grad(w.temp)}</b><span><b>${esc(WX(w.code))}</b><small>${grad(l[0].min)} till ${grad(l[0].max)}${w.kanns != null ? `, känns som ${grad(w.kanns)}` : ''}</small></span></span>
    ${solText(l[0]) ? `<span class="vd-solr">${solText(l[0])}</span>` : ''}${z === 's' ? '' : `<span class="vd-tr">${timRad(timmar(w, nuDar().slice(0, 10), nuDar()).slice(0, 6))}</span>`}
    ${z === 'l' ? `<span class="vd-5">${l.slice(1, 6).map(x => `<span><small>${vdag(x.date)}</small>${vikon(x.code, 24)}<b>${grad(x.max)}</b><em>${grad(x.min)}</em></span>`).join('')}</span>` : ''}</button>`;
}
/** Platsen i rubriken på Mac-rutan. */
export const macPlats = () => S.weather ? `<button type="button" class="id-l vd-ort" data-vader="plats" title="Byt plats">${esc(platsNamn())}</button>` : '';
/** Kortet i Idag på iPhone: fem dagar, sol upp, sol ner och platsen. */
export function mobKort() {
  const l = dagar().slice(0, 5); if (l.length < 2) return '';
  return `<button type="button" class="m-kort vd vd-kort" data-vader aria-label="Öppna vädret för ${esc(platsNamn())}"><span class="i-vad">${l.map((x, i) => `<div><small>${i ? vdag(x.date) : 'I dag'}</small>${vikon(x.code, 30)}<b>${grad(x.max)}</b><em>${grad(x.min)}</em><span class="i-dold">${WX(x.code)}</span></div>`).join('')}</span>${solText(l[0]) ? `<span class="vd-solr">${solText(l[0])}</span>` : ''}<span class="vd-ort2"><span>${esc(platsNamn())}</span>${ic('chev', 16)}</span></button>`;
}

// ---------- väderrutan ----------
/** Solens bana över dagen. Pricken visar var solen är nu, bara för i dag. */
function bana(d, nu) {
  if (!d.upp) return '';
  const m = s => +s.slice(0, 2) * 60 + +s.slice(3, 5), a = m(d.upp), b = m(d.ner), n = nu ? (m(nu.slice(11)) - a) / (b - a) : -1, uppe = n >= 0 && n <= 1;
  const pt = k => [20 + 260 * k, 62 - 50 * Math.sin(Math.PI * k)], linje = (x, y) => Array.from({ length: 41 }, (_, i) => pt(x + (y - x) * i / 40).map(v => v.toFixed(1)).join(',')).join(' ');
  const [x, y] = uppe ? pt(n) : [0, 0];
  return `<svg class="vd-bana" viewBox="0 0 300 74" aria-hidden="true"><path d="M4 62H296" class="h"/><polyline points="${linje(0, 1)}" class="b"/>${uppe ? `<polyline points="${linje(0, n)}" class="g"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7"/>` : ''}</svg>`;
}
const langd = s => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} tim${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };
function jamfor(d, fore) {
  if (fore == null || d.dag == null) return ''; const m = Math.round((d.dag - fore) / 60);
  return m ? `, ${Math.abs(m)} min ${m > 0 ? 'längre' : 'kortare'} än dagen före` : ', lika lång som dagen före';
}
function prognos(vald) {
  const w = S.weather, nu = nuDar(), l = (w?.days || []).filter(x => x.date >= nu.slice(0, 10));
  if (!w?.v || !l.length) return `<p class="vd-tom">${FELT ? 'Vädret gick inte att hämta. Kontrollera nätet och försök igen.' : 'Hämtar vädret …'}</p>${FELT ? '<button type="button" class="m-btn" data-v="igen">Försök igen</button>' : ''}`;
  const d = l.find(x => x.date === vald) || l[0], idag = d.date === nu.slice(0, 10), i = w.days.indexOf(d), dt = parseYmd(d.date);
  const lo = Math.min(...l.map(x => x.min)), hi = Math.max(...l.map(x => x.max)), sp = Math.max(1, hi - lo);
  const rubrik = idag ? 'I dag' : `${cap(DAYS[dt.getDay()])} ${dt.getDate()} ${MONTHS[dt.getMonth()]}`, tim = timmar(w, d.date, nu);
  return `<section class="vd-topp">${vikon(idag ? w.code : d.code, 56, !idag || w.ljus)}<div class="vd-stor">${idag ? grad(w.temp) : grad(d.max)}</div><div><b>${esc(WX(idag ? w.code : d.code))}</b><p>${idag ? `Känns som ${grad(w.kanns)}. ${grad(d.min)} till ${grad(d.max)} i dag.` : `Lägst ${grad(d.min)}. ${rubrik}.`}</p><p>${idag ? `Vind ${Math.round(w.vind)} m/s, byar ${Math.round(w.byar)}.` : `Vind upp till ${Math.round(d.vind)} m/s.`}${d.regn >= 10 ? ` ${d.regn} % risk för nederbörd.` : ''}</p></div></section>
    <section class="vd-box"><h3>${rubrik}, solen</h3>${d.upp ? `${bana(d, idag ? nu : '')}<div class="vd-tv"><div><small>Sol upp</small><b>${d.upp}</b></div><div><small>Sol ner</small><b>${d.ner}</b></div></div><p>Ljust i ${langd(d.dag)}${jamfor(d, i ? w.days[i - 1].dag : w.igar)}.</p>` : `<p>${d.dag ? 'Midnattssol. Solen går inte ner.' : 'Polarnatt. Solen går inte upp.'}</p>`}</section>
    ${tim.length ? `<section class="vd-box"><h3>Timme för timme</h3><div class="vd-tr rulla" tabindex="0" aria-label="Timme för timme">${timRad(tim)}</div></section>` : ''}
    <section class="vd-box"><h3>14 dagar</h3><div class="vd-dl">${l.map(x => `<button type="button" data-dag="${x.date}" class="${x === d ? 'on' : ''}" aria-pressed="${x === d}" aria-label="${x.date === nu.slice(0, 10) ? 'I dag' : `${DAYS[parseYmd(x.date).getDay()]} ${parseYmd(x.date).getDate()} ${MONTHS[parseYmd(x.date).getMonth()]}`}, ${WX(x.code)}, ${grad(x.min)} till ${grad(x.max)}"><span>${x.date === nu.slice(0, 10) ? 'I dag' : `${vdag(x.date)} ${parseYmd(x.date).getDate()}`}</span>${vikon(x.code, 24)}<em>${x.regn >= 10 ? x.regn + ' %' : ''}</em><small>${grad(x.min)}</small><i class="vd-st"><i style="left:${((x.min - lo) / sp * 100).toFixed(1)}%;right:${((hi - x.max) / sp * 100).toFixed(1)}%"></i></i><b>${grad(x.max)}</b></button>`).join('')}</div></section>
    <p class="vd-fot">Från Open-Meteo, hämtat ${new Date(w.t).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }).replace(':', '.')}${FELT ? '. Det gick inte att hämta nytt just nu' : ''}.</p>`;
}
const ortRad = (attr, namn, sub, on, i = '') => `<button type="button" ${attr} class="${on ? 'on' : ''}">${i}<span><b>${esc(namn)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>${on ? ic('bock', 20, 2.2) : ''}</button>`;
const PIL = svg('<path d="M20 4L3.5 11l7 2.5L13 20.5z"/>', 20, 1.8);
function platslista(traffar, medd) {
  const p = P(), nu = plats(), ar = x => nu.sort === 'vald' && nu.lat === x.lat && nu.lon === x.lon;
  if (traffar) return (traffar.length ? traffar.map((x, i) => ortRad(`data-traff="${i}"`, x.name, x.sub, ar(x))).join('') : `<p class="vd-tom">${esc(medd || 'Hittar ingen ort med det namnet.')}</p>`);
  const h = hem(), fler = p.senaste.filter(x => x.name !== h.name);
  return `${ortRad('data-min', 'Min plats', medd || (p.min ? `${p.min.name}, följer med dig` : 'Följer med dig'), p.lage === 'min' && nu.sort === 'min', `<i class="vd-pil">${PIL}</i>`)}${ortRad('data-hem', h.name, 'Hemma', ar(h) || nu.sort === 'hem')}${fler.map(x => ortRad(`data-sen="${p.senaste.indexOf(x)}"`, x.name, x.sub || '', ar(x))).join('')}`;
}
export function oppnaVader(start = '') {
  if (document.querySelector('dialog.vd-blad[open]')) return;
  let valjer = start === 'plats', dag = valjer ? '' : start;
  weather();
  blad('<header class="vd-h"></header><div class="vd-in"></div>', { cls: 'vd vd-blad', bind: d => {
    const H = d.querySelector('.vd-h'), I = d.querySelector('.vd-in'), bl = d.querySelector('.m-blin'); let traffar = null, medd = '', nr = 0, vanta;
    const lista = () => { const x = I.querySelector('.vd-pl'); if (x) x.innerHTML = platslista(traffar, medd); };
    const visa = (topp = true) => {
      const pl = plats();
      H.innerHTML = valjer ? `<button type="button" class="vd-k" data-v="bak" aria-label="Tillbaka till vädret">${ic('back', 22)}</button><h2>Byt plats</h2><button type="button" class="vd-k" data-v="stang" aria-label="Stäng">${svg('<path d="M6 6l12 12M18 6L6 18"/>', 20, 2)}</button>`
        : `<h2><button type="button" data-v="plats" aria-label="Byt plats, nu ${esc(pl.name)}">${pl.sort === 'min' ? `<i class="vd-pil">${PIL}</i>` : ''}<span>${esc(pl.name)}</span><em>Byt plats</em></button></h2><button type="button" class="vd-k" data-v="stang" aria-label="Stäng">${svg('<path d="M6 6l12 12M18 6L6 18"/>', 20, 2)}</button>`;
      const rx = I.querySelector('.rulla')?.scrollLeft || 0;
      I.innerHTML = valjer ? '<input type="search" class="vd-sok" placeholder="Sök ort" aria-label="Sök ort" autocomplete="off" autocorrect="off" enterkeyhint="search"><div class="vd-pl"></div>' : prognos(dag);
      if (valjer) { lista(); const s = I.querySelector('input'); s.oninput = () => sok(s.value.trim()); if (!matchMedia('(pointer: coarse)').matches) s.focus(); }
      else if (!topp) { const r = I.querySelector('.rulla'); if (r) r.scrollLeft = rx; }
      if (topp) bl.scrollTop = 0;
    };
    const sok = q => {
      clearTimeout(vanta); const n = ++nr; medd = ''; if (q.length < 2) { traffar = null; return lista(); }
      const nara = kanda(q); if (nara.length) { traffar = nara; lista(); }
      vanta = setTimeout(async () => {
        try {
          const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=sv`), j = await r.json(); if (n !== nr) return;
          const svar = (j.results || []).sort((x, y) => (y.country_code === 'SE') - (x.country_code === 'SE') || (y.population || 0) - (x.population || 0)).map(x => ({ name: x.name, lat: r2(x.latitude), lon: r2(x.longitude), sub: [...new Set([x.admin2, x.admin1, x.country])].filter(y => y && y !== x.name).slice(-2).join(', ') }));
          traffar = [...nara, ...svar.filter(x => !nara.some(y => y.name === x.name && Math.abs(y.lat - x.lat) < .3))].slice(0, 8);
        } catch { if (n !== nr) return; traffar = nara; medd = 'Sökningen gick inte fram. Kontrollera nätet och försök igen.'; }
        lista();
      }, 250);
    };
    const tillbaka = () => { valjer = false; traffar = null; medd = ''; dag = ''; visa(); emit('render'); };
    const valj = x => { const o = { name: x.name, lat: x.lat, lon: x.lon, ...(x.sub ? { sub: x.sub } : {}) }; spara({ lage: 'vald', vald: o, senaste: [o, ...P().senaste.filter(y => y.lat !== o.lat || y.lon !== o.lon)].slice(0, 6) }); bytt(); };
    const bytt = () => { if (!galler()) S.weather = null; tillbaka(); hamta(); };
    const galler = () => { const p = plats(); return S.weather?.lat === p.lat && S.weather?.lon === p.lon; };
    d.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return; const s = b.dataset;
      if (s.v === 'stang') return d.close();
      if (s.v === 'plats') { valjer = true; return visa(); }
      if (s.v === 'bak') return tillbaka();
      if (s.v === 'igen') { FELT = false; visa(); return hamta(true); }
      if (s.dag) { dag = s.dag; return visa(); }
      if (s.traff) return valj(traffar[+s.traff]);
      if (s.sen) return valj(P().senaste[+s.sen]);
      if ('hem' in s) { const h = hem(); return valj({ name: h.name, lat: h.lat, lon: h.lon }); }
      if ('min' in s) { const n = nr; medd = 'Söker din plats …'; lista(); const f = await hittaPlats(true); if (n !== nr || !valjer || !d.open) return; if (f) { medd = FEL[f] || FEL.saknas; return lista(); } spara({ lage: 'min' }); bytt(); }
    };
    RITA = () => { if (!valjer) visa(false); };
    d.addEventListener('close', () => { RITA = null; clearTimeout(vanta); });
    visa();
  } });
}
document.addEventListener('click', e => { const b = e.target.closest?.('[data-vader]'); if (!b) return; e.preventDefault(); e.stopPropagation(); oppnaVader(b.dataset.vader); }, true);
