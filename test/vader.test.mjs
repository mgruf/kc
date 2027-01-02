import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.window = globalThis; globalThis.addEventListener ||= () => {};
globalThis.document = { addEventListener() {}, documentElement: { classList: { toggle() {}, add() {} } }, querySelector: () => null };
const { tolka, timmar, narmasteOrt, yrKod, smhiRader, yrRader, urRader, timmarTva } = await import('../js/vader.js');
const { solen, ljuset, soltid, klock } = await import('../js/sol.js');

const dagar = ['2027-01-01', '2027-01-02', '2027-01-03'];
const tim = dagar.flatMap(d => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`));
const svar = { utc_offset_seconds: 3600, current: { temperature_2m: -1.2, apparent_temperature: -5, weather_code: 3, is_day: 1, wind_speed_10m: 4, wind_gusts_10m: 8 },
  daily: { time: dagar, temperature_2m_max: [1, 2, 3], temperature_2m_min: [-3, -2, -1], weather_code: [0, 3, 71], sunrise: ['2027-01-01T00:00', '2027-01-02T11:24', '2027-01-03T11:14'], sunset: ['2027-01-01T00:00', '2027-01-02T12:01', '2027-01-03T12:12'], daylight_duration: [0, 2243, 3511], precipitation_probability_max: [0, 10, 80], wind_speed_10m_max: [3, 4, 5] },
  hourly: { time: tim, temperature_2m: tim.map((_, i) => i), weather_code: tim.map(() => 3), is_day: tim.map(() => 0), precipitation_probability: tim.map(() => null) } };
const T = Date.parse('2027-01-02T10:30:00Z'), pl = { lat: 67.86, lon: 20.23, name: 'Kiruna' };

test('days börjar med i dag och gårdagen sparas som jämförelse', () => {
  const w = tolka(svar, pl, T);
  assert.deepEqual(w.days.map(d => d.date), ['2027-01-02', '2027-01-03']);
  assert.equal(w.igar, 0); assert.equal(w.max, 2); assert.equal(w.place, 'Kiruna');
  assert.deepEqual([w.days[0].upp, w.days[0].ner], ['11.24', '12.01']);
});
test('polarnatt och midnattssol ger inga klockslag', () => {
  const w = tolka(svar, pl, Date.parse('2027-01-01T10:00:00Z'));
  assert.deepEqual([w.days[0].upp, w.days[0].ner, w.days[0].dag], ['', '', 0]);
});
test('sent på kvällen i UTC räknas dagen efter platsens klocka', () => {
  assert.equal(tolka(svar, pl, Date.parse('2027-01-02T23:30:00Z')).days[0].date, '2027-01-03');
});
test('timmarna börjar nu, är 24 och solen ligger på sin plats', () => {
  const l = timmar(tolka(svar, pl, T), '2027-01-02', '2027-01-02T11:30');
  assert.equal(l[0].tid, 'Nu'); assert.equal(l.filter(x => !x.sol).length, 24);
  assert.deepEqual(l.filter(x => x.sol).map(x => x.sol + x.tid), ['ner12.01']);   // 11.24 har redan varit, i morgon 11.14 ligger utanför dygnet
  assert.equal(l[2].tid, '12.01' ); assert.equal(l[1].tid, '12');
});
test('en annan dag visar hela dygnet', () => {
  const l = timmar(tolka(svar, pl, T), '2027-01-03', '2027-01-02T11:30');
  assert.equal(l[0].tid, '00'); assert.equal(l.filter(x => x.sol).length, 2);
});
test('närmaste ort', () => {
  assert.equal(narmasteOrt(59.31, 18.03), 'Stockholm'); assert.equal(narmasteOrt(58.76, 17.0), 'Nyköping');
  assert.equal(narmasteOrt(40, -74), 'Min plats');
});

const nyk = { lat: 58.75, lon: 17.01, name: 'Nyköping', tz: 'Europe/Stockholm' };
const min = s => +s.slice(0, 2) * 60 + +s.slice(3), nara = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, `${m}: ${a} mot ${b}`);
test('solen mot MET Norways uträkning (api.met.no sunrise 3.0)', () => {
  for (const [dag, la, lo, upp, aUpp, ner, aNer, hog] of [['2027-01-02', 58.75, 17.01, '08.43', 136.64, '15.08', 223.43, 8.33], ['2027-06-21', 59.33, 18.07, '03.30', 36.47, '22.08', 323.54, 54.11]]) {
    const s = soltid(dag, la, lo, 'Europe/Stockholm'), l = ljuset(dag, la, lo);
    nara(min(s.upp), min(upp), 1, 'upp'); nara(min(s.ner), min(ner), 1, 'ner'); nara(l.lage(l.upp).az, aUpp, .6, 'riktning upp'); nara(l.lage(l.ner).az, aNer, .6, 'riktning ner'); nara(l.hogst, hog, .2, 'högst');
  }
  assert.equal(soltid('2026-12-20', 69, 20, 'Europe/Stockholm').dag, 0); assert.equal(soltid('2027-06-20', 69, 20, 'Europe/Stockholm').dag, 86400);
});
test('blåtimme och gyllene timme ligger på rätt höjd och i rätt ordning', () => {
  const l = ljuset('2027-03-20', 59.33, 18.07);
  assert.deepEqual(l.delar.map(d => d.typ), ['natt', 'bla', 'gyllene', 'dag', 'gyllene', 'bla', 'natt']);
  nara(l.alt[l.delar[1].fran], -6, .2, 'blå börjar'); nara(l.alt[l.delar[1].till], -4, .2, 'blå slutar'); nara(l.alt[l.delar[2].till], 6, .2, 'gyllene slutar');
  assert.deepEqual(ljuset('2027-12-21', 62, 17).delar.map(d => d.typ), ['natt', 'bla', 'gyllene', 'bla', 'natt']);   // solen når aldrig 6 grader
  assert.equal(ljuset('2027-06-21', 63.8, 20.3).delar[0].typ, 'gyllene');   // ljus natt i Umeå
  nara(solen(Date.parse('2027-06-21T10:49:00Z'), 59.33, 18.07).az, 180, 1, 'söder mitt på dagen');
});
test('två källor under samma klockslag', () => {
  const g = (off, n) => ({ days: [], tim: Array.from({ length: n }, (_, i) => [`2027-01-02T${String(off + i).padStart(2, '0')}`, off + i, 3, 0, 0]) });
  const l = timmarTva(g(18, 3), g(17, 5), '2027-01-02', '2027-01-02T17:40');
  assert.deepEqual(l.map(x => [x.tid, x.a?.temp, x.b?.temp]), [['18', 18, 18], ['19', 19, 19], ['20', 20, 20], ['21', undefined, 21]]);
});
test('symbolerna från Yr', () => assert.deepEqual(['clearsky_day', 'fair_night', 'cloudy', 'lightrain', 'heavyrainshowers_day', 'lightsleet', 'snow', 'rainandthunder'].map(yrKod), [0, 1, 3, 61, 82, 68, 73, 95]));
test('SMHI: lokala dagar, i dag finns alltid, halv sista dag tas bort', () => {
  const T2 = Date.parse('2027-01-02T22:40:00Z'), rad = (time, temp, symbol_code = 6) => ({ time, data: { air_temperature: temp, symbol_code, wind_speed: 4, probability_of_precipitation: 20 } });
  const w = urRader(smhiRader({ timeSeries: [rad('2027-01-02T23:00:00Z', -1), rad('2027-01-03T06:00:00Z', -4, 25), rad('2027-01-03T12:00:00Z', 2), rad('2027-01-04T00:00:00Z', -9)] }), nyk, T2);
  assert.deepEqual(w.days.map(d => [d.date, d.min, d.max, d.code]), [['2027-01-02', -1, -1, 3], ['2027-01-03', -4, 2, 71]]);
  assert.ok(w.kanns < w.temp); assert.equal(w.tim[0][0], '2027-01-03T00');
});
test('Yr: högsta och lägsta ur sextimmarsraderna', () => {
  const r = (time, t, a, b) => ({ time, data: { instant: { details: { air_temperature: t, wind_speed: 2, apparent_air_temperature: t - 3 } }, next_6_hours: { summary: { symbol_code: 'cloudy' }, details: { air_temperature_min: a, air_temperature_max: b, probability_of_precipitation: 7.6 } } } });
  const w = urRader(yrRader({ properties: { timeseries: [r('2027-01-02T12:00:00Z', 1, 0, 3), { time: '2027-01-02T18:00:00Z', data: { instant: { details: {} } } }] } }), nyk, Date.parse('2027-01-02T12:10:00Z'));
  assert.deepEqual([w.min, w.max, w.kanns, w.days[0].regn, w.tim.length], [0, 3, -2, 8, 1]);
});
