/* KC – Inställningar för Idag och notiser (v3). Ändras direkt, inget att spara.
   Idag: vilken kalendervy Dagen-rutan visar och vilket kalender-set Idag följer.
   Notiser: av/på per typ, hur långt innan kalenderhändelser, morgonlägets klockslag.
   Notiserna skickas av KC-appen på Mac och iPhone; i webbläsaren sparas valen men inget aviseras. */
import { store, emit, calSets, effSet, pickSet, autoOn, hasApple, native, esc } from './core.js';
import { NOTIF_TYPES, notifType, setNotifType, notifLead, notifyOn, morningTime } from './notify.js';

const CAL_VIEWS = [['lista', 'Lista'], ['tidslinje', 'Tidslinje'], ['tredagar', 'Tre dagar'], ['vecka', 'Veckan']];
const LEADS = [[0, 'När det börjar'], [5, '5 min före'], [10, '10 min före'], [15, '15 min före'], [30, '30 min före'], [60, '1 timme före']];
const APP = /KCApp\//.test(navigator.userAgent);
const sets = () => [{ id: 'alla', name: 'Alla' }, { id: 'jobb', name: 'Jobb' }, { id: 'privat', name: 'Privat' }, ...calSets().map(s => ({ id: s.id, name: s.name }))];
const sw = (attr, on, label) => `<button type="button" class="v3-sw ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" ${attr}><i></i></button>`;

export function idagHtml() {
  const v = store.get('pref_idag_cal', 'lista'), cur = effSet('k_set_idag'), auto = autoOn();
  return `<section class="v3-look" id="v3Idag">
    <div class="v3-lab">Idag</div>
    <div class="v3-row"><span>Kalendervy i Dagen</span><div class="seg small" role="group" aria-label="Kalendervy">${CAL_VIEWS.map(([k, t]) => `<button type="button" data-idagcal="${k}" class="${v === k ? 'on' : ''}">${t}</button>`).join('')}</div></div>
    <div class="v3-row v3-wrap"><span>Kalendrar i Idag</span><div class="v3-chips" role="group" aria-label="Kalender-set">${sets().map(s => `<button type="button" data-idagset="${esc(s.id)}" class="${!auto && s.id === cur ? 'on' : ''}">${esc(s.name)}</button>`).join('')}<button type="button" data-idagauto class="${auto ? 'on' : ''}" title="Jobb vardagar 8–18, annars Privat">Auto</button></div></div>
    <p class="hint">Auto väljer Jobb vardagar 8–18 och Privat annars. Seten skapar och ändrar du i Kalendern.</p>
  </section>`;
}

export function notifHtml() {
  const on = notifyOn(), lead = notifLead();
  return `<section class="v3-look ${on ? '' : 'v3-off'}" id="v3Notif">
    <div class="v3-lab">Notiser</div>
    <div class="v3-row"><span><b>Notiser från KC</b><small>${APP ? 'På den här enheten' : 'Skickas av KC-appen på Mac och iPhone, inte av webbläsaren'}</small></span>${sw('data-notifall', on, 'Notiser från KC')}</div>
    ${NOTIF_TYPES.map(([id, t, sub]) => `<div class="v3-row v3-sub"><span><b>${t}</b><small>${sub}</small></span>${sw(`data-notif="${id}"`, notifType(id), t)}</div>
      ${id === 'morgon' ? `<div class="v3-row v3-sub v3-more" ${notifType('morgon') ? '' : 'hidden'}><span>Klockan</span><input type="time" data-notifmorning value="${morningTime()}"></div>` : ''}
      ${id === 'handelser' ? `<div class="v3-row v3-sub v3-more" ${notifType('handelser') ? '' : 'hidden'}><span>Påminn</span><select data-notiflead>${LEADS.map(([n, l]) => `<option value="${n}" ${n === lead ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` : ''}`).join('')}
    <p class="hint" id="v3NotifHint">Notiserna läggs upp på enheten varje gång KC hämtar nytt. Inget skickas någon annanstans.</p>
  </section>`;
}

/** Ritar om en del av inställningarna och Idag bakom. */
function redraw(box) { box.querySelector('#v3Idag')?.replaceWith(frag(idagHtml())); box.querySelector('#v3Notif')?.replaceWith(frag(notifHtml())); emit('render'); }
const frag = h => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };

export function bindPrefs(box) {
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !box.contains(b)) return;
    if (b.dataset.idagcal) { store.set('pref_idag_cal', b.dataset.idagcal); return redraw(box); }
    if (b.dataset.idagset) { store.set('pref_k_auto', false); pickSet('k_set_idag', b.dataset.idagset); return redraw(box); }
    if ('idagauto' in b.dataset) { store.set('pref_k_auto', !autoOn()); return redraw(box); }
    if ('notifall' in b.dataset) { store.set('pref_notif', !notifyOn()); return redraw(box); }
    if (b.dataset.notif) { setNotifType(b.dataset.notif, !notifType(b.dataset.notif)); return redraw(box); }
  });
  box.addEventListener('change', e => {
    const t = e.target;
    if (t.matches('[data-notifmorning]')) { store.set('pref_notif_morning', t.value || '07:30'); emit('render'); }
    if (t.matches('[data-notiflead]')) { store.set('pref_notif_lead', +t.value); emit('render'); }
  });
}

/** Säger till om notiser är avstängda för KC i systemet. */
export function checkSystem(box) {
  if (!hasApple()) return;
  native('notifyStatus').then(r => { const h = box.querySelector('#v3NotifHint'); if (h && r.notify === 'nej') h.textContent = 'Notiser är avstängda för KC i Systeminställningar. Slå på dem där, annars kommer inget fram.'; }).catch(() => {});
}
