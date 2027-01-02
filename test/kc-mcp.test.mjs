// Kör: node --test test/kc-mcp.test.mjs   (Node 22.18 eller senare)
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const env = { SUPABASE_URL: 'https://sb.test', SUPABASE_ANON_KEY: 'anon', KC_OWNER: 'agare', KC_JOBB_URL: 'https://jobb.test', KC_JOBB_KEY: 'hemlig-j', KC_PRIVAT_URL: 'https://privat.test', KC_PRIVAT_KEY: 'hemlig-p' };
globalThis.Deno = { env: { get: k => env[k] }, serve() {} };
globalThis.localStorage = { getItem: () => null, setItem() {} };
const { handler, nextDate, parseRule, nextOccurrence, reminder, setMeta, withBody } = await import('../supabase/functions/kc-mcp/index.ts');
const recur = await import('../js/recur.js');

const TODAY = '2026-12-21';
const task = (id, title, x = {}) => ({ id, title, notes: '', due: null, listId: 'l1', list: 'Mina uppgifter', tags: (title.toUpperCase().match(/#[A-ZÅÄÖ0-9_-]+/g) || []), waiting: false, position: id, ...x });
let db, calls, down, reads, kcn;
beforeEach(() => {
  calls = []; down = {}; reads = [];
  kcn = { jobb: [], privat: [] };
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
  if (['notesList', 'noteGet', 'notesSearch', 'note'].includes(action)) {
    reads.push([acc, action, p.id ?? p.q]);
    if (down.notes === acc) return Response.json({ ok: false, error: 'trasigt' });
    if (action === 'notesList') return Response.json({ ok: true, folders: [], notes: kcn[acc].map(({ content, ...n }) => n) });
    if (action === 'notesSearch') return Response.json({ ok: true, ids: kcn[acc].filter(n => n.content.toLowerCase().includes(p.q)).map(n => n.id) });
    if (action === 'noteGet') return Response.json({ ok: true, ...kcn[acc].find(n => n.id === p.id) });
    return Response.json({ ok: true, note: db[acc].notes.find(n => n.id === p.id) });
  }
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
  assert.equal((await rpc('tools/list')).result.tools.length, 10);
  assert.equal((await req({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  assert.equal((await rpc('tools/call', { name: 'delete_task' })).error.code, -32602);
});
test('lista och filtrera', async () => {
  await fresh();
  const all = await call('list_tasks');
  assert.deepEqual(ids(all), ['e', 'a', 'p', 'b', 'c']);
  assert.deepEqual(all.tasks[1], { id: 'a', title: 'Läs manus ep 3', status: 'Nästa', project: '#JF5', person: 'Anna Berg <anna@x.se>', due: '2026-12-20', list: 'Mina uppgifter', account: 'jobb', notes: 'Fokusera på slutet' });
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
  const r = await call('create_task', { title: 'Boka  provning', notes: 'Rad 1', status: 'pågående', project: 'jf5', person: 'bo ek', due: '2026-12-28', deadline: '2026-12-30' });
  assert.deepEqual(calls, [{ acc: 'jobb', action: 'addTask', title: 'Boka provning #JF5', notes: 'Rad 1\nKontakt: Bo Ek <bo@x.se>\nDeadline: 2026-12-30\nStatus: Pågående', due: '2026-12-28', listId: '' }]);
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
  for (const [a, re] of [[{ person: 'Bo' }, /Flera personer.*bo@x\.se/], [{ person: 'Okänd' }, /Hittar ingen med mejladress/], [{ status: 'xyz' }, /Finns: Planera/], [{ project: '#NYTT' }, /Finns: #JF4/], [{ due: '2026-02-30' }, /riktigt datum/], [{ list: 'zzz' }, /Finns: 📥 INBOX/]]) {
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
test('kontext, viktig, brådskande, tid och uppföljning', async () => {
  db.jobb.layouts._CTX = { v: 2, list: ['Ringa', 'Läsa', 'Bilen'] };
  db.jobb.tasks.push(task('f', 'Svara Bo', { notes: 'Text\nStatus: Svara\nFokus: 2026-12-21' }), task('g', 'Klipp', { notes: 'Status: Delegerat\nDelegerad: Bo Ek <bo@x.se>\nAvstämning: 2026-12-23\nViktig: nej\nTid: 1,5 tim' }));
  await fresh();
  const r = await call('create_task', { title: 'Ring Bo', status: 'Väntar på', context: ['ringa', 'bilen'], important: true, urgent: false, minutes: 90, follow_up: '2026-12-28' });
  assert.equal(calls.pop().notes, 'Status: Väntar på\nKontext: Ringa, Bilen\nViktig: ja\nBrådskande: nej\nTid: 1,5 tim\nAvstämning: 2026-12-28');
  assert.deepEqual([r.created.context, r.created.important, r.created.urgent, r.created.minutes, r.created.follow_up], ['Ringa, Bilen', true, false, 90, '2026-12-28']);
  const g = await call('get_task', { id: 'g' });
  assert.deepEqual([g.important, g.urgent, g.minutes, g.follow_up], [false, undefined, 90, '2026-12-23']);
  assert.deepEqual((await call('list_tasks', { context: 'Svara' })).tasks.map(t => t.id), ['f']);
  assert.deepEqual((await call('list_tasks', { important: false })).tasks.map(t => t.id), ['g']);
  assert.ok((await call('get_task_options')).contexts.includes('Bilen'));
  await call('update_task', { id: 'g', status: 'Nästa', important: null, minutes: 0 });
  assert.equal(calls.pop().notes, 'Status: Nästa');
  await call('update_task', { id: 'g', minutes: 30, context: ['Läsa'] });
  assert.equal(calls.pop().notes, 'Status: Delegerat\nDelegerad: Bo Ek <bo@x.se>\nAvstämning: 2026-12-23\nViktig: nej\nKontext: Läsa\nTid: 30 min');
  await call('update_task', { id: 'f', status: 'Någon gång' });
  assert.equal(calls.pop().notes, 'Text\nKontext: Svara\nStatus: Någon gång');
  await call('update_task', { id: 'g', context: [], urgent: true });
  assert.match(calls.pop().notes, /Brådskande: ja$/);
  for (const [a, re] of [[{ context: ['Månen'] }, /Finns: Ringa/], [{ follow_up: '2026-12-30' }, /bara uppgifter med statusen/], [{ minutes: 1.5 }, /heltal/], [{ important: 'ja' }, /true eller false/]]) await assert.rejects(call('update_task', { id: 'b', ...a }), re);
  assert.deepEqual(calls, []);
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
test('deadline, klockslag och påminnelser', async () => {
  const r = await call('create_task', { title: 'Ställ ut kärlet', deadline: '2027-01-05', deadline_time: '7:00', reminders: ['1 dygn innan', '3 timmar innan', 'dagen före kl 19'] });
  assert.equal(calls.pop().notes, 'Deadline: 2027-01-05\nDeadlinetid: 07:00\nPåminn: 1 dag innan, 3 timmar innan, dagen innan kl 19:00');
  assert.deepEqual([r.created.deadline_time, r.created.reminders], ['07:00', '1 dag innan, 3 timmar innan, dagen innan kl 19:00']);
  db.jobb.tasks.push(task('p', 'Kärl', { notes: 'Gammal\nDeadline: 2027-01-05\nDeadlinetid: 07:00\nPåminn: 1 dag innan' }), task('q', 'Utan dag')); await fresh();
  await call('update_task', { id: 'p', notes: 'Ny' }); assert.equal(calls.pop().notes, 'Ny\nDeadline: 2027-01-05\nDeadlinetid: 07:00\nPåminn: 1 dag innan');
  await call('update_task', { id: 'p', deadline: '', reminders: [] }); assert.equal(calls.pop().notes, 'Gammal');
  for (const [a, re] of [[{ reminders: ['1 dag innan'] }, /har ingen av dem/], [{ deadline_time: '07:00' }, /kräver en deadline/], [{ due: '2027-01-05', reminders: ['snart'] }, /Förstår inte/]]) await assert.rejects(call('update_task', { id: 'q', ...a }), re);
  assert.deepEqual(calls, []);
});
test('påminnelser skrivs likadant i KC och kopplingen', async () => {
  const { tolkaEn, textEn } = await import('../js/paminn.js');
  for (const s of ['1 dag', '24 h', '90 min', '2 veckor före', '120 minuter innan', 'samma dag kl 7', 'dagen före kl. 19.30', '1 dygn före kl 8', '3 dagar innan kl 08:15', 'vid deadline', '0 min', 'dagen innan kl 25', 'sen']) { const p = tolkaEn(s); assert.equal(reminder(s), p ? textEn(p) : '', s); }
});
test('deadline följer med när en upprepad uppgift klarmarkeras, räknat från dagen som passar regeln', () => {
  const rad = d => `Upprepa: var 4:e vecka tis\nDeadline: ${d}\nDeadlinetid: 07:00\nPåminn: 1 dag innan`;
  assert.deepEqual(nextOccurrence({ due: '2027-01-04', notes: rad('2027-01-05') }, '2027-01-04'), { due: '2027-02-01', next: '2027-02-02', notes: rad('2027-02-02') });
  assert.deepEqual(nextOccurrence({ due: null, notes: rad('2027-01-05') }, '2027-01-05'), { due: '', next: '2027-02-02', notes: rad('2027-02-02') });
});
test('en egenskap kan inte smuggla in fler rader', () => {
  assert.equal(setMeta('Hej', 'Kontakt', 'A\nStatus: Fokus'), 'Hej\nKontakt: A Status: Fokus');
  assert.equal(withBody('Gammal\nStatus: Fokus', 'Ny\nStatus: Nästa'), 'Ny\nStatus: Nästa');
});

/** Anteckningar, beslut och samlingar med låtsasdata. */
const withNotes = async () => {
  kcn.jobb = [
    { id: 'n1', title: 'Klippmöte', folder: 'Möten', modified: '2026-12-18T10:00:00Z', excerpt: 'Vi pratade', tags: ['jf5'], content: 'Vi pratade om slutscenen.\n```ritning\n{"x":1}\n```\nKlart.' },
    { id: 'n2', title: 'Hemligt', folder: '', modified: '2026-12-19T10:00:00Z', excerpt: 'Låst anteckning', tags: [], lock: true, content: '```kclock\nslutscenen' },
    { id: 'n3', title: 'Nylåst', folder: '', modified: '2026-12-01T10:00:00Z', excerpt: 'gammalt utdrag', tags: [], content: '```kclock\nkrypterat' },
  ];
  kcn.privat = [{ id: 'p1', title: 'Semester', folder: 'Resor', modified: '2026-12-10T10:00:00Z', excerpt: 'Packa', tags: [], content: 'x'.repeat(20_005) }];
  db.jobb.notes = [
    { id: 'a1', title: 'Idé till öppning', folder: 'Manus', modified: '2026-12-20T10:00:00Z', excerpt: 'Börja i regn', tags: ['#JF5'], mode: 'jobb' },
    { id: 'a2', title: 'Dagbok', folder: 'Privat', modified: '2026-12-21T10:00:00Z', excerpt: 'ska inte synas', tags: [], mode: 'privat' },
  ];
  db.jobb.projects[1] = { ...db.jobb.projects[1], phase: 'Utveckling', driveUrl: 'https://drive.test/x', budget: { total: 123 } };
  db.jobb.summaries = { '#JF5': 'Väntar på besked.' };
  db.jobb.collections = [
    { name: 'Beslut', fields: [{ name: 'Beslut', type: 'text' }, { name: 'Projekt', type: 'projekt' }, { name: 'Datum', type: 'datum' }, { name: 'Varför', type: 'lång' }], rows: [
      { _id: 'r1', Beslut: 'Tre filmer', Projekt: '#JF5', Datum: '2026-11-20', Varför: '' },
      { _id: 'r2', Beslut: 'Ny slutscen', Projekt: 'JF5', Datum: '2026-12-16', Varför: 'Rörde inte' },
      { _id: 'r3', Beslut: 'Byt lokal', Projekt: '#JF4', Datum: '2026-10-01', Varför: 'Nämner #JF5' },
    ] },
    { name: 'Platser', fields: [{ name: 'Namn', type: 'text' }], rows: [{ _id: 'x', Namn: 'Kajen #JF5' }, { _id: 'y', Namn: 'Torget' }] },
  ];
  await fresh();
};
test('sök anteckningar', async () => {
  await withNotes();
  const all = await call('search_notes');
  assert.deepEqual(all.notes.map(n => n.id), ['apple:jobb:a2', 'apple:jobb:a1', 'kc:jobb:n2', 'kc:jobb:n1', 'kc:privat:p1', 'kc:jobb:n3']);
  assert.doesNotMatch(JSON.stringify(all), /ska inte synas/);
  assert.equal(all.notes[0].account, 'privat');
  const hit = await call('search_notes', { search: 'slutscenen' });   // i texten, inte i utdraget, och aldrig i en låst
  assert.deepEqual(hit.notes.map(n => n.id), ['kc:jobb:n1']);
  assert.deepEqual((await call('search_notes', { project: 'jf5' })).notes.map(n => n.id), ['apple:jobb:a1', 'kc:jobb:n1']);
  assert.deepEqual((await call('search_notes', { account: 'privat', folder: 'res' })).notes.map(n => n.id), ['kc:privat:p1']);
  assert.doesNotMatch(JSON.stringify(await call('search_notes', { account: 'jobb' })), /Dagbok/);
  down.notes = 'privat';
  assert.match((await call('search_notes', { search: 'regn' })).warning, /kontot privat/);
});
test('PDF-noter: koordinaterna visas aldrig, den läsbara listan gör det', async () => {
  await withNotes();
  const json = '{"file":"fil1","ann":[{"p":1,"x":0.2}]}';
  kcn.jobb.push({ id: 'n4', title: 'Manusnoter', folder: '', modified: '2026-12-22T10:00:00Z', tags: [], excerpt: 'Läst klart kcpdf { "file":"fil1","ann": {"p":1,"x":0.2', content: `Läst klart\n\`\`\`kcpdf\n${json}\n\`\`\`\n## Noter i PDF:en\n- Sid 1: stryk` });
  const [n] = (await call('search_notes', { search: 'manusnoter' })).notes;
  assert.equal(n.excerpt, 'Läst klart [PDF med noter]');
  assert.equal((await call('get_note', { id: 'kc:jobb:n4' })).text, 'Läst klart\n[PDF med noter]\n## Noter i PDF:en\n- Sid 1: stryk');
});
test('läs en anteckning, men aldrig en låst eller en främmande fil', async () => {
  await withNotes();
  assert.equal((await call('get_note', { id: 'kc:jobb:n1' })).text, 'Vi pratade om slutscenen.\n[ritning]\nKlart.');
  assert.equal((await call('get_note', { id: 'apple:jobb:a1' })).text, 'Börja i regn');
  const long = await call('get_note', { id: 'kc:privat:p1' });
  assert.deepEqual([long.text.length, long.next_offset, long.length], [20_000, 20_000, 20_005]);
  assert.equal((await call('get_note', { id: 'kc:privat:p1', offset: 20_000 })).text, 'x'.repeat(5));
  for (const id of ['kc:jobb:n2', 'kc:jobb:n3', 'apple:jobb:a2']) {
    const r = await call('get_note', { id });
    assert.equal(r.text, undefined); assert.match(r.note, /låst|privat/); assert.doesNotMatch(JSON.stringify(r), /slutscenen|krypterat|ska inte synas/);
  }
  reads = [];
  for (const id of ['kc:jobb:annanFil', 'kc:privat:n1', 'n1', 'kc:annat:n1']) await assert.rejects(call('get_note', { id }), /Hittar ingen anteckning/);
  assert.ok(!reads.some(r => r[1] === 'noteGet'), 'en okänd fil får aldrig öppnas');
});
test('projekt', async () => {
  await withNotes();
  const p = await call('get_project', { project: 'Johan Falk S5' });
  assert.deepEqual([p.tag, p.phase, p.summary, p.open_tasks], ['#JF5', 'Utveckling', 'Väntar på besked.', 1]);
  assert.deepEqual(p.decisions.map(d => d.Beslut), ['Ny slutscen', 'Tre filmer']);
  assert.deepEqual(p.notes.map(n => n.id), ['apple:jobb:a1', 'kc:jobb:n1']);
  assert.deepEqual(p.collections, [{ name: 'Platser', account: 'jobb', rows: 1 }]);
  assert.equal(p.budget, undefined);
  assert.deepEqual((await call('get_project')).projects.map(x => [x.tag, x.open_tasks]), [['#JF4', 1], ['#JF5', 1]]);
});
test('samlingar', async () => {
  await withNotes();
  assert.deepEqual((await call('query_collection')).collections.map(c => [c.name, c.rows]), [['Beslut', 3], ['Platser', 2]]);
  const r = await call('query_collection', { collection: 'beslut', from: '2026-11-01', search: 'rörde SLUTSCEN' });
  assert.deepEqual(r.rows, [{ account: 'jobb', Beslut: 'Ny slutscen', Projekt: 'JF5', Datum: '2026-12-16', Varför: 'Rörde inte' }]);
  assert.equal((await call('query_collection', { collection: 'Beslut', project: '#JF5' })).count, 2);
  await assert.rejects(call('query_collection', { collection: 'Platser', from: '2026-01-01' }), /inget datumfält/);
  await assert.rejects(call('query_collection', { collection: 'Recept' }), /Finns: Beslut, Platser/);
});
test('läsverktygen ändrar inget', async () => {
  await withNotes();
  const { tools } = (await rpc('tools/list')).result;
  for (const n of ['search_notes', 'get_note', 'get_project', 'query_collection']) assert.equal(tools.find(t => t.name === n).annotations.readOnlyHint, true);
  await call('search_notes', { search: 'x' }); await call('get_note', { id: 'kc:jobb:n1' }); await call('get_project', { project: 'jf5' }); await call('query_collection', { collection: 'Beslut' });
  assert.deepEqual(calls, []);
});
