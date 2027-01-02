/* KC – vädret: platsen, hämtningen, rutorna i Idag och väderrutan med timmar, 14 dagar, sol upp och sol ner.
   SMHI och Yr visas sida vid sida eller var för sig. Open-Meteo är reserv när ingen av dem går. Ingen kräver nyckel. Koordinaterna avrundas till ungefär en kilometer innan de skickas.
   Vilken knapp som helst med data-vader öppnar väderrutan, med data-vader="ÅÅÅÅ-MM-DD" på en viss dag. */
import { S, store, emit, esc, WX, DAYS, MONTHS, todayStr, parseYmd, hasApple, native } from './core.js';
import { svg, ic, cap, blad } from './mob/bas.js';
import { VI } from './mob/ikon.js';
import { ljuset, soltid, utc, klock, streck } from './sol.js';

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
  return p.min ? { ...p.min, sort: 'min' } : { tz: 'Europe/Stockholm', ...hem(), sort: 'hem' };
}
/* Närmaste ort räknas ut här, så att platsen inte skickas till ännu en tjänst. I appen ger telefonen eller datorn namnet. */
const ORTER = 'Stockholm,59.33,18.07;Göteborg,57.71,11.97;Malmö,55.61,13.0;Uppsala,59.86,17.64;Västerås,59.62,16.55;Örebro,59.27,15.21;Linköping,58.41,15.62;Helsingborg,56.05,12.69;Jönköping,57.78,14.16;Norrköping,58.59,16.18;Lund,55.71,13.19;Umeå,63.83,20.26;Gävle,60.67,17.14;Borås,57.72,12.94;Södertälje,59.2,17.63;Eskilstuna,59.37,16.51;Halmstad,56.67,12.86;Växjö,56.88,14.81;Karlstad,59.38,13.5;Sundsvall,62.39,17.31;Östersund,63.18,14.64;Trollhättan,58.28,12.29;Luleå,65.58,22.15;Kalmar,56.66,16.36;Falun,60.6,15.63;Kristianstad,56.03,14.15;Karlskrona,56.16,15.59;Skövde,58.39,13.85;Uddevalla,58.35,11.94;Varberg,57.11,12.25;Nyköping,58.75,17.01;Oxelösund,58.67,17.1;Trosa,58.9,17.55;Gnesta,59.05,17.31;Flen,59.06,16.59;Katrineholm,59.0,16.21;Strängnäs,59.38,17.03;Mariefred,59.26,17.22;Enköping,59.64,17.08;Norrtälje,59.76,18.7;Nynäshamn,58.9,17.95;Visby,57.64,18.3;Motala,58.54,15.04;Västervik,57.76,16.64;Oskarshamn,57.26,16.45;Kiruna,67.86,20.23;Gällivare,67.13,20.65;Skellefteå,64.75,20.95;Piteå,65.32,21.48;Örnsköldsvik,63.29,18.72;Härnösand,62.63,17.94;Sollefteå,63.17,17.27;Hudiksvall,61.73,17.11;Söderhamn,61.3,17.06;Bollnäs,61.35,16.39;Mora,61.01,14.54;Borlänge,60.49,15.44;Ludvika,60.15,15.19;Avesta,60.14,16.16;Sala,59.92,16.61;Köping,59.51,15.99;Arboga,59.39,15.84;Karlskoga,59.33,14.52;Kristinehamn,59.31,14.11;Arvika,59.66,12.59;Säffle,59.13,12.93;Åmål,59.05,12.7;Mariestad,58.71,13.82;Lidköping,58.51,13.16;Falköping,58.17,13.55;Alingsås,57.93,12.53;Kungsbacka,57.49,12.08;Falkenberg,56.91,12.49;Ängelholm,56.24,12.86;Landskrona,55.87,12.83;Trelleborg,55.38,13.16;Ystad,55.43,13.82;Simrishamn,55.56,14.35;Hässleholm,56.16,13.77;Ljungby,56.83,13.94;Värnamo,57.19,14.04;Nässjö,57.65,14.7;Vetlanda,57.43,15.08;Tranås,58.04,14.98;Mjölby,58.33,15.12;Finspång,58.71,15.77;Ronneby,56.21,15.28;Karlshamn,56.17,14.86;Strömstad,58.94,11.17;Lysekil,58.27,11.44;Åre,63.4,13.08;Sveg,62.03,14.37;Arvidsjaur,65.59,19.17;Lycksele,64.6,18.67;Vilhelmina,64.62,16.66;Märsta,59.62,17.85;Vallentuna,59.53,18.08;Åkersberga,59.48,18.3;Gustavsberg,59.33,18.39;Tumba,59.2,17.83;Nacka,59.31,18.16;Solna,59.36,18.0;Köpenhamn,55.68,12.57;Oslo,59.91,10.75;Helsingfors,60.17,24.94';
export function narmasteOrt(lat, lon) {
  let b = null;
  for (const o of ORTER.split(';')) { const [n, a, c] = o.split(','), km = Math.hypot((a - lat) * 111.2, (c - lon) * 111.2 * Math.cos(lat * Math.PI / 180)); if (!b || km < b.km) b = { n, km }; }
  return b.km <= 12 ? b.n : b.km <= 35 ? 'Nära ' + b.n : 'Min plats';
}
/** Kända orter som börjar på det skrivna. Söktjänsten hittar annars bara hela namn. */
export const kanda = q => ORTER.split(';').map(o => o.split(',')).filter(o => o[0].toLowerCase().startsWith(q.toLowerCase())).slice(0, 4).map(([name, lat, lon]) => ({ name, lat: +lat, lon: +lon, sub: '', tz: name === 'Helsingfors' ? 'Europe/Helsinki' : 'Europe/Stockholm' }));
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

// ---------- källorna ----------
/* Varje källa ger samma form som tolka() nedan. */
export const KALLOR = { smhi: ['SMHI', 'https://www.smhi.se/'], yr: ['Yr', 'https://www.yr.no/'], om: ['Open-Meteo', 'https://open-meteo.com/'] };
/** Vad väderrutan visar: 'bada', 'smhi' eller 'yr'. */
const visas = () => ['bada', 'smhi', 'yr'].includes(store.get('vader_visa', '')) ? store.get('vader_visa', '') : 'bada';
/** Källan som styr Idag och kalendern. */
const kalla = () => visas() === 'yr' ? 'yr' : 'smhi';
const json = async u => { const r = await medTid(fetch(u), 12e3); if (!r.ok) { const e = new Error(r.status); e.status = r.status; throw e; } return r.json(); };
const HAMTA = {
  om: async p => tolka(await json(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,wind_gusts_10m&hourly=temperature_2m,weather_code,is_day,precipitation_probability&daily=temperature_2m_max,temperature_2m_min,weather_code,sunrise,sunset,daylight_duration,precipitation_probability_max,wind_speed_10m_max&wind_speed_unit=ms&timezone=auto&past_days=1&forecast_days=14`), p),
  smhi: async p => urRader(smhiRader(await json(`https://opendata-download-metfcst.smhi.se/api/category/snow1g/version/1/geotype/point/lon/${p.lon}/lat/${p.lat}/data.json`)), p),
  yr: async p => urRader(yrRader(await json(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${p.lat}&lon=${p.lon}`)), p),
};
/* SMHI:s symboler 1 till 27 och Yr:s namn, som WMO-koder. */
const SMHI = [0, 0, 1, 2, 2, 3, 3, 45, 80, 81, 82, 95, 85, 85, 86, 85, 85, 86, 61, 63, 65, 95, 68, 68, 69, 71, 73, 75];
export function yrKod(s = '') {
  const k = s.replace(/_.*/, '');
  if (/thunder/.test(k)) return 95;
  const bas = { clearsky: 0, fair: 1, partlycloudy: 2, cloudy: 3, fog: 45 }; if (k in bas) return bas[k];
  const st = /^light/.test(k) ? 0 : /^heavy/.test(k) ? 2 : 1, sk = /showers/.test(k);
  return /sleet/.test(k) ? (sk ? 85 : 68) : /snow/.test(k) ? (sk ? [85, 85, 86] : [71, 73, 75])[st] : (sk ? [80, 81, 82] : [61, 63, 65])[st];
}
/** Vindkyla enligt SMHI:s formel, för källor som inte anger hur det känns. */
const vindkyla = (t, v) => t <= 10 && v >= 2 ? 13.12 + .6215 * t - 13.956 * v ** .16 + .48669 * t * v ** .16 : t;
export const smhiRader = j => j.timeSeries.map(x => { const d = x.data; return { ms: Date.parse(x.time), temp: d.air_temperature, code: SMHI[d.symbol_code] ?? 3, regn: d.probability_of_precipitation ?? 0, vind: d.wind_speed, byar: d.wind_speed_of_gust ?? d.wind_speed }; }).filter(x => x.temp != null);
export const yrRader = j => j.properties.timeseries.map(x => {
  const d = x.data.instant.details, n = x.data.next_1_hours || x.data.next_6_hours || x.data.next_12_hours; if (!n) return null;
  const sex = !x.data.next_1_hours && x.data.next_6_hours?.details || {};
  return { ms: Date.parse(x.time), temp: d.air_temperature, lag: sex.air_temperature_min, hog: sex.air_temperature_max, code: yrKod(n.summary.symbol_code), regn: Math.round(n.details?.probability_of_precipitation ?? 0), vind: d.wind_speed, byar: d.wind_speed_of_gust ?? d.wind_speed, kanns: d.apparent_air_temperature };
}).filter(Boolean);

/** SMHI:s och Yr:s rader (tätt först, glesare sedan) till KC:s form. Ren funktion. */
export function urRader(rader, pl, t = Date.now()) {
  const tz = pl.tz || Intl.DateTimeFormat().resolvedOptions().timeZone, off = utc(tz, t), iso = ms => new Date(ms + utc(tz, ms) * 1000).toISOString();
  const r = rader.filter(x => x.ms > t - 36e5).map(x => ({ ...x, k: iso(x.ms) })); if (!r.length) throw new Error('tomt');
  const idag = iso(t).slice(0, 10), sol = d => soltid(d, pl.lat, pl.lon, tz), nu = r[0];
  const ljus = k => { const s = sol(k.slice(0, 10)), h = k.slice(11, 16).replace(':', '.'); return s.upp ? h >= s.upp && h < s.ner : s.dag > 0; };
  const per = {}; r.forEach(x => (per[x.k.slice(0, 10)] ||= []).push(x)); per[idag] ||= [nu];
  // Den sista dagen är ofta bara en morgon, den säger inget om dagen.
  const days = Object.keys(per).sort().filter(d => d === idag || per[d].some(x => +x.k.slice(11, 13) >= 11)).map(date => {
    const l = per[date], vaken = l.filter(x => +x.k.slice(11, 13) >= 7 && +x.k.slice(11, 13) <= 21), v = vaken.length ? vaken : l;
    return { date, max: Math.max(...l.map(x => x.hog ?? x.temp)), min: Math.min(...l.map(x => x.lag ?? x.temp)), code: Math.max(...v.map(x => x.code)), regn: Math.max(...l.map(x => x.regn)), vind: Math.max(...l.map(x => x.vind)), ...sol(date) };
  });
  return { v: 4, t, lat: pl.lat, lon: pl.lon, place: pl.name, off, temp: nu.temp, code: nu.code, ljus: ljus(iso(t)), kanns: nu.kanns ?? vindkyla(nu.temp, nu.vind), vind: nu.vind, byar: nu.byar, max: days[0].max, min: days[0].min, igar: sol(new Date(Date.parse(idag + 'T12:00Z') - 864e5).toISOString().slice(0, 10)).dag, days,
    tim: r.map(x => [x.k.slice(0, 13), Math.round(x.temp), x.code, +ljus(x.k), x.regn]) };
}

// ---------- hämtningen ----------
const kl = s => s ? s.slice(11, 16).replace(':', '.') : '';
/** Open-Meteos svar till KC:s form. days börjar alltid med i dag. Ren funktion. */
export function tolka(j, pl, t = Date.now()) {
  const d = j.daily, c = j.current, h = j.hourly;
  // Polarnatt och midnattssol ger inga riktiga klockslag.
  const alla = d.time.map((date, i) => { const l = d.daylight_duration[i], sol = l > 0 && l < 86400; return { date, max: d.temperature_2m_max[i], min: d.temperature_2m_min[i], code: d.weather_code[i], regn: d.precipitation_probability_max[i], vind: d.wind_speed_10m_max[i], dag: l, upp: sol ? kl(d.sunrise[i]) : '', ner: sol ? kl(d.sunset[i]) : '' }; });
  const idag = new Date(t + j.utc_offset_seconds * 1000).toISOString().slice(0, 10), n = Math.max(0, alla.findIndex(x => x.date === idag));
  const days = alla.slice(n);
  return { v: 4, t, lat: pl.lat, lon: pl.lon, place: pl.name, off: j.utc_offset_seconds, temp: c.temperature_2m, code: c.weather_code, ljus: !!c.is_day, kanns: c.apparent_temperature, vind: c.wind_speed_10m, byar: c.wind_gusts_10m, max: days[0].max, min: days[0].min, igar: alla[n - 1]?.dag ?? null, days,
    tim: h.time.map((x, i) => [x.slice(0, 13), Math.round(h.temperature_2m[i]), h.weather_code[i], h.is_day[i], h.precipitation_probability[i] ?? 0]).filter(x => x[0] >= idag) };
}
let HAMTAR = '', FELT = false;
/* Alla källors svar för platsen: {lat, lon, t, k: {smhi, yr, om}, fel: {smhi: 'plats' eller 'svar'}}. */
let FLER = store.get('vader_fler', null);
if (FLER?.v !== 4) FLER = null;
/** Hämtar vädret om det är äldre än en halvtimme eller galler en annan plats. */
export async function weather(tvinga = false) {
  const p = P();
  if (p.lage === 'min' && (!p.min || Date.now() - p.min.t > 20 * 60e3)) hittaPlats(false).then(f => { if (!f) hamta(); });
  return hamta(tvinga);
}
const valj1 = () => FLER && (FLER.k[kalla()] || FLER.k.smhi || FLER.k.yr || FLER.k.om);
/** Källans väder för platsen, om det finns. */
const ur = k => { const p = plats(); return FLER && FLER.lat === p.lat && FLER.lon === p.lon ? FLER.k[k] : null; };
function anvand() { const w = valj1(); if (w) { S.weather = w; store.set('weather', w); } }
async function hamta(tvinga) {
  const pl = plats(), nyckel = `${pl.lat},${pl.lon}`;
  if (pl.sort === 'hem' && !S.data) return;
  const samma = FLER && FLER.lat === pl.lat && FLER.lon === pl.lon;
  if (samma && S.weather?.place !== pl.name) { Object.values(FLER.k).forEach(w => { w.place = pl.name; }); store.set('vader_fler', FLER); anvand(); rita(); }
  if (!tvinga && samma && Date.now() - FLER.t < 30 * 60e3 || HAMTAR === nyckel) return;
  HAMTAR = nyckel; const k = {}, fel = {}, fore = samma ? FLER.k : {};
  const hamta1 = async x => {
    try {
      const w = k[x] = { ...await HAMTA[x](pl), kalla: x }, f = fore[x]?.days[0], d = w.days[0];
      // SMHI och Yr ger bara timmarna som är kvar. Dagens högsta och lägsta från tidigare i dag behålls.
      if (x !== 'om' && f?.date === d.date) { d.max = w.max = Math.max(d.max, f.max); d.min = w.min = Math.min(d.min, f.min); }
    } catch (e) { fel[x] = e.status === 404 || e.status === 400 ? 'plats' : 'svar'; if (fel[x] === 'svar' && fore[x]) k[x] = fore[x]; }
  };
  await Promise.all(['smhi', 'yr'].map(hamta1)); if (!k.smhi && !k.yr) await hamta1('om');
  if (HAMTAR === nyckel) HAMTAR = '';
  const nu = plats(); if (nu.lat !== pl.lat || nu.lon !== pl.lon) return;   // platsen byttes under tiden, nästa hämtning är redan på väg
  FELT = !['smhi', 'yr', 'om'].some(x => k[x] && !fel[x]);
  // Gick ingenting att hämta försöker KC igen nästa gång, men det sparade ligger kvar.
  if (Object.keys(k).length) { FLER = { v: 4, lat: pl.lat, lon: pl.lon, t: FELT ? FLER?.t || 0 : Date.now(), k, fel }; store.set('vader_fler', FLER); anvand(); }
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
  const ut = t.map(x => ({ k: x[0] + ':00', tid: x[0] === nu.slice(0, 13) ? 'Nu' : x[0].slice(11), temp: x[1], code: x[2], ljus: !!x[3], regn: x[4] }));
  const fran = idag ? nu : t[0][0], till = t[t.length - 1][0] + ':59';
  w.days.forEach(d => [['upp', 1], ['ner', 0]].forEach(([f, u]) => { const k = d[f] && `${d.date}T${d[f].replace('.', ':')}`; if (k && k > fran && k < till) ut.push({ k, tid: d[f], sol: u ? 'upp' : 'ner' }); }));
  return ut.sort((a, b) => a.k < b.k ? -1 : a.k > b.k ? 1 : a.sol ? 1 : -1);
}
const timRad = l => l.map(x => x.sol ? `<span class="vd-t sol"><small>${x.tid}</small>${solI(x.sol === 'upp', 24)}<em></em><b>${x.sol === 'upp' ? 'Upp' : 'Ner'}</b></span>` : `<span class="vd-t"><small>${x.tid}</small>${vikon(x.code, 24, x.ljus)}<em>${x.regn >= 10 ? x.regn + ' %' : ''}</em><b>${grad(x.temp)}</b></span>`).join('');

/** Den andra källan på en rad, när båda visas. */
function andra(w) {
  const y = visas() === 'bada' && ur(w.kalla === 'yr' ? 'smhi' : 'yr'), d = y && y !== w && y.days.find(x => x.date === todayStr()); if (!d) return '';
  return `<small>${KALLOR[y.kalla][0]}: ${grad(y.temp)}, ${esc(WX(y.code).toLowerCase())}, ${grad(d.min)} till ${grad(d.max)}</small>`;
}
const LJUS = { bla: 'Blåtimme', gyllene: 'Gyllene timme', dag: 'Dagsljus', natt: 'Natt' };
const tz = () => plats().tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
/** Dagens blåtimmar på en rad. */
function blaText(date) {
  const p = plats(), l = ljuset(date, p.lat, p.lon), b = l.delar.filter(x => x.typ === 'bla' && x.fran > 0 && x.till < 1440), t = m => klock(l.start + m * 6e4, tz());
  return b.length ? `<span><i class="vd-prick p-bla"></i><span>Blåtimme ${b.map(x => `<b>${t(x.fran)}–${t(x.till)}</b>`).join(' och ')}</span></span>` : '';
}

/** Rutan i Idag på Mac. z = s, m eller l. */
export function macRuta(z) {
  const w = S.weather, l = dagar(); if (!w || !l.length) return FELT ? '<p class="mk-tom">Vädret gick inte att hämta. KC provar igen nästa gång du öppnar det.</p>' : '';
  return `<button type="button" class="vd vd-ruta" data-vader aria-label="Öppna vädret för ${esc(platsNamn())}"><span class="vd-nu">${vikon(w.code, 40, w.ljus !== false)}<b>${grad(w.temp)}</b><span><b>${esc(WX(w.code))}</b><small>${grad(l[0].min)} till ${grad(l[0].max)}${w.kanns != null ? `, känns som ${grad(w.kanns)}` : ''}</small>${andra(w)}</span></span>
    ${solText(l[0]) ? `<span class="vd-solr">${solText(l[0])}${z === 's' ? '' : blaText(l[0].date)}</span>` : ''}${z === 's' ? '' : `<span class="vd-tr">${timRad(timmar(w, nuDar().slice(0, 10), nuDar()).slice(0, 6))}</span>`}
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
const X = m => m / 1440 * 440;
/** Solens höjd över dygnet. Färgen bakom visar ljuset: natt, blåtimme, gyllene timme och dag. */
function banan(l) {
  const hi = Math.max(14, l.hogst + 5), lo = -18, Y = a => 8 + (hi - a) / (hi - lo) * 142;
  const linje = (a, b) => { const p = []; for (let m = a; m < b; m += 6) p.push(m); p.push(b); return p.map(m => `${X(m).toFixed(1)},${Y(l.alt[m]).toFixed(1)}`).join(' '); };
  const tim = []; for (let m = 0; m <= 1440; m++) { const k = klockM(l, m); if (/^(00|03|06|09|12|15|18|21)\.00$/.test(k)) tim.push([m, k.slice(0, 2)]); }
  return { Y, svg: `<svg viewBox="0 0 440 170" aria-hidden="true">${l.delar.map(d => `<rect x="${X(d.fran).toFixed(1)}" y="0" width="${Math.max(.5, X(d.till) - X(d.fran)).toFixed(1)}" height="150" class="l-${d.typ}"/>`).join('')}<path d="M0 ${Y(0).toFixed(1)}H440" class="h"/><text x="4" y="${(Y(0) - 4).toFixed(1)}">Horisonten</text><svg width="440" height="150">${l.delar.map(d => `<polyline points="${linje(d.fran, d.till)}" class="k-${d.typ}"/>`).join('')}</svg>${tim.filter(([m]) => X(m) > 8 && X(m) < 432).map(([m, t]) => `<text x="${X(m).toFixed(1)}" y="165" text-anchor="middle">${t}</text>`).join('')}<path class="nu" d=""/><circle class="nu" r="7"/></svg>` };
}
const klockM = (l, m) => klock(l.start + m * 6e4, tz());
const pol = (az, r) => [70 + r * Math.sin(az * Math.PI / 180), 70 - r * Math.cos(az * Math.PI / 180)].map(x => x.toFixed(1));
/** Kompassen uppifrån: solens väg över himlen, var den går upp och ner, och var den står vid det valda klockslaget. */
function kompass(l) {
  const r = a => 52 * (90 - Math.max(0, a)) / 90, p = []; for (let m = 0; m <= 1440; m += 8) if (l.alt[m] > -.833) { const s = l.lage(m); p.push(pol(s.az, r(s.alt)).join(',')); }
  const streckat = m => m == null ? '' : `<path d="M70 70L${pol(l.lage(m).az, 52).join(' ')}" class="ud"/>`;
  return `<svg class="vd-komp" viewBox="0 0 140 140" aria-hidden="true"><circle cx="70" cy="70" r="52" class="ring"/>${[['N', 0], ['Ö', 90], ['S', 180], ['V', 270]].map(([t, a]) => { const [x, y] = pol(a, 62); return `<text x="${x}" y="${+y + 4}" text-anchor="middle">${t}</text>`; }).join('')}${streckat(l.upp)}${streckat(l.ner)}<polyline points="${p.join(' ')}" class="vag"/><path class="skugga" d=""/><path class="mot" d=""/><circle class="sol" r="6"/></svg>`;
}
/** Dagens ljus som rader, i tidsordning. */
function ljusrader(l) {
  const t = m => klockM(l, m), rad = l.delar.filter(d => d.typ === 'bla' || d.typ === 'gyllene').map(d => {
    const fm = (d.fran + d.till) / 2 < 720, hela = d.fran < 720 && d.till > 720, kant = d.fran === 0 || d.till === 1440;
    const nar = kant ? (d.fran === 0 && d.till === 1440 ? 'hela dygnet' : d.fran === 0 ? `till ${t(d.till)}` : `från ${t(d.fran)}`) : `${t(d.fran)} till ${t(d.till)}`;
    return [hela ? (d.fran + 720) / 2 : d.fran, `<button type="button" data-solm="${Math.round((d.fran + d.till) / 2)}"><i class="vd-prick p-${d.typ}"></i><span>${LJUS[d.typ]}<small>${hela ? 'hela dagen, solen står lågt' : kant ? 'hela natten' : fm ? 'morgon' : 'kväll'}</small></span><b>${nar}</b></button>`];
  });
  [['upp', 'Sol upp'], ['ner', 'Sol ner']].forEach(([f, n]) => { if (l[f] != null) { const s = l.lage(l[f]); rad.push([l[f], `<button type="button" data-solm="${l[f]}">${solI(f === 'upp')}<span>${n}<small>i ${streck(s.az)}, ${Math.round(s.az)}°</small></span><b>${t(l[f])}</b></button>`]); } });
  return rad.sort((a, b) => a[0] - b[0]).map(x => x[1]).join('');
}
/** Rutan om solen. Går att se för vilket datum som helst, även utan prognos. */
function solbox(date, idag) {
  const p = plats(), l = ljuset(date, p.lat, p.lon), fore = soltid(new Date(Date.parse(date + 'T12:00Z') - 864e5).toISOString().slice(0, 10), p.lat, p.lon, tz()).dag, s = soltid(date, p.lat, p.lon, tz());
  return `<header><h3>Solen och ljuset</h3><input type="date" value="${date}" min="2000-01-01" max="2099-12-31" aria-label="Datum för solen"></header>
    <div class="vd-bana">${banan(l).svg}</div><input type="range" class="vd-dra" min="0" max="1440" step="1" aria-label="Klockslag" data-drag>
    <div class="vd-las">${kompass(l)}<div aria-live="off"><div class="vd-kl"><b></b>${idag ? '<button type="button" data-solnu>Nu</button>' : ''}</div><p class="vd-ljus"></p><dl><dt>Höjd</dt><dd class="hojd"></dd><dt>Riktning</dt><dd class="rikt"></dd><dt>Skugga</dt><dd class="sk"></dd></dl></div></div>
    <div class="vd-lr">${ljusrader(l)}</div>
    <p>${s.upp ? `Solen är uppe i ${langd(s.dag)}${jamfor(s, fore)}. Högst ${Math.round(l.hogst)}° klockan ${klockM(l, 720)}.` : s.dag ? 'Midnattssol. Solen går inte ner.' : 'Polarnatt. Solen går inte upp.'}</p>
    <details><summary>Så räknas ljuset</summary><p>Blåtimme är när solen står 4 till 6 grader under horisonten. Gyllene timme är från 4 grader under till 6 grader över. Berg, hus och skog räknas inte med. Skuggan pekar bort från solen, den streckade linjen i kompassen.</p></details>`;
}
/** Flyttar markeringen till minut m. Ritar inte om något annat, så att det går att dra mjukt. */
function solflytt(box, l, m) {
  const s = l.lage(m), { Y } = banan(l), uppe = s.alt > -.833, q = x => box.querySelector(x), del = l.delar.find(d => m >= d.fran && m < d.till) || l.delar[l.delar.length - 1];
  q('.vd-bana path.nu').setAttribute('d', `M${X(m).toFixed(1)} 0V150`); const c = q('.vd-bana circle.nu'); c.setAttribute('cx', X(m).toFixed(1)); c.setAttribute('cy', Math.min(143, Y(s.alt)).toFixed(1)); c.classList.toggle('nere', !uppe);
  const [x, y] = pol(s.az, 52 * (90 - Math.max(0, s.alt)) / 90), so = q('.vd-komp .sol'); so.setAttribute('cx', x); so.setAttribute('cy', y); so.classList.toggle('nere', !uppe);
  q('.vd-komp .mot').setAttribute('d', `M70 70L${x} ${y}`); q('.vd-komp .skugga').setAttribute('d', s.alt > 0 ? `M70 70L${pol(s.az + 180, 46).join(' ')}` : '');
  const kl = klockM(l, m), r = q('.vd-dra'); q('.vd-kl b').textContent = kl; q('.vd-ljus').innerHTML = `<i class="vd-prick p-${del.typ}"></i>${LJUS[del.typ]}`;
  q('.hojd').textContent = `${Math.round(Math.abs(s.alt))}°${s.alt < 0 ? ' under horisonten' : ''}`; q('.rikt').textContent = `${cap(streck(s.az))}, ${Math.round(s.az) % 360}°`;
  q('.sk').textContent = s.alt > 1 ? `${(1 / Math.tan(s.alt * Math.PI / 180)).toLocaleString('sv-SE', { maximumFractionDigits: 1 })} × höjden` : uppe ? 'Mycket lång' : 'Ingen sol';
  r.value = m; r.setAttribute('aria-valuetext', `${kl}, ${LJUS[del.typ]}`);
}
const langd = s => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} tim${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };
function jamfor(d, fore) {
  if (fore == null || d.dag == null) return ''; const m = Math.round((d.dag - fore) / 60);
  return m ? `, ${Math.abs(m)} min ${m > 0 ? 'längre' : 'kortare'} än dagen före` : ', lika lång som dagen före';
}
/** Båda källorna, en av dem, och varför någon saknas. */
function kallval() {
  const v = visas(), f = ['smhi', 'yr'].filter(k => (v === 'bada' || v === k) && FLER?.fel?.[k]), w = S.weather;
  const namn = [...new Set(v === 'bada' ? ['smhi', 'yr'].filter(ur) : [w?.kalla])].map(k => KALLOR[k]?.[0]).filter(Boolean).join(' och ');
  return `<div class="vd-seg" role="group" aria-label="Källa för vädret">${[['bada', 'SMHI och Yr'], ['smhi', 'SMHI'], ['yr', 'Yr']].map(([id, n]) => `<button type="button" data-visas="${id}" aria-pressed="${id === v}" class="${id === v ? 'on' : ''}">${n}</button>`).join('')}</div>${f.map(k => `<p class="vd-not">${KALLOR[k][0]} ${FLER.fel[k] === 'plats' ? 'har ingen prognos för platsen' : 'svarar inte just nu'}. ${ur(k) ? 'Visar den senaste prognosen.' : `Visar ${namn || KALLOR[w?.kalla]?.[0] || 'inget'}.`}</p>`).join('')}`;
}
/** Timmarna från två källor under samma klockslag. */
export function timmarTva(a, b, dag, nu) {
  const la = timmar(a, dag, nu), lb = timmar(b, dag, nu), ut = new Map(), forst = l => l.find(x => !x.sol)?.k || '';
  const fran = forst(la) > forst(lb) ? forst(la) : forst(lb);   // källorna börjar inte alltid på samma timme
  la.forEach(x => ut.set(x.k + (x.sol || ''), x.sol ? x : { k: x.k, tid: x.tid, a: x })); lb.forEach(x => { if (x.sol) return; const f = ut.get(x.k); if (f) f.b = x; else ut.set(x.k, { k: x.k, tid: x.tid, b: x }); });
  return [...ut.values()].filter(x => x.k >= fran).sort((x, y) => x.k < y.k ? -1 : x.k > y.k ? 1 : x.sol ? 1 : -1);
}
const cell = x => x ? `<span class="vd-c">${vikon(x.code, 24, x.ljus)}<b>${grad(x.temp)}</b><em>${x.regn >= 10 ? x.regn + ' %' : ''}</em></span>` : '<span class="vd-c"></span>';
const tvaRad = (l, a, b) => `<div class="vd-tr2"><div class="vd-n2"><span>${KALLOR[a][0]}</span><span>${KALLOR[b][0]}</span></div><div class="vd-tr rulla" tabindex="0" aria-label="Timme för timme">${l.map(x => x.sol ? `<span class="vd-t sol"><small>${x.tid}</small><span class="vd-sm">${solI(x.sol === 'upp', 24)}<b>${x.sol === 'upp' ? 'Upp' : 'Ner'}</b></span></span>` : `<span class="vd-t"><small>${x.tid}</small>${cell(x.a)}${cell(x.b)}</span>`).join('')}</div></div>`;
const datumNamn = (s, nu) => s === nu.slice(0, 10) ? 'I dag' : `${cap(DAYS[parseYmd(s).getDay()])} ${parseYmd(s).getDate()} ${MONTHS[parseYmd(s).getMonth()]}`;
function prognos(vald, solDag) {
  const w = S.weather, nu = nuDar(), l = (w?.days || []).filter(x => x.date >= nu.slice(0, 10)), sd = solDag || vald || nu.slice(0, 10), sol = `<section class="vd-box vd-solb">${solbox(sd, sd === nu.slice(0, 10))}</section>`;
  if (w?.v !== 4 || !l.length) return `<div class="vd-a"><p class="vd-tom">${FELT ? 'Vädret gick inte att hämta. Kontrollera nätet och försök igen.' : 'Hämtar vädret …'}</p>${FELT ? '<button type="button" class="m-btn" data-v="igen">Försök igen</button>' : ''}</div><div class="vd-b">${sol}</div>`;
  const y = visas() === 'bada' && w.kalla === 'smhi' ? ur('yr') : null, d = l.find(x => x.date === vald) || l[0], idag = d.date === nu.slice(0, 10), rubrik = datumNamn(d.date, nu);
  const alla = [...l, ...(y ? y.days : [])], lo = Math.min(...alla.map(x => x.min)), hi = Math.max(...alla.map(x => x.max)), sp = Math.max(1, hi - lo);
  const regn = x => x.regn >= 10 ? `${x.regn} % risk för nederbörd.` : '', dy = y?.days.find(x => x.date === d.date);
  const kort = (q, e) => e ? `<div class="vd-kk"><small>${KALLOR[q.kalla][0]}</small><div>${vikon(idag ? q.code : e.code, 44, !idag || q.ljus)}<b>${grad(idag ? q.temp : e.max)}</b></div><strong>${esc(WX(idag ? q.code : e.code))}</strong><p>${idag ? `Känns som ${grad(q.kanns)}.` : `Lägst ${grad(e.min)}.`} Vind ${Math.round(idag ? q.vind : e.vind)} m/s${idag ? `, byar ${Math.round(q.byar)}` : ''}. ${regn(e)}</p></div>` : `<div class="vd-kk"><small>${KALLOR[q.kalla][0]}</small><p>Ingen prognos så långt fram.</p></div>`;
  const topp = y ? `<section class="vd-tva"><h3>${rubrik}</h3><div>${kort(w, d)}${kort(y, dy)}</div></section>`
    : `<section class="vd-topp">${vikon(idag ? w.code : d.code, 56, !idag || w.ljus)}<div class="vd-stor">${idag ? grad(w.temp) : grad(d.max)}</div><div><b>${esc(WX(idag ? w.code : d.code))}</b><p>${idag ? `Känns som ${grad(w.kanns)}. ${grad(d.min)} till ${grad(d.max)} i dag.` : `Lägst ${grad(d.min)}. ${rubrik}.`}</p><p>${idag ? `Vind ${Math.round(w.vind)} m/s, byar ${Math.round(w.byar)}.` : `Vind upp till ${Math.round(d.vind)} m/s.`} ${regn(d)}</p></div></section>`;
  const tim = y && dy ? timmarTva(w, y, d.date, nu) : timmar(w, d.date, nu), rt = idag || tim.filter(x => !x.sol).length > 8 ? 'Timme för timme' : 'Under dagen';
  const stapel = x => `${vikon(x.code, 24)}<em>${x.regn >= 10 ? x.regn + ' %' : ''}</em><small>${grad(x.min)}</small><i class="vd-st"><i style="left:${((x.min - lo) / sp * 100).toFixed(1)}%;right:${((hi - x.max) / sp * 100).toFixed(1)}%"></i></i><b>${grad(x.max)}</b>`;
  const dagrad = x => {
    const z = y?.days.find(q => q.date === x.date), sag = (q, n) => `${n ? n + ' ' : ''}${WX(q.code)}, ${grad(q.min)} till ${grad(q.max)}`, kn = x.date === nu.slice(0, 10) ? 'I dag' : `${vdag(x.date)} ${parseYmd(x.date).getDate()}`;
    return `<button type="button" data-dag="${x.date}" class="${x === d ? 'on' : ''}" aria-pressed="${x === d}" aria-label="${datumNamn(x.date, nu)}, ${sag(x, y ? 'SMHI' : '')}${z ? '. ' + sag(z, 'Yr') : ''}"><span class="vd-dn">${kn}</span>${y ? `<span class="vd-dk"><span><u>SMHI</u>${stapel(x)}</span>${z ? `<span><u>Yr</u>${stapel(z)}</span>` : ''}</span>` : `<span class="vd-dk"><span>${stapel(x)}</span></span>`}</button>`;
  };
  const fr = (y ? ['smhi', 'yr'] : [w.kalla]).map(k => `<a href="${KALLOR[k][1]}" target="_blank" rel="noopener">${KALLOR[k][0]}</a>`).join(' och ');
  return `<div class="vd-a"><div class="vd-vk">${kallval()}</div>${topp}
    ${tim.length ? `<section class="vd-box vd-timb"><h3>${rt}</h3>${y && dy ? tvaRad(tim, 'smhi', 'yr') : `<div class="vd-tr rulla" tabindex="0" aria-label="${rt}">${timRad(tim)}</div>`}</section>` : ''}
    <section class="vd-box vd-dagb"><h3>${l.length} dagar</h3><div class="vd-dl ${y ? 'tva' : ''}">${l.map(dagrad).join('')}</div></section></div>
    <div class="vd-b">${sol}<p class="vd-fot">Från ${fr} (CC BY 4.0), hämtat ${new Date(w.t).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }).replace(':', '.')}${FELT ? '. Det gick inte att hämta nytt just nu' : ''}.</p></div>`;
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
  let valjer = start === 'plats', dag = valjer ? '' : start, solDag = '', solm = null, drar = false;
  weather();
  blad('<header class="vd-h"></header><div class="vd-in"></div>', { cls: 'vd vd-blad', bind: d => {
    const H = d.querySelector('.vd-h'), I = d.querySelector('.vd-in'), bl = d.querySelector('.m-blin'); let traffar = null, medd = '', nr = 0, vanta;
    const lista = () => { const x = I.querySelector('.vd-pl'); if (x) x.innerHTML = platslista(traffar, medd); };
    const visa = (topp = true) => {
      const pl = plats();
      H.innerHTML = valjer ? `<button type="button" class="vd-k" data-v="bak" aria-label="Tillbaka till vädret">${ic('back', 22)}</button><h2>Byt plats</h2><button type="button" class="vd-k" data-v="stang" aria-label="Stäng">${svg('<path d="M6 6l12 12M18 6L6 18"/>', 20, 2)}</button>`
        : `<h2><button type="button" data-v="plats" aria-label="Byt plats, nu ${esc(pl.name)}">${pl.sort === 'min' ? `<i class="vd-pil">${PIL}</i>` : ''}<span>${esc(pl.name)}</span><em>Byt plats</em></button></h2><button type="button" class="vd-k" data-v="stang" aria-label="Stäng">${svg('<path d="M6 6l12 12M18 6L6 18"/>', 20, 2)}</button>`;
      const rx = I.querySelector('.rulla')?.scrollLeft || 0;
      I.innerHTML = valjer ? '<input type="search" class="vd-sok" placeholder="Sök ort" aria-label="Sök ort" autocomplete="off" autocorrect="off" enterkeyhint="search"><div class="vd-pl"></div>' : prognos(dag, solDag);
      if (valjer) { lista(); const s = I.querySelector('input'); s.oninput = () => sok(s.value.trim()); if (!matchMedia('(pointer: coarse)').matches) s.focus(); }
      else solbind();
      if (!valjer && !topp) { const r = I.querySelector('.rulla'); if (r) r.scrollLeft = rx; }
      if (topp) bl.scrollTop = 0;
    };
    const solbind = () => {
      const box = I.querySelector('.vd-solb'), p = plats(), idag = nuDar().slice(0, 10), sd = solDag || dag || idag, l = ljuset(sd, p.lat, p.lon), r = box.querySelector('.vd-dra');
      const nuM = Math.round((Date.now() - l.start) / 6e4), stat = solm ?? (sd === idag && nuM >= 0 && nuM <= 1440 ? nuM : 720), satt = m => { solflytt(box, l, m); box.querySelector('[data-solnu]')?.toggleAttribute('hidden', solm === null); };
      satt(stat); r.oninput = () => { solm = +r.value; satt(solm); }; r.onpointerdown = () => { drar = true; }; r.onpointerup = r.onpointercancel = () => { drar = false; };
      box.onclick = e => { const b = e.target.closest('[data-solm], [data-solnu]'); if (!b) return; if ('solnu' in b.dataset) { solm = null; satt(Math.min(1440, Math.max(0, nuM))); } else { solm = +b.dataset.solm; satt(solm); } };
      box.querySelector('[type=date]').onchange = e => { const v = e.target.value; if (!/^20\d\d-\d\d-\d\d$/.test(v)) return; solDag = v; solm = null; box.innerHTML = solbox(v, v === idag); solbind(); box.querySelector('[type=date]').focus(); };
    };
    const sok = q => {
      clearTimeout(vanta); const n = ++nr; medd = ''; if (q.length < 2) { traffar = null; return lista(); }
      const nara = kanda(q); if (nara.length) { traffar = nara; lista(); }
      vanta = setTimeout(async () => {
        try {
          const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=sv`), j = await r.json(); if (n !== nr) return;
          const svar = (j.results || []).sort((x, y) => (y.country_code === 'SE') - (x.country_code === 'SE') || (y.population || 0) - (x.population || 0)).map(x => ({ name: x.name, lat: r2(x.latitude), lon: r2(x.longitude), tz: x.timezone, sub: [...new Set([x.admin2, x.admin1, x.country])].filter(y => y && y !== x.name).slice(-2).join(', ') }));
          traffar = [...nara, ...svar.filter(x => !nara.some(y => y.name === x.name && Math.abs(y.lat - x.lat) < .3))].slice(0, 8);
        } catch { if (n !== nr) return; traffar = nara; medd = 'Sökningen gick inte fram. Kontrollera nätet och försök igen.'; }
        lista();
      }, 250);
    };
    const tillbaka = () => { valjer = false; traffar = null; medd = ''; dag = ''; solDag = ''; solm = null; visa(); emit('render'); };
    const valj = x => { const o = { name: x.name, lat: x.lat, lon: x.lon, ...(x.tz ? { tz: x.tz } : {}), ...(x.sub ? { sub: x.sub } : {}) }; spara({ lage: 'vald', vald: o, senaste: [o, ...P().senaste.filter(y => y.lat !== o.lat || y.lon !== o.lon)].slice(0, 6) }); bytt(); };
    const bytt = () => { if (!galler()) S.weather = null; tillbaka(); hamta(); };
    const galler = () => { const p = plats(); return S.weather?.lat === p.lat && S.weather?.lon === p.lon; };
    d.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return; const s = b.dataset;
      if (s.v === 'stang') return d.close();
      if (s.v === 'plats') { valjer = true; return visa(); }
      if (s.v === 'bak') return tillbaka();
      if (s.v === 'igen') { FELT = false; visa(); return hamta(true); }
      if (s.visas) { store.set('vader_visa', s.visas); anvand(); visa(false); I.querySelector(`[data-visas="${s.visas}"]`)?.focus({ preventScroll: true }); emit('render'); return hamta(); }
      if (s.dag) { dag = s.dag; solDag = ''; solm = null; const y = bl.scrollTop; visa(false); bl.scrollTop = matchMedia('(min-width: 1000px)').matches ? y : 0; I.querySelector('.rulla')?.scrollTo(0, 0); return; }
      if (s.traff) return valj(traffar[+s.traff]);
      if (s.sen) return valj(P().senaste[+s.sen]);
      if ('hem' in s) { const h = hem(); return valj({ name: h.name, lat: h.lat, lon: h.lon, tz: 'Europe/Stockholm' }); }
      if ('min' in s) { const n = nr; medd = 'Söker din plats …'; lista(); const f = await hittaPlats(true); if (n !== nr || !valjer || !d.open) return; if (f) { medd = FEL[f] || FEL.saknas; return lista(); } spara({ lage: 'min' }); bytt(); }
    };
    RITA = () => { if (!valjer && !drar && !d.contains(document.activeElement?.closest?.('[type=date]'))) visa(false); };
    d.addEventListener('close', () => { RITA = null; clearTimeout(vanta); });
    visa();
  } });
}
document.addEventListener('click', e => { const b = e.target.closest?.('[data-vader]'); if (!b) return; e.preventDefault(); e.stopPropagation(); oppnaVader(b.dataset.vader); }, true);
