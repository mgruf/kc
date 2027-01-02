// Kalenderns egna # får inte bli projekt, och Typ i registret styr vad ett projekt är.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: k => k === 'kc_sources' ? '[{"id":"jobb","url":"x","key":"k"}]' : null, setItem() {}, removeItem() {} };
const C = await import('../js/core.js');
const { S, merge, projects, projTagg } = C;

S.raw = { jobb: {
  projects: [{ tag: '#JF5', name: 'Johan Falk S5', mode: 'jobb' }, { tag: '#KRETA', name: 'Kreta', mode: 'privat' }, { tag: '#HUSET', name: 'Huset', mode: 'privat' }],
  collections: [{ name: 'Projekt', fields: [], rows: [{ Tagg: '#JF5' }, { Tagg: 'kreta', Typ: 'Projekt' }, { Tagg: '#HUSET', Typ: 'Area' }] }],
  tasks: [{ id: 't', title: 'Måla #BALKONG', tags: ['#BALKONG'] }], notes: [],
  events: [
    { id: 'a', title: 'Arsenal vs Bournemouth (H)', description: 'Join In #ARSBOU', tags: ['#ARSBOU'], allDay: true, start: '2026-12-13' },
    { id: 'b', title: 'Möte', description: 'Gäller #JF5', tags: ['#JF5'], allDay: true, start: '2026-12-14' },
    { id: 'c', title: 'Hämta nycklar #STUGAN', tags: ['#STUGAN'], allDay: true, start: '2026-12-15' }],
} };

test('kalenderns taggar skapar inga projekt', () => {
  for (let i = 0; i < 2; i++) merge();   // samma svar slås ihop flera gånger
  assert.deepEqual(projects().map(p => p.tag).sort(), ['#BALKONG', '#HUSET', '#JF5', '#KRETA']);
  assert.equal(projects().find(p => p.tag === '#JF5').events.length, 1);
  assert.deepEqual(S.data.events.map(e => e.tags), [[], ['#JF5'], ['#STUGAN']]);
});
test('typ: tomt är produktion på jobbet och område privat', () => {
  assert.deepEqual(S.data.projects.map(p => p.typ), ['produktion', 'projekt', 'område']);
});
test('taggen för ett nytt projekt', () => {
  assert.equal(projTagg('Resa till Rom!'), '#RESA-TILL-ROM');
  assert.equal(projTagg('Café på ön'), '#CAFE-PÅ-ÖN');
  assert.equal(projTagg('2027'), '#P-2027');
  assert.equal(projTagg(' !'), '');
});
