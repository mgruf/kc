// Kalenderns färg följer Google och Apple, och projektet ändrar den inte.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { S, calColorOf, evColor, inkOn, tagColor } = await import('../js/core.js');
S.data = {
  calendars: [{ id: 'g', name: 'Mathias', color: '#9fe1e7', _src: 'jobb' }, { id: 'egen', name: 'Egen', color: '#123456', _src: 'jobb' }, { id: 'a', name: 'Mathias', color: '#9FE1E7', _src: 'apple' }],
  layouts: { _KCAL: { colors: { g: '#FF0000' } } }, projects: [{ tag: '#JF5' }, { tag: '#VITT' }],
};
test('Google visar sina nya färger, egna koder behålls', () => {
  assert.equal(calColorOf('g'), '#039BE5'); assert.equal(calColorOf('egen'), '#123456'); assert.equal(calColorOf({ id: 'g', name: 'Mathias' }), '#039BE5');
});
test('Apple ändras inte, även om kalendern heter samma sak', () => { assert.equal(evColor({ calId: 'a', cal: 'Mathias', _src: 'apple' }), '#9FE1E7'); });
test('projektets tagg färgar inte händelsen', () => { assert.equal(evColor({ calId: 'g', cal: 'Mathias', tags: ['#JF5'] }), '#039BE5'); });
test('en ny färg vald i KC går före', () => { S.data.layouts._KCAL.egna = { g: '#00FF00' }; assert.equal(calColorOf('g'), '#00FF00'); });
test('två projekt får inte samma färg', () => { assert.notEqual(tagColor('#JF5'), tagColor('#VITT')); });
test('läsbar text', () => { assert.equal(inkOn('#F6BF26'), '#1C1C20'); assert.equal(inkOn('#3F51B5'), '#FFFFFF'); });
