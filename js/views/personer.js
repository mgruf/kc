/* PERSONER – Google Kontakter som persondatabas, med allt KC vet om varje person. */
import {
  S, api, native, hasApple, pullPeople, emit, $, esc, toast, people, personByKey, personKeyOf, splitPerson, linkPerson, possibleOwner, contactOf, tasksFor, initials, firstName, loadContacts, notes, events, tagHtml, tagColor,
  personIn, projects, cleanTitle, claudeUrl, relTime, shortDate, ymd, todayStr, dayLabel,
} from '../core.js';
import { icon } from '../icons.js';
import { taskRow, eventRow, noteRow, section, empty, head, pref, setPref, openTask } from '../ui.js';
import { personProjects } from './team.js';
import { relatedHtml } from '../kopplat.js';
import { syncPlan, syncSteps, runSync, fillText, stepKey, resolveSteps, mergeSteps } from '../synk.js';
import { nameKey as synkNameKey } from '../person.js';

const av = (p, size = 36) => `<span class="avatar ${p.photo ? '' : 'tint'}" style="width:${size}px;height:${size}px;font-size:${Math.round(size * .36)}px;--tc:${tagColor('person:' + String(p.email || p.name || '').toLowerCase())}">${p.photo ? `<img src="${esc(p.photo)}" alt="">` : esc(initials(p.name))}</span>`;

export function render(el, args, view) {
  if (!S.contacts) loadContacts();
  pullPeople();
  if (view === 'person' && args[0]) return page(el, decodeURIComponent(args[0]));
  if (args[0] === 'synk') return syncReport(el, Number(args[1]) || 10);
  list(el);
}

/* Listan: grupper till vänster som filter, personer till höger. Fästa och aktuella överst. */
const pins = () => pref('p_pins', []);
const togglePin = key => { const a = pins(); setPref('p_pins', a.includes(key) ? a.filter(k => k !== key) : [...a, key]); };
const pinBtn = p => `<button class="pp-pin${pins().includes(p.key) ? ' on' : ''}" data-ppin="${esc(p.key)}" title="${pins().includes(p.key) ? 'Lossa' : 'Fäst överst'}" aria-label="Fäst">${icon('pin', 14)}</button>`;
const card = (p, withTasks) => `<a class="pp-card" href="#/person/${encodeURIComponent(p.key)}">${av(p, 52)}<div class="main"><div class="title">${esc(p.name || p.email)}${withTasks.has(p.key) ? '<span class="dotmark" title="Har öppna uppgifter"></span>' : ''}</div>
  <div class="sub">${[p.title, p.org].filter(Boolean).map(esc).join(', ') || esc(p.email || (p.phones || [])[0] || '')}</div></div>${pinBtn(p)}</a>`;
const face = (p, size, sub) => `<a class="pp-face" href="#/person/${encodeURIComponent(p.key)}">${av(p, size)}<b>${esc(p.name || p.email)}</b>${sub ? `<small>${sub}</small>` : ''}${pinBtn(p)}</a>`;

/** Sorteringsnyckel på efternamn: sista ordet (utan parentes), sedan resten. "Efternamn, Förnamn" stöds. Ettordsnamn och företag sorteras på hela namnet. */
const lastKey = p => {
  const n = String(p.name || p.email || '').replace(/\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim();
  if (n.includes(',')) { const [l, f] = n.split(/,(.*)/s); return (l.trim() + ' ' + (f || '').trim()).toLowerCase(); }
  const w = n.split(' '); return (w.length > 1 ? w[w.length - 1] + ' ' + w.slice(0, -1).join(' ') : n).toLowerCase();
};
function list(el) {
  const all = people(), q = pref('p_q', ''), lab = pref('p_label', ''), gsort = pref('p_gsort', 'size');
  const err = S.contacts?.error;
  const cnt = {}; (S.data?.tasks || []).forEach(t => { const c = contactOf(t); if (c) { const k = personKeyOf(c.email); cnt[k] = (cnt[k] || 0) + 1; } });
  const withTasks = new Set(Object.keys(cnt));
  const pinned = pins().map(k => all.find(p => p.key === k)).filter(Boolean);
  const active = all.filter(p => cnt[p.key]).sort((a, b) => cnt[b.key] - cnt[a.key]);
  const labels = [...new Set(all.flatMap(p => p.labels || []))];
  const size = l => all.filter(p => (p.labels || []).includes(l)).length;
  const own = pref('p_gorder', []);
  const groups = labels.map(l => ({ l, n: size(l) })).filter(g => g.n).sort(
    gsort === 'az' ? (a, b) => a.l.localeCompare(b.l, 'sv')
    : gsort === 'own' ? (a, b) => ((own.indexOf(a.l) + 1 || 1e4) - (own.indexOf(b.l) + 1 || 1e4)) || a.l.localeCompare(b.l, 'sv')
    : (a, b) => b.n - a.n);
  let ps = lab === ':pins' ? pinned : lab === ':active' ? active : lab ? all.filter(p => (p.labels || []).includes(lab)) : all;
  if (q) { const s = q.toLowerCase(); ps = ps.filter(p => [p.name, ...(p.emails || [p.email]), p.org, p.title, ...(p.phones || []), ...(p.labels || [])].join(' ').toLowerCase().includes(s)); }
  const home = !q && !lab;
  const sorted = lab === ':pins' || lab === ':active' ? ps : [...ps].sort((a, b) => lastKey(a).localeCompare(lastKey(b), 'sv'));
  const letters = {}; if (!(lab === ':pins' || lab === ':active') && sorted.length > 60) sorted.forEach(p => { const L = (lastKey(p)[0] || '?').toUpperCase(); (letters[L] ||= []).push(p); });
  const nav = (id, name, n, extra = '') => `<button class="pp-nav${lab === id ? ' on' : ''}" data-pl="${esc(id)}" ${extra}>${name}<small>${n}</small></button>`;
  const title = lab === ':pins' ? 'Fästa' : lab === ':active' ? 'Aktuella just nu' : lab || (q ? 'Sökträffar' : 'Alla personer');
  el.innerHTML = head('Personer', S.contacts ? `${all.length} personer · iCloud och Google` : 'Hämtar kontakter…', `<a class="btn" href="#/personer/synk">Synk</a><button class="btn solid" data-newperson>+ Ny kontakt</button>`) +
    (err ? `<div class="notice">Kontakterna kunde inte hämtas (${esc(err)}). Personer från uppgifternas kontaktrader visas ändå.</div>` : '') +
    `<div class="pp">
      <aside class="pp-side">
        <input class="tsearch wide" data-pq value="${esc(q)}" placeholder="Sök bland ${all.length} personer">
        <select class="pp-gsel" data-gsel aria-label="Visa grupp">${[['', 'Alla personer', all.length], [':pins', 'Fästa', pinned.length], [':active', 'Aktuella just nu', active.length]].map(([v, t, n]) => `<option value="${esc(v)}" ${lab === v ? 'selected' : ''}>${t} (${n})</option>`).join('')}
          ${groups.length ? `<optgroup label="Grupper">${groups.map(g => `<option value="${esc(g.l)}" ${lab === g.l ? 'selected' : ''}>${esc(g.l)} (${g.n})</option>`).join('')}</optgroup>` : ''}</select>
        <div class="pp-navs">${nav('', 'Alla personer', all.length)}${nav(':pins', 'Fästa', pinned.length)}${nav(':active', 'Aktuella just nu', active.length)}</div>
        ${groups.length ? `<div class="pp-gh"><span>Grupper</span><select data-gsort title="Sortera grupperna"><option value="size" ${gsort === 'size' ? 'selected' : ''}>Störst först</option><option value="az" ${gsort === 'az' ? 'selected' : ''}>A–Ö</option><option value="own" ${gsort === 'own' ? 'selected' : ''}>Egen ordning</option></select></div>
        ${gsort === 'own' ? '<div class="pp-hint">Dra grupperna i den ordning du vill.</div>' : ''}
        <div class="pp-groups">${groups.map(g => nav(g.l, `<i style="--tc:${tagColor(g.l.split(' ')[0])}"></i><span>${esc(g.l)}</span>`, g.n, gsort === 'own' ? `draggable="true" data-gdrag="${esc(g.l)}"` : '')).join('')}</div>` : ''}
      </aside>
      <section class="pp-main">
        ${home && pinned.length ? `<div class="os-sec"><h3>Fästa</h3></div><div class="pp-faces big">${pinned.map(p => face(p, 84, esc(p.title || p.org || ''))).join('')}</div>` : ''}
        ${home && !pinned.length && S.contacts ? `<div class="pp-hint top">Fäst de du jobbar mest med med nålen på deras kort, så hamnar de här överst.</div>` : ''}
        ${home && active.length ? `<div class="os-sec"><h3>Aktuella just nu</h3><span class="oc-s">har öppna uppgifter</span></div><div class="pp-faces">${active.slice(0, 16).map(p => face(p, 64, `${cnt[p.key]} ${cnt[p.key] === 1 ? 'uppgift' : 'uppgifter'}`)).join('')}</div>` : ''}
        <div class="os-sec"><h3>${esc(title)}</h3><span class="oc-s">${ps.length} ${ps.length === 1 ? 'person' : 'personer'}</span></div>
        ${Object.keys(letters).length ? Object.keys(letters).sort((a, b) => a.localeCompare(b, 'sv')).map(L => `<div class="pp-letter">${esc(L)}</div><div class="pp-grid">${letters[L].map(p => card(p, withTasks)).join('')}</div>`).join('')
          : ps.length ? `<div class="pp-grid">${sorted.map(p => card(p, withTasks)).join('')}</div>` : empty(S.contacts ? (lab === ':pins' ? 'Inga fästa personer än.' : 'Inga personer matchar.') : 'Hämtar kontakter …')}
      </section>
    </div>`;
  const s = el.querySelector('[data-pq]');
  s.oninput = () => { setPref('p_q', s.value); clearTimeout(s._t); s._t = setTimeout(() => { const at = s.selectionStart; emit('render'); const n = el.querySelector('[data-pq]'); if (n) { n.focus(); n.setSelectionRange(at, at); } }, 200); };
  el.querySelectorAll('[data-pl]').forEach(b => b.onclick = () => { setPref('p_label', b.dataset.pl === lab && lab ? '' : b.dataset.pl); emit('render'); el.querySelector('.pp-main')?.scrollIntoView?.({ block: 'nearest' }); });
  el.querySelector('[data-gsel]')?.addEventListener('change', e => { setPref('p_label', e.target.value); emit('render'); });
  el.querySelector('[data-gsort]')?.addEventListener('change', e => { setPref('p_gsort', e.target.value); if (e.target.value === 'own' && !pref('p_gorder', []).length) setPref('p_gorder', groups.map(g => g.l)); emit('render'); });
  el.querySelectorAll('[data-ppin]').forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); togglePin(b.dataset.ppin); emit('render'); });
  el.querySelector('[data-newperson]').onclick = () => editContact(null);
  // Egen ordning: dra en grupp och släpp den på en annan.
  let dragged = null;
  el.querySelectorAll('[data-gdrag]').forEach(b => {
    b.ondragstart = e => { dragged = b.dataset.gdrag; e.dataTransfer.effectAllowed = 'move'; b.classList.add('dragging'); };
    b.ondragend = () => b.classList.remove('dragging');
    b.ondragover = e => { e.preventDefault(); b.classList.add('over'); };
    b.ondragleave = () => b.classList.remove('over');
    b.ondrop = e => { e.preventDefault(); const to = b.dataset.gdrag; if (!dragged || dragged === to) return;
      const order = groups.map(g => g.l).filter(l => l !== dragged); order.splice(order.indexOf(to), 0, dragged); setPref('p_gorder', order); emit('render'); };
  });
}

function page(el, key) {
  const t0 = key.includes('@') ? tasksFor(key)[0] : null;
  const p = personByKey(key) || (key.includes('@') ? { id: null, name: (t0 && contactOf(t0)?.name) || key, email: key, emails: [key], phones: [], labels: [], key } : null);
  if (!p) { el.innerHTML = head('Personen hittades inte') + (S.contacts ? '' : empty('Hämtar kontakter…')); return; }
  const owner = p.id ? null : possibleOwner(p.name, p.email);
  const em = (p.emails || [p.email]).map(x => String(x).toLowerCase());
  const ts = em.flatMap(e => tasksFor(e));
  const nameRe = p.name && p.name.includes(' ') ? new RegExp(p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
  const ns = notes().filter(n => em.some(e => (n.excerpt || '').toLowerCase().includes(e)) || (nameRe && (nameRe.test(n.title) || nameRe.test(n.excerpt || '')))).slice(0, 20);
  const evs = nameRe ? events().filter(e => nameRe.test(e.title) || nameRe.test(e.description || '')).slice(0, 20) : [];
  const roles = Object.entries(S.prod).flatMap(([tag, pr]) => (pr.roles || []).filter(r => r.actor && nameRe && nameRe.test(r.actor)).map(r => ({ tag, r })));
  const rows = (S.data?.collections || []).flatMap(c => c.fields.filter(f => f.type === 'person').flatMap(f => c.rows.filter(r => { const x = personIn(r[f.name]); return x && em.includes(x.email.toLowerCase()); }).map(r => ({ c, r, f }))));
  const projTags = [...new Set([...(p.labels || []).map(l => (l.match(/#[0-9A-Za-zÅÄÖåäö_-]+/) || [])[0]).filter(Boolean), ...ts.flatMap(t => t.tags || [])])].filter(t => !/^#\d{6}$/.test(t));
  const uniq = a => [...new Set((a || []).map(x => String(x).trim()).filter(Boolean).map(x => x.toLowerCase()))];
  const mails = uniq(p.emails && p.emails.length ? p.emails : [p.email]), phones = [...new Set((p.phones || []).map(x => String(x).trim()).filter(Boolean))];
  const clean = l => String(l).replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]️?/gu, '').trim();
  const labs = (p.labels || []).map(l => ({ raw: l, txt: clean(l), tag: (l.match(/#[0-9A-Za-zÅÄÖåäö_-]+/) || [])[0], sys: /^importera/i.test(clean(l)) }));
  const wait = ts.filter(t => t.waiting), nextEv = evs.filter(e => (e.allDay ? e.start : ymd(new Date(e.start))) >= todayStr()).sort((x, y) => String(x.start).localeCompare(String(y.start)))[0];
  const stat = (k, v, sub = '') => `<div class="pst"><span>${k}</span><b>${v}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
  el.innerHTML = `<div class="crumb"><a href="#/personer">Personer</a></div>
    <header class="phero2">${av(p, 76)}
      <div class="ph-main"><h1>${esc(p.name || p.email)}</h1>${p.title || p.org ? `<div class="ph-role">${[p.title, p.org].filter(Boolean).map(esc).join(', ')}</div>` : ''}
        </div>
<dl class="ph-info">${mails.map((e, i) => `<div><dt>${i ? '' : 'E-post'}</dt><dd><a href="mailto:${esc(e)}">${esc(e)}</a></dd></div>`).join('')}${phones.map((t, i) => `<div><dt>${i ? '' : 'Telefon'}</dt><dd><a href="tel:${esc(t.replace(/\s/g, ''))}">${esc(t)}</a></dd></div>`).join('')}</dl>
      <div class="ph-acts pact-row">${[
          mails[0] && `<a class="pact" style="--ac:var(--pa-blue)" href="mailto:${esc(mails[0])}">${icon('mail', 20)}<span>Mejla</span></a>`,
          phones[0] && `<a class="pact" style="--ac:var(--pa-green)" href="tel:${esc(phones[0].replace(/\s/g, ''))}">${icon('phone', 20)}<span>Ring</span></a>`,
          phones[0] && `<a class="pact" style="--ac:var(--pa-teal)" href="sms:${esc(phones[0].replace(/\s/g, ''))}">${icon('sms', 20)}<span>Sms</span></a>`,
          `<button class="pact" style="--ac:var(--pa-yellow)" data-ptask>${icon('check', 20)}<span>Uppgift</span></button>`,
          `<button class="pact${pins().includes(p.key) ? ' on' : ''}" style="--ac:var(--pa-orange)" data-ppagepin>${icon('pin', 20)}<span>${pins().includes(p.key) ? 'Lossa' : 'Fäst'}</span></button>`,
          `<a class="pact" style="--ac:var(--pa-coral)" href="${claudeUrl(`Person: ${p.name} <${p.email}>${p.org ? ', ' + p.org : ''}\nÖppna uppgifter:\n` + ts.map(t => '- ' + t.title).join('\n'))}" target="_blank" rel="noopener">${icon('spark', 20)}<span>Claude</span></a>`,
          p.id ? `<button class="pact" style="--ac:var(--pa-gray)" data-edit>${icon('edit', 20)}<span>Redigera</span></button>` : `<button class="pact" style="--ac:var(--pa-gray)" data-save>${icon('plus', 20)}<span>Spara</span></button>`,
          p.cards?.length > 1 && `<button class="pact" style="--ac:var(--pa-purple)" data-split title="Visa korten som olika personer">${icon('split', 20)}<span>Dela upp</span></button>`,
          owner && `<button class="pact" style="--ac:var(--pa-purple)" data-link title="Hör till ${esc(owner.name)}">${icon('merge', 20)}<span>Hör till</span></button>`,
        ].filter(Boolean).join('')}</div>
    </header>
    <div class="ph-labels">${labs.filter(l => !l.sys).map(l => `<span class="plab" ${l.tag ? `style="--tc:${tagColor(l.tag.toUpperCase())}"` : ''}>${l.tag ? '<i></i>' : ''}${esc(l.txt.replace(/^#/, ''))}${p.id ? `<button data-unlabel="${esc(l.raw)}" title="Ta bort etiketten" aria-label="Ta bort">×</button>` : ''}</span>`).join('')}${p.id ? `<button class="plab add" data-addlabel>+ Etikett eller roll</button>` : ''}</div>
    <div class="ph-stats">${stat('Öppna uppgifter', ts.length)}${stat('Väntar på svar', wait.length, wait[0] ? esc(cleanTitle(wait[0].title)).slice(0, 40) : '')}${stat('Nästa möte', nextEv ? esc(dayLabel(nextEv.allDay ? nextEv.start : ymd(new Date(nextEv.start)))) : '–', nextEv ? esc(cleanTitle(nextEv.title)).slice(0, 40) : '')}${stat('Anteckningar', ns.length)}</div>
    ${p.notes ? `<div class="pnote">${esc(p.notes)}</div>` : ''}
    <div class="pgrid"><div>
      ${personProjects(p)}
      ${section('ptasks', 'Öppna uppgifter', ts.length, ts.length ? ts.map(t => taskRow(t)).join('') : empty('Inga öppna uppgifter.'))}
      ${roles.length ? section('proles', 'Roller i produktion', roles.length, roles.map(({ tag, r }) => `<a class="item" href="#/projekt/${encodeURIComponent(tag)}/produktion/roller"><div class="glyph">◆</div><div class="main"><div class="title">${esc(r.name)} <span class="tags">${tagHtml([tag])}</span></div><div class="sub">${r.days} dagar<i class="sep">·</i>${esc(shortDate(r.first))}–${esc(shortDate(r.last))}</div></div></a>`).join('')) : ''}
      ${rows.length ? section('prows', 'I samlingar', rows.length, rows.map(({ c, r }) => `<a class="item" href="#/samling/${encodeURIComponent(c.name)}/${encodeURIComponent(r._id)}"><div class="glyph">▤</div><div class="main"><div class="title">${esc(r[c.fields[0]?.name] || '(utan namn)')}</div><div class="sub">${esc(c.name)}</div></div></a>`).join('')) : ''}
    </div><div>
      ${projTags.length ? section('pproj', 'Projekt', projTags.length, `<div class="chips">${tagHtml(projTags)}</div>`) : ''}
      ${evs.length ? section('pevs', 'I kalendern', evs.length, evs.map(e => eventRow(e, { day: true })).join('')) : ''}
      ${section('pnotes', 'Anteckningar', ns.length, ns.length ? ns.map(noteRow).join('') : empty('Inga anteckningar nämner personen.'))}
      ${p.email ? section('pmail', 'Mejl', null, `<div data-mailbox='${esc(JSON.stringify({ emails: (p.emails || [p.email]).filter(Boolean) }))}'><p class="empty">Hämtar mejl…</p></div>`) : ''}
      ${relatedHtml('person', p.email || p.key, p.name)}
    </div></div>`;
  el.querySelector('[data-ppagepin]').onclick = () => { togglePin(p.key); emit('render'); };
  el.querySelector('[data-ptask]').onclick = () => openTask(null, { contact: { name: p.name, email: p.email } });
  el.querySelector('[data-edit]')?.addEventListener('click', () => editContact(p.card || p));
  el.querySelector('[data-split]')?.addEventListener('click', () => splitPerson(p));
  el.querySelector('[data-link]')?.addEventListener('click', () => linkPerson(p.email, owner));
  el.querySelector('[data-save]')?.addEventListener('click', () => editContact({ ...p, id: null }));
  el.querySelector('[data-addlabel]')?.addEventListener('click', () => addLabel(p));
  el.querySelectorAll('[data-unlabel]').forEach(b => b.onclick = () => setLabel(p, b.dataset.unlabel, false));
}

async function addLabel(p) {
  const tags = projects().filter(x => x.cfg).map(x => x.tag);
  const l = prompt(`Etikett, t.ex. projekt och roll:\n${tags.map(t => t + ' · Foto').slice(0, 3).join('\n')}`, tags[0] ? tags[0] + ' · ' : '');
  if (l && l.trim()) setLabel(p, l.trim(), true);
}
async function setLabel(p, label, on) {
  const c = (S.contacts?.list || []).find(x => x.id === p.id);
  if (c) { c.labels = on ? [...new Set([...(c.labels || []), label])] : (c.labels || []).filter(x => x !== label); emit('render'); }
  try { await api('labelContact', { id: p.id, label, on }, true); toast(on ? 'Etikett tillagd' : 'Etikett borttagen'); }
  catch (e) { toast('Kunde inte ändra – ' + e.message); loadContacts(true); }
}

// ---------- redigera kontakt ----------
function editContact(p) {
  let d = $('#personDlg');
  if (!d) {
    document.body.insertAdjacentHTML('beforeend', `<dialog id="personDlg" class="sheet"><form id="personForm">
      <h2 id="pdTitle">Kontakt</h2>
      <input id="pdName" class="big-input" placeholder="Namn" required autocomplete="off">
      <input id="pdEmail" type="email" placeholder="E-post" autocomplete="off">
      <input id="pdPhone" placeholder="Telefon" autocomplete="off">
      <div class="row"><input id="pdTitleF" placeholder="Titel / roll"><input id="pdOrg" placeholder="Företag"></div>
      <textarea id="pdNotes" rows="4" placeholder="Anteckning"></textarea>
      <p class="hint">Sparas i Google Kontakter på jobbkontot och syns i MailPro och telefonen.</p>
      <div class="actions"><span class="spacer"></span><button type="button" class="ghost" id="pdCancel">Avbryt</button><button type="submit">Spara</button></div></form></dialog>`);
    d = $('#personDlg');
    $('#pdCancel').onclick = () => d.close();
    $('#personForm').onsubmit = async ev => {
      ev.preventDefault();
      const cur = d._p || {};
      const contact = { id: cur.id || null, name: $('#pdName').value.trim(), emails: [$('#pdEmail').value.trim(), ...(cur.emails || []).slice(1)].filter(Boolean), phones: [$('#pdPhone').value.trim(), ...(cur.phones || []).slice(1)].filter(Boolean), title: $('#pdTitleF').value.trim(), org: $('#pdOrg').value.trim(), notes: $('#pdNotes').value };
      d.close();
      try { const r = await api('saveContact', { contact }, true); toast('Sparat'); await loadContacts(true); location.hash = '#/person/' + encodeURIComponent((r.contact.emails[0] || r.contact.id).toLowerCase()); }
      catch (e) { toast('Kunde inte spara – ' + e.message); }
    };
  }
  d._p = p || {};
  $('#pdTitle').textContent = p?.id ? 'Redigera kontakt' : 'Ny kontakt';
  $('#pdName').value = p?.name || ''; $('#pdEmail').value = (p?.emails || [p?.email])[0] || ''; $('#pdPhone').value = (p?.phones || [])[0] || '';
  $('#pdTitleF').value = p?.title || ''; $('#pdOrg').value = p?.org || ''; $('#pdNotes').value = p?.notes || '';
  d.showModal();
}

export function context(args) {
  const p = args[0] && personByKey(decodeURIComponent(args[0]));
  if (!p) return 'Mina kontakter.';
  return `Person: ${p.name} <${p.email}>\n` + (p.emails || [p.email]).flatMap(e => tasksFor(e)).map(t => '- Uppgift: ' + t.title).join('\n');
}

/* Provkörning av synken iCloud ⇄ Google. Läser bara, ändrar inga kontakter. */
let syncFresh = 0, syncBusy = 0;
const syncPicks = new Map(), syncDupes = new Map();   // dubbletter: kortens id -> 'same' | 'diff'
const dupeKey = d => d.cards.map(c => c.id).sort().join(',');   // 'i|fält' -> 'google' | 'icloud', valen Mathias gjort men inte skrivit än
function syncReport(el, max = 10) {
  // Medan synken skriver får sidan inte ritas om med en ny knapp: då kan samma omgång startas två gånger.
  if (syncBusy) { el.innerHTML = `<div class="crumb"><a href="#/personer">Personer</a></div>` + head('Provkör synk', `Skriver ${syncBusy} ändringar … Vänta tills det är klart.`); return; }
  // Hämta alltid om när sidan öppnas, så att siffrorna bygger på alla kort och inte en gammal eller halv lista.
  if (Date.now() - syncFresh > 5 * 60e3) {
    syncFresh = Date.now();
    el.innerHTML = `<div class="crumb"><a href="#/personer">Personer</a></div>` + head('Provkör synk', 'Hämtar alla kort från iCloud och Google …');
    loadContacts(true).then(() => { syncFresh = Date.now(); if (location.hash.includes('personer/synk')) emit('render'); });
    return;
  }
  if (S.contacts?.error) { el.innerHTML = `<div class="crumb"><a href="#/personer">Personer</a></div>` + head('Provkör synk') + `<div class="notice">Korten kunde inte hämtas (${esc(S.contacts.error)}). Försök igen om en stund.</div>`; syncFresh = 0; return; }
  const list = S.contacts?.list || [];
  const nG = list.filter(c => !String(c.id || '').startsWith('apple:')).length, nA = list.length - nG;
  const back = `<div class="crumb"><a href="#/personer">Personer</a></div>`;
  if (!S.contacts) { el.innerHTML = back + head('Provkör synk', 'Hämtar kontakter…'); return; }
  if (!nA || !nG) { el.innerHTML = back + head('Provkör synk', `${nG} Google-kort · ${nA} iCloud-kort`) + `<div class="notice">${!nA ? 'Inga iCloud-kontakter nådde KC. Synken går bara i KC-appen på Macen, med Kontakter påslaget under Källor och åtkomst till Kontakter.' : 'Inga Google-kontakter nådde KC.'}</div>`; return; }
  const p = syncPlan(list, { splits: JSON.parse(localStorage.getItem('kc_personSplits') || '[]'), links: JSON.parse(localStorage.getItem('kc_personLinks') || '{}') });
  const skip = new Set(JSON.parse(localStorage.getItem('kc_synkSkip') || '[]'));
  const all = syncSteps(p), steps = all.filter(s => !skip.has(stepKey(s))), skipped = all.filter(s => skip.has(stepKey(s)));
  const n = (x, one, many) => `${x} ${x === 1 ? one : many}`;
  const who = x => `<b>${esc(x.name || x.emails?.[0] || '?')}</b>`;
  const det = (title, rows, f) => rows.length ? `<details class="synkdet" style="margin:14px 0" ${/^(Olika|Flera)/.test(title) ? 'open' : ''}><summary style="cursor:pointer;font-weight:600">${title} (${rows.length})</summary><div class="plist" style="margin-top:8px">${rows.slice(0, 500).map(f).join('')}</div></details>` : '';
  const sub = x => esc([...(x.emails || []), ...(x.phones || []), x.org].filter(Boolean).join(' · '));
  const F = { name: 'namn', org: 'företag', title: 'roll' };
  el.innerHTML = back + head('Provkör synk', `${nG} Google-kort · ${nA} iCloud-kort · ${n(p.people, 'person', 'personer')} · inget har ändrats`) +
    `<div class="notice">Det här är bara en provkörning. Inga kontakter har ändrats. Så här skulle synken göra:</div>
     <ul class="synksum">
       <li>${n(p.same, 'person är redan likadan', 'personer är redan likadana')} på båda ställena.</li>
       <li>${n(p.toGoogle.length, 'person', 'personer')} finns bara i iCloud och skulle läggas till i Google.</li>
       <li>${n(p.toApple.length, 'person', 'personer')} finns bara i Google och skulle läggas till i iCloud.</li>
       <li>${n(p.fill.length, 'person', 'personer')} skulle få adresser, nummer eller företag ifyllda.</li>
       <li>${n(p.conflicts.length, 'person har', 'personer har')} olika uppgifter på de två ställena. Där frågar synken dig.</li>
       <li>${n(p.dupes.length, 'person har', 'personer har')} flera kort på samma ställe. De rör synken inte.</li>
     </ul>` + writeBox(steps, max, skipped) +
    det('Olika uppgifter, du väljer', p.conflicts, x => `<div class="prow"><div class="main"><div class="title">${who(x)}</div>${x.diff.map(d => `<div class="sub" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:4px">${F[d.field]}:
      <button class="btn${syncPicks.get(x.google.id + '|' + d.field) === 'google' ? ' solid' : ''}" data-synkpick="${esc(x.google.id)}|${d.field}|google" title="Behåll Googles och skriv det till iCloud">Google: ${esc(d.google)}</button>
      <button class="btn${syncPicks.get(x.google.id + '|' + d.field) === 'icloud' ? ' solid' : ''}" data-synkpick="${esc(x.google.id)}|${d.field}|icloud" title="Behåll iClouds och skriv det till Google">iCloud: ${esc(d.icloud)}</button></div>`).join('')}</div></div>`) +
    (p.conflicts.length ? `<button class="btn solid" data-synkpicks style="margin:0 0 10px">Skriv mina val</button><div class="sub">Tryck på det värde som ska gälla för varje skillnad, så många du vill. Inget skrivs förrän du trycker på knappen.</div>` : '') +
    det('Fylls i', p.fill, x => { const g = fillText(x, 'google'), a = fillText(x, 'icloud'); return `<div class="prow"><div class="main"><div class="title">${who(x)}</div>${g.length ? `<div class="sub">till Google: ${esc(g.join(', '))}</div>` : ''}${a.length ? `<div class="sub">till iCloud: ${esc(a.join(', '))}</div>` : ''}</div></div>`; }) +
    det('Bara i iCloud, läggs till i Google', p.toGoogle, x => `<div class="prow"><div class="main"><div class="title">${who(x)}</div><div class="sub">${sub(x)}</div></div></div>`) +
    det('Bara i Google, läggs till i iCloud', p.toApple, x => `<div class="prow"><div class="main"><div class="title">${who(x)}</div><div class="sub">${sub(x)}</div></div></div>`) +
    (p.dupes.length ? `<button class="btn solid" data-synkdupes style="margin:14px 0 4px">Skriv mina val</button><div class="sub">Kort med samma namn eller samma adress. Tryck "Samma person" så slås korten ihop till ett, eller "Olika personer" så håller KC isär dem. Inget händer förrän du trycker på knappen.</div>` : '') +
    det('Flera kort på samma ställe', p.dupes, x => { const k = dupeKey(x), v = syncDupes.get(k); return `<div class="prow" style="display:block"><div class="title">${who(x)}</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin:6px 0">${x.cards.map(c => `<div style="flex:1 1 220px;border:1px solid var(--line, rgba(128,128,128,.3));border-radius:8px;padding:8px">
        <div class="sub"><b>${String(c.id).startsWith('apple:') ? 'iCloud' : 'Google'}</b> · ${esc(c.name || '(utan namn)')}</div>
        ${[...(c.emails || []), ...(c.phones || [])].map(v => `<div class="sub">${esc(v)}</div>`).join('')}
        ${c.org || c.title ? `<div class="sub">${esc([c.title, c.org].filter(Boolean).join(', '))}</div>` : ''}
        ${c.notes ? `<div class="sub" style="font-style:italic">${esc(String(c.notes).slice(0, 120))}${String(c.notes).length > 120 ? ' …' : ''}</div>` : ''}</div>`).join('')}</div>
      <div style="display:flex;gap:6px"><button class="btn${v === 'same' ? ' solid' : ''}" data-synkdupe="${esc(k)}|same">Samma person</button><button class="btn${v === 'diff' ? ' solid' : ''}" data-synkdupe="${esc(k)}|diff">Olika personer</button></div></div>`; });
  const run = (go, list) => async () => {
    const k = list.length;
    if (syncBusy || !confirm(`Skriva ${k} ändringar i dina kontakter? Synken lägger bara till, den tar inte bort något.`)) return;
    syncBusy = k;
    list.forEach(s => skip.delete(stepKey(s)));
    go.disabled = true; go.textContent = 'Skriver …';
    const log = JSON.parse(localStorage.getItem('kc_synkLog') || '[]');
    let r;
    try { r = await runSync(list, k, { google: contact => api('saveContact', { contact }, true), apple: params => native('syncContact', params) },
      e => { log.push({ t: new Date().toISOString(), name: e.name, where: e.where, what: e.what, ok: e.ok, error: e.error || (e.skipped ? 'hoppades över: ' + e.skipped : undefined) }); if (e.skipped) skip.add(stepKey(e)); });
    } finally { syncBusy = 0; }
    localStorage.setItem('kc_synkSkip', JSON.stringify([...skip]));
    localStorage.setItem('kc_synkLog', JSON.stringify(log.slice(-2000)));
    toast(r.error ? `Stannade efter ${r.done.length}: ${r.error}` : `${r.done.length} ändringar skrivna`);
    syncFresh = 0; emit('render');
  };
  el.querySelectorAll('[data-synkskip]').forEach(b => b.onclick = () => {
    if (syncBusy) return;
    skip.add(b.dataset.synkskip); localStorage.setItem('kc_synkSkip', JSON.stringify([...skip])); emit('render');
  });
  const pickBtn = el.querySelector('[data-synkpicks]');
  const showPicks = () => { if (pickBtn) { pickBtn.textContent = `Skriv mina ${syncPicks.size} val`; pickBtn.disabled = !syncPicks.size; } };
  el.querySelectorAll('[data-synkpick]').forEach(b => b.onclick = () => {
    const [i, field, side] = b.dataset.synkpick.split('|'), k = i + '|' + field;
    syncPicks.get(k) === side ? syncPicks.delete(k) : syncPicks.set(k, side);
    el.querySelectorAll(`[data-synkpick^="${k}|"]`).forEach(x => x.classList.toggle('solid', syncPicks.get(k) === x.dataset.synkpick.split('|')[2]));
    showPicks();
  });
  showPicks();
  if (pickBtn) pickBtn.onclick = async () => {
    const list = resolveSteps(p.conflicts, syncPicks);
    if (syncBusy || !list.length) return;
    if (!confirm(`Skriva ${syncPicks.size} val? Det valda värdet skriver över det andra på den andra sidan.`)) return;
    syncBusy = list.length; pickBtn.disabled = true; pickBtn.textContent = 'Skriver …';
    const log = JSON.parse(localStorage.getItem('kc_synkLog') || '[]'), failed = [];
    try {
      for (const s of list) await runSync([s], 1, { google: contact => api('saveContact', { contact }, true), apple: params => native('syncContact', params) },
        e => { log.push({ t: new Date().toISOString(), name: e.name, where: e.where, what: e.what, ok: e.ok, error: e.error || (e.skipped ? 'hoppades över: ' + e.skipped : undefined) }); if (!e.ok) failed.push(e.name); });
    } finally { syncBusy = 0; }
    localStorage.setItem('kc_synkLog', JSON.stringify(log.slice(-2000)));
    syncPicks.clear();
    toast(failed.length ? `${list.length - failed.length} skrivna, gick inte för ${failed.join(', ')}` : `${list.length} kort uppdaterade`);
    syncFresh = 0; emit('render');
  };
  const dupBtn = el.querySelector('[data-synkdupes]');
  const showDupes = () => { if (dupBtn) { dupBtn.textContent = `Skriv mina ${syncDupes.size} val`; dupBtn.disabled = !syncDupes.size; } };
  el.querySelectorAll('[data-synkdupe]').forEach(b => b.onclick = () => {
    const [k, v] = b.dataset.synkdupe.split('|');
    syncDupes.get(k) === v ? syncDupes.delete(k) : syncDupes.set(k, v);
    el.querySelectorAll('[data-synkdupe]').forEach(x => { const [k2, v2] = x.dataset.synkdupe.split('|'); if (k2 === k) x.classList.toggle('solid', syncDupes.get(k) === v2); });
    showDupes();
  });
  showDupes();
  if (dupBtn) dupBtn.onclick = async () => {
    if (syncBusy || !syncDupes.size) return;
    const chosen = p.dupes.filter(d => syncDupes.has(dupeKey(d)));
    const same = chosen.filter(d => syncDupes.get(dupeKey(d)) === 'same'), diff = chosen.filter(d => syncDupes.get(dupeKey(d)) === 'diff');
    if (!confirm(`${same.length} slås ihop till ett kort var, ${diff.length} hålls isär. När kort slås ihop tas de extra korten bort, men deras adresser, nummer och anteckningar flyttas till kortet som blir kvar. Fortsätta?`)) return;
    // Olika personer: KC slutar para ihop dem på namnet. Sparas bara i KC.
    const splits = new Set(JSON.parse(localStorage.getItem('kc_personSplits') || '[]'));
    diff.forEach(d => d.cards.forEach(c => { const n = synkNameKey(c.name); if (n.includes(' ')) splits.add(n); }));
    localStorage.setItem('kc_personSplits', JSON.stringify([...splits]));
    const steps = same.flatMap(mergeSteps);
    syncBusy = steps.length || 1; dupBtn.disabled = true; dupBtn.textContent = 'Skriver …';
    const log = JSON.parse(localStorage.getItem('kc_synkLog') || '[]'), failed = [];
    try {
      for (const s of steps) {
        try { const r = s.where === 'Google' ? await api('mergeContacts', s.merge, true) : await native('mergeContacts', s.merge); if (r && r.error) throw new Error(r.error);
          log.push({ t: new Date().toISOString(), name: s.name, where: s.where, what: s.what, ok: true }); }
        catch (e) { failed.push(s.name); log.push({ t: new Date().toISOString(), name: s.name, where: s.where, what: s.what, ok: false, error: String(e.message || e) }); }
      }
    } finally { syncBusy = 0; }
    localStorage.setItem('kc_synkLog', JSON.stringify(log.slice(-2000)));
    syncDupes.clear();
    toast(failed.length ? `${steps.length - failed.length} ihopslagna, gick inte för ${failed.join(', ')}` : `${steps.length} ihopslagna, ${diff.length} hålls isär`);
    syncFresh = 0; emit('render');
  };
  const go = el.querySelector('[data-synkgo]'); if (go) go.onclick = run(go, steps.slice(0, Number(go.dataset.synkgo)));
  const again = el.querySelector('[data-synkretry]'); if (again) again.onclick = run(again, skipped);
}

/** Nästa steg synken skulle ta, och knappen som skriver dem. Loggen visar vad som redan skrivits. */
function writeBox(steps, max = 10, skipped = []) {
  const log = JSON.parse(localStorage.getItem('kc_synkLog') || '[]').slice(-30).reverse();
  const k = Math.min(max, 10, steps.length);   // #/personer/synk/5 visar och skriver färre
  return `<div class="sub" style="margin-top:10px">Daglig synk i KC på Macen lägger till nya kort, adresser och nummer en gång om dagen. Senast: ${esc(localStorage.getItem('kc_synkAuto') || 'inte än')}.</div>
    <div class="os-sec" style="display:block;margin-top:18px"><h3>Nästa ${k} ändringar</h3></div>
    <div class="plist">${steps.slice(0, k).map(s => `<div class="prow"><div class="main"><div class="title"><b>${esc(s.name)}</b></div><div class="sub">${esc(s.where)}: ${esc(s.what)}</div></div><button class="btn" data-synkskip="${esc(stepKey(s))}" title="Hoppa över den här ändringen">Hoppa över</button></div>`).join('') || '<div class="sub">Inget att skriva.</div>'}</div>
    ${k ? `<button class="btn solid" data-synkgo="${k}" style="margin:10px 0">Skriv de ${k} ändringarna</button>` : ''}
    ${skipped.length ? `<div class="sub" style="margin-top:6px">${skipped.length} överhoppade: ${esc(skipped.map(s => s.name).join(', '))}</div><button class="btn" data-synkretry style="margin:6px 0">Försök igen med de ${skipped.length} överhoppade</button>` : ''}
    ${log.length ? `<details class="synkdet" style="margin:14px 0"><summary style="cursor:pointer;font-weight:600">Logg (${log.length} senaste)</summary><div class="plist" style="margin-top:8px">${log.map(e => `<div class="prow"><div class="main"><div class="title">${!e.ok ? '✕' : String(e.error || '').startsWith('hoppades') ? '–' : '✓'} <b>${esc(e.name)}</b></div><div class="sub">${esc(e.where)}: ${esc(e.what)} · ${esc(e.t.slice(0, 16).replace('T', ' '))}${e.error ? ' · ' + esc(e.error) : ''}</div></div></div>`).join('')}</div></details>` : ''}`;
}

/** Daglig synk: körs en gång per dag i KC-appen på Macen. Bara tillägg (nya kort, adresser, nummer, tomt företag och tom roll).
 *  Olika uppgifter och dubbletter lämnas till synksidan. Fler än AUTO_MAX ändringar skrivs inte automatiskt, då får Mathias titta först. */
const AUTO_MAX = 30;
let autoRunning = false;
export async function autoSync() {
  const mac = /Macintosh/.test(navigator.userAgent) && !navigator.maxTouchPoints;
  if (autoRunning || syncBusy || !mac || !hasApple() || localStorage.getItem('kc_synkAutoOff') === '1') return;
  if (localStorage.getItem('kc_synkAuto') === todayStr()) return;
  autoRunning = true;
  try {
    const c = await loadContacts(true);
    const list = c?.list || [], nA = list.filter(x => String(x.id || '').startsWith('apple:')).length, nG = list.length - nA;
    if (c?.error || !nA || !nG) return;   // halv lista: försök igen senare
    const p = syncPlan(list, { splits: JSON.parse(localStorage.getItem('kc_personSplits') || '[]'), links: JSON.parse(localStorage.getItem('kc_personLinks') || '{}') });
    const skip = new Set(JSON.parse(localStorage.getItem('kc_synkSkip') || '[]'));
    const steps = syncSteps(p).filter(s => !skip.has(stepKey(s)));
    localStorage.setItem('kc_synkAuto', todayStr());
    if (!steps.length) return;
    if (steps.length > AUTO_MAX) { toast(`Kontaktsynken har ${steps.length} ändringar, fler än vanligt. Titta på Personer › Provkör synk.`); return; }
    syncBusy = steps.length;
    const log = JSON.parse(localStorage.getItem('kc_synkLog') || '[]');
    let r;
    try {
      r = await runSync(steps, steps.length, { google: contact => api('saveContact', { contact }, true), apple: params => native('syncContact', params) },
        e => log.push({ t: new Date().toISOString(), name: e.name, where: e.where, what: e.what + ' (daglig synk)', ok: e.ok, error: e.error || (e.skipped ? 'hoppades över: ' + e.skipped : undefined) }));
    } finally { syncBusy = 0; }
    localStorage.setItem('kc_synkLog', JSON.stringify(log.slice(-2000)));
    toast(r.error ? `Kontaktsynken stannade: ${r.error}` : `Kontaktsynken: ${r.done.length} ${r.done.length === 1 ? 'ändring' : 'ändringar'} i iCloud och Google`);
    syncFresh = 0; loadContacts(true);
  } catch {} finally { autoRunning = false; }
}
