/* KC – Utseende (v3, som MailPro): tema, genomskinlighet och ton bakom glaset.
   Sparas per enhet (kc_pref_theme / kc_pref_glas / kc_pref_hue). index.html läser samma nycklar
   innan sidan ritas, så att det inte blinkar. */
import { store } from './core.js';

export const THEMES = [['system', 'Följ systemet'], ['ljus', 'Ljust'], ['mork', 'Mörkt']];
export const HUES = [['bla', 'Blå', '#5A82FF'], ['hav', 'Havsblå', '#28B4D2'], ['gron', 'Grön', '#3CAA78'], ['gra', 'Grå', '#7D828C'], ['ingen', 'Ingen', 'transparent']];

export const look = () => ({ theme: store.get('pref_theme', 'system'), glas: Number(store.get('pref_glas', 30)), hue: store.get('pref_hue', 'bla') });

const mq = matchMedia('(prefers-color-scheme: dark)');
/** Glasreglaget 0–100 ger samma värden som MailPros mockar: 0 = nästan täckande, 100 = mycket glas. Menyer aldrig under 80 %. */
export function glassVars(glas) {
  const t = Math.max(0, Math.min(100, glas)) / 100, L = (a, b) => +(a + (b - a) * t).toFixed(3);
  return { '--g1': L(.62, .22), '--g2': L(.58, .2), '--g3': L(.8, .28), '--gm': L(.98, .8), '--wall': +t.toFixed(2) };
}
export function applyLook(l = look()) {
  const h = document.documentElement;
  const dark = l.theme === 'mork' || (l.theme !== 'ljus' && mq.matches);
  h.classList.toggle('dark', dark);
  h.dataset.hue = l.hue || 'bla';
  Object.entries(glassVars(l.glas)).forEach(([k, v]) => h.style.setProperty(k, v));
  document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = dark ? '#0B0B0D' : '#E8E9ED'; m.removeAttribute('media'); });
}
export function setLook(k, v) { store.set('pref_' + k, v); applyLook(); }
mq.addEventListener('change', () => applyLook());

/** Utseende-delen i Inställningar: ändras direkt, inget att spara. */
export function lookHtml() {
  const l = look();
  return `<section class="v3-look" id="v3Look">
    <div class="v3-lab">Utseende</div>
    <div class="v3-row"><span>Tema</span><div class="seg small" role="group" aria-label="Tema">${THEMES.map(([v, t]) => `<button type="button" data-look="theme" data-v="${v}" class="${l.theme === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>
    <div class="v3-row"><span>Genomskinlighet</span><input type="range" min="0" max="100" step="5" value="${l.glas}" data-look="glas" aria-label="Genomskinlighet"><b class="v3-val">${l.glas}</b></div>
    <div class="v3-row"><span>Ton bakom glaset</span><div class="v3-hues" role="group" aria-label="Ton">${HUES.map(([v, t, c]) => `<button type="button" data-look="hue" data-v="${v}" class="${l.hue === v ? 'on' : ''}" title="${t}"><i style="background:${c}"></i>${t}</button>`).join('')}</div></div>
  </section>`;
}
export function bindLook(box) {
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-look]'); if (!b) return;
    setLook(b.dataset.look, b.dataset.v);
    box.querySelectorAll(`button[data-look="${b.dataset.look}"]`).forEach(x => x.classList.toggle('on', x === b));
  });
  box.addEventListener('input', e => {
    const r = e.target.closest('input[data-look]'); if (!r) return;
    setLook('glas', Number(r.value)); const v = box.querySelector('.v3-val'); if (v) v.textContent = r.value;
  });
}
