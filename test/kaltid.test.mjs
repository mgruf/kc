import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.matchMedia ||= () => ({ matches: false, addEventListener() {} });
globalThis.addEventListener ||= () => {}; globalThis.document ||= { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], documentElement: { classList: { contains: () => false, toggle() {} }, style: {} } };
globalThis.location ||= { hash: '', search: '', href: '' }; globalThis.window ||= globalThis;
const { rakna, tim, period } = await import('../js/kaltid.js');
const { S } = await import('../js/core.js');
const ev = (dag, a, b, x = {}) => ({ id: a + b, calId: 'k', cal: 'Jobb', title: 'Möte', writable: true, tags: [], start: new Date(`${dag}T${a}`).toISOString(), end: new Date(`${dag}T${b}`).toISOString(), ...x });
test('överlappande möten räknas en gång och ger en krock', () => {
  const d = '2099-01-05', r = rakna([d], () => [ev(d, '10:00', '12:00'), ev(d, '11:00', '13:00')]);
  assert.equal(r.tot, 180); assert.equal(r.krock.length, 1); assert.equal(r.ledigt, 600 - 180);
});
test('heldagar, andras kalendrar och block på åtta timmar räknas inte', () => {
  const d = '2099-01-05', r = rakna([d], () => [ev(d, '08:00', '16:00'), ev(d, '10:00', '11:00', { writable: false }), { ...ev(d, '10:00', '11:00'), allDay: true, start: d, end: '2099-01-06' }]);
  assert.equal(r.tot, 0);
});
test('längsta lediga luckan', () => {
  const d = '2099-01-05', r = rakna([d], () => [ev(d, '09:00', '10:00'), ev(d, '15:00', '16:00')]);
  assert.deepEqual([r.lucka.a, r.lucka.b], [600, 900]);
});
test('perioden är veckan, eller månaden i månadsvyn, med tre före', () => {
  const v = period('vecka', '2027-01-06'), m = period('manad', '2027-01-06');
  assert.equal(v.dagar[0], '2027-01-04'); assert.equal(v.dagar.length, 7); assert.equal(v.fore[2][0], '2026-12-14');
  assert.equal(m.dagar.length, 31); assert.equal(m.fore[0][0], '2026-12-01');
});
test('timmar skrivs kort', () => { assert.equal(tim(90), '1½ tim'); assert.equal(tim(40), '40 min'); assert.equal(tim(119), '2 tim'); });
test('kollegors kalendrar räknas inte, men möten som också är mina, familjens och gruppkalendrar gör det', () => {
  const d = '2099-01-05', k = (id, extra = true) => ({ id, extra });
  S.data = { calendars: [k('jag@bolag.example', false), k('kollega@bolag.example'), k('anhorig@gmail.com'), k('abc@group.calendar.google.com')] };
  const tot = (calId, x = {}) => rakna([d], () => [ev(d, '10:00', '11:00', { calId, ...x })]).tot;
  assert.equal(tot('kollega@bolag.example'), 0);
  assert.equal(tot('kollega@bolag.example', { _copies: [{ calId: 'jag@bolag.example' }] }), 60);
  for (const id of ['jag@bolag.example', 'anhorig@gmail.com', 'abc@group.calendar.google.com', 'okand']) assert.equal(tot(id), 60);
  S.data = null;
});
