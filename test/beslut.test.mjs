// Kör: node --test test/beslut.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { followDate, dueDecisions, missingFields, outcomeValues } from '../js/beslut.js';

test('uppföljningsdatum, även vid månadsskifte och årsskifte', () => {
  assert.equal(followDate('2v', '2026-12-21'), '2027-01-04');
  assert.equal(followDate('1m', '2027-01-31'), '2027-02-28');
  assert.equal(followDate('3m', '2026-11-30'), '2027-02-28');
  assert.equal(followDate('6m', '2027-01-15'), '2027-07-15');
});
test('bara beslut vars dag har kommit, äldst först, inte upphävda', () => {
  const r = (id, d, s = 'Gäller') => ({ _id: id, 'Följs upp': d, 'Status': s });
  const rows = [r('idag', '2027-01-10'), r('sen', '2027-01-11'), r('äldst', '2027-01-02T00:00:00'), r('utan', ''), r('bort', '2027-01-01', 'Upphävt'), { _id: 'gammalt' }];
  assert.deepEqual(dueDecisions(rows, '2027-01-10').map(x => x._id), ['äldst', 'idag']);
  assert.deepEqual(dueDecisions(undefined, '2027-01-10'), []);
});
test('fälten läggs bara till om de saknas', () => {
  assert.equal(missingFields({ fields: [{ name: 'Beslut' }] }).length, 3);
  assert.deepEqual(missingFields({ fields: [{ name: 'Förväntan' }, { name: 'Utfall' }] }).map(f => f.name), ['Följs upp']);
});
test('utfallet sparas sist, datumet töms och status ändras bara när den är ny', () => {
  assert.deepEqual(outcomeValues({ 'Status': 'Gäller' }, { asExpected: true }, '2027-01-10'), { 'Utfall': '2027-01-10: Som väntat', 'Följs upp': '' });
  assert.deepEqual(outcomeValues({ 'Status': 'Gäller', 'Utfall': 'Förra' }, { asExpected: false, text: ' Dyrare ', status: 'Ändrat' }, '2027-01-10'),
    { 'Utfall': 'Förra\n2027-01-10: Annorlunda. Dyrare', 'Följs upp': '', 'Status': 'Ändrat' });
});
