// Påminnelser på uppgifter: text fram och tillbaka, tidpunkter, notiser och upprepning.
import test from 'node:test';
import assert from 'node:assert/strict';
const LS = {}; globalThis.localStorage ??= { getItem: k => LS[k] ?? null, setItem(k, v) { LS[k] = v; }, removeItem(k) { delete LS[k]; } };
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'test' }, configurable: true });
globalThis.window ??= globalThis; globalThis.document ??= { addEventListener() {}, documentElement: { classList: { contains: () => false } } };
globalThis.addEventListener ??= () => {};
const { S, ymd, addDays, setDeadlineLine, deadlineOf, deadlineTimeOf } = await import('../js/core.js');
const { tolkaRad, radAv, tider, narText, kortRad } = await import('../js/paminn.js');
const { notifyPlan } = await import('../js/notify.js');
const { anchorOf, parseRule } = await import('../js/recur.js');
const nar = t => tider(t).map(x => narText(new Date(x.at)));

test('raden tolkas och skrivs i fast form', () => {
  assert.equal(radAv(tolkaRad('3 tim före, 1 dygn innan, 3 timmar innan, strunt, dagen före kl 19, 90 min, 2 veckor')), '2 veckor innan, 1 dag innan, dagen innan kl 19:00, 3 timmar innan, 90 minuter innan');
  for (const s of ['när det är dags', '1 minut innan', '1 timme innan', '5 dagar innan', 'samma dag kl 06:30', '3 dagar innan kl 08:00']) assert.equal(radAv(tolkaRad(s)), s);
  assert.equal(kortRad('1 dag innan, 3 timmar innan'), '1 dag innan och 1 till');
});
test('räknas från deadline med klockslag, annars planerad dag, annars inget', () => {
  const n = 'Påminn: 1 dag innan, 3 timmar innan, dagen innan kl 19:00';
  assert.deepEqual(nar({ due: '2027-01-02', notes: 'Deadline: 2027-01-05\nDeadlinetid: 07:00\n' + n }), ['mån 4 jan 07.00', 'mån 4 jan 19.00', 'tis 5 jan 04.00']);
  assert.deepEqual(nar({ due: '2027-01-05', notes: 'Klockan: 12:00\n' + n }), ['mån 4 jan 12.00', 'mån 4 jan 19.00', 'tis 5 jan 09.00']);
  assert.deepEqual(nar({ due: '2027-01-05', notes: 'Påminn: 1 dag innan' }), ['mån 4 jan 09.00']);
  assert.deepEqual(nar({ notes: n }), []);
});
test('hela dagar behåller klockslaget över sommartid', () => assert.deepEqual(nar({ notes: 'Deadline: 2027-03-28\nDeadlinetid: 09:00\nPåminn: 1 dag innan, 1 vecka innan' }), ['sön 21 mar 09.00', 'lör 27 mar 09.00']));
test('deadlinetiden följer deadline', () => {
  const n = 'Deadline: 2027-01-05\nDeadlinetid: 07:00\nHej';
  const flyttad = { notes: setDeadlineLine(n, '2027-02-02') }; assert.equal(deadlineOf(flyttad), '2027-02-02'); assert.equal(deadlineTimeOf(flyttad), '07:00');
  assert.equal(setDeadlineLine(n, ''), 'Hej');
});
test('egna påminnelser ersätter kl 9-notiserna', () => {
  const d = n => ymd(addDays(new Date(), n)), bas = { listId: 'L', list: 'Jobb', mode: 'jobb', _src: 'jobb' };
  S.data = { events: [], calendars: [], projects: [], birthdays: [], taskLists: [], collections: [], tasks: [
    { ...bas, id: 'a', title: 'Ställ ut kärlet', notes: `Deadline: ${d(3)}\nDeadlinetid: 07:00\nPåminn: 1 dag innan, 3 timmar innan` },
    { ...bas, id: 'b', title: 'Utan egna', notes: `Deadline: ${d(3)}\nDeadlinetid: 08:00` },
    { ...bas, id: 'c', title: 'Långt fram', notes: `Deadline: ${d(20)}\nPåminn: 1 vecka innan, 1 dag innan` },
    { ...bas, id: 'e', title: 'Vid klockslaget', due: d(2), notes: 'Klockan: 14:00\nPåminn: när det är dags' },
  ] };
  S.done = {};
  const plan = notifyPlan(), ids = x => plan.filter(p => p.task?.id === x).map(p => p.id);
  assert.deepEqual(ids('a'), ['p0-a', 'p1-a']);
  assert.deepEqual(plan.filter(p => p.task?.id === 'a').map(p => p.body), ['Deadline i morgon kl 07.00', 'Deadline i dag kl 07.00']);
  assert.deepEqual(ids('b'), ['d1-b', 'd0-b']);
  const b = plan.find(p => p.id === 'd0-b'); assert.equal(new Date(b.at).getHours(), 7); assert.equal(b.title, 'Deadline idag kl 08.00');
  assert.deepEqual(ids('c'), ['p0-c']);   // dagen innan ligger bortom två veckor och kommer med senare
  assert.deepEqual(ids('e'), ['t-e']);    // inte två notiser samma minut
});
test('upprepningen räknas från den dag som passar regeln', () => {
  const r = parseRule('var 4:e vecka tis'), t = (due, dl) => ({ due, notes: dl ? 'Deadline: ' + dl : '' });
  assert.equal(anchorOf(t('2027-01-04', '2027-01-05'), r), '2027-01-05');
  assert.equal(anchorOf(t(null, '2027-01-05'), r), '2027-01-05');
  assert.equal(anchorOf(t('2027-01-04', '2027-01-08'), parseRule('varje vecka mån')), '2027-01-04');
  assert.equal(anchorOf(t('2027-01-04', '2027-01-05'), parseRule('var 4:e vecka')), '2027-01-04');
});
