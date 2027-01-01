// Raden i Ny uppgift på telefonen. Kör: node --test test/tolka.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.addEventListener ||= () => {};
const { tolka, tidI, markera } = await import('../js/mob/tolka.js');
const V = {
  kontexter: ['Beslut', 'Svara', 'Ringa', 'Läsa', 'Tänka', 'Admin', 'Hemma', 'Ärenden'],
  personer: [{ name: 'Erik Berg', email: 'erik@x.se' }, { name: 'Kim Ek', email: 'kim@x.se', nara: true }, { name: 'Kim Alm', email: 'alm@x.se' }, { name: 'Bo Ek', email: 'bo@x.se' }, { name: 'Bo Sand', email: 'sand@x.se' }],
  projekt: [{ tag: '#JF5', name: 'Johan Falk 5' }, { tag: '#VITT', name: 'Vittring' }],
  projektFor: p => p.name === 'Erik Berg' ? ['#JF5'] : ['#JF5', '#VITT'],
};
const t = s => tolka(s, V);

test('allt i en mening', () => {
  const r = t('Ring Erik om båtarna på fredag 15 min');
  assert.equal(r.title, 'Ring Erik om båtarna');
  assert.deepEqual(r.ctx, ['Ringa']); assert.equal(r.person.email, 'erik@x.se'); assert.deepEqual(r.tags, ['#JF5']);
  assert.equal(r.tid, .25); assert.equal(new Date(r.due + 'T12:00').getDay(), 5); assert.equal(r.status, 'nasta');
  assert.deepEqual(r.ord.map(o => o.k).sort(), ['ctx', 'dag', 'pers', 'tid']);
});
test('bara en rubrik hamnar i Inkorgen', () => { const r = t('Idé till öppningen'); assert.equal(r.status, ''); assert.equal(r.person, null); assert.deepEqual(r.tags, []); });
test('förnamn: den som redan finns på en uppgift gäller, annars ingen gissning', () => {
  assert.equal(t('Fråga Kim om schemat').person.email, 'kim@x.se');
  assert.equal(t('Fråga Bo om schemat').person, null);
  assert.equal(t('Fråga Bo Sand om schemat').person.email, 'sand@x.se');
});
test('projektets namn i texten', () => { assert.deepEqual(t('Läs manus till Vittring').tags, ['#VITT']); assert.deepEqual(t('Budget JF5').tags, ['#JF5']); });
test('tecknen går före gissningen', () => {
  const r = t('Ring Erik !planera #VITT :Tänka');
  assert.equal(r.status, 'planera'); assert.deepEqual(r.tags, ['#VITT']); assert.deepEqual(r.ctx, ['Tänka']);
});
test('deadline, upprepning och klockslag', () => {
  const r = t('Skicka rapport varje vecka senast 12/12 kl 14'); assert.match(r.deadline, /-12-12$/); assert.equal(r.clock, '14:00'); assert.match(r.recur, /vecka/);
});
test('tid', () => {
  assert.equal(tidI('Klipp 1,5 tim').h, 1.5); assert.equal(tidI('Skriv pitch halvdag').h, 4); assert.equal(tidI('Ring om 15 min'), null); assert.equal(tidI('Avsnitt 3 minnen'), null);
});
test('markeringen ändrar inte texten', () => {
  const s = 'Ring Erik <b> på fredag 15 min', r = t(s), h = markera(s, r.ord, x => x.replace(/</g, '&lt;'));
  assert.equal(h.replace(/<\/?mark[^>]*>/g, '').replace(/&lt;/g, '<').replace('\u200b', ''), s); assert.match(h, /k-tid">15 min</);
});
