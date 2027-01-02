/* PROJEKT – alla projekt och projektsidan: översikt med widgets, produktion, uppgifter, anteckningar, personer, filer, samlingar. */
import {
  S, api, emit, $, $$, esc, toast, ymd, parseYmd, addDays, todayStr, shortDate, dayLabel, MONTHS, DAYS, relTime,
  projects, activeProjects, setTagColor, PICK_COLORS, cfgProject, isArchived, setArchived, archivedTags, visible, modeCls, tagHtml, tagColor, ctx, evDay, tagDate, isFire, people, initials, contactOf, claudeUrl, go, isShootDup,
  personByKey,
} from '../core.js';
import { taskRow, eventRow, noteRow, section, empty, head, openTask, openEvent, pref, setPref } from '../ui.js';
import { renderProduction, productionSummary } from './produktion.js';
import { renderCollectionView } from './samling.js';
import { renderScript } from './manus.js';
import { renderTeam, teamFor, openTeamAdd } from './team.js';
import { planTimelineHtml, embedPlan } from './plan.js';

import { browse, prefixOf } from '../drive.js';
import { manage } from './taggar.js';
import { icon } from '../icons.js';
import { decisionRow, bindDecisions } from '../beslut-ui.js';
import { renderLage, lageAv, kvar } from './lage.js';
let pedit = false;
const TABS = [['oversikt', 'Översikt'], ['lage', 'Läget'], ['produktion', 'Produktion'], ['manus', 'Manus'], ['plan', 'Plan'], ['team', 'Team'], ['uppgifter', 'Uppgifter'], ['kalender', 'Kalender'], ['anteckningar', 'Anteckningar'], ['mejl', 'Mejl'], ['filer', 'Filer'], ['material', 'Material'], ['samlingar', 'Samlingar']];
let editing = false;

export function render(el, args) {
  if (args[0]) {
    const tag = decodeURIComponent(args[0]).toUpperCase();
    const p = projects().find(x => x.tag === tag);
    if (!p) { el.innerHTML = head('Projektet finns inte') + empty(`Inget i KC har taggen ${esc(tag)} än.`) + '<p style="text-align:center"><button class="btn" data-skapa>Gör ett projekt av den</button></p>'; el.querySelector('[data-skapa]').onclick = () => import('../nyttprojekt.js').then(m => m.projektRuta({ namn: tag.slice(1) })); return; }
    ctx.hideTag = p.tag;
    try { return page(el, p, args[1] || 'oversikt', args.slice(2)); } finally { ctx.hideTag = null; }
  }
  el.style.removeProperty('--pc');
  overview(el);
}

// ---------- alla projekt ----------
function overview(el) {
  if (pedit) return manage(el, 'proj', () => { pedit = false; overview(el); });
  const every = projects().filter(visible), act = new Set(activeProjects().map(p => p.tag)), arch = every.filter(p => !act.has(p.tag)), all = every.filter(p => act.has(p.tag));
  /* Arkiverade taggar utan uppgifter eller registerpost saknas i projects(); visa dem ändå i arkivet. */
  const kal = new Set((S.data?.events || []).flatMap(e => (e.tags0 || []).filter(g => !e.tags.includes(g))));   // kalendrarnas egna # är inga projekt
  archivedTags().filter(t => !kal.has(t) && !every.some(p => p.tag === t)).forEach(t => arch.push({ tag: t, name: cfgProject(t)?.name || t.slice(1), tasks: [], notes: [], rows: [], fire: [], cfg: cfgProject(t) || null, mode: cfgProject(t)?.mode || 'jobb' }));
  const main = all.filter(p => p.cfg), sma = main.filter(p => p.cfg.typ === 'projekt'), omr = main.filter(p => p.cfg.typ === 'område'), prod = main.filter(p => p.cfg.typ === 'produktion'), rest = all.filter(p => !p.cfg).sort((a, b) => b.tasks.length - a.tasks.length);
  const card = p => {
    const open = p.tasks.filter(x => !S.done[x.id]).length;
    const sum = (S.data?.summaries?.[p.tag] || '').split('\n')[0];
    const sh = p.cfg?.shoot;
    const next = nextMilestone(p);
    return `<a class="pcard ${modeCls(p.mode)}" href="#/projekt/${encodeURIComponent(p.tag)}" style="--tc:${tagColor(p.tag)}">
      ${p.fire.length ? `<span class="fdot" title="${p.fire.length} brinner"></span>` : ''}
      <div class="pc-tag">${esc(p.tag.slice(1))}</div><h3>${esc(p.name)}</h3>
      <div class="pc-phase">${esc(sum || p.cfg?.phase || '')}</div>
      ${sh ? `<div class="bar"><i style="width:${Math.round(sh.doneDays / sh.totalDays * 100)}%"></i></div><div class="pc-small">Inspelning dag ${sh.doneDays} av ${sh.totalDays}</div>` : ''}
      ${next ? `<div class="pc-small">Nästa: ${esc(next.name)} · ${esc(dayLabel(next.date))}</div>` : ''}
      <div class="pc-stats"><span><b>${open}</b> uppgifter</span><span><b>${p.notes.length}</b> anteckningar</span>${p.rows.length ? `<span><b>${p.rows.length}</b> rader</span>` : ''}</div></a>`;
  };
  el.innerHTML = head('Projekt', `${main.length} aktiva`, `<button class="btn" data-pedit title="Arkivera och återställ projekt">Redigera</button><a class="btn" href="#/taggar">Taggar</a><button class="btn solid" data-newproject>+ Nytt projekt</button><a class="btn" href="#/samling/Projekt">Projektregistret</a>`) +
    (main.length ? [['prodproj', 'Produktioner', prod], ['smaproj', 'Projects', sma], ['omrproj', 'Areas', omr]].filter(x => x[2].length).map(([k, n, l], i, a) => a.length > 1 ? section(k, n, l.length, `<div class="pcards">${l.map(card).join('')}</div>`) : `<div class="pcards">${l.map(card).join('')}</div>`).join('') : empty('Inga projekt än. Skapa ett med Nytt projekt.')) +
    (rest.length ? section('restproj', 'Övriga taggar', rest.length, `<div class="pcards small">${rest.map(card).join('')}</div>`) : '') +
    (`<details class="parch" ${pref('p_arch_open', false) ? 'open' : ''}><summary>${icon('right', 12)}<span>Arkiverade projekt</span><b>${arch.length}</b></summary>${arch.length ? `<div class="pcards small archived">${arch.map(card).join('')}</div>` : empty('Inga arkiverade projekt än. Arkivera med Redigera eller på projektsidan.')}</details>`);
  el.querySelector('[data-pedit]').onclick = () => { pedit = true; overview(el); window.scrollTo(0, 0); };
  el.querySelector('.parch')?.addEventListener('toggle', e => setPref('p_arch_open', e.target.open));
  if (S.closed.restproj === undefined) { S.closed.restproj = true; el.querySelector('[data-sec="restproj"]')?.classList.add('closed'); }
  if (S.closed.arkiv === undefined) { S.closed.arkiv = true; el.querySelector('[data-sec="arkiv"]')?.classList.add('closed'); }
}

function nextMilestone(p) {
  const t = todayStr(), c = p.cfg || {};
  const items = [
    ...(c.deadlines || []).map(x => ({ date: x.date, name: x.name })),
    ...(c.phases || []).filter(x => x.milestone).map(x => ({ date: x.start, name: (x.film ? 'F' + x.film + ' ' : '') + x.name })),
    ...(c.shoot?.lastDay ? [{ date: c.shoot.lastDay, name: 'Sista inspelningsdag' }] : []),
  ].filter(x => x.date >= t).sort((a, b) => a.date.localeCompare(b.date));
  return items[0];
}

/* Läget läser jobbkontots mejl, så det finns bara på jobbprojekt som KC känner till. */
/* En resa eller ett ansvarsområde behöver inte manus, plan och team. */
const STORA = ['lage', 'produktion', 'manus', 'plan', 'team', 'material'], LITEN = c => ['projekt', 'område'].includes(c.typ);
const harLage = p => !!p.cfg && p.mode !== 'privat' && p.cfg._src !== 'privat';

// ---------- projektsidan ----------
function page(el, p, tab, rest) {
  if (tab === 'plan' && el.querySelector(`iframe.v-plan-frame[data-key="emb/${CSS.escape(p.tag)}"]`)) return; // rita inte om planen vid bakgrundshämtning
  const c = p.cfg || {};
  const hasProd = !!(c.hasProduction || c.shoot || c.sceneSheetUrl);
  const tabs = TABS.filter(([k]) => (k !== 'produktion' || hasProd) && (k !== 'lage' || harLage(p)) && (!LITEN(c) || !STORA.includes(k)));
  const counts = { lage: kvar(lageAv(p.tag)), team: safeCount(() => teamFor(p.tag).length), uppgifter: p.tasks.length, anteckningar: p.notes.length, kalender: p.events.filter(e => evDay(e) >= todayStr()).length, samlingar: p.rows.length };
  const arch = isArchived(p.tag);
  el.style.setProperty('--pc', tagColor(p.tag));
  el.innerHTML = `<div class="crumb"><a href="#/projekt">Projekt</a>${arch ? ' · <b>Arkiverat</b>' : ''}</div>` +
    head(`<span class="ptag" style="--tc:${tagColor(p.tag)}">${esc(p.tag.slice(1))}</span>${esc(p.name)}`, [c.phase, c.client].filter(Boolean).map(esc).join(' · '),
      `${LITEN(c) ? '' : '<button class="btn" data-pteam>+ Person</button>'}<button class="btn solid" data-ptask>+ Uppgift</button><button class="btn" data-parch title="${arch ? 'Ta tillbaka projektet' : 'Göm projektet i arkivet'}">${arch ? 'Återställ' : 'Arkivera'}</button><button class="btn icon pcolbtn" data-pcol title="Projektets färg" aria-label="Projektets färg"><i style="background:${tagColor(p.tag)}"></i></button>${LITEN(c) ? '<button class="btn icon" data-pandra title="Ändra namn, typ och färg" aria-label="Ändra">⚙</button>' : c.rowId ? `<a class="btn icon" href="#/samling/Projekt/${encodeURIComponent(c.rowId)}" title="Projektets inställningar" aria-label="Inställningar">⚙</a>` : ''}`) +
    (tab === 'oversikt' ? statusStrip(p) : '') +
    `<nav class="ptabs">${tabs.map(([k, l]) => `<a href="#/projekt/${encodeURIComponent(p.tag)}/${k}" class="${k === tab ? 'on' : ''}">${l}${counts[k] ? `<span>${counts[k]}</span>` : ''}</a>`).join('')}</nav>
    <div class="ptab" id="ptab"></div>`;
  const box = $('#ptab', el);
  el.querySelector('[data-ptask]').onclick = () => openTask(null, { tag: p.tag });
  el.querySelector('[data-pandra]')?.addEventListener('click', () => import('../nyttprojekt.js').then(m => m.projektRuta({ p: p.cfg })));
  const pt = el.querySelector('[data-pteam]'); if (pt) pt.onclick = () => openTeamAdd({ tag: p.tag });
  el.querySelector('[data-pcol]').onclick = e => colorPop(e.currentTarget, p.tag);
  el.querySelector('[data-parch]').onclick = async () => {
    if (!arch && !confirm(`Arkivera ${p.name}? Det försvinner från sidomenyn och Idag men finns kvar under Projekt → Arkiv.`)) return;
    await setArchived(p.tag, !arch); if (!arch) location.hash = '#/projekt';
  };
  switch (tab) {
    case 'lage': return renderLage(box, p);
    case 'produktion': return renderProduction(box, p, rest[0] || 'oversikt', rest.slice(1));
    case 'manus': return renderScript(box, p, rest);
    case 'plan': return embedPlan(box, p.tag);
    case 'team': return renderTeam(box, p, rest);
    case 'uppgifter': {
      const open = p.tasks.slice().sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
      const g = { fire: open.filter(t => isFire(t)), soon: open.filter(t => !isFire(t) && t.due), wait: open.filter(t => !t.due && t.waiting), none: open.filter(t => !t.due && !t.waiting) };
      box.innerHTML = (g.fire.length ? section('pt_f', 'Förfallet', g.fire.length, g.fire.map(t => taskRow(t)).join(''), 'fire') : '') +
        section('pt_s', 'Med datum', g.soon.length, g.soon.map(t => taskRow(t)).join('') || empty('Inget med datum.')) +
        section('pt_w', 'Väntar på andra', g.wait.length, g.wait.map(t => taskRow(t)).join('') || empty('Du väntar inte på något här.')) +
        section('pt_n', 'Utan datum', g.none.length, g.none.map(t => taskRow(t)).join('') || empty('–'));
      return;
    }
    case 'kalender': {
      const t = todayStr();
      const up = p.events.filter(e => evDay(e) >= t).sort((a, b) => String(a.start).localeCompare(String(b.start)));
      const past = p.events.filter(e => evDay(e) < t).sort((a, b) => String(b.start).localeCompare(String(a.start))).slice(0, 15);
      box.innerHTML = `<div class="vact" style="margin:14px 0"><button class="btn" data-pev>+ Händelse</button></div>` + section('pk_u', 'Kommande', up.length, up.map(e => eventRow(e, { day: true })).join('') || empty('Inget inplanerat med taggen.')) + (past.length ? section('pk_p', 'Senaste', past.length, past.map(e => eventRow(e, { day: true })).join('')) : '');
      box.querySelector('[data-pev]').onclick = () => openEvent(null, null, { tag: p.tag });
      return;
    }
    case 'anteckningar': {
      // KC:s egna anteckningar och de i Apple Notes, samma som i projektets mapp i Anteckningar.
      box.innerHTML = '<p class="empty">Hämtar …</p>';
      import('../notes/app.js').then(m => {
        const ns = m.projektNoter(p.tag).sort((a, b) => String(b[1].modified).localeCompare(String(a[1].modified)));
        const fl = document.querySelector('.ptabs a[href$="/anteckningar"]'); if (fl) { fl.querySelector('span')?.remove(); if (ns.length) fl.insertAdjacentHTML('beforeend', `<span>${ns.length}</span>`); }
        box.innerHTML = `<div class="vact" style="margin:14px 0"><button class="btn" data-pnm>Öppna mappen i Anteckningar</button></div>` + (ns.map(([h, n]) => noteRow(n).replace(/href="[^"]*"/, () => `href="${h}"`)).join('') || empty('Inga anteckningar än. De du skriver i projektets mapp, eller med taggen ' + esc(p.tag) + ', hamnar här.'));
        box.querySelector('[data-pnm]').onclick = () => { setPref('kn_folder', 'proj:' + p.tag); setPref('kn_mview', 'list'); setPref('kn_q', ''); location.hash = '#/anteckningar'; };
      });
      return;
    }
    case 'personer': return personsTab(box, p);
    case 'mejl': box.innerHTML = `<div style="padding-top:12px" data-mailbox='${esc(JSON.stringify({ tag: p.tag }))}'><p class="empty">Hämtar mejl…</p></div>`; return;
    case 'filer': return filesTab(box, p);
    case 'material': return materialTab(box, p);
    case 'samlingar': {
      const colls = (S.data?.collections || []).filter(cl => cl.name !== 'Projekt' && cl.fields.some(f => f.type === 'projekt'));
      box.innerHTML = colls.map((cl, i) => `<section class="sec"><h2><span class="h">${esc(cl.name)}</span><a class="act btn" href="#/samling/${encodeURIComponent(cl.name)}">Öppna</a></h2><div class="body" id="pc_${i}"></div></section>`).join('') || empty('Inga samlingar med projektfält.');
      colls.forEach((cl, i) => renderCollectionView($('#pc_' + i, box), cl, { filterTag: p.tag, compact: true }));
      return;
    }
    default: return widgets(box, p);
  }
}

function personsTab(box, p) {
  const tag = p.tag;
  const labeled = people().filter(x => (x.labels || []).some(l => l.toUpperCase().startsWith(tag)));
  const fromTasks = p.tasks.map(contactOf).filter(Boolean).map(c => personByKey(c.email) || { name: c.name, email: c.email.toLowerCase(), key: c.email.toLowerCase(), labels: [] });
  const all = [...labeled, ...fromTasks].filter((x, i, a) => a.findIndex(y => y.key === x.key) === i);
  const roleOf = x => ((x.labels || []).find(l => l.toUpperCase().startsWith(tag)) || '').replace(/^#[^\s·]+\s*·?\s*/, '');
  const prod = S.prod[tag];
  box.innerHTML = `<p class="hint" style="margin:14px 0">Personer med etiketten ${esc(tag)} (t.ex. "${esc(tag)} · Foto") i Google Kontakter, och kontakter i projektets uppgifter.</p>` +
    (all.length ? `<div class="plist">${all.map(x => `<a class="prow" href="#/person/${encodeURIComponent(x.key)}"><span class="avatar" style="width:34px;height:34px;font-size:12px">${x.photo ? `<img src="${esc(x.photo)}" alt="">` : esc(initials(x.name))}</span><div class="main"><div class="title">${esc(x.name)}</div><div class="sub">${esc(roleOf(x) || [x.title, x.org].filter(Boolean).join(', ') || x.email || '')}</div></div></a>`).join('')}</div>` : empty('Inga personer kopplade än.')) +
    (prod?.roles?.length ? section('pp_roles', 'Rollista', prod.roles.length, `<div class="plist">${prod.roles.map(r => `<a class="prow" href="#/projekt/${encodeURIComponent(tag)}/produktion/roller"><span class="avatar" style="width:34px;height:34px;font-size:11px">${esc(r.code)}</span><div class="main"><div class="title">${esc(r.name)}</div><div class="sub">${esc(r.actor || 'Ej tillsatt')} · ${r.days} dagar</div></div></a>`).join('')}</div>`) : '');
}

async function filesTab(box, p) {
  const c = p.cfg || {};
  const links = [
    c.driveUrl && ['Projektmapp', c.driveUrl, 'Drive'],
    c.callsheet && ['Senaste callsheet', c.callsheet.url, c.callsheet.name],
    c.sceneSheetUrl && ['Scenarket', c.sceneSheetUrl, 'Google Kalkylark'],
    c.planSheetUrl && ['Produktionsplan', c.planSheetUrl, 'Produktionsplan'],
    c.crew && ['Crewlista', c.crew.url, c.crew.name],
    ...((S.data?.links || {})[p.tag] || []).map(l => [l.name, l.url, 'Egen länk']),
  ].filter(Boolean);
  const prod = S.prod[p.tag];
  box.innerHTML = `<div class="flinks">${links.map(([n, u, s]) => `<a class="flink" href="${esc(u)}" target="_blank" rel="noopener"><b>${esc(n)}</b><small>${esc(s || '')}</small></a>`).join('')}<button class="flink add" data-addlink>+ Länk</button></div>
    <div id="pfb"></div>`;
  box.querySelector('[data-addlink]').onclick = () => addLink(p.tag);
  if (!c.driveUrl) { $('#pfb', box).innerHTML = empty('Ingen projektmapp kopplad. Lägg till den i projektets inställningar.'); return; }
  browse($('#pfb', box), c.driveUrl, { src: c._src || 'jobb', prefix: prefixOf(p.tag), rootName: 'Projektmappen' });
}

// ---------- Material: det som redan finns och kan återanvändas (Forte: Express, "mellanprodukter") ----------
function materialTab(box, p) {
  const dec = ((S.data?.collections || []).find(c => c.name === 'Beslut')?.rows || []).filter(r => String(r['Projekt'] || '').toUpperCase().includes(p.tag.slice(1)));
  const ns = p.notes.slice().sort((a, b) => String(b.modified).localeCompare(String(a.modified)));
  const kinds = [['Notes och feedback', n => /notes|feedback|kommentar/i.test(n.title)], ['Möten', n => /möte|avstämning|genomgång|meeting/i.test(n.title)], ['Underlag och utkast', () => true]];
  const used = new Set();
  const groups = kinds.map(([l, f]) => [l, ns.filter(n => !used.has(n.id) && f(n)).map(n => (used.add(n.id), n))]).filter(([, xs]) => xs.length);
  const card = n => `<a class="mt-it" href="#/anteckning/${encodeURIComponent(n.id)}"><b>${esc(n.title)}</b><small>${esc(String(n.excerpt || '').replace(/^.*\n/, '').slice(0, 110))}</small></a>`;
  const ctxText = `Projekt ${p.name}. Beslut: ${dec.map(r => r['Beslut']).join('; ')}. Anteckningar: ${ns.slice(0, 40).map(n => n.title).join('; ')}.`;
  box.innerHTML = `<p class="hint" style="margin:4px 0 16px">Allt du redan har skapat i projektet och kan bygga vidare på – beslut, notes, mötesanteckningar, underlag. Börja aldrig från noll.</p>
    <div class="mt-act"><button class="btn solid" data-mtask="Vilka av de här sakerna kan jag återanvända för att ta nästa steg i projektet? Föreslå ett första utkast av det jag borde skriva härnäst.">Vad kan jag bygga vidare på?</button><button class="btn" data-mtask="Skriv en kort lägesrapport för projektet utifrån besluten och anteckningarna.">Skriv en lägesrapport</button></div>
    ${dec.length ? `<h3 class="mt-h">Beslut <span>${dec.length}</span></h3><div class="mt-grid">${dec.slice(0, 12).map(r => `<a class="mt-it" href="#/samling/Beslut/${encodeURIComponent(r._id)}"><b>${esc(r['Beslut'] || '')}</b><small>${esc([r['Datum'], r['Varför']].filter(Boolean).join(' · ').slice(0, 110))}</small></a>`).join('')}</div>` : ''}
    ${groups.map(([l, xs]) => `<h3 class="mt-h">${esc(l)} <span>${xs.length}</span></h3><div class="mt-grid">${xs.slice(0, 12).map(card).join('')}</div>`).join('') || empty('Inga anteckningar med projektets tagg än.')}`;
  box.querySelectorAll('[data-mtask]').forEach(b => b.onclick = () => import('../claude.js').then(c => { c.open({ label: p.name + ' – material', text: ctxText }); c.ask(b.dataset.mtask, b.textContent); }));
}

async function addLink(tag) {
  const url = prompt('Klistra in länken (Drive, ark, webbsida):'); if (!url) return;
  const name = prompt('Vad ska den heta?', ''); if (!name) return;
  const links = [...((S.data.links ||= {})[tag] || []), { name, url }];
  S.data.links[tag] = links; emit('render');
  try { await api('setLinks', { tag, links }, true); } catch { toast('Kunde inte spara'); }
}

// ---------- statusrad överst på översikten ----------
function statusStrip(p) {
  const c = p.cfg || {}, t = todayStr();
  const sh = c.shoot;
  const next = nextMilestone(p);
  const open = p.tasks.filter(x => !S.done[x.id] && !x.waiting).length;
  const items = [
    sh && `<a class="ps-i" href="#/projekt/${encodeURIComponent(p.tag)}/produktion"><small>Inspelning</small><b>Dag ${sh.doneDays} av ${sh.totalDays}</b><i class="ps-bar"><i style="width:${Math.round(sh.doneDays / sh.totalDays * 100)}%"></i></i></a>`,
    sh && `<span class="ps-i"><small>Scener filmade</small><b>${sh.filmed} av ${sh.scenes}${sh.restad ? ` · <span class="firetext">${sh.restad} restade</span>` : ''}</b></span>`,
    (sh?.today || sh?.next) && (() => { const d = sh.today || sh.next; return `<a class="ps-i" href="#/projekt/${encodeURIComponent(p.tag)}/produktion/dagar/${d.date}"><small>${sh.today ? 'Idag' : 'Nästa inspelningsdag'}</small><b>Dag ${d.day} · ${esc(sh.today ? (d.note || '') : dayLabel(d.date))}${!sh.today && d.note ? ' · ' + esc(d.note) : ''}</b></a>`; })(),
    next && `<span class="ps-i"><small>Nästa milstolpe</small><b>${esc(next.name)} · ${esc(dayLabel(next.date))}</b></span>`,
    `<a class="ps-i" href="#/projekt/${encodeURIComponent(p.tag)}/uppgifter"><small>Uppgifter</small><b>${open} öppna</b></a>`,
    kvar(lageAv(p.tag)) > 0 && `<a class="ps-i" href="#/projekt/${encodeURIComponent(p.tag)}/lage"><small>Läget</small><b>${kvar(lageAv(p.tag))} väntar på dig</b></a>`,
    p.fire.length && `<a class="ps-i fire" href="#/projekt/${encodeURIComponent(p.tag)}/uppgifter"><small>Brinner</small><b>${p.fire.length}</b></a>`,
  ].filter(Boolean);
  return `<div class="pstrip">${items.join('')}</div>`;
}

// ---------- översikt: widgets ----------
const W = {
  summary:  { title: 'Sammanfattning', size: 'l' },
  shoot:    { title: 'Inspelning', size: 's', when: p => p.cfg?.shoot || p.cfg?.hasProduction },
  upcoming: { title: 'Närmast', size: 'l' },
  tasks:    { title: 'Uppgifter', size: 'l' },
  waiting:  { title: 'Väntar på svar', size: 's' },
  timeline: { title: 'Tidslinje', size: 'xl', when: p => p.cfg?.phases?.length || p.cfg?.shootDays?.length },
  budget:   { title: 'Budget', size: 's', when: p => p.cfg?.budget },
  files:    { title: 'Filer', size: 's' },
  scripts:  { title: 'Manusversioner', size: 's', when: p => p.cfg?.scripts?.length },
  decisions:{ title: 'Beslut', size: 's' },
  team:     { title: 'Team', size: 's' },
  notes:    { title: 'Anteckningar', size: 'l' },
};
// S = sidokolumnen, L = huvudkolumnen, XL = hela bredden. Ordningen är också ordningen på mobilen.
const DEFAULT_JOBB = ['summary', 'upcoming', 'tasks', 'team', 'waiting', 'files', 'scripts', 'timeline', 'notes', 'budget', 'decisions'];
const DEFAULT_PRIVAT = ['summary', 'upcoming', 'tasks', 'notes', 'files'];
const zone = sz => sz === 'xl' ? 'full' : sz === 's' ? 'side' : 'main';
const SIZE_LABEL = { s: 'Sida', m: 'Huvud', l: 'Huvud', xl: 'Bred' };
const CALM = {
  waiting: p => !p.tasks.some(x => x.waiting) && 'Du väntar inte på något',
};
function layoutFor(p) {
  const saved = (S.data?.layouts || {})[p.tag]; if (saved?.length) return saved.filter(w => W[w.id]);
  return (p.mode === 'privat' ? DEFAULT_PRIVAT : DEFAULT_JOBB).filter(id => !W[id].when || W[id].when(p)).map(id => ({ id, size: W[id].size }));
}
async function saveLayout(p) {
  try { await api('setLayout', { tag: p.tag, layout: layoutFor(p) }, true); toast('Sparat'); } catch { toast('Kunde inte spara'); }
}

function widgets(box, p) {
  const layout = layoutFor(p);
  const used = new Set(layout.map(w => w.id));
  const free = Object.keys(W).filter(id => !used.has(id));
  const calm = [];
  const cell = (w, i) => {
    if (!editing && CALM[w.id]) { const c = CALM[w.id](p); if (c) { calm.push(c); return calm.length === 1 ? '<!--calm-->' : ''; } }
    return `<div class="w pw-${w.id}" data-w="${i}" draggable="${editing}" style="order:${i}">
      <div class="wtools"><button data-wmove="-1" aria-label="Flytta bakåt">‹</button><button data-wsize aria-label="Placering">${SIZE_LABEL[w.size] || 'Huvud'}</button><button data-wmove="1" aria-label="Flytta framåt">›</button><button data-wremove aria-label="Ta bort">×</button></div>
      <h4>${esc(W[w.id].title)}</h4>${widget(w.id, p)}</div>`;
  };
  const bands = []; let band = null;
  layout.forEach((w, i) => {
    if (zone(w.size) === 'full') { band = null; bands.push({ full: cell(w, i) }); return; }
    if (!band) bands.push(band = { main: [], side: [] });
    band[zone(w.size)].push(cell(w, i));
  });
  const calmHtml = calm.length ? `<div class="w w-calm" style="order:999">✓ ${calm.map(esc).join(' · ')}</div>` : '';
  const fill = x => x.replace('<!--calm-->', calmHtml);
  box.innerHTML = `<div class="pboard ${editing ? 'editing' : ''}">
    ${bands.map(b => b.full != null ? `<div class="pband full">${fill(b.full)}</div>` : `<div class="pband ${b.side.join('').trim() ? '' : 'noside'} ${b.main.join('').trim() ? '' : 'nomain'}"><div class="pcol pmain">${fill(b.main.join(''))}</div><div class="pcol pside">${fill(b.side.join(''))}</div></div>`).join('')}
    ${editing && free.length ? `<div class="pband full"><div class="w addw"><h4>Lägg till</h4><div class="chips">${free.map(id => `<button class="chip" data-wadd="${id}">${esc(W[id].title)}</button>`).join('')}</div></div></div>` : ''}
    <div class="dtools"><button class="btn ${editing ? 'solid' : ''}" data-pedit>${editing ? 'Klar' : 'Anpassa översikten'}</button>${editing ? '<span class="hint">Flytta med ‹ › eller dra. Placering: Sida, Huvud eller Bred.</span>' : ''}</div>
  </div>`;
  bindDecisions(box);
  box.querySelector('[data-pedit]').onclick = () => { if (editing) saveLayout(p); editing = !editing; emit('render'); };
  const setL = l => { (S.data.layouts ||= {})[p.tag] = l; emit('render'); };
  box.querySelectorAll('[data-wmove],[data-wsize],[data-wremove],[data-wadd]').forEach(b => b.onclick = () => {
    const l = layoutFor(p).map(x => ({ ...x })), i = Number(b.closest('[data-w]')?.dataset.w);
    if (b.dataset.wadd) l.push({ id: b.dataset.wadd, size: W[b.dataset.wadd].size });
    else if (b.hasAttribute('data-wremove')) l.splice(i, 1);
    else if (b.hasAttribute('data-wsize')) l[i].size = { s: 'l', m: 'xl', l: 'xl', xl: 's' }[l[i].size] || 'l';
    else { const j = i + Number(b.dataset.wmove); if (j >= 0 && j < l.length) [l[i], l[j]] = [l[j], l[i]]; }
    setL(l);
  });
  let from = null;
  box.querySelectorAll('.editing [data-w]').forEach(w => {
    w.addEventListener('dragstart', () => from = Number(w.dataset.w));
    w.addEventListener('dragover', e => { if (from != null) e.preventDefault(); });
    w.addEventListener('drop', e => { e.preventDefault(); const l = layoutFor(p).map(x => ({ ...x })); const [m] = l.splice(from, 1); l.splice(Number(w.dataset.w), 0, m); from = null; setL(l); });
  });
  const ta = box.querySelector('[data-summary]');
  if (ta) ta.addEventListener('blur', async () => {
    if ((S.data.summaries?.[p.tag] || '') === ta.value) return;
    (S.data.summaries ||= {})[p.tag] = ta.value;
    try { await api('setSummary', { tag: p.tag, text: ta.value }, true); toast('Sparat'); } catch { toast('Kunde inte spara'); }
  });
}

function widget(id, p) {
  const t = todayStr(), c = p.cfg || {};
  switch (id) {
    case 'summary': return `<textarea data-summary placeholder="Var står projektet? Första raden syns på projektkortet.">${esc(S.data?.summaries?.[p.tag] || '')}</textarea>`;
    case 'shoot': return productionSummary(p);
    case 'upcoming': {
      const items = [
        ...p.events.filter(e => evDay(e) >= t && !isShootDup(e)).map(e => ({ d: evDay(e), html: eventRow(e, { day: true }) })),
        ...p.notes.flatMap(n => (n.tags || []).map(tagDate).filter(d => d && d >= t).map(d => ({ d, html: noteRow(n) }))),
        ...(c.deadlines || []).filter(x => x.date >= t).map(x => ({ d: x.date, html: planRow(x) })),
        ...(c.phases || []).filter(x => x.milestone && x.start >= t).map(x => ({ d: x.start, html: planRow({ date: x.start, name: x.name, text: 'Milstolpe' }) })),
        ...(c.shootDays || []).filter(x => x.date >= t).slice(0, 3).map(x => ({ d: x.date, html: `<a class="item" href="#/projekt/${encodeURIComponent(p.tag)}/produktion/dagar/${x.date}"><div class="time"><small>${esc(dayLabel(x.date))}</small>Dag ${x.day}</div><div class="main"><div class="title">${esc(x.note || 'Inspelning')}</div><div class="sub">${esc(x.hours || '')}</div></div></a>` })),
      ].sort((a, b) => a.d.localeCompare(b.d)).slice(0, 8);
      return items.length ? items.map(u => u.html).join('') : empty('Inget inplanerat.');
    }
    case 'tasks': { const ts = p.tasks.filter(x => !x.waiting).sort((a, b) => (a.due || '9').localeCompare(b.due || '9')); return (ts.slice(0, 10).map(x => taskRow(x)).join('') || empty('Inga öppna uppgifter.')) + (ts.length > 10 ? `<a class="more-link" href="#/projekt/${encodeURIComponent(p.tag)}/uppgifter">Alla ${ts.length}</a>` : ''); }
    case 'waiting': { const ts = p.tasks.filter(x => x.waiting); return ts.length ? ts.map(x => taskRow(x)).join('') : empty('Du väntar inte på något här.'); }
    case 'notes': return p.notes.length ? p.notes.slice().sort((a, b) => String(b.modified).localeCompare(String(a.modified))).slice(0, 8).map(noteRow).join('') : empty('Inga anteckningar med taggen.');
    case 'decisions': {
      const coll = (S.data?.collections || []).find(x => x.name === 'Beslut');
      const rows = coll ? coll.rows.filter(r => String(r['Projekt'] || '').toUpperCase().includes(p.tag)).sort((a, b) => String(b['Datum']).localeCompare(String(a['Datum']))).slice(0, 6) : [];
      return (rows.map(r => decisionRow(r, esc(shortDate(r['Datum'])) + (r['Status'] && r['Status'] !== 'Gäller' ? '<i class="sep">·</i>' + esc(r['Status']) : ''))).join('') || empty('Inga beslut loggade.'))
        + `<a class="more-link" href="#/samling/Beslut/ny/${encodeURIComponent(p.tag)}">+ Logga beslut</a>`;
    }
    case 'files': {
      const links = [c.driveUrl && ['Projektmapp', c.driveUrl], c.callsheet && ['Senaste callsheet', c.callsheet.url, c.callsheet.name], c.sceneSheetUrl && ['Scenarket', c.sceneSheetUrl], c.planSheetUrl && ['Produktionsplan', c.planSheetUrl], ...((S.data?.links || {})[p.tag] || []).map(l => [l.name, l.url])].filter(Boolean);
      return `<div class="files">${links.map(([n, u, s]) => `<a class="file" href="${esc(u)}" target="_blank" rel="noopener"><span>${esc(n)}</span>${s ? `<small>${esc(s)}</small>` : ''}</a>`).join('') || empty('Inga filer kopplade.')}</div><a class="more-link" href="#/projekt/${encodeURIComponent(p.tag)}/filer">Alla filer</a>`;
    }
    case 'scripts': return (c.scripts || []).map(s => { const m = /^(\d{6})_?(.*)$/.exec(s.version) || []; return `<div class="kv"><span>${esc(s.film)}</span><b>${esc(m[2] || s.version)}${m[1] ? ` · ${shortDate('20' + m[1].slice(0, 2) + '-' + m[1].slice(2, 4) + '-' + m[1].slice(4))}` : ''}</b></div>`; }).join('') || empty('Inga manusversioner.');
    case 'budget': return budgetHtml(c.budget);
    case 'team': {
      let rows = []; try { rows = teamFor(p.tag) || []; } catch {}
      const by = {}; (Array.isArray(rows) ? rows : []).forEach(r => { const k = r['Typ'] || 'Övrigt'; by[k] = (by[k] || 0) + 1; });
      const ks = Object.keys(by);
      return (ks.length ? ks.map(k => `<div class="kv"><span>${esc(k)}</span><b>${by[k]}</b></div>`).join('') : c.crew ? `<a class="file" href="${esc(c.crew.url)}" target="_blank" rel="noopener"><span>Crewlistan</span><small>${esc(c.crew.name)}${c.crew.updated ? ' · ' + esc(shortDate(c.crew.updated)) : ''}</small></a><p class="hint" style="margin:6px 0 0">Ingen i KC:s team än. Lägg till personer så kopplas de till projektet.</p>` : empty('Ingen kopplad än.'))
        + `<div class="vact" style="margin-top:10px"><button class="btn" data-team-add='${esc(JSON.stringify({ tag: p.tag }))}'>+ Person</button><a class="more-link" style="margin:0" href="#/projekt/${encodeURIComponent(p.tag)}/team">Hela teamet</a></div>`;
    }
    case 'timeline': try { return (c.phases || []).length ? planTimelineHtml({ ...c, tag: p.tag }, { weeks: 16 }) : timelineHtml(p); } catch { return timelineHtml(p); }
  }
  return '';
}

const kr = n => (Math.round(n / 1000)).toLocaleString('sv-SE') + ' tkr';
const mkr = n => (n / 1e6).toLocaleString('sv-SE', { maximumFractionDigits: 1 }) + ' Mkr';
function budgetHtml(b) {
  if (!b) return empty('Ingen budget inläst än.');
  const prev = {}; (b.prev?.rows || []).forEach(([acc, amt]) => prev[acc] = amt);
  const changed = (b.rows || []).filter(([acc, , amt]) => prev[acc] !== undefined && prev[acc] !== amt).map(([acc, name, amt]) => ({ acc, name, d: amt - prev[acc] })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
  const dTot = b.prev ? b.total - b.prev.total : 0;
  return `<div class="big"><span class="num">${esc(mkr(b.total))}</span><span class="of">totalt</span></div>
    ${(b.groups || []).map(g => `<div class="kv"><span>${esc(g.name.toLowerCase().replace(/^./, c => c.toUpperCase()))}</span><b>${esc(mkr(g.amount))}</b></div>`).join('')}
    <div class="sub2">Version ${esc(shortDate(b.date))}${b.prev ? ` · jämfört med ${esc(shortDate(b.prev.date))}` : ''}</div>
    ${b.prev ? (changed.length ? `<div class="sub2">Omfördelat${dTot ? ` · totalen ${dTot > 0 ? '+' : ''}${esc(kr(dTot))}` : ''}</div>` + changed.slice(0, 6).map(r => `<div class="kv"><span>${esc(r.acc)} ${esc(r.name.toLowerCase())}</span><b>${r.d > 0 ? '+' : ''}${esc(kr(r.d))}</b></div>`).join('') : '<div class="sub2">Inga omfördelningar sedan förra versionen.</div>') : ''}`;
}
function planRow(x) {
  return `<div class="item"><div class="glyph">◆</div><div class="main"><div class="title">${esc(x.name)}</div><div class="sub">${esc(dayLabel(x.date))}${x.text ? '<i class="sep">·</i>' + esc(x.text) : ''}${x.to ? '<i class="sep">·</i>' + esc(x.to) : ''}</div></div></div>`;
}
function timelineHtml(p) {
  const c = p.cfg || {}, weeks = 16;
  const from = addDays(new Date(), -7), to = addDays(from, weeks * 7);
  const span = to - from, pos = s => Math.max(0, Math.min(100, (parseYmd(s) - from) / span * 100));
  const rows = [];
  const sd = c.shootDays || [];
  if (sd.length) rows.push({ name: 'Inspelning', start: sd[0].date, end: sd[sd.length - 1].date });
  (c.phases || []).filter(x => !x.background && !x.milestone && x.end >= ymd(from) && x.start <= ymd(to)).slice(0, 8).forEach(x => rows.push({ name: (x.film ? x.film + ' ' : '') + x.name, start: x.start, end: x.end }));
  const ms = (c.phases || []).filter(x => x.milestone && x.start >= ymd(from) && x.start <= ymd(to));
  const dl = (c.deadlines || []).filter(x => x.date >= ymd(from) && x.date <= ymd(to));
  if (!rows.length && !ms.length && !dl.length) return empty('Inget de närmaste veckorna.');
  const months = []; for (let d = new Date(from.getFullYear(), from.getMonth() + 1, 1); d < to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) months.push(d);
  return `<div class="tl"><div class="tlhead">${months.map(m => `<span style="left:${pos(ymd(m))}%">${MONTHS[m.getMonth()].slice(0, 3)}</span>`).join('')}</div>
    ${rows.map(r => `<div class="tlrow"><span class="tlname">${esc(r.name)}</span><div class="tltrack"><i style="left:${pos(r.start)}%;width:${Math.max(1, pos(r.end) - pos(r.start))}%;--tc:${tagColor(p.tag)}"></i></div></div>`).join('')}
    ${ms.length || dl.length ? `<div class="tlrow"><span class="tlname">Milstolpar</span><div class="tltrack">${[...ms.map(x => [x.start, x.name]), ...dl.map(x => [x.date, x.name])].map(([d, n]) => `<b class="ms" style="left:${pos(d)}%" title="${esc(n)} · ${esc(shortDate(d))}"></b>`).join('')}</div></div>` : ''}
    <div class="tlnow" style="--p:${pos(todayStr())}"></div></div>
    ${c.planSheetUrl ? `<a class="more-link" href="${esc(c.planSheetUrl)}" target="_blank" rel="noopener">Öppna hela planen</a>` : ''}`;
}

export function context(args) {
  if (!args[0]) return 'Mina projekt: ' + projects().filter(p => p.cfg).map(p => `${p.name} (${p.tag}, ${p.cfg.phase || ''})`).join(', ');
  const p = projects().find(x => x.tag === decodeURIComponent(args[0]).toUpperCase()); if (!p) return '';
  const lines = [`Projekt ${p.name} (${p.tag}).`];
  if (p.cfg?.shoot) lines.push(`Inspelning: dag ${p.cfg.shoot.doneDays} av ${p.cfg.shoot.totalDays}, ${p.cfg.shoot.filmed}/${p.cfg.shoot.scenes} scener filmade.`);
  if (S.data.summaries?.[p.tag]) lines.push('Sammanfattning: ' + S.data.summaries[p.tag]);
  p.tasks.slice(0, 20).forEach(x => lines.push(`- Uppgift: ${x.title}${x.due ? ' (' + x.due + ')' : ''}`));
  return lines.join('\n');
}

function safeCount(fn) { try { return fn(); } catch { return 0; } }

/** Färgväljare för ett projekt: palett plus egen färg. Används på projektsidan och i Redigera projekt. */
export function colorPop(anchor, tag, opt = {}) {
  document.querySelector('.pcolpop')?.remove();
  const pop = document.createElement('div'); pop.className = 'pcolpop';
  const cur = opt.current || tagColor(tag), own = opt.onPick ? opt.own : S.data?.layouts?._PCOL?.[tag];
  const pick = opt.onPick || (c => setTagColor(tag, c));
  pop.innerHTML = `<div class="pcp-h">${esc(opt.title || 'Färg för ' + tag.slice(1))}</div><div class="pcp-g">${PICK_COLORS.map(c => `<button data-c="${c}" class="${c.toLowerCase() === String(cur).toLowerCase() ? 'on' : ''}" style="--c:${c}" aria-label="${c}"></button>`).join('')}</div>
    <div class="pcp-f"><label>Egen <input type="color" value="${esc(cur)}"></label>${own ? '<button data-c="" class="pcp-auto">Automatisk</button>' : ''}</div>`;
  // I en dialog måste rutan ligga i dialogen (annars hamnar den under), placerad relativt dialogen.
  const host = anchor.closest('dialog') || document.body; host.appendChild(pop);
  const r = anchor.getBoundingClientRect(), hr = host === document.body ? { top: -scrollY, left: 0 } : host.getBoundingClientRect(), st = host === document.body ? 0 : host.scrollTop;
  pop.style.top = (r.bottom + 6 - hr.top + st) + 'px'; pop.style.left = Math.max(8, Math.min((host === document.body ? innerWidth : hr.width) - 240, r.left - hr.left)) + 'px';
  pop.onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; pick(b.dataset.c); pop.remove(); };
  pop.querySelector('input').onchange = e => { pick(e.target.value); pop.remove(); };
  setTimeout(() => document.addEventListener('mousedown', function off(e) { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('mousedown', off); } }), 0);
}
