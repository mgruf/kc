import test from 'node:test';
import assert from 'node:assert/strict';
import { syncPlan, syncSteps, runSync, fillText } from '../js/synk.js';

const G = (id, name, emails = [], phones = [], o = {}) => ({ id: 'people/' + id, name, emails, phones, ...o });
const A = (id, name, emails = [], phones = [], o = {}) => ({ id: 'apple:' + id, name, emails, phones, ...o });

test('kort som bara finns på ena sidan skulle skapas på den andra', () => {
  const p = syncPlan([G(1, 'Anna Andersson', ['anna@x.se']), A(1, 'Bo Berg', ['bo@y.se'])]);
  assert.deepEqual(p.toApple.map(x => x.name), ['Anna Andersson']);
  assert.deepEqual(p.toGoogle.map(x => x.name), ['Bo Berg']);
});
test('saknade adresser, nummer och företag fylls i åt båda hållen', () => {
  const p = syncPlan([G(1, 'Anna Andersson', ['anna@jobb.se'], ['070-123 45 67'], { org: 'Bigster' }), A(1, 'Anna Andersson', ['anna@privat.se'], ['+46 70 123 45 67'])]);
  assert.deepEqual(fillText(p.fill[0], 'google'), ['anna@privat.se']);
  assert.deepEqual(fillText(p.fill[0], 'icloud'), ['anna@jobb.se', 'Bigster']);
});
test('olika uppgifter: inget fylls i för den personen', () => {
  const p = syncPlan([G(1, 'Anna Andersson', ['a@x.se'], [], { title: 'VD' }), A(1, 'Anna Andersson', ['a@x.se', 'b@x.se'], [], { title: 'Producent' })]);
  assert.equal(p.conflicts[0].diff[0].field, 'title');
  assert.equal(p.fill.length, 0);
});
test('likadana kort räknas som klara, dubbletter rörs inte', () => {
  const p = syncPlan([G(1, 'Anna Andersson', ['a@x.se']), A(1, 'Anna Andersson', ['a@x.se']), G(2, 'Bo Berg', ['b@x.se']), G(3, 'Bo Berg', ['b@y.se']), A(3, 'Bo Berg', [], ['0701234567'])]);
  assert.equal(p.same, 1);
  assert.deepEqual(p.dupes.map(({ cards, ...d }) => d), [{ name: 'Bo Berg', google: 2, icloud: 1 }]);
  assert.equal(syncSteps(p).length, 0);
});
test('stegen behåller allt Google-kortet redan har och lägger till det nya', () => {
  const p = syncPlan([G(1, 'Anna Andersson', ['anna@jobb.se'], [], { notes: 'viktig', title: 'VD' }), A(1, 'Anna Andersson', ['anna@privat.se'], ['0701234567'])]);
  const s = syncSteps(p);
  assert.deepEqual(s.map(x => x.where), ['Google', 'iCloud']);
  assert.deepEqual(s[0].google, { id: 'people/1', name: 'Anna Andersson', notes: 'viktig', emails: ['anna@jobb.se', 'anna@privat.se'], phones: ['0701234567'], org: '', title: 'VD' });
  assert.deepEqual(s[1].apple, { id: 'apple:1', emails: ['anna@jobb.se'], phones: [], title: 'VD' });
});
test('runSync skriver högst limit steg och stannar vid fel', async () => {
  const steps = [1, 2, 3].map(i => ({ name: 'P' + i, google: { i } }));
  const seen = [];
  const r = await runSync(steps, 2, { google: async c => seen.push(c.i), apple: async () => {} });
  assert.deepEqual(seen, [1, 2]); assert.equal(r.done.length, 2);
  const r2 = await runSync(steps, 3, { google: async c => { if (c.i === 2) throw new Error('nej'); }, apple: async () => {} });
  assert.equal(r2.done.length, 1); assert.match(r2.error, /P2: nej/);
});
test('kollegors adresser på ett kort kopieras inte, och samma adress tas en gång', () => {
  const p = syncPlan([
    G(1, 'Alex Jönsson', ['alex@b.se', 'amanda@b.se', 'eget@b.se', 'Eget@b.se']), A(1, 'Alex Jönsson', ['alex@b.se']),
    G(2, 'Amanda Ek', ['amanda@b.se']), A(2, 'Amanda Ek', ['amanda@b.se']),
  ]);
  assert.deepEqual(fillText(p.fill[0], 'icloud'), ['eget@b.se']);
});
test('runSync hoppar över kort som inte går att ändra och fortsätter', async () => {
  const steps = [1, 2, 3].map(i => ({ name: 'P' + i, apple: { id: 'apple:' + i } }));
  const logged = [];
  const r = await runSync(steps, 3, { google: async () => {}, apple: async a => a.id === 'apple:2' ? { ok: true, skipped: 'anteckning' } : { ok: true } }, e => logged.push(e));
  assert.equal(r.done.length, 2); assert.equal(r.error, undefined);
  assert.equal(logged[1].skipped, 'anteckning');
});
test('kort med samma namn på båda sidor och inget annat gemensamt skapas inte igen', () => {
  const p = syncPlan([G(1, 'Polisen', [], []), A(1, 'Polisen', [], []), G(2, 'Dagsljus', ['info@dagsljus.se'])]);
  assert.deepEqual(p.toApple.map(x => x.name), ['Dagsljus']);
  assert.equal(p.toGoogle.length, 0);
  assert.equal(p.same, 1);
});
test('kort utan namn, adress och nummer skapas inte på andra sidan', () => {
  const p = syncPlan([G(1, '', [], []), G(2, 'Dagsljus', ['info@dagsljus.se'])]);
  assert.deepEqual(p.toApple.map(x => x.name), ['Dagsljus']);
});
test('valt värde skrivs till andra sidan', async () => {
  const { resolveStep } = await import('../js/synk.js');
  const p = syncPlan([G(1, 'Anna Andersson', ['anna@x.se'], [], { org: 'Bigster' }), A(1, 'Anna Andersson', ['anna@x.se'], [], { org: 'SVT' })]);
  const c = p.conflicts[0];
  const a = resolveStep(c, 'org', 'google');
  assert.deepEqual(a.apple, { id: 'apple:1', set: { org: 'Bigster' } });
  const g = resolveStep(c, 'org', 'icloud');
  assert.equal(g.google.org, 'SVT'); assert.deepEqual(g.google.emails, ['anna@x.se']); assert.equal(g.google.id, 'people/1');
});
test('flera val för samma person blir ett steg per sida', async () => {
  const { resolveSteps } = await import('../js/synk.js');
  const p = syncPlan([G(1, 'Anna Andersson', ['anna@x.se'], [], { org: 'Bigster', title: 'Producent' }), A(1, 'Anna Andersson', ['anna@x.se'], [], { org: 'SVT', title: 'Regissör' })]);
  const s = resolveSteps(p.conflicts, new Map([['people/1|org', 'icloud'], ['people/1|title', 'icloud']]));
  assert.equal(s.length, 1); assert.equal(s[0].google.org, 'SVT'); assert.equal(s[0].google.title, 'Regissör');
  const t = resolveSteps(p.conflicts, new Map([['people/1|org', 'google'], ['people/1|title', 'google']]));
  assert.deepEqual(t[0].apple.set, { org: 'Bigster', title: 'Producent' });
});
test('dubbletter slås ihop till kortet med mest uppgifter, per sida', async () => {
  const { mergeSteps } = await import('../js/synk.js');
  const p = syncPlan([G(1, 'Anna Andersson', ['anna@x.se']), G(2, 'Anna Andersson', ['anna@x.se', 'anna@y.se'], ['0701234567']), A(1, 'Anna Andersson', ['anna@x.se'])]);
  const s = mergeSteps(p.dupes[0]);
  assert.equal(s.length, 1); assert.equal(s[0].where, 'Google');
  assert.deepEqual(s[0].merge, { keep: 'people/2', remove: ['people/1'] });
});
