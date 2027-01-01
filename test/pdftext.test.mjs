// Texten i PDF-noterna: node test/pdftext.test.mjs
import assert from 'node:assert/strict';
import { pageText, rects, hit, wordAt, findAll, scenesOf, numberScenes, locate } from '../js/notes/pdftext.js';
const T = [1, 0, 0, -1, 0, 842], W = 595, H = 842;
const word = (s, x, y) => ({ str: s, transform: [12, 0, 0, 12, x, y], width: s.length * 7.2, height: 12 });
const letters = (s, x, y) => [{ str: '', transform: [12, 0, 0, 12, x, y], width: 0, height: 0 }, ...[...s].map((c, i) => ({ str: c, transform: [12, 0, 0, 12, x + i * 7.2, y], width: 7.2, height: 12 }))];

// Final Draft: en bokstav i taget, scennumret lite snett och på båda sidor.
const fd = [word('1005', 54, 706), word(' ', 83, 706), word('1005', 528, 706), ...letters('INT./EXT. KARINS BIL/HAMNEN - DAG 1', 90, 705), ...letters('I förbilen sitter MARTIN EK och ser ut.', 90, 682), ...letters('KARIN', 252, 640)];
const t = pageText(fd, T, W, H);
assert.equal(t.text, '1005 INT./EXT. KARINS BIL/HAMNEN - DAG 1 1005 I förbilen sitter MARTIN EK och ser ut. KARIN ');
assert.deepEqual(scenesOf(t).map(s => [s.sc, s.h]), [['1005', 'INT./EXT. KARINS BIL/HAMNEN - DAG 1']]);
assert.equal(findAll(t, 'martin ek').length, 1, 'sökning över bokstäver');
// Markering: en ruta per rad, rätt läge.
const [a] = findAll(t, 'förbilen sitter')[0], r = rects(t, a, a + 15);
assert.equal(r.length, 1); assert.ok(Math.abs(r[0][0] * W - (90 + 2 * 7.2)) < 0.2 && Math.abs(r[0][2] * W - 15 * 7.2) < 0.3);
assert.equal(rects(t, a, t.text.length).length, 2, 'två rader ger två rutor');
// Punkt → ord.
const p = hit(t, (90 + 7.2 * 5.1) / W, (842 - 680) / H); assert.equal(p.dist, 0);
assert.equal(t.text.slice(...wordAt(t, p.i)), 'förbilen');
// Vanlig PDF med hela rader, dubbelritad fetstil och vattenstämpel på tvären.
const u = pageText([word('12 INT. KÖK - DAG', 70, 700), word('12 INT. KÖK - DAG', 70.3, 700), word('Hej på dig', 70, 680), word('då.', 150, 680), { str: 'HEMLIGT', transform: [20, 20, -20, 20, 100, 300], width: 90, height: 28 }], T, W, H);
assert.equal(u.text, '12 INT. KÖK - DAG Hej på dig då. ');
assert.equal(scenesOf(u)[0].sc, '12');
// Rubrikformer.
const sc = s => scenesOf(pageText([word(s, 70, 700)], T, W, H)).map(x => x.sc)[0];
assert.equal(sc('12A. EXT. HAMNEN - NATT'), '12A'); assert.equal(sc('3.12 I/E. BIL - DAG'), '3.12');
assert.equal(sc('INT. KÖK - DAG 2'), '', 'speldag är inte scennummer'); assert.equal(sc('INT. KÖK - DAG'), ''); assert.equal(sc('Internt möte 12'), undefined); assert.equal(sc('Ext har 12 rader'), undefined);
const pp = [{ i: 1, scenes: [{ sc: '' }, { sc: '' }] }, { i: 2, scenes: [{ sc: '' }] }]; numberScenes(pp); assert.equal(pp[1].scenes[0].sc, '3');
const nr = (...h) => { const q = h.map((x, i) => ({ i, scenes: scenesOf(pageText([word(x, 70, 700)], T, W, H)) })); numberScenes(q); return q.map(x => x.scenes[0].sc); };
assert.deepEqual(nr('EXT. HAMNEN - NATT 12A', 'INT. KÖK - DAG 13'), ['12A', '13']);
assert.deepEqual(nr('EXT. HAMNEN - KVÄLL 1', 'INT. KÖK - DAG 1', 'INT. BAR - NATT 2'), ['1', '2', '3'], 'speldagar är inte scennummer');
// Ny version: citatet hittas på en annan sida.
const hitN = locate([{ i: 1, t: u }, { i: 2, t }], { p: 1, q: 'MARTIN EK och', sc: '' }, () => ''); assert.equal(hitN.p.i, 2); assert.equal(hitN.r.length, 1);
assert.equal(locate([{ i: 1, t: u }], { p: 1, q: 'finns inte' }, () => ''), null);
const rep3 = pageText([word('Anna går.', 70, 700), word('Anna går.', 70, 600), word('Anna går.', 70, 500)], T, W, H);
assert.ok(Math.abs(locate([{ i: 4, t: rep3 }], { p: 1, q: 'Anna går.', y: .2 }, () => '', 4 + (842 - 605) / 842).r[0][1] - (842 - 610) / 842) < .01, 'upprepad text: den närmast väntad plats');
assert.equal(pageText([], T, W, H).text, ''); assert.equal(hit(pageText([], T, W, H), .5, .5), null);
console.log('pdftext ok');
