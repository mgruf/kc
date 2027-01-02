import test from 'node:test';
import assert from 'node:assert/strict';
import { sokord, nyckel, uppgifterFor } from '../js/lage.js';

test('sökorden är de man skriver i mejl', () => {
  assert.deepEqual(sokord('Johan Falk S4', '#JF4'), ['JF4', 'Johan Falk S4', 'Johan Falk', 'JF', 'Falk']);
  assert.deepEqual(sokord('Veronika', '#VERONIKA'), ['VERONIKA']);
  assert.deepEqual(sokord('Vita huset', '#VITT'), ['VITT', 'Vita huset']);
});
test('orden måste stå för sig själva', () => {
  const re = nyckel(['JF', 'Falk']);
  for (const s of ['JF - leverans', 'Falk film 2', '(JF)']) assert.ok(re.test(s), s);
  for (const s of ['JFK', 'Falkenberg', 'afalk']) assert.ok(!re.test(s), s);
});
test('uppgifter utan projekttagg hittas, andra projekts och privata inte', () => {
  const t = (title, tags = [], mode = 'jobb') => ({ title, tags, mode });
  const ut = uppgifterFor([t('A', ['#JF4']), t('Falk film 2, feedback', ['#ALL']), t('Falk, plan', ['#JF5']), t('Ringa Falk', [], 'privat'), t('Köp mjölk')], '#JF4', sokord('Johan Falk S4', '#JF4'), ['#JF5']);
  assert.deepEqual(ut.map(x => x.title), ['A', 'Falk film 2, feedback']);
});
