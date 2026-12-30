import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureMeet, shortUrl } from '../js/meet.js';

const ev = { calendarId: 'c1', id: 'u1', start: '2026-12-30T12:00:00.000Z', src: 'jobb' };

test('länken från backend används direkt', async () => {
  const calls = [];
  assert.equal(await ensureMeet(async a => { calls.push(a); }, ev, 'https://meet.google.com/abc'), 'https://meet.google.com/abc');
  assert.deepEqual(calls, []);
});

test('saknas länken skapas den på händelsen', async () => {
  const calls = [];
  const api = async (a, p, post, src) => { calls.push([a, p, post, src]); return a === 'eventMore' ? { found: true, eventId: 'g1', meet: '' } : { meet: 'https://meet.google.com/ny' }; };
  assert.equal(await ensureMeet(api, ev, '', 0), 'https://meet.google.com/ny');
  assert.deepEqual(calls.map(c => c[0]), ['eventMore', 'addMeet']);
  assert.deepEqual(calls[1], ['addMeet', { calendarId: 'c1', eventId: 'g1' }, true, 'jobb']);
});

test('kommer länken senare hämtas händelsen igen, utan en andra länk', async () => {
  let more = 0, add = 0;
  const api = async a => a === 'addMeet' ? (add++, { meet: '' }) : { found: true, eventId: 'g1', meet: ++more > 2 ? 'https://meet.google.com/sen' : '' };
  assert.equal(await ensureMeet(api, ev, '', 0), 'https://meet.google.com/sen');
  assert.equal(add, 1);
});

test('hittas inte händelsen blir det ett fel som går att visa', async () => {
  await assert.rejects(ensureMeet(async () => ({ found: false }), ev, '', 0), /hittar inte händelsen/);
});

test('kort visning av länken', () => {
  assert.equal(shortUrl('https://meet.google.com/abc-defg-hij'), 'meet.google.com/abc-defg-hij');
});
