/* ANDRA HJÄRNAN – PARA (Tiago Forte): allt ordnat efter hur nära handling det är.
   Projekt (har ett slut), Områden (pågår hela tiden), Resurser (bra att ha), Arkiv (vilande).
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
  const all = projects().filter(visible).filter(p => p.cfg || p.tasks.length);
  const act = new Set(activeProjects().map(p => p.tag));
  const proj = all.filter(p => act.has(p.tag) && p.mode !== 'privat');
  const areas = all.filter(p => act.has(p.tag) && p.mode === 'privat');
  const arch = all.filter(p => !act.has(p.tag) || isArchived(p.tag) && !act.has(p.tag));
  const folders = {}; notes().forEach(n => { const k = n.folder || ''; (folders[k] ||= { n: 0, m: '' }).n++; if (String(n.modified) > folders[k].m) folders[k].m = String(n.modified); });
  const fl = k => Object.entries(folders).filter(([f]) => kindOfFolder(f) === k).sort((a, b) => b[1].m.localeCompare(a[1].m));
  const colls = (S.data.collections || []).filter(c => c.name !== 'Projekt');
  const pRow = p => `<a class="hj-it" href="#/projekt/${encodeURIComponent(p.tag)}" style="--tc:${tagColor(p.tag)}"><i class="hj-sw">${icon('tag', 13)}</i><span><b>${esc(p.name)}</b><small>${esc([p.cfg?.phase, `${p.tasks.filter(t => !S.done[t.id]).length} uppgifter`, `${p.notes.length} anteckningar`].filter(Boolean).join(' · '))}</small></span></a>`;
  const fRow = ([f, x]) => `<button class="hj-it" data-hjf="${esc(f)}" style="--tc:${tagColor(f)}"><i class="hj-sw">${icon('note', 13)}</i><span><b>${esc(cleanName(f) || 'Utan mapp')}</b><small>${x.n} anteckningar${x.m ? ' · ' + esc(relTime(x.m)) : ''}</small></span></button>`;
  const cRow = c => `<a class="hj-it" href="#/samling/${encodeURIComponent(c.name)}" style="--tc:${tagColor(c.name)}"><i class="hj-sw">${icon('table', 13)}</i><span><b>${esc(cleanName(c.name))}</b><small>${c.rows.length} rader</small></span></a>`;
  const col = (k, title, sub, ic, items, extra = '') => `<section class="hj-col hj-${k}"><header><span class="hj-ic">${icon(ic, 16)}</span><div><h3>${title}</h3><small>${sub}</small></div><span class="mp-n">${items.length}</span></header><div class="hj-list">${items.join('') || '<p class="hj-empty">Inget här än.</p>'}</div>${extra}</section>`;
  el.innerHTML = head('Andra hjärnan', 'Allt ordnat efter hur nära handling det är – PARA') +
    `<div class="hj">
      ${col('p', 'Projekt', 'har ett mål och ett slut', 'folder', [...proj.map(pRow), ...fl('projekt').map(fRow)], `<a class="hj-more" href="#/projekt">Alla projekt</a>`)}
      ${col('a', 'Områden', 'pågår hela tiden', 'target', [...areas.map(pRow), ...fl('omrade').map(fRow)])}
      ${col('r', 'Resurser', 'bra att ha, ämnen och referenser', 'table', [...colls.map(cRow), ...fl('resurs').map(fRow)])}
      ${col('x', 'Arkiv', 'vilande och avslutat', 'template', [...arch.map(pRow), ...fl('arkiv').map(fRow)])}
    </div>`;
  el.querySelectorAll('[data-hjf]').forEach(b => b.onclick = () => { setPref('n_folder', b.dataset.hjf); setPref('n_q', ''); location.hash = '#/anteckningar'; });
}
export function context() { return 'Min andra hjärna ordnad enligt PARA: projekt, områden, resurser och arkiv.'; }
