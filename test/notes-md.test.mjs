// Anteckningar: Markdown → HTML får aldrig tappa text. node test/notes-md.test.mjs
import assert from 'node:assert/strict';
import { mdToHtml } from '../js/notes/md.js';
import { writeMd, readMd, newNoteMd } from '../js/notes/pdfnotes.js';
const h = mdToHtml('- a\n- [ ] b\n1. c\n');
assert.ok(/<ul><li>a/.test(h) && /class="chk"><li data-done="0">b/.test(h) && /<ol><li>c/.test(h), 'blandade listor');
assert.ok(!/\[ \]/.test(mdToHtml('- [ ]\n')), 'tom checklisterad');
assert.ok(mdToHtml('  - a\n  - b\n').includes('<li>b'), 'indragen från början');
assert.ok(mdToHtml('- a\n  fortsätter\n- b\n').includes('a fortsätter'));
assert.ok(mdToHtml('| A | B |\n| --- | --- |\n| x \\| y | z |\n').includes('<td>x | y</td><td>z</td>'), 'lodstreck i tabell');
assert.ok(mdToHtml('3. tre\n').includes('start="3"'));
// PDF-noter: egen text runt listan står kvar, och rubriken får flyttas.
const d = { v: 1, file: 'f', name: 'a.pdf', ann: [] }, m0 = newNoteMd({ id: 'f', name: 'a.pdf' }, '#JF5');
const own = m0.trimEnd() + '\n\nMin egen slutsats.\n\n## Att ta upp\n\n- **s. 4** hittar på\n';
const m1 = writeMd(own, { ...d, ann: [{ id: '1', t: 'note', p: 2, y: .1, n: 'Hej' }] });
assert.ok(m1.includes('Min egen slutsats.') && m1.includes('## Att ta upp\n\n- **s. 4** hittar på') && m1.includes('- **s. 2** Not – Hej') && !m1.includes('Inga noter än'));
assert.equal(writeMd(m1, readMd(m1)), m1, 'samma data ger samma text'); assert.equal(m1.match(/Noter i PDF:en/g).length, 1);
console.log('notes-md ok');
