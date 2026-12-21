// Planeraren → uppgift: titel, dag och anteckning.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.location ??= { hash: '', search: '', href: 'https://x.test/kc/plan2.html' };
const { dueFor, taskPayload } = await import('../js/plan2/uppgift.js');
const item = { name: 'Picture lock', section: 'Klipp', start: '2027-03-01', end: '2027-03-05' };

test('dagen räknas från fasens start men aldrig bakåt i tiden', () => {
  assert.equal(dueFor('2027-03-01', 7, '2026-12-21'), '2027-02-22');
  assert.equal(dueFor('2027-01-01', 14, '2026-12-21'), '2026-12-21');
});
test('projektet läggs till en gång och datumen följer med', () => {
  const p = taskPayload(item, { tag: 'ABC', title: 'Boka visning', due: '2027-02-22', url: 'https://x.test/kc/#/plan/ABC' });
  assert.deepEqual(p, { title: 'Boka visning #ABC', due: '2027-02-22', listId: '', notes: 'I planen: Klipp · Picture lock, 2027-03-01 till 2027-03-05\nLänk: https://x.test/kc/#/plan/ABC' });
  assert.equal(taskPayload(item, { tag: 'ABC', title: 'Visning #abc' }).title, 'Visning #abc');
});
test('milstolpe får ett datum', () => assert.match(taskPayload({ ...item, end: item.start }, { tag: 'ABC' }).notes, /Picture lock, 2027-03-01$/));
