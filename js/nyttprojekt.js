/* NYTT PROJEKT – samma ruta på Mac och telefon. Ett projekt kan vara litet (en resa, något hemma) och ett
   område är ett ansvar utan slut. Båda är rader i Projektregistret, precis som produktionerna, med kolumnen Typ. */
import { S, api, merge, emit, refresh, sources, esc, toast, tagColor, setTagColor, PICK_COLORS, cfgProject, isArchived, setArchived, projTagg } from './core.js';
import { blad, ic } from './mob/bas.js';

const TYPER = [['projekt', 'Projekt', 'Har ett slut: en resa, ett köp, något hemma.'], ['område', 'Område', 'Ett ansvar som pågår: hälsa, ekonomi, personal.']];
const kol = s => S.raw[s]?.collections?.find(c => c.name === 'Projekt');

/** Kolumnen Typ läggs till i registret första gången den behövs. */
async function sakraTyp(src) {
  const c = kol(src); if (!c || c.fields.some(f => f.name === 'Typ')) return;
  const field = { name: 'Typ', type: 'val', options: 'Produktion, Projekt, Område' };
  try { await api('addField', { collection: 'Projekt', field }, true, src); } catch (e) { if (!/finns redan/.test(e.message)) throw e; }
  c.fields.push({ ...field, options: field.options.split(', ') });
}
async function spara(p, v) {
  const src = p?._src || (v.mode === 'privat' && sources().some(s => s.id === 'privat') ? 'privat' : 'jobb');
  await sakraTyp(src);
  const tag = p?.tag || projTagg(v.name), values = { 'Namn': v.name, 'Läge': v.mode, 'Typ': v.typ === 'område' ? 'Område' : 'Projekt', ...(p?.rowId ? {} : { 'Tagg': tag }) };
  const r = await api('saveRow', { collection: 'Projekt', ...(p?.rowId ? { id: p.rowId } : {}), values }, true, src);
  // Syns direkt: samma rad läggs i det hämtade svaret, och byts mot den riktiga vid nästa hämtning.
  const d = S.raw[src], c = kol(src), id = r.id || p?.rowId, rad = c?.rows.find(x => x._id === id), cfg = (d.projects ||= []).find(x => x.tag === tag);
  if (rad) Object.assign(rad, values); else c?.rows.push({ _id: id, ...values });
  if (cfg) Object.assign(cfg, { name: v.name, mode: v.mode, rowId: id }); else d.projects.push({ tag, name: v.name, mode: v.mode, phase: '', rowId: id });
  merge();
  if (v.col && v.col !== tagColor(tag)) setTagColor(tag, v.col);
  if (!p && isArchived(tag)) setArchived(tag, false);
  const lay = S.data.layouts._TASKS;   // en dold eller raderad tagg kommer tillbaka när den blir ett projekt
  if (!p && [...(lay?.hideProj || []), ...(lay?.delTags || [])].includes(tag)) {
    const ny = { ...lay, hideProj: (lay.hideProj || []).filter(g => g !== tag), delTags: (lay.delTags || []).filter(g => g !== tag) };
    S.data.layouts._TASKS = ny; api('setLayout', { tag: '_TASKS', layout: ny }, true).catch(() => {});
  }
  emit('render'); refresh();
  return tag;
}

/** Skapar (eller ändrar, med p = cfg) ett projekt eller område. Löftet ger taggen, eller undefined om man ångrade sig. */
export function projektRuta({ p = null, typ = '', mode = '', namn = '' } = {}) {
  const v = { typ: p?.typ === 'område' || (!p && typ === 'område') ? 'område' : 'projekt', mode: p?.mode || mode || (S.mode === 'privat' ? 'privat' : 'jobb'), col: p ? tagColor(p.tag) : '' };
  const seg = (k, alt) => `<div class="np-seg" role="group">${alt.map(([x, l]) => `<button type="button" data-np${k}="${x}" aria-pressed="${v[k] === x}">${l}</button>`).join('')}</div>`;
  return blad(`<h2>${p ? 'Ändra' : 'Nytt projekt eller område'}</h2><form class="np-f">
    <input class="np-n" value="${esc(p?.name || namn)}" placeholder="Namn, till exempel Sommarresan" aria-label="Namn" autocomplete="off" enterkeyhint="done">
    ${seg('typ', TYPER)}<p class="np-h"></p>${p ? '' : seg('mode', [['jobb', 'Jobb'], ['privat', 'Privat']])}
    <div class="np-c" role="group" aria-label="Färg">${PICK_COLORS.map(c => `<button type="button" data-npcol="${c}" style="--c:${c}" aria-label="Färg ${c}"></button>`).join('')}</div>
    <p class="np-fel" role="alert"></p><button type="submit" class="m-btn mork bred">${p ? 'Spara' : 'Skapa'}</button>
    ${p ? '' : `<button type="button" class="m-mer" data-mall><span>Ny film eller serie</span><em>Från mall</em>${ic('chev', 18)}</button>`}</form>`, { cls: 'np', bind: d => {
    const f = d.querySelector('form'), i = d.querySelector('.np-n'), fel = d.querySelector('.np-fel'), ok = d.querySelector('[type=submit]');
    const rita = () => {
      const col = v.col || tagColor(projTagg(i.value) || '#');
      for (const k of ['typ', 'mode']) d.querySelectorAll(`[data-np${k}]`).forEach(b => b.setAttribute('aria-pressed', b.dataset['np' + k] === v[k]));
      d.querySelectorAll('[data-npcol]').forEach(b => b.setAttribute('aria-pressed', b.dataset.npcol.toLowerCase() === col.toLowerCase()));
      d.querySelector('.np-h').textContent = TYPER.find(x => x[0] === v.typ)[2]; fel.textContent = '';
    };
    f.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      for (const k of ['typ', 'mode', 'col']) if (b.dataset['np' + k]) { v[k] = b.dataset['np' + k]; return rita(); }
      if ('mall' in b.dataset) { d.close(); import('./views/mall.js').then(m => m.openNewProject()); }
    };
    i.oninput = rita;
    f.onsubmit = async e => {
      e.preventDefault(); if (ok.disabled) return;
      v.name = i.value.trim().replace(/\s+/g, ' '); const tag = p?.tag || projTagg(v.name), finns = !p && cfgProject(tag);
      if (!v.name || !tag) { fel.textContent = 'Skriv ett namn.'; return i.focus(); }
      if (finns) { fel.textContent = `${finns.name} finns redan${isArchived(tag) ? ', i arkivet' : ''}. Välj ett annat namn.`; return i.focus(); }
      const t = ok.textContent; ok.disabled = true; ok.textContent = 'Sparar …';
      try { const g = await spara(p, v); toast(p ? 'Sparat' : `${v.name} är skapat`); d.klar(g); }
      catch (x) { ok.disabled = false; ok.textContent = t; fel.textContent = 'Kunde inte spara. ' + x.message; }
    };
    rita(); i.focus();
  } });
}
