/* KC på telefonen: Inkorgen. Det som landat och väntar på ett svar eller en plats, en rad per sak och en knapp per sort.
   Mejlen läses i MailPro och räknas inte här. Ligger bakom kortet på Idag. */
import { S, emit, events, isShootDup, cleanTitle, cleanName, modeCls, visible } from '../core.js';
import { invites, loadInvites, answerInvite, inboxTasks, strayLinks, inboxNotes } from '../views/inkorg.js';
import { beeperChats, beeperPossible, beeperOpen, beeperState } from '../beeper.js';
import { mailInbox, strayLink, fileStray, FACK, siteOf } from '../navet.js';
import { isHandled } from '../triage.js';
import { kcNotes, ensureText, moveTo, newFolder } from '../notes/store.js';
import { under, ic, svg, btn, akt, valj, blad, kvitto, dagord, kl, antal, esc, toast, ymd, parseYmd, todayStr } from './bas.js';
import { find, taBort } from './data.js';
import { KI } from './ikon.js';

const SORT = { inbjudan: ['Inbjudan', 'vecka', '#B8357A'], meddelande: ['Meddelande', 'med', '#0B8457'], uppgift: ['Uppgift', 'upp', '#2457D6'], anteckning: ['Anteckning', 'ant', '#9A5A00'], sparat: ['Sparat', 'lank', '#8A2FC4'] };
const isIn = f => /^\W*(inbox|inkorg)\b/i.test(cleanName(f || ''));
const kcInNotes = () => { try { return kcNotes().filter(n => isIn(n.folder) && visible(n)); } catch { return []; } };
const nar = iso => { if (!iso) return ''; const d = new Date(iso), n = Math.round((parseYmd(todayStr()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return n <= 0 ? 'i dag' : n === 1 ? 'i går' : n < 7 ? dagordBak(d) : antal(Math.round(n / 7) || 1, 'vecka', 'veckor') + ' sedan'; };
const dagordBak = d => 'i ' + ['söndags', 'måndags', 'tisdags', 'onsdags', 'torsdags', 'fredags', 'lördags'][d.getDay()];

/** Allt i inkorgen: { sort, id, titel, sub, tid (för äldst), … }. */
export function saker() {
  if (!S.data) return [];
  loadInvites();
  const inv = invites().map(x => {
    const a = +new Date(x.start), b = +new Date(x.end), krock = !x.allDay && events().find(e => !e.allDay && !isShootDup(e) && +new Date(e.start) < b && +new Date(e.end) > a && e.title !== x.title);
    const day = x.allDay ? String(x.start).slice(0, 10) : ymd(new Date(x.start));
    return { sort: 'inbjudan', id: x.eventId, titel: x.title, tid: x.created || '', sub: `${[x.organizer, `${dagord(day)}${x.allDay ? '' : ' ' + kl(x.start)}`].filter(Boolean).join(', ')}. ${x.allDay ? '' : krock ? 'Krockar med ' + cleanTitle(krock.title) + '.' : 'Du är ledig då.'}`, krock };
  });
  const med = beeperPossible() ? beeperChats().map(c => ({ sort: 'meddelande', id: c.id, titel: c.text || 'Nytt meddelande', sub: `${c.from ? c.from + ' i ' : ''}${c.title}, ${nar(c.date)}`, tid: c.date })) : [];
  const upp = inboxTasks().map(t => ({ sort: 'uppgift', id: t.id, titel: cleanTitle(t.title), sub: 'Saknar status och datum', tid: t.updated }));
  const ant = [...kcInNotes().map(n => ({ sort: 'anteckning', id: n._src + '/' + n.id, n, titel: n.title || 'Ny anteckning', sub: 'Saknar mapp', tid: n.modified })), ...inboxNotes().map(n => ({ sort: 'anteckning', id: n.id, apple: true, titel: n.title, sub: 'I Apple Notes', tid: n.modified }))];
  const spa = strayLinks().map(t => { const s = strayLink(t); return { sort: 'sparat', id: t.id, titel: s.title || siteOf(s.url), sub: `Länk${s.title ? ' från ' + siteOf(s.url) : ''}, sparad ${nar(t.updated)}`, url: s.url, fack: s.fack, tid: t.updated }; });
  return [...inv, ...med, ...upp, ...ant, ...spa];
}
const ORD = { inbjudan: 'inbjudan till', meddelande: 'meddelande,', uppgift: 'uppgiften', anteckning: 'anteckningen', sparat: 'länken' };
export const aldst = l => { const x = l.filter(y => y.tid).sort((a, b) => String(a.tid).localeCompare(String(b.tid)))[0] || l[0]; return x ? `Äldst: ${ORD[x.sort]} ${x.titel}` : ''; };
const nyaMejl = () => mailInbox().filter(t => modeCls(t.mode) !== null && !isHandled(t)).length;

const knapp = x => ({ meddelande: () => btn('Svara', 'ik-svara', 'liten', `data-id="${esc(x.id)}"`), uppgift: () => `<a class="m-btn liten" href="#/uppgifter/${encodeURIComponent('sortera:' + x.id)}">Sortera</a>`, anteckning: () => x.apple ? `<a class="m-btn liten" href="#/anteckning/${encodeURIComponent(x.id)}">Öppna</a>` : btn('Välj mapp', 'ik-mapp', 'liten', `data-id="${esc(x.id)}"`), sparat: () => btn('Öppna', 'ik-lank', 'liten', `data-id="${esc(x.id)}"`), inbjudan: () => '' })[x.sort]();
const rad = x => {
  const [namn, i, col] = SORT[x.sort], href = x.sort === 'anteckning' ? (x.apple ? '#/anteckning/' + encodeURIComponent(x.id) : '#/anteckningar/' + x.id.split('/').map(encodeURIComponent).join('/')) : '';
  const txt = `<small>${namn}</small><b>${esc(x.titel)}</b><span>${esc(x.sub)}</span>`;
  return `<div class="ik-r"><i class="ik-i" style="--c:${col}">${ic(i, 21)}</i>${href ? `<a class="ik-t" href="${href}">${txt}</a>` : `<button type="button" class="ik-t" data-m="${x.sort === 'uppgift' ? 'opp' : x.sort === 'inbjudan' ? 'ik-inv' : x.sort === 'sparat' ? 'ik-val' : 'ik-svara'}" data-id="${esc(x.id)}">${txt}</button>`}${knapp(x)}
    ${x.sort === 'inbjudan' ? `<div class="ik-ja">${btn('Ja', 'ik-rsvp', 'mork', `data-id="${esc(x.id)}" data-v="accepted"`)}${btn('Kanske', 'ik-rsvp', '', `data-id="${esc(x.id)}" data-v="tentative"`)}${btn('Nej', 'ik-rsvp', '', `data-id="${esc(x.id)}" data-v="declined"`)}</div>` : ''}</div>`;
};
let ALLA = new Set();
export function render(el) {
  const l = saker(), n = nyaMejl(), sort = Object.keys(SORT);
  const html = sort.map(s => { const a = l.filter(x => x.sort === s), vis = ALLA.has(s) ? a : a.slice(0, a.length === 5 ? 5 : 4); return vis.map(rad).join('') + (a.length > vis.length ? `<button type="button" class="m-mer i-kort" data-m="ik-alla" data-s="${s}"><span>Visa alla ${{ inbjudan: 'inbjudningar', meddelande: 'meddelanden', uppgift: 'uppgifter', anteckning: 'anteckningar', sparat: 'länkar' }[s]}</span><em>${a.length - vis.length} till</em>${ic('chev', 18)}</button>` : ''); }).join('');
  el.innerHTML = `<div class="mob">${under('Inkorg', l.length ? antal(l.length, 'sak', 'saker') + ' att ta ställning till' : 'Inget att ta ställning till', 'idag')}
    ${html ? `<section class="m-kort ik">${html}</section>` : `<section class="m-kort m-tomt">${ic('inkorg', 30)}<b>Inkorgen är tom</b><span>Inbjudningar, meddelanden, lösa uppgifter och sparade länkar hamnar här.</span></section>`}
    ${beeperPossible() && beeperState().error === 'token' ? '<p class="m-txt">Beeper svarar inte med den sparade nyckeln. Koppla om i Inställningar på datorn.</p>' : ''}
    ${n ? `<a class="m-mer luft" href="mailpro://"><span>Nya mejl i MailPro</span><em>${n}</em>${ic('chev', 18)}</a>` : ''}</div>`;
}
akt({
  'ik-alla': b => { ALLA.add(b.dataset.s); emit('render'); },
  'ik-rsvp': b => answerInvite(b.dataset.id, b.dataset.v),
  'ik-inv': b => { const x = invites().find(i => i.eventId === b.dataset.id); if (x) location.hash = '#/kalender/dag/' + (x.allDay ? String(x.start).slice(0, 10) : ymd(new Date(x.start))); },
  'ik-svara': b => beeperOpen(b.dataset.id),
  'ik-lank': b => { const t = find(b.dataset.id), s = t && strayLink(t); if (s) window.open(s.url, '_blank', 'noopener'); },
  'ik-val': async b => {
    const t = find(b.dataset.id), s = t && strayLink(t); if (!s) return;
    const IK = { lasa: 'bok', titta: 'skarm', lyssna: 'hjarta', kopa: 'pase' };
    const v = await valj(s.title || siteOf(s.url), [['opp', ic('lank', 22), 'Öppna länken'], ...FACK.map(f => [f.key, svg(KI[IK[f.key]] || KI.bok, 22), 'Spara i ' + f.label, f.key === s.fack ? 'förslag' : '']), ['upp', ic('upp', 22), 'Gör till uppgift'], ['bort', ic('papper', 22), 'Ta bort']], '');
    if (v === 'opp') return window.open(s.url, '_blank', 'noopener');
    if (v === 'upp') return import('./ny.js').then(m => m.oppna(t.id));
    if (v === 'bort') return taBort(t).then(ok => ok && kvitto('Borttagen'));
    if (v) { try { await fileStray(t, v); kvitto('Sparad i ' + FACK.find(f => f.key === v).label); } catch (e) { toast('Gick inte. ' + e.message); } }
  },
  'ik-mapp': async b => {
    const [src, id] = b.dataset.id.split('/'), n = kcNotes().find(x => x._src === src && x.id === id); if (!n) return;
    const { platser } = await import('../notes/app.js');   // samma platser som i Anteckningar: Projekt, Områden, Resurser, Arkiv
    const v = await valj('Välj mapp', [...platser(src).filter(p => p[3] !== 'in').map(p => [p[0], p[1], p[2]]), ['__ny', ic('plus', 22), 'Ny mapp …']], '');
    if (!v) return; let f = v;
    if (v === '__ny') { f = await blad(`<h2>Ny mapp</h2><form class="m-kol"><input class="m-inp" placeholder="Namn" aria-label="Namn"><button class="m-btn mork">Skapa</button></form>`, { bind: d => { const i = d.querySelector('input'); i.focus(); d.querySelector('form').onsubmit = e => { e.preventDefault(); d.klar(i.value.trim()); }; } }); if (!f) return; newFolder(src, f); }
    await ensureText(src, id).catch(() => {}); moveTo(n, f); kvitto('Flyttad till ' + f);   // texten först: flytten sparar hela anteckningen
  },
});
export { nyaMejl };
