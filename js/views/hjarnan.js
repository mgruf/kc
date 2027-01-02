/* ANDRA HJÄRNAN – PARA (Tiago Forte): allt ordnat efter hur nära handling det är.
   Projects (har ett slut), Areas (pågår hela tiden), Resources (bra att ha), Archive (vilande).
   Bygger på det som redan finns: projekten, livsområdena, samlingarna och mapparna i Apple Notes. */
import { S, esc, emit, projects, activeProjects, isArchived, notes, cleanName, tagColor, relTime, visible, modeCls } from '../core.js';
import { head, setPref } from '../ui.js';
import { icon } from '../icons.js';

const kindOfFolder = f => {
  const n = cleanName(String(f || ''));
  if (/arkiv|archive|^_|\d{4}\s*[–-]\s*\d{4}|^z/i.test(n)) return 'arkiv';
  if (/^\W*(inbox|inkorg)/i.test(n)) return null;
  if (/resourc|resurs|templates|mallar|referens/i.test(n)) return 'resurs';
  if (/^\W*areas?\b|områd|delat|familj|hem|ekonomi|hälsa/i.test(n)) return 'omrade';
  if (/^#|projects?/i.test(n)) return 'projekt';
  return 'omrade';
};

export function render(el) {
  if (!S.data) { el.innerHTML = head('Andra hjärnan') + '<p class="empty">Ingen data än.</p>'; return; }
  const all = projects().filter(visible).filter(p => p.cfg);
  const act = new Set(activeProjects().map(p => p.tag));
  const proj = all.filter(p => act.has(p.tag) && p.cfg.typ !== 'område');
  const areas = all.filter(p => act.has(p.tag) && p.cfg.typ === 'område');
  const arch = all.filter(p => !act.has(p.tag));
  // Notes-mappar: en mapp som hör till ett projekt (#-mapp vars anteckningar bär projektets tagg) visas på projektets rad, inte som egen rad.
  const folders = {}; notes().forEach(n => { const k = n.folder || ''; const f = (folders[k] ||= { n: 0, m: '', tags: {} }); f.n++; if (String(n.modified) > f.m) f.m = String(n.modified); (n.tags || []).forEach(g => f.tags[g] = (f.tags[g] || 0) + 1); });
  const owner = {}; const byProj = {};
  Object.entries(folders).forEach(([f, x]) => { if (!/^\W*#/.test(f)) return; const top = Object.entries(x.tags).sort((a, b) => b[1] - a[1])[0]; const p = top && top[1] >= x.n * .6 && all.find(q => q.tag === top[0]); if (p) { owner[f] = p.tag; (byProj[p.tag] ||= []).push(f); } });
  const fl = k => Object.entries(folders).filter(([f]) => !owner[f] && kindOfFolder(f) === k).sort((a, b) => b[1].m.localeCompare(a[1].m));
  const colls = (S.data.collections || []).filter(c => c.name !== 'Projekt');
  const full = colls.filter(c => c.rows.length), emptyC = colls.filter(c => !c.rows.length);
  const pRow = p => { const open = p.tasks.filter(t => !S.done[t.id]).length, fs = byProj[p.tag] || [];
    return `<div class="hj-it" style="--tc:${tagColor(p.tag)}"><i class="hj-sw">${icon('tag', 14)}</i><a class="hj-m" href="#/projekt/${encodeURIComponent(p.tag)}"><b>${esc(p.name)}</b><small>${esc([p.cfg?.phase, open ? `${open} ${open === 1 ? 'uppgift' : 'uppgifter'}` : ''].filter(Boolean).join(' · ') || 'Inga öppna uppgifter')}</small></a>${fs.length ? `<button class="hj-n" data-hjf="${esc(fs[0])}" title="Anteckningarna i Notes-mappen ${esc(cleanName(fs[0]))}">${icon('note', 12)}${p.notes.length}</button>` : ''}</div>`; };
  const fRow = ([f, x]) => `<button class="hj-it" data-hjf="${esc(f)}" style="--tc:${tagColor(f)}"><i class="hj-sw">${icon('note', 14)}</i><span class="hj-m"><b>${esc(cleanName(f).replace(/^#/, '') || 'Utan mapp')}</b><small>${x.n} anteckningar${x.m ? ' · ' + esc(relTime(x.m)) : ''}</small></span></button>`;
  const cRow = c => `<a class="hj-it" href="#/samling/${encodeURIComponent(c.name)}" style="--tc:${tagColor(c.name)}"><i class="hj-sw">${icon('table', 14)}</i><span class="hj-m"><b>${esc(cleanName(c.name))}</b><small>${c.rows.length} ${c.rows.length === 1 ? 'rad' : 'rader'}</small></span></a>`;
  const grp = (label, items) => items.length ? `<div class="hj-g">${label ? `<div class="hj-gh">${label}</div>` : ''}${items.join('')}</div>` : '';
  const col = (k, title, sub, ic, n, body, extra = '') => `<section class="hj-col hj-${k}"><header><span class="hj-ic">${icon(ic, 16)}</span><div><h3>${title}</h3><small>${sub}</small></div><span class="mp-n">${n}</span></header><div class="hj-list">${body || '<p class="hj-empty">Inget här än.</p>'}</div>${extra}</section>`;
  const pf = fl('projekt'), af = fl('omrade'), rf = fl('resurs'), xf = fl('arkiv');
  el.innerHTML = head('Andra hjärnan', 'Allt ordnat efter hur nära handling det är') +
    `<div class="hj">
      ${col('p', 'Projects', 'har ett mål och ett slut', 'folder', proj.length + pf.length, grp('', proj.map(pRow)) + grp('Bara i Notes', pf.map(fRow)), `<a class="hj-more" href="#/projekt">Alla projekt</a>`)}
      ${col('a', 'Areas', 'pågår hela tiden', 'target', areas.length + af.length, grp('', areas.map(pRow)) + grp(areas.length ? 'Notes-mappar' : '', af.map(fRow)))}
      ${col('r', 'Resources', 'bra att ha: ämnen och referenser', 'table', full.length + rf.length, grp('', rf.map(fRow)) + grp('Samlingar', full.map(cRow)), emptyC.length ? `<div class="hj-emptyc"><span>Tomma samlingar</span>${emptyC.map(c => `<a href="#/samling/${encodeURIComponent(c.name)}">${esc(cleanName(c.name))}</a>`).join('')}</div>` : '')}
      ${col('x', 'Archive', 'vilande och avslutat', 'template', arch.length + xf.length, grp('', arch.map(pRow)) + grp('Notes-mappar', xf.map(fRow)))}
    </div>`;
  el.querySelectorAll('[data-hjf]').forEach(b => b.onclick = e => { e.preventDefault(); setPref('kn_folder', 'apple:' + b.dataset.hjf); setPref('kn_mview', 'list'); setPref('kn_q', ''); location.hash = '#/anteckningar'; });
}
export function context() { return 'Min andra hjärna ordnad enligt PARA: Projects, Areas, Resources och Archive.'; }
