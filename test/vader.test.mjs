import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.window = globalThis; globalThis.addEventListener ||= () => {};
globalThis.document = { addEventListener() {}, documentElement: { classList: { toggle() {}, add() {} } }, querySelector: () => null };
const { tolka, timmar, narmasteOrt } = await import('../js/vader.js');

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
