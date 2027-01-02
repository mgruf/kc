/* KC – solens läge, soltider och fotograferingsljus, uträknat på enheten (NOAA:s förenklade formler).
   Blåtimme: solens mitt 4 till 6 grader under horisonten. Gyllene timme: 4 grader under till 6 grader över.
   Det är de gränser som används i fotoappar som PhotoPills. Berg, hus och skog räknas inte med. */
const RAD = Math.PI / 180, MIN = 6e4, DYGN = 864e5;
/** Solens deklination (radianer) och tidsekvationen (minuter). */
function bas(ms) {
  const y = new Date(ms).getUTCFullYear(), g = 2 * Math.PI * ((ms - Date.UTC(y, 0, 1)) / DYGN - .5) / ((Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1)) / DYGN);
  return { eqt: 229.18 * (.000075 + .001868 * Math.cos(g) - .032077 * Math.sin(g) - .014615 * Math.cos(2 * g) - .040849 * Math.sin(2 * g)),
    dek: .006918 - .399912 * Math.cos(g) + .070257 * Math.sin(g) - .006758 * Math.cos(2 * g) + .000907 * Math.sin(2 * g) - .002697 * Math.cos(3 * g) + .00148 * Math.sin(3 * g) };
}
/** Solens höjd och väderstreck (0 = norr, 90 = öster) i grader. */
export function solen(ms, lat, lon) {
  const { eqt, dek } = bas(ms), h = (((ms % DYGN) / MIN + eqt + 4 * lon) / 4 - 180) * RAD, f = lat * RAD;
  const alt = Math.asin(Math.sin(f) * Math.sin(dek) + Math.cos(f) * Math.cos(dek) * Math.cos(h));
  return { alt: alt / RAD, az: (Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(f) - Math.tan(dek) * Math.cos(f)) / RAD + 540) % 360 };
}
const typ = a => a < -6 ? 'natt' : a < -4 ? 'bla' : a <= 6 ? 'gyllene' : 'dag';
const MINNE = new Map();
/** Dygnet runt solens högsta punkt: start (ms), lage(minut), delar [{typ, fran, till}] i minuter, upp och ner i minuter eller null. */
export function ljuset(date, lat, lon) {
  const nyckel = `${date},${lat},${lon}`; if (MINNE.has(nyckel)) return MINNE.get(nyckel);
  const t0 = Date.parse(date + 'T00:00Z'), { eqt } = bas(t0 + (720 - 4 * lon) * MIN), start = Math.round(t0 / MIN - 4 * lon - eqt) * MIN;
  const lage = m => solen(start + m * MIN, lat, lon), alt = Array.from({ length: 1441 }, (_, m) => lage(m).alt), delar = [], narmast = m => Math.abs(alt[m - 1] + .833) < Math.abs(alt[m] + .833) ? m - 1 : m; let upp = null, ner = null, langd = 0;
  const mitt = m => m - 1 + (-.833 - alt[m - 1]) / (alt[m] - alt[m - 1]);   // mellan två minuter, så att dagens längd blir jämn från dag till dag
  alt.forEach((a, m) => {
    const s = typ(a), f = delar[delar.length - 1]; if (f?.typ === s) f.till = m; else { if (f) f.till = m; delar.push({ typ: s, fran: m, till: m }); }
    if (m && alt[m - 1] < -.833 && a >= -.833) { upp = narmast(m); langd -= mitt(m); } if (m && alt[m - 1] >= -.833 && a < -.833) { ner = narmast(m); langd += mitt(m); }
  });
  const ut = { start, lage, alt, delar, upp, ner, langd, hogst: alt[720] };
  if (MINNE.size > 40) MINNE.clear(); MINNE.set(nyckel, ut); return ut;
}
/** Sekunder från UTC i en tidszon vid en viss tid. */
export function utc(tz, ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(ms).map(x => [x.type, +x.value]));
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms) / 1000);
}
/** Klockslaget "08.42" i tidszonen. */
export const klock = (ms, tz) => new Date(ms + utc(tz, ms) * 1000).toISOString().slice(11, 16).replace(':', '.');
/** Sol upp, sol ner och dagens längd i sekunder. Tomma klockslag vid polarnatt (dag 0) och midnattssol (dag 86400). */
export function soltid(date, lat, lon, tz) {
  const l = ljuset(date, lat, lon); if (l.upp == null || l.ner == null) return { upp: '', ner: '', dag: l.hogst > -.833 ? 86400 : 0 };
  return { upp: klock(l.start + l.upp * MIN, tz), ner: klock(l.start + l.ner * MIN, tz), dag: Math.round(l.langd * 60) };
}
const STRECK = ['norr', 'nordnordost', 'nordost', 'ostnordost', 'öster', 'ostsydost', 'sydost', 'sydsydost', 'söder', 'sydsydväst', 'sydväst', 'västsydväst', 'väster', 'västnordväst', 'nordväst', 'nordnordväst'];
export const streck = az => STRECK[Math.round(az / 22.5) % 16];
