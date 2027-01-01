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
