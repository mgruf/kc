// Flytt av rubriker i anteckningar: node test/outline.test.mjs
import assert from 'node:assert/strict';
import { sections, slots, nodesOf } from '../js/notes/outline.js';
const K = (...t) => t.map((x, i) => ({ tagName: x.toUpperCase(), i }));
// Titel, A(h2){a1,a2(h3)}, B(h2), C(h2){c1}
const k = K('h1', 'p', 'h2', 'p', 'h3', 'ul', 'h3', 'h2', 'p', 'h2', 'h3', 'p'), s = sections(k);
assert.deepEqual(s.map(x => [x.el.i, x.l, x.n]), [[2, 2, 3], [4, 3, 1], [6, 3, 1], [7, 2, 1], [9, 2, 2], [10, 3, 1]]);
assert.deepEqual(slots(s, 0), [0, 3, 4, 6], 'h2 får bara stå mellan h2:or');
assert.deepEqual(slots(s, 1), [0, 1, 2, 3, 4, 5, 6], 'h3 får stå var som helst');
assert.deepEqual(slots(s, 4), [0, 3, 4, 6]);
assert.deepEqual(nodesOf(k, k[2]).map(x => x.i), [2, 3, 4, 5, 6], 'underrubriker följer med');
assert.deepEqual(nodesOf(k, k[6]).map(x => x.i), [6]);
assert.deepEqual(nodesOf(k, k[9]).map(x => x.i), [9, 10, 11]);
assert.equal(sections(K('p', 'h2', 'h1')).length, 2, 'titel utan rubrikformat'); assert.equal(sections(K('h1', 'p')).length, 0);
console.log('outline ok');
