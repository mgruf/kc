// Kör: node --test test/person.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPeople, onlyPerson } from '../js/person.js';
const c = (id, name, emails, phones = [], x = {}) => ({ id, name, emails, phones, labels: [], ...x });

test('samma namn på två kort blir en person, och kan delas upp', () => {
  const cards = [c('people/1', 'Anna Andersson', ['a@x.se'], [], { labels: ['#JF5'] }), c('apple:1', 'anna  andersson', ['A@x.se', 'a@y.se'], ['070-123 45 67'])];
  const [p, ...rest] = buildPeople(cards);
  assert.equal(rest.length, 0);
  assert.deepEqual(p.emails, ['a@x.se', 'a@y.se']);
  assert.deepEqual(p.phones, ['070-123 45 67']);
  assert.equal(p.id, 'people/1');
  assert.deepEqual(p.card.emails, ['a@x.se']);
  assert.equal(buildPeople(cards, { splits: ['anna andersson'] }).length, 2);
});
test('samma nummer skrivet olika, växelnummer och info@', () => {
  assert.equal(buildPeople([c('1', 'Anna', ['a@x.se'], ['070-123 45 67']), c('2', 'Anna Andersson', ['b@x.se'], ['+46 70 123 45 67'])]).length, 1);
  const two = buildPeople([c('1', 'Anna A', ['info@x.se'], ['08-123 456 78']), c('2', 'Bo B', ['info@x.se', 'bo@x.se'], ['08-123 456 78'])]);
  assert.deepEqual(two.map(p => p.emails), [['info@x.se'], ['bo@x.se']]);
});
test('bara förnamn slås inte ihop, kort utan e-post behålls', () => {
  assert.equal(buildPeople([c('1', 'Anna', ['a@x.se']), c('2', 'Anna', ['b@x.se'])]).length, 2);
  assert.equal(buildPeople([c('people/9', 'Pappa', [], ['0701234567'])])[0].key, 'people/9');
});
test('egen länk', () => {
  assert.deepEqual(buildPeople([c('1', 'Anna A', ['a@x.se'])], { links: { 'ny@z.se': 'a@x.se' } })[0].emails, ['a@x.se', 'ny@z.se']);
});
test('namnet man skriver', () => {
  const ps = buildPeople([c('1', 'Anna Andersson', ['a@x.se']), c('2', 'Anna Berg', ['b@x.se'])]);
  assert.equal(onlyPerson('anna andersson', ps).id, '1');
  assert.equal(onlyPerson('ber', ps).id, '2');
  assert.equal(onlyPerson('anna', ps), null);
});
