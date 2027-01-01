/* ANTECKNINGAR PÅ IPHONE: det som får skrivytan att bete sig som en iOS-app. Sidan rullar som en vanlig sida
   (stor rubrik som krymper), formatraden ligger ovanpå tangentbordet, listan sveps och vänsterkanten går bakåt. */
export const isMobile = () => matchMedia('(max-width: 760px)').matches;
const root = document.documentElement;
const kn = () => document.querySelector('.kn');
let listY = 0, ready = false;

/** Var i listan man var när en anteckning öppnades, så att man kommer tillbaka dit. */
export const keepListPos = () => { listY = scrollY; };
export const backToListPos = () => { const y = listY; listY = 0; if (y) requestAnimationFrame(() => scrollTo(0, y)); };

/** Håller markören synlig ovanför formatraden eller formatpanelen. */
function keepCaret() {
  const el = document.activeElement; if (!isMobile() || !el?.classList.contains('kne-doc')) return;
  const s = getSelection(); if (!s.rangeCount) return;
  let r = s.getRangeAt(0).getBoundingClientRect();
  if (!r.height) { const n = s.anchorNode, b = n?.nodeType === 1 ? n : n?.parentElement; if (!b || b === el) return; r = b.getBoundingClientRect(); if (r.height > 80) return; }
  const lid = document.querySelector('.kn-tools [data-aa][open] .kn-aam') || document.querySelector('.kn-tools');
  const top = lid ? lid.getBoundingClientRect().top : innerHeight;
  if (r.bottom > top - 12) scrollBy(0, r.bottom - top + 28);
}

export function init({ onLayout }) {
  if (ready) return; ready = true;
  const scrolled = () => { const k = kn(); if (k) k.classList.toggle('kn-scrolled', scrollY > (k.classList.contains('has-note') ? 64 : 38)); };
  addEventListener('scroll', scrolled, { passive: true });
  // Tangentbordets höjd: iOS krymper bara den synliga delen av sidan, så raden måste flyttas upp själv.
  const vv = window.visualViewport;
  const kb = () => {
    const h = vv && vv.scale < 1.05 ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0;
    root.style.setProperty('--kb', (h > 80 ? h : 0) + 'px'); root.classList.toggle('kn-kb', h > 80);
    setTimeout(keepCaret, 30);
  };
  vv?.addEventListener('resize', kb); vv?.addEventListener('scroll', kb);
  document.addEventListener('input', e => { if (e.target.classList?.contains('kne-doc')) requestAnimationFrame(keepCaret); });
  // "Klar" visas medan man skriver.
  const typing = () => setTimeout(() => kn()?.classList.toggle('kn-typing', !!document.activeElement?.classList.contains('kne-doc')), 0);
  document.addEventListener('focusin', typing); document.addEventListener('focusout', typing);
  // Vrids telefonen byter skrivytan mellan iPhone- och iPad-läget.
  matchMedia('(max-width: 760px)').addEventListener('change', () => { if (!kn()) return; document.activeElement?.blur?.(); onLayout(); });
  // Svep från vänsterkanten i en anteckning: tillbaka till listan.
  let ex = null;
  document.addEventListener('touchstart', e => { const t = e.touches[0]; ex = e.touches.length === 1 && t.clientX < 22 && isMobile() && kn()?.classList.contains('has-note') && !document.querySelector('dialog[open], .kpv, .kc-draw.editing') ? [t.clientX, t.clientY] : null; }, { passive: true });
  document.addEventListener('touchend', e => { if (!ex) return; const t = e.changedTouches[0], dx = t.clientX - ex[0], dy = Math.abs(t.clientY - ex[1]); ex = null; if (dx > 80 && dx > dy * 2) location.hash = '#/anteckningar'; }, { passive: true });
  kb();
}

/** Formatpanelen tar tangentbordets plats, som i Notes: markeringen ligger kvar men tangentbordet fälls ned. */
export function formatPanel(details, ed) {
  details.addEventListener('toggle', () => {
    if (!isMobile()) return;
    const on = details.open, had = document.activeElement === ed;
    if (on) ed.setAttribute('inputmode', 'none'); else ed.removeAttribute('inputmode');
    if (had) {
      const s = getSelection(), r = s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
      ed.blur(); ed.focus({ preventScroll: true });
      if (r) { s.removeAllRanges(); s.addRange(r); }
    }
    if (on) setTimeout(keepCaret, 60);
  });
}

/** Svep på rader: vänster visar Flytta och Radera, höger fäster. Ett öppet svep stängs av nästa tryck. */
let open = null;
const LEFT = -152;
export function swipeRow(row, { pin }) {
  let sx = 0, sy = 0, dx = 0, x0 = 0, mode = '', moved = false;
  const set = (x, anim) => { row.style.transition = anim ? 'transform .24s cubic-bezier(.2,.8,.2,1)' : ''; row.style.transform = x ? `translateX(${x}px)` : ''; };
  const close = () => { set(0, true); if (open?.row === row) open = null; };
  row.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    if (open && open.row !== row) open.close();
    sx = e.clientX; sy = e.clientY; x0 = open?.row === row ? LEFT : 0; dx = 0; mode = ''; moved = false;
  });
  row.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' || mode === 'y') return;
    const x = e.clientX - sx, y = e.clientY - sy;
    if (!mode) { if (Math.hypot(x, y) < 8) return; mode = Math.abs(x) > Math.abs(y) * 1.3 ? 'x' : 'y'; if (mode === 'y') return; row.setPointerCapture(e.pointerId); moved = true; }
    dx = x0 + x; if (dx < LEFT) dx = LEFT + (dx - LEFT) / 4; if (dx > 96) dx = 96 + (dx - 96) / 4;
    set(dx, false); row.classList.toggle('go', dx > 76);
  });
  const end = e => {
    if (mode !== 'x') { mode = ''; return; }
    mode = ''; row.classList.remove('go');
    if (e.type === 'pointerup' && dx > 76) { close(); pin(); return; }
    if (e.type === 'pointerup' && dx < LEFT / 2) { set(LEFT, true); open = { row, close }; } else close();
  };
  row.addEventListener('pointerup', end); row.addEventListener('pointercancel', end);
  row.addEventListener('click', e => {
    if (e.target.closest('button')) { close(); return; }
    if (moved || open?.row === row) { e.preventDefault(); e.stopPropagation(); if (!moved) close(); moved = false; }
  }, true);
}
