/* Beslut som följs upp: rad, dialoger och sparande. Används av mötessidan, projektet och veckogenomgången. */
import { S, api, emit, $, esc, toast, todayStr, shortDate } from './core.js';
import { WHEN, followDate, followDay, dueDecisions, missingFields, outcomeValues } from './beslut.js';

const coll = () => (S.data?.collections || []).find(c => c.name === 'Beslut');
const rowBy = id => coll()?.rows.find(r => r._id === id);
export const due = () => dueDecisions(coll()?.rows, todayStr());
const STATUS = ['Gäller', 'Ändrat', 'Upphävt'];

/** Lägger till fälten för uppföljning i samlingen första gången de behövs. */
export async function ensureFollowFields() {
  const c = coll(); if (!c) throw new Error('samlingen Beslut finns inte');
  for (const field of missingFields(c)) {
    try { await api('addField', { collection: 'Beslut', field }, true, c._src || 'jobb'); }
    catch (e) { if (!/finns redan/.test(e.message)) throw e; }
    c.fields.push({ name: field.name, type: field.type, options: [] });
    c.rows.forEach(r => { r[field.name] ??= ''; });
  }
}

async function save(r, values, done) {
  const before = Object.fromEntries(Object.keys(values).map(k => [k, r[k]]));
  try {
    await ensureFollowFields();
    Object.assign(r, values); emit('render');
    await api('saveRow', { collection: 'Beslut', id: r._id, values }, true, coll()?._src || 'jobb');
    toast(done); return true;
  } catch (e) { Object.assign(r, before); emit('render'); toast('Kunde inte spara – ' + e.message); return false; }
}

/** En beslutsrad med knapp för uppföljning. */
export function decisionRow(r, sub = '') {
  const d = followDay(r), tmp = String(r._id).startsWith('tmp');
  return `<div class="dec-row"><a class="item" href="#/samling/Beslut/${encodeURIComponent(r._id)}"><div class="glyph">◆</div><div class="main"><div class="title">${esc(r['Beslut'])}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div></a>
    ${tmp ? '' : `<button type="button" class="qb sm" data-dec-plan="${esc(r._id)}">${d ? 'Följs upp ' + esc(shortDate(d)) : 'Följ upp'}</button>`}</div>`;
}

/** Besluten som ska följas upp nu. Tom text när inget väntar, så att rubriken inte syns i onödan. */
export function dueHtml() {
  const rows = due(); if (!rows.length) return '';
  return `<section class="vk-sec wide dec-due"><header><h3>Blev det som du tänkte?</h3><span class="mp-n">${rows.length}</span></header>
    ${rows.map(r => `<div class="dec-card"><a href="#/samling/Beslut/${encodeURIComponent(r._id)}"><b>${esc(r['Beslut'])}</b></a>
      <small>${esc(['Beslutat ' + shortDate(String(r['Datum'] || '').slice(0, 10)), r['Projekt']].filter(x => x && x !== 'Beslutat ').join(' · '))}</small>
      ${r['Förväntan'] ? `<p><span>Du väntade dig:</span> ${esc(r['Förväntan'])}</p>` : ''}
      <div class="vm-a"><button type="button" class="qb sm ok" data-dec-ok="${esc(r._id)}">Som väntat</button><button type="button" class="qb sm" data-dec-diff="${esc(r._id)}">Blev annorlunda</button><button type="button" class="qb sm" data-dec-later="${esc(r._id)}">Skjut upp en månad</button></div></div>`).join('')}</section>`;
}

/** Val för uppföljning i formuläret Efter mötet. */
export const whenOptions = cur => `<option value="">Ingen uppföljning</option>${WHEN.map(([k, l]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>Följ upp ${l.toLowerCase()}</option>`).join('')}`;
export const followValues = (when, expect) => when ? { 'Förväntan': String(expect || '').trim(), 'Följs upp': followDate(when, todayStr()) } : {};

function dialog() {
  let d = $('#decDlg');
  if (!d) { document.body.insertAdjacentHTML('beforeend', '<dialog id="decDlg" class="sheet"></dialog>'); d = $('#decDlg'); }
  return d;
}
function planDialog(r) {
  const d = dialog(), cur = followDay(r);
  d.innerHTML = `<form><h2>Följ upp beslutet</h2><p class="hint">${esc(r['Beslut'])}</p>
    <label class="lbl" for="decExp">Vad väntar du dig ska hända?</label><textarea id="decExp" rows="3" placeholder="Till exempel: vi sparar två inspelningsdagar">${esc(r['Förväntan'] || '')}</textarea>
    <label class="lbl" for="decDay">Se efter den</label><div class="chips">${WHEN.map(([k, l]) => `<button type="button" class="chip" data-dw="${followDate(k, todayStr())}">${l}</button>`).join('')}</div>
    <input type="date" id="decDay" required value="${cur || followDate('1m', todayStr())}">
    <div class="actions">${cur ? '<button type="button" class="ghost" data-dx>Ta bort uppföljningen</button>' : ''}<span class="spacer"></span><button type="button" class="ghost" data-dc>Avbryt</button><button type="submit">Spara</button></div></form>`;
  const inp = $('#decDay'), mark = () => d.querySelectorAll('[data-dw]').forEach(b => b.classList.toggle('on', b.dataset.dw === inp.value));
  d.querySelectorAll('[data-dw]').forEach(b => b.onclick = () => { inp.value = b.dataset.dw; mark(); });
  inp.oninput = mark; mark();
  d.querySelector('[data-dc]').onclick = () => d.close();
  d.querySelector('[data-dx]')?.addEventListener('click', () => { d.close(); save(r, { 'Följs upp': '' }, 'Uppföljningen är borttagen'); });
  d.querySelector('form').onsubmit = e => { e.preventDefault(); const v = { 'Förväntan': $('#decExp').value.trim(), 'Följs upp': inp.value }; d.close(); save(r, v, 'Följs upp ' + shortDate(v['Följs upp'])); };
  d.showModal(); setTimeout(() => $('#decExp').focus(), 30);
}
function diffDialog(r) {
  const d = dialog();
  d.innerHTML = `<form><h2>Hur blev det?</h2><p class="hint">${esc(r['Beslut'])}</p>
    ${r['Förväntan'] ? `<p class="hint">Du väntade dig: ${esc(r['Förväntan'])}</p>` : ''}
    <label class="lbl" for="decOut">Vad hände i stället?</label><textarea id="decOut" rows="3" required></textarea>
    <label class="lbl" for="decSt">Beslutet</label><select id="decSt">${STATUS.map(s => `<option ${s === (r['Status'] || 'Gäller') ? 'selected' : ''}>${s}</option>`).join('')}</select>
    <div class="actions"><span class="spacer"></span><button type="button" class="ghost" data-dc>Avbryt</button><button type="submit">Spara</button></div></form>`;
  d.querySelector('[data-dc]').onclick = () => d.close();
  d.querySelector('form').onsubmit = e => { e.preventDefault(); const v = outcomeValues(r, { asExpected: false, text: $('#decOut').value, status: $('#decSt').value }, todayStr()); d.close(); save(r, v, 'Uppföljt'); };
  d.showModal(); setTimeout(() => $('#decOut').focus(), 30);
}

export function bindDecisions(el) {
  const on = (sel, key, fn) => el.querySelectorAll(sel).forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); const r = rowBy(b.dataset[key]); if (r) fn(r); });
  on('[data-dec-plan]', 'decPlan', planDialog);
  on('[data-dec-ok]', 'decOk', r => save(r, outcomeValues(r, { asExpected: true }, todayStr()), 'Uppföljt'));
  on('[data-dec-diff]', 'decDiff', diffDialog);
  on('[data-dec-later]', 'decLater', r => save(r, { 'Följs upp': followDate('1m', todayStr()) }, 'Uppskjutet en månad'));
}
