import assert from 'node:assert/strict';
import { byggTrad, gissa, visa, norm, hitta, allaPoster } from '../js/notes/para.js';
const n = (id, _src, folder, ...tags) => ({ id, _src, folder, tags: new Set(tags) });
assert.deepEqual(['0. 📥 Inbox', '1. 🧰 Projects', '2. 🏠 Areas', '3. 📌 Resources', '4. 🗂️ Archive', ''].map(x => gissa(x)), [['in', true], ['p', true], ['a', true], ['r', true], ['x', true], ['in', true]]);
assert.deepEqual(['#Film-S01', '_Slask', 'Arkiv 2019', 'Mallar', 'Familj', 'Områden', 'Resa 2022'].map(x => gissa(x)[0]), ['p', 'x', 'x', 'r', 'a', 'a', 'a']);
assert.equal(visa('2. 🏠 Areas'), 'Areas'); assert.equal(visa('#Film-S01'), 'Film-S01'); assert.equal(visa('2022 resa'), '2022 resa'); assert.equal(norm('#JohanFalk-S04'), norm('Johan Falk S04'));
const t = byggTrad({
  projekt: [{ tag: '#FA', name: 'Film A', mode: 'jobb' }, { tag: '#FB', name: 'Film B', mode: 'jobb', arkiv: true }],
  mappar: [{ src: 'jobb', name: 'Familj' }, { src: 'jobb', name: 'Film A' }],
  noter: [n(1, 'jobb', ''), n(2, 'jobb', '', 'fa'), n(3, 'jobb', 'Film A'), n(4, 'apple', '#Filmen-A1', 'fa'), n(5, 'apple', '#Gammal', 'gammal'), n(6, 'apple', '2. 🏠 Areas'), n(7, 'apple', '👨‍👩‍👧 Familj'), n(8, 'apple', '#FilmB', 'fb'), n(9, 'apple', '_Slask', 'fa')],
  cfg: { f: { slask: { g: 'r', ic: 'bok', col: '#123456' } } },
});
const id = l => l.map(x => x.id).sort();
assert.deepEqual(id(t.in.noter), [1], 'taggad lös anteckning ligger inte kvar i Inkorgen');
const A = hitta(t, 'proj:#FA'); assert.deepEqual(id(A.noter), [2, 3, 4, 9]); assert.equal(A.delar.length, 2); assert.equal(A.g, 'p');
assert.equal(hitta(t, 'proj:#FB').g, 'x', 'avslutat projekt hamnar i Arkiv');
assert.deepEqual(t.p.lista.map(x => x.namn), ['Film A', 'Gammal']);
assert.deepEqual(id(t.a.noter), [6, 7]); assert.deepEqual(hitta(t, 'mapp:familj').delar.map(d => d[0]), ['jobb', 'apple'], 'samma mapp i KC och Apple Notes är en rad');
assert.equal(hitta(t, 'jobb:Familj').key, 'mapp:familj'); assert.equal(hitta(t, 'apple:#Filmen-A1').key, 'proj:#FA');
assert.deepEqual([hitta(t, 'mapp:slask').g, hitta(t, 'mapp:slask').ic], ['r', 'bok']);
// inget får tappas bort: varje anteckning syns någonstans
assert.deepEqual([...new Set(['in', 'p', 'a', 'r', 'x'].flatMap(g => id(t[g].noter)))].sort(), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
assert.equal(allaPoster(t).length, 5);
assert.equal(byggTrad({ projekt: [{ tag: '#HEM', name: 'Hemmet', omrade: true }] }).a.lista[0].namn, 'Hemmet', 'ansvarsområde ligger under Områden');
console.log('para ok');
// Bara projekt är undermappar; resten blir filter i gruppens lista
{
  const { byggTrad, undermappar, filter, gruppNamn } = await import('../js/notes/para.js');
  const n = (id, folder) => ({ id, _src: 'apple', folder, tags: new Set() });
  const t = byggTrad({ projekt: [{ tag: '#A', name: 'Alfa' }, { tag: '#B', name: 'Beta', arkiv: true }, { tag: '#C', name: 'Hem', omrade: true }], noter: [n(1, '2. Areas'), n(2, 'Delat'), n(3, '_Gammalt')] });
  const k = (f, g) => f(t, g).map(x => x.namn).join();
  const bra = k(undermappar, 'p') === 'Alfa' && k(undermappar, 'a') === '' && k(filter, 'a') === 'Hem,Delat' && k(undermappar, 'x') === 'Beta' && k(filter, 'x') === 'Gammalt' && t.a.noter.length === 2 && gruppNamn('a') === 'Areas';
  if (!bra) throw new Error('platta grupper');
}
