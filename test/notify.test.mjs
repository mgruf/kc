// Notiser med knappar: uppgiften följer med, och bara öppna uppgifter räknas som öppna.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'test' }, configurable: true });
globalThis.window ??= globalThis; globalThis.document ??= { addEventListener() {}, documentElement: { classList: { contains: () => false } } };
globalThis.addEventListener ??= () => {};
const { S, ymd, addDays } = await import('../js/core.js');
const { notifyPlan, openIds } = await import('../js/notify.js');

test('uppgiften följer med i notisen', () => {
  const d = ymd(addDays(new Date(), 3)), bas = { listId: 'L', list: 'Jobb', mode: 'jobb', _src: 'jobb' };
  S.data = { events: [], calendars: [], projects: [], birthdays: [], taskLists: [], collections: [], tasks: [
    { ...bas, id: 'a', title: 'Ring', due: d, notes: 'Klockan: 14:00' },
    { ...bas, id: 'b', title: 'Betala', notes: `Upprepa: varje månad\nDeadline: ${d}` },
    { ...bas, id: 'c', title: 'Redan klar', due: d, notes: 'Klockan: 15:00' },
  ] };
  S.done = { c: true };
  const plan = notifyPlan(), hit = id => plan.find(x => x.id === id);
  assert.deepEqual(hit('t-a').task, { id: 'a', listId: 'L', src: 'jobb', recur: false });
  assert.equal(hit('d0-b').task.recur, true);
  assert.equal(hit('d1-b').task.id, 'b');
  assert.equal(hit('t-c'), undefined);
  assert.ok(plan.filter(x => x.id.startsWith('m-')).every(x => !x.task));
  assert.deepEqual(openIds(), ['a', 'b']);
});
