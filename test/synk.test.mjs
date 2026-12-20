import test from 'node:test';
import assert from 'node:assert/strict';
import { syncPlan } from '../js/synk.js';

const G = (id, name, emails = [], phones = [], o = {}) => ({ id: 'people/' + id, name, emails, phones, ...o });
const A = (id, name, emails = [], phones = [], o = {}) => ({ id: 'apple:' + id, name, emails, phones, ...o });

test('kort som bara finns på ena sidan skulle skapas på den andra', () => {
  const p = syncPlan([G(1, 'Anna Andersson', ['anna@x.se']), A(1, 'Bo Berg', ['bo@y.se'])]);
  assert.deepEqual(p.toApple.map(x => x.name), ['Anna Andersson']);
  assert.deepEqual(p.toGoogle.map(x => x.name), ['Bo Berg']);
});
test('saknade adresser, nummer och företag fylls i åt båda hållen', () => {
  const p = syncPlan([G(1, 'Anna Andersson', ['anna@jobb.se'], ['070-123 45 67'], { org: 'Bigster' }), A(1, 'Anna Andersson', ['anna@privat.se'], ['+46 70 123 45 67'])]);
  assert.deepEqual(p.fill, [{ name: 'Anna Andersson', google: ['anna@privat.se'], icloud: ['anna@jobb.se', 'Bigster'] }]);
  assert.equal(p.conflicts.length, 0);
});
test('olika roll på båda sidor är en fråga, inte en ändring', () => {
  const p = syncPlan([G(1, 'Anna Andersson', ['a@x.se'], [], { title: 'VD' }), A(1, 'Anna Andersson', ['a@x.se'], [], { title: 'Producent' })]);
  assert.equal(p.conflicts[0].diff[0].field, 'title');
  assert.equal(p.fill.length, 0);
});
test('likadana kort räknas som klara, dubbletter rapporteras', () => {
  const p = syncPlan([G(1, 'Anna Andersson', ['a@x.se']), A(1, 'Anna Andersson', ['a@x.se']), G(2, 'Bo Berg', ['b@x.se']), G(3, 'Bo Berg', ['b@y.se'])]);
  assert.equal(p.same, 1);
  assert.deepEqual(p.dupes, [{ name: 'Bo Berg', google: 2, icloud: 0 }]);
});
