// Kör: node --test test/kc-mcp.test.mjs   (Node 22.18 eller senare)
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const env = { SUPABASE_URL: 'https://sb.test', SUPABASE_ANON_KEY: 'anon', KC_OWNER: 'agare', KC_JOBB_URL: 'https://jobb.test', KC_JOBB_KEY: 'hemlig-j', KC_PRIVAT_URL: 'https://privat.test', KC_PRIVAT_KEY: 'hemlig-p' };
globalThis.Deno = { env: { get: k => env[k] }, serve() {} };
globalThis.localStorage = { getItem: () => null, setItem() {} };
const { handler, nextDate, parseRule, nextOccurrence, setMeta, withBody } = await import('../supabase/functions/kc-mcp/index.ts');
const recur = await import('../js/recur.js');

const TODAY = '2026-12-21';
const task = (id, title, x = {}) => ({ id, title, notes: '', due: null, listId: 'l1', list: 'Mina uppgifter', tags: (title.toUpperCase().match(/#[A-ZÅÄÖ0-9_-]+/g) || []), waiting: false, position: id, ...x });
let db, calls, down;
beforeEach(() => {
  calls = []; down = {};
  db = {
    jobb: {
      ok: true, today: TODAY, layouts: {}, doneTasks: [{ id: 'd1', title: 'Gammal #JF5', listId: 'l1', list: 'Mina uppgifter', completed: '2026-12-20T10:00:00Z', tags: ['#JF5'] }],
      projects: [{ tag: '#JF4', name: 'Johan Falk S4' }, { tag: '#JF5', name: 'Johan Falk S5' }],
      taskLists: [{ id: 'in', title: '📥 INBOX', waiting: false }, { id: 'l1', title: 'Mina uppgifter', waiting: false }, { id: 'w', title: '⏳ Väntar på', waiting: true }],
      tasks: [
        task('a', 'Läs manus ep 3 #JF5', { due: '2026-12-20', notes: 'Fokusera på slutet\nStatus: Fokus\nKontakt: Anna Berg <anna@x.se>' }),
        task('b', 'Ring location', { due: '2026-12-24' }),
        task('c', 'Avtal klart #JF-S4', { tags: ['#JF4'], listId: 'w', list: '⏳ Väntar på', waiting: true }),
        task('d', 'Gömd', { notes: 'Visa från: 2027-01-10' }),
        task('e', 'Veckorapport', { due: '2026-12-07', notes: 'Upprepa: varje vecka mån · 3 gånger till' }),
      ],
    },
    privat: { ok: true, today: TODAY, layouts: {}, projects: [], taskLists: [{ id: 'p1', title: 'Hemma', waiting: false }], doneTasks: [], tasks: [task('p', 'Köp julgran', { listId: 'p1', list: 'Hemma', deadline: null, notes: 'Deadline: 2026-12-22' })] },
  };
});
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url.endsWith('/auth/v1/user')) {
    const u = /Bearer (.+)/.exec(init.headers.Authorization)[1];
    return u === 'ogiltig' ? new Response('{}', { status: 401 }) : Response.json({ id: u });
  }
  const acc = url === env.KC_JOBB_URL ? 'jobb' : url === env.KC_PRIVAT_URL ? 'privat' : assert.fail('okänd adress ' + url);
  const { action, key, ...p } = JSON.parse(init.body);
  assert.equal(key, acc === 'jobb' ? 'hemlig-j' : 'hemlig-p');
  assert.equal(init.method, 'POST');
  if (down[acc]) return new Response('<html>Too many simultaneous</html>');
  if (action === 'data') return Response.json(db[acc]);
  if (action === 'contacts') return Response.json({ ok: true, contacts: [{ name: 'Bo Ek', emails: ['bo@x.se'] }, { name: 'Bo Alm', emails: ['alm@x.se'] }, { name: 'Utan Mejl', emails: [] }] });
  calls.push({ acc, action, ...p });
  if (action === 'addTask') return Response.json({ ok: true, id: 'ny', listId: p.listId || 'in', list: p.listId === 'w' ? '⏳ Väntar på' : '📥 INBOX' });
  return Response.json({ ok: true, id: p.newListId ? 'flyttad' : p.taskId, listId: p.newListId || p.listId });
};
const req = (body, token = 'agare', path = '', method = 'POST') => handler(new Request('https://sb.test/functions/v1/kc-mcp' + path, { method, headers: token ? { authorization: 'Bearer ' + token } : {}, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) }));
const rpc = async (method, params) => (await (await req({ jsonrpc: '2.0', id: 1, method, params })).json());
const call = async (name, args = {}) => { const { result } = await rpc('tools/call', { name, arguments: args }); const t = result.content[0].text; if (result.isError) throw new Error(t); try { return JSON.parse(t); } catch { return t; } };
/** Tömmer mellanlagringen: varje ändring gör det. */
const fresh = async () => { await call('update_task', { id: 'b', due: '2026-12-24' }); calls = []; };
const ids = r => r.tasks.map(t => t.id);

test('bara ägaren släpps in', async () => {
  const r = await req({}, null);
  assert.equal(r.status, 401);
  assert.match(r.headers.get('WWW-Authenticate'), /kc-mcp\/\.well-known\/oauth-protected-resource/);
  assert.equal((await req({}, 'ogiltig')).status, 401);
  assert.equal((await req({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'thea')).status, 403);
  assert.deepEqual(await (await req(null, 'thea', '/access', 'GET')).json(), { tasks: false });
  assert.deepEqual(await (await req(null, 'agare', '/access', 'GET')).json(), { tasks: true });
  env.KC_OWNER = '';
  assert.equal((await req({}, 'agare')).status, 403);
  env.KC_OWNER = 'agare';
});
test('initialize, tools/list och notiser', async () => {
  const i = await rpc('initialize', { protocolVersion: '2025-06-18' });
  assert.equal(i.result.protocolVersion, '2025-06-18');
  assert.equal((await rpc('tools/list')).result.tools.length, 6);
  assert.equal((await req({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  assert.equal((await rpc('tools/call', { name: 'delete_task' })).error.code, -32602);
});
test('lista och filtrera', async () => {
  await fresh();
  const all = await call('list_tasks');
  assert.deepEqual(ids(all), ['e', 'a', 'p', 'b', 'c']);
  assert.deepEqual(all.tasks[1], { id: 'a', title: 'Läs manus ep 3', status: 'Fokus', project: '#JF5', person: 'Anna Berg <anna@x.se>', due: '2026-12-20', list: 'Mina uppgifter', account: 'jobb', notes: 'Fokusera på slutet' });
  assert.deepEqual(ids(await call('list_tasks', { when: 'today' })), ['e', 'a']);
  assert.deepEqual(ids(await call('list_tasks', { when: 'week', account: 'privat' })), ['p']);
  assert.deepEqual(ids(await call('list_tasks', { status: 'väntar' })), ['c']);
  assert.deepEqual(ids(await call('list_tasks', { status: 'ingen' })), ['e', 'p', 'b']);
  assert.deepEqual(ids(await call('list_tasks', { project: 'Johan Falk S5' })), ['a']);
  assert.deepEqual(ids(await call('list_tasks', { person: 'anna' })), ['a']);
  assert.deepEqual(ids(await call('list_tasks', { include_hidden: true, search: 'gömd' })), ['d']);
  assert.deepEqual(ids(await call('list_tasks', { completed: true, project: '#jf5' })), ['d1']);
  assert.equal((await call('list_tasks', { limit: 1 })).showing, 1);
  await assert.rejects(call('list_tasks', { project: 'johan' }), /Flera projekt.*#JF4, #JF5/);
});
test('ett konto nere: varning, inte tyst bortfall', async () => {
  await fresh(); down.privat = true;
  assert.match((await call('list_tasks')).warning, /privat/);
  down.jobb = true;
  await assert.rejects(call('list_tasks'), /Oväntat svar/);
});
test('skapa', async () => {
  await fresh();
  const r = await call('create_task', { title: 'Boka  provning', notes: 'Rad 1', status: 'fokus', project: 'jf5', person: 'bo ek', due: '2026-12-28', deadline: '2026-12-30' });
  assert.deepEqual(calls, [{ acc: 'jobb', action: 'addTask', title: 'Boka provning #JF5', notes: 'Rad 1\nKontakt: Bo Ek <bo@x.se>\nDeadline: 2026-12-30\nStatus: Fokus', due: '2026-12-28', listId: '' }]);
  assert.equal(r.created.person, 'Bo Ek <bo@x.se>');
  calls = [];
  await call('create_task', { title: 'Svar från Bo', status: 'Väntar på' });
  await call('create_task', { title: 'Del', parent_id: 'p' });
  await call('create_task', { title: 'Mejla', list: 'inbox', person: 'Ny Person <ny@z.se>' });
  assert.deepEqual(calls.map(c => [c.acc, c.listId, c.parent]), [['jobb', 'w', undefined], ['privat', 'p1', 'p'], ['jobb', 'in', undefined]]);
  assert.match(calls[2].notes, /^Kontakt: Ny Person <ny@z\.se>$/);
});
test('fel stoppar innan något skrivs', async () => {
  await fresh();
  for (const [a, re] of [[{ person: 'Bo' }, /Flera personer.*bo@x\.se/], [{ person: 'Okänd' }, /Hittar ingen med mejladress/], [{ status: 'xyz' }, /Finns: Fokus/], [{ project: '#NYTT' }, /Finns: #JF4/], [{ due: '2026-02-30' }, /riktigt datum/], [{ list: 'zzz' }, /Finns: 📥 INBOX/]]) {
    await assert.rejects(call('create_task', { title: 'x', ...a }), re);
  }
  await assert.rejects(call('update_task', { id: 'finnsinte', title: 'x' }), /Hittar ingen öppen uppgift/);
  await assert.rejects(call('update_task', { id: 'a' }), /Inget att ändra/);
  assert.deepEqual(calls, []);
});
test('ändra behåller allt annat', async () => {
  await call('update_task', { id: 'a', title: 'Läs om manus', notes: 'Ny text', status: 'Nästa' });
  assert.deepEqual(calls.pop(), { acc: 'jobb', action: 'updateTask', listId: 'l1', taskId: 'a', newListId: '', title: 'Läs om manus #JF5', notes: 'Ny text\nKontakt: Anna Berg <anna@x.se>\nStatus: Nästa' });
  await call('update_task', { id: 'a', append_notes: 'Mer' });
  assert.equal(calls.pop().notes, 'Fokusera på slutet\n\nMer\nStatus: Fokus\nKontakt: Anna Berg <anna@x.se>');
  await call('update_task', { id: 'a', project: '#JF4' });
  assert.equal(calls.pop().title, 'Läs manus ep 3 #JF4');
  const r = await call('update_task', { id: 'c', project: '' });
  assert.equal(calls.pop().title, 'Avtal klart');
  assert.equal(r.updated.project, undefined);
  await call('update_task', { id: 'a', due: '', person: '' });
  const c = calls.pop(); assert.equal(c.due, ''); assert.equal(c.notes, 'Fokusera på slutet\nStatus: Fokus');
});
test('Väntar på flyttar till och från sin lista', async () => {
  const r = await call('update_task', { id: 'a', status: 'Väntar på' });
  assert.equal(calls.pop().newListId, 'w'); assert.equal(r.updated.id, 'flyttad');
  await call('update_task', { id: 'c', status: 'Fokus' });
  assert.equal(calls.pop().newListId, 'l1');
  await call('update_task', { id: 'c', due: '2026-12-29' });
  assert.equal(calls.pop().newListId, '');
});
test('klarmarkera, upprepa och återöppna', async () => {
  assert.match(await call('complete_task', { id: 'b' }), /är klar\.$/);
  assert.deepEqual(calls.map(c => c.action), ['complete']); calls = [];
  assert.match(await call('complete_task', { id: 'e' }), /nästa gång 2026-12-21/);
  assert.deepEqual(calls[1], { acc: 'jobb', action: 'addTask', title: 'Veckorapport', notes: 'Upprepa: varje vecka mån · 2 gånger till', due: '2026-12-21', listId: 'l1' }); calls = [];
  assert.match(await call('complete_task', { id: 'd1' }), /redan klar/);
  assert.equal(calls.length, 0);
  await call('complete_task', { id: 'd1', done: false });
  assert.equal(calls[0].done, false);
});
test('upprepning räknas som i KC', () => {
  const rules = ['varje dag', 'var 3:e dag', 'varje vecka', 'varannan vecka mån, ons', 'var 3:e vecka fre', 'varje vardag', 'varje helg', 'varje månad', 'varje månad den 31', 'varje månad första måndagen', 'var 3:e månad sista fredagen', 'varje år', 'vartannat år', 'månadsvis'];
  for (const rule of rules) for (let d = '2026-01-01', i = 0; i < 80; i++, d = recur.nextDate(d, 'var 11:e dag')) {
    assert.equal(nextDate(d, parseRule(rule)), recur.nextDate(d, rule), `${rule} från ${d}`);
  }
  assert.equal(parseRule('ibland'), null);
});
test('upprepning tar slut', () => {
  const t = n => ({ due: TODAY, notes: 'Upprepa: varje dag · ' + n });
  assert.equal(nextOccurrence(t('2 gånger till'), TODAY).notes, 'Upprepa: varje dag · 1 gång till');
  assert.equal(nextOccurrence(t('1 gång till'), TODAY).notes, '');
  assert.equal(nextOccurrence(t('tills 2026-12-21'), TODAY), null);
});
test('en egenskap kan inte smuggla in fler rader', () => {
  assert.equal(setMeta('Hej', 'Kontakt', 'A\nStatus: Fokus'), 'Hej\nKontakt: A Status: Fokus');
  assert.equal(withBody('Gammal\nStatus: Fokus', 'Ny\nStatus: Nästa'), 'Ny\nStatus: Nästa');
});
