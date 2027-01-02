// Upprepningsregler: det fmtRule skriver ska parseRule kunna läsa tillbaka.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { parseRule, fmtRule } = await import('../js/recur.js');

test('antal gånger kvar överlever fram och tillbaka, även 1', () => {
  for (const n of [1, 2, 3, 12]) {
    const s = fmtRule({ f: 'd', n: 1, days: [], count: n });
    assert.equal(parseRule(s).count, n, s);
    assert.equal(fmtRule(parseRule(s)), s);
  }
});
test('slutet stör inte resten av regeln', () => {
  const r = parseRule('varannan vecka mån, ons · 1 gång till');
  assert.deepEqual([r.f, r.n, r.days, r.count], ['w', 2, [1, 3], 1]);
});

test('den 31 hoppar tillbaka till den 31 efter en kort månad', async () => {
  const { nextDate } = await import('../js/recur.js');
  assert.equal(nextDate('2027-01-31', 'varje månad den 31'), '2027-02-28');
  assert.equal(nextDate('2027-02-28', 'varje månad den 31'), '2027-03-31');
});

test('nästa gång: räknar ned antalet och flyttar fram deadline, utan att skapa något', async () => {
  const { nextInstance } = await import('../js/recur.js');
  assert.equal(nextInstance({ title: 'x', notes: '', due: '2030-01-07' }), null);
  const n = nextInstance({ title: 'x', notes: 'Upprepa: varje vecka mån · 2 gånger till\nDeadline: 2030-01-09', due: '2030-01-07' });
  assert.equal(n.due, '2030-01-14'); assert.match(n.notes, /Deadline: 2030-01-16/); assert.match(n.notes, /1 gång till/);
  assert.ok(nextInstance({ title: 'x', notes: 'Upprepa: varje dag · tills 2030-01-07', due: '2030-01-07' }).slut);
});
