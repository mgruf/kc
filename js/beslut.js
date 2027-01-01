/* BESLUT SOM FÖLJS UPP – ren logik (testas i test/beslut.test.mjs).
   Ett beslut kan få en förväntan och ett datum då man ser efter hur det blev. Utfallet sparas på beslutet. */
export const FOLLOW_FIELDS = [
  { name: 'Förväntan', type: 'lång', options: '' },
  { name: 'Följs upp', type: 'datum', options: '' },
  { name: 'Utfall', type: 'lång', options: '' },
];
export const WHEN = [['2v', 'Om 2 veckor'], ['1m', 'Om 1 månad'], ['3m', 'Om 3 månader'], ['6m', 'Om 6 månader']];

const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const day = v => (/^\d{4}-\d{2}-\d{2}/.exec(String(v ?? '')) || [''])[0];

/** Datumet för ett val i WHEN, räknat från en dag (ÅÅÅÅ-MM-DD). 31 januari + 1 månad blir sista februari. */
export function followDate(key, from) {
  const [y, m, d] = from.split('-').map(Number), n = parseInt(key, 10);
  if (/v$/.test(key)) return iso(new Date(y, m - 1, d + n * 7));
  const last = new Date(y, m - 1 + n + 1, 0).getDate();
  return iso(new Date(y, m - 1 + n, Math.min(d, last)));
}
export const followDay = r => day(r['Följs upp']);

/** Beslut vars uppföljningsdag har kommit, äldst först. Upphävda är redan avgjorda. */
export const dueDecisions = (rows, today) => (rows || [])
  .filter(r => followDay(r) && followDay(r) <= today && r['Status'] !== 'Upphävt')
  .sort((a, b) => followDay(a).localeCompare(followDay(b)));

export const missingFields = coll => FOLLOW_FIELDS.filter(f => !(coll?.fields || []).some(x => x.name === f.name));

/** Värdena som sparas när beslutet har följts upp. Tidigare utfall behålls, det nya läggs sist. */
export function outcomeValues(row, { asExpected, text = '', status = '' }, today) {
  const line = `${today}: ${asExpected ? 'Som väntat' : 'Annorlunda'}${text.trim() ? '. ' + text.trim() : ''}`;
  const v = { 'Utfall': [String(row['Utfall'] || '').trim(), line].filter(Boolean).join('\n'), 'Följs upp': '' };
  if (status && status !== row['Status']) v['Status'] = status;
  return v;
}
