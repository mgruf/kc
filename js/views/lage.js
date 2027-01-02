/* LÄGET – fliken på projektsidan. Claude läser projektets mejl, möten, uppgifter och anteckningar och skriver var projektet står.
   Varje rad har en källa att öppna. Räknas om bara när Mathias trycker på Uppdatera. Servern: lage och lageKlar i Kod.gs. */
import { S, api, emit, esc, toast, refresh, projects, statusOf, deadlineOf, personIn, contactOf, cleanTitle, relTime, dayLabel, ymd } from '../core.js';
import { openTask } from '../ui.js';
import { sokord, uppgifterFor } from '../lage.js';
import { icon } from '../icons.js';

const KOR = new Map(), FEL = new Map();   // pågående och misslyckade hämtningar per tagg, så att man kan byta vy under tiden
const oppna = new Set();                  // visa lösta rader
export const lageAv = tag => S.data?.lagen?.[tag] || null;
export const kvar = l => (l?.du || []).filter(r => !r.klar).length;
const DEL = [['du', 'Väntar på dig', 'Inget väntar på dig.'], ['andra', 'Väntar på andra', 'Du väntar inte på någon.'], ['oppet', 'Öppet', 'Inget öppet hittades.'], ['beslutat', 'Beslutat', 'Inga beslut hittades.'], ['datum', 'Datum framåt', 'Inga datum hittades.']];
const TYP = { mejl: 'mail', kalender: 'calendar', uppgift: 'check', anteckning: 'note', beslut: 'flag' };
const NAMN = { mejl: ['mejltråd', 'mejltrådar'], kalender: ['möte', 'möten'], uppgift: ['uppgift', 'uppgifter'], anteckning: ['anteckning', 'anteckningar'], beslut: ['beslut', 'beslut'] };

function underlag(p) {
  const ord = sokord(p.name, p.tag), alla = projects().filter(x => x.cfg && x.tag !== p.tag);
  const ut = uppgifterFor(S.data.tasks.filter(t => !S.done[t.id]), p.tag, ord, alla.map(x => x.tag)).slice(0, 60).map(t => {
    const k = contactOf(t), dl = deadlineOf(t);
    return { typ: 'uppgift', ref: t.id, titel: cleanTitle(t.title), datum: t.due || '', text: [statusOf(t)?.name && 'Status ' + statusOf(t).name, k && 'Person ' + k.name, dl && 'Deadline ' + dl, String(t.notes || '')].filter(Boolean).join('\n') };
  });
  p.notes.filter(n => n.mode !== 'privat').sort((a, b) => String(b.modified).localeCompare(String(a.modified))).slice(0, 40).forEach(n => ut.push({ typ: 'anteckning', ref: n.id, titel: n.title, datum: String(n.modified || '').slice(0, 10), text: n.excerpt || '' }));
  ((S.data.collections || []).find(c => c.name === 'Beslut')?.rows || []).filter(r => String(r['Projekt'] || '').toUpperCase().includes(p.tag) && r['Status'] !== 'Upphävt').slice(0, 40)
    .forEach(r => ut.push({ typ: 'beslut', ref: r._id, titel: r['Beslut'], datum: String(r['Datum'] || '').slice(0, 10), text: r['Varför'] || '' }));
  return { tag: p.tag, namn: p.name, ord, andra: alla.map(x => `${x.name} (${x.tag})`), kallor: ut };
}
const satt = (tag, l) => { (S.data.lagen ||= {})[tag] = l; const r = S.raw.jobb; if (r) (r.lagen ||= {})[tag] = l; };

function hamta(p) {
  if (KOR.has(p.tag)) return;
  const fore = lageAv(p.tag)?.tid; FEL.delete(p.tag);
  KOR.set(p.tag, api('lage', underlag(p), true).then(r => satt(p.tag, r.lage)).catch(async e => {
    // Telefonen kan släppa nätet medan Claude läser. Servern sparar ändå, så titta efter innan vi säger att det gick fel.
    await refresh().catch(() => {});
    if (lageAv(p.tag)?.tid === fore) FEL.set(p.tag, e.message === 'nokey' ? 'Claude är inte kopplad.' : e.message);
  }).finally(() => { KOR.delete(p.tag); emit('render'); }));
  emit('render');
}

function kalla(l, id) {
  const k = l.kallor[id]; if (!k) return '';
  const inre = `${icon(TYP[k.typ] || 'note', 13)}<span>${esc(k.titel)}</span>${k.datum ? `<small>${esc(dayLabel(k.datum))}</small>` : ''}`;
  const tip = esc(`${k.titel}${k.vem ? ', senast från ' + k.vem : ''}`);
  if (k.typ === 'uppgift') return `<button type="button" class="lg-k" data-lguppg="${esc(k.ref)}" title="${tip}">${inre}</button>`;
  const url = k.typ === 'anteckning' ? '#/anteckning/' + encodeURIComponent(k.ref) : k.typ === 'beslut' ? '#/samling/Beslut/' + encodeURIComponent(k.ref) : /^(https:\/\/mail\.google\.com\/|#\/)/.test(k.url) ? k.url : '';
  return url ? `<a class="lg-k" href="${esc(url)}" ${url[0] === '#' ? '' : 'target="_blank" rel="noopener"'} title="${tip}">${inre}</a>` : '';
}
function rad(l, del, r) {
  const under = [del === 'datum' && dayLabel(r.datum), r.vem, r.nar && (/^\d{4}-\d{2}-\d{2}$/.test(r.nar) ? 'senast ' + dayLabel(r.nar) : r.nar)].filter(Boolean).map(esc).join(' · ');
  const kn = [
    /^(du|andra|oppet)$/.test(del) && !r.klar && `<button type="button" class="qb sm" data-lgny="${r.id}">Gör till uppgift</button>`,
    /^(du|andra|oppet)$/.test(del) && `<button type="button" class="qb sm" data-lgklar="${r.id}">${r.klar ? 'Inte löst' : 'Löst'}</button>`,
    del === 'beslutat' && !r.kallor.some(k => l.kallor[k]?.typ === 'beslut') && (r.sparad ? '<small class="lg-sp">Sparat i Beslut</small>' : `<button type="button" class="qb sm" data-lgbeslut="${r.id}">Spara beslutet</button>`),
  ].filter(Boolean).join('');
  return `<li class="lg-r ${r.klar ? 'klar' : ''}">${under ? `<small class="lg-u">${under}</small>` : ''}<p>${esc(r.text)}</p>
    ${r.citat ? `<q>${esc(r.citat)}</q>` : '<small class="lg-os">Citatet hittades inte i källan. Läs källan innan du litar på raden.</small>'}
    <div class="lg-f"><div class="lg-ks">${r.kallor.map(k => kalla(l, k)).join('')}</div>${kn ? `<div class="lg-kn">${kn}</div>` : ''}</div></li>`;
}

export function renderLage(box, p) {
  const l = lageAv(p.tag), kor = KOR.has(p.tag), fel = FEL.get(p.tag);
  if (!S.raw.jobb?.lage && !l) { box.innerHTML = '<div class="lg"><p class="lg-tom">Läget behöver den nya versionen av Kod.gs i Apps Script.</p></div>'; return; }
  const knapp = S.data.claude ? `<button type="button" class="btn solid" data-lghamta ${kor ? 'disabled' : ''}>${kor ? 'Läser…' : l ? 'Uppdatera' : 'Skriv läget'}</button>` : '<button type="button" class="btn solid" data-opensetup>Koppla Claude</button>';
  const status = kor ? '<p class="lg-st" role="status">Claude läser mejl, möten, uppgifter och anteckningar. Det tar ungefär en minut, och du kan göra annat under tiden.</p>' : fel ? `<p class="lg-st fel" role="alert">Det gick inte. ${esc(fel)}</p>` : '';
  if (!l) { box.innerHTML = `<div class="lg"><div class="lg-tom"><h3>Var står projektet?</h3><p>Claude läser projektets mejl, möten, uppgifter och anteckningar och skriver vad som väntar på dig, vad som är beslutat och vad som är öppet. Varje rad får en länk till källan. Inget ändras.</p>${knapp}</div>${status}</div>`; return bind(box, p, l); }
  const gammal = (Date.now() - new Date(l.tid)) / 864e5 > 7;
  const last = Object.entries(l.antal || {}).filter(([k]) => NAMN[k]).map(([k, n]) => `${n} ${NAMN[k][n === 1 ? 0 : 1]}`).join(', ');
  box.innerHTML = `<div class="lg"><header class="lg-h"><p class="lg-lead">${esc(l.lead)}</p><div class="lg-m"><small class="${gammal ? 'gammal' : ''}">Skrivet ${Date.now() - new Date(l.tid) < 6e4 ? 'nyss' : esc(relTime(l.tid))}</small>${knapp}</div></header>${status}
    ${DEL.map(([d, namn, tomt]) => { const alla = l[d] || [], visa = alla.filter(r => !r.klar), klara = alla.filter(r => r.klar), o = oppna.has(p.tag + d);
      return `<section class="lg-s lg-${d}"><h3>${namn}${visa.length ? ` <span>${visa.length}</span>` : ''}</h3>${visa.length ? `<ul>${visa.map(r => rad(l, d, r)).join('')}</ul>` : `<p class="lg-t">${tomt}</p>`}
        ${klara.length ? `<button type="button" class="lg-visa" data-lgvisa="${d}" aria-expanded="${o}">${o ? 'Dölj lösta' : `Visa ${klara.length} ${klara.length === 1 ? 'löst' : 'lösta'}`}</button>${o ? `<ul>${klara.map(r => rad(l, d, r)).join('')}</ul>` : ''}` : ''}</section>`; }).join('')}
    <p class="lg-fot">Bygger på ${esc(last)}. Mejl från de senaste 45 dagarna och möten fyra månader framåt. Bilagor, telefon och chatt är inte med.${l.fel?.length ? ` Kunde inte läsa ${esc(l.fel.join(' och '))}.` : ''}${l.strukna ? ` ${l.strukna} ${l.strukna === 1 ? 'rad utan källa ströks' : 'rader utan källa ströks'}.` : ''}</p></div>`;
  bind(box, p, l);
}

function bind(box, p, l) {
  box.querySelector('[data-lghamta]')?.addEventListener('click', () => hamta(p));
  if (!l) return;
  const av = id => DEL.flatMap(([d]) => l[d] || []).find(r => r.id === id);
  const spara = async (r, andring, skicka) => { const fore = { ...r }; Object.assign(r, andring); emit('render');
    try { await api('lageKlar', { tag: p.tag, tid: l.tid, rad: r.id, ...skicka }, true); return true; } catch (e) { delete r.klar; delete r.sparad; Object.assign(r, fore); emit('render'); toast('Kunde inte spara. ' + e.message); return false; } };
  box.querySelectorAll('[data-lgklar]').forEach(b => b.onclick = () => { const r = av(b.dataset.lgklar), klar = !r.klar; spara(r, { klar: klar ? ymd(new Date()) : '' }, { klar }); });
  box.querySelectorAll('[data-lgvisa]').forEach(b => b.onclick = () => { const k = p.tag + b.dataset.lgvisa; oppna.has(k) ? oppna.delete(k) : oppna.add(k); emit('render'); });
  box.querySelectorAll('[data-lguppg]').forEach(b => b.onclick = () => S.data.tasks.some(t => t.id === b.dataset.lguppg) ? openTask(b.dataset.lguppg) : toast('Uppgiften finns inte kvar'));
  box.querySelectorAll('[data-lgny]').forEach(b => b.onclick = () => { const r = av(b.dataset.lgny), k = r.kallor.map(x => l.kallor[x]).find(x => x.typ === 'mejl'); openTask(null, { tag: p.tag, title: r.text.replace(/\.$/, ''), notes: k ? `Från läget: ${k.titel}\n${k.url}` : '' }); });
  box.querySelectorAll('[data-lgbeslut]').forEach(b => b.onclick = async () => {
    const r = av(b.dataset.lgbeslut), k = l.kallor[r.kallor[0]]; b.disabled = true;
    try { await api('saveRow', { collection: 'Beslut', values: { 'Beslut': r.text, 'Projekt': p.tag, 'Datum': k.datum && k.datum <= ymd(new Date()) ? k.datum : ymd(new Date()), 'Varför': `Källa: ${k.titel}${/^https/.test(k.url) ? ' ' + k.url : ''}`, 'Status': 'Gäller' } }, true); }
    catch (e) { b.disabled = false; return toast('Kunde inte spara. ' + e.message); }
    await spara(r, { sparad: true }, { sparad: true }); toast('Beslutet är sparat'); refresh();
  });
}
