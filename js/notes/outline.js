/* Anteckningens disposition: innehållsförteckning under titeln och flytt av rubriker med allt som hör till dem
   (texten och underrubrikerna), som i en outline-app.
   - Titeln (första raden) är ingen sektion. Förteckningen visas från två rubriker och uppåt.
   - Allt här ligger i ett eget lager ovanpå texten, aldrig i själva texten: inget av det sparas i anteckningen,
     och webbläsarens eget ångra störs inte. Titeln får luft under sig lika hög som förteckningen (--toch).
   - Man kan bara släppa där ordningen förblir begriplig: en h2 hamnar aldrig mitt i en annan h2. */

const H = /^H[1-3]$/, lvl = n => +n.tagName[1];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const GRIP = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="3.5" r="1.3"/><circle cx="10.5" cy="3.5" r="1.3"/><circle cx="5.5" cy="8" r="1.3"/><circle cx="10.5" cy="8" r="1.3"/><circle cx="5.5" cy="12.5" r="1.3"/><circle cx="10.5" cy="12.5" r="1.3"/></svg>';
const CHEV = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>';

// ---------- logik (utan utseende, provas i test/outline.test.mjs) ----------
/** Rubrikerna som går att flytta: [{ el, l, n }], n = antal rubriker i sektionen inklusive den själv. */
export function sections(kids) {
  const hs = kids.filter((n, i) => i > 0 && H.test(n.tagName));
  return hs.map((el, i) => { const l = lvl(el); let n = 1; while (i + n < hs.length && lvl(hs[i + n]) > l) n++; return { el, l, n }; });
}
/** Platser där rubrik i får släppas. k = före rubrik k, k = antalet rubriker betyder sist. */
export function slots(list, i) {
  const me = list[i], out = [];
  for (let k = 0; k <= list.length; k++) { if (k > i && k < i + me.n) continue; if (k === list.length || list[k].l <= me.l) out.push(k); }
  return out;
}
/** Alla element som hör till en rubrik. */
export function nodesOf(kids, h) {
  const i = kids.indexOf(h), l = lvl(h); let j = i + 1;
  while (j < kids.length && !(H.test(kids[j].tagName) && lvl(kids[j]) <= l)) j++;
  return kids.slice(i, j);
}

// ---------- skrivytan ----------
export function createOutline(host, ed, o) {
  const toc = document.createElement('nav'); toc.className = 'kne-toc'; toc.setAttribute('aria-label', 'Innehåll'); toc.hidden = true;
  const ov = document.createElement('div'); ov.className = 'kne-ov';
  host.append(toc, ov);
  const phone = () => matchMedia('(max-width: 760px)').matches;
  const scroller = () => { const s = host.closest('.kn-scroll'); return s && s.scrollHeight > s.clientHeight + 1 && getComputedStyle(s).overflowY !== 'visible' ? s : document.scrollingElement; };
  const isOpen = () => o.open?.() !== false;
  let list = [], sig = '', drag = null, undo = [], redo = [], raf = 0;
  const label = el => el.textContent.replace(/[\u200b\s]+/g, ' ').trim();

  function refresh() { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); }
  function paint() {
    if (drag) return;
    list = sections([...ed.children]);
    const shown = list.filter(s => label(s.el)), on = shown.length > 1, min = Math.min(...shown.map(s => s.l));
    const key = JSON.stringify([on, isOpen(), undo.length > 0, shown.map(s => [s.l, label(s.el)])]);
    if (key !== sig) {
      sig = key; toc.hidden = !on;
      if (on) toc.innerHTML = `<div class="kne-toch"><button type="button" data-tocx aria-expanded="${isOpen()}">${CHEV}<span>Innehåll</span><small>${shown.length}</small></button>${undo.length ? '<button type="button" data-tocu>Ångra flytt</button>' : ''}</div>` +
        (isOpen() ? `<ol>${shown.map(s => `<li style="--d:${s.l - min}" data-k="${list.indexOf(s)}"><button type="button" class="kne-tl" data-l="${s.l - min}">${esc(label(s.el))}</button>${o.readOnly ? '' : `<button type="button" class="kne-tg" aria-label="Flytta ${esc(label(s.el))}. Dra, eller alt och pil upp eller ned." title="Dra för att flytta">${GRIP}</button>`}</li>`).join('')}</ol>` : '');
    }
    grips(); place();
  }
  /** Knapparna vid varje rubrik: dra för att flytta, fäll ihop. */
  function grips() {
    while (ov.children.length > list.length) ov.lastChild.remove();
    while (ov.children.length < list.length) { const b = document.createElement('div'); b.className = 'kne-hc'; b.innerHTML = `<button type="button" tabindex="-1" class="kne-hg">${GRIP}</button><button type="button" tabindex="-1" class="kne-hf">${CHEV}</button>`; ov.appendChild(b); }
    list.forEach((s, i) => {
      const c = ov.children[i], f = s.el.classList.contains('folded'); c.classList.toggle('folded', f); c.dataset.k = i;
      const t = phone() ? (f ? 'Tryck för att visa texten, dra för att flytta' : 'Dra för att flytta, tryck för att fälla ihop') : 'Dra för att flytta rubriken med allt under den (⌃⌘↑ ⌃⌘↓)';
      c.firstChild.title = t; c.firstChild.setAttribute('aria-label', t); c.lastChild.title = f ? 'Visa texten' : 'Fäll ihop'; c.lastChild.setAttribute('aria-label', c.lastChild.title);
    });
  }
  function place() {
    const t = ed.firstElementChild; if (!t) return;
    ed.style.setProperty('--toch', toc.hidden ? '0px' : toc.offsetHeight + 'px');
    const base = host.getBoundingClientRect().top, tr = t.getBoundingClientRect();
    if (!toc.hidden) toc.style.top = tr.bottom - base + 4 + 'px';
    list.forEach((s, i) => { const c = ov.children[i]; if (!c) return; const r = s.el.getBoundingClientRect(); c.hidden = !r.height; c.style.top = r.top - base + 'px'; c.style.height = Math.min(r.height, parseFloat(getComputedStyle(s.el).lineHeight) || r.height) + 'px'; });
  }
  const ro = new ResizeObserver(() => { if (!drag) place(); }); ro.observe(ed); ro.observe(toc);

  // ---------- ihopfällning ----------
  function folds() {
    const st = [];
    [...ed.children].forEach((n, i) => {
      if (i && H.test(n.tagName)) { while (st.length && st[st.length - 1][0] >= lvl(n)) st.pop(); }
      n.classList.toggle('kne-hid', st.some(x => x[1]));
      if (i && H.test(n.tagName)) st.push([lvl(n), n.classList.contains('folded')]); else n.classList.remove('folded');
      if (!n.classList.length) n.removeAttribute('class');
    });
  }
  function fold(h, on = !h.classList.contains('folded')) { if (h === ed.firstElementChild) return; h.classList.toggle('folded', on); folds(); refresh(); }
  /** Öppnar allt som gömmer ett element. */
  function reveal(n) { let l = H.test(n.tagName) ? lvl(n) : 9, p = n; while ((p = p.previousElementSibling)) if (H.test(p.tagName) && lvl(p) < l) { l = lvl(p); p.classList.remove('folded'); } folds(); }
  function jump(h) { reveal(h); place(); h.scrollIntoView({ block: 'start', behavior: 'smooth' }); flash(h); refresh(); }
  const flash = h => { h.classList.remove('kne-flash'); void h.offsetWidth; h.classList.add('kne-flash'); setTimeout(() => { h.classList.remove('kne-flash'); if (!h.classList.length) h.removeAttribute('class'); }, 1200); };

  // ---------- flytta ----------
  function move(i, k) {
    list = sections([...ed.children]); const me = list[i]; if (!me || k === i || k === i + me.n || !slots(list, i).includes(k)) return false;
    undo.push([...ed.childNodes]); redo = [];
    const before = list[k]?.el || null, frag = document.createDocumentFragment();
    nodesOf([...ed.children], me.el).forEach(n => frag.appendChild(n));
    ed.insertBefore(frag, before); done(me.el); return true;
  }
  const done = h => { folds(); if (h) { reveal(h); flash(h); } o.changed(); paint(); };
  const restore = (from, to) => { const x = from.pop(); if (!x) return; to.push([...ed.childNodes]); x.forEach(n => ed.appendChild(n)); done(); };
  /** Ett steg upp eller ned bland syskonen (tangentbord). */
  function step(i, d) {
    const s = slots(list, i), me = list[i]; if (!me) return;
    const k = d < 0 ? s.filter(x => x < i).pop() : s.find(x => x > i + me.n);
    if (k === undefined) return; move(i, k); return list.findIndex(x => x.el === me.el);
  }
  const here = () => { const s = getSelection(); let n = s.anchorNode; while (n && n.parentNode !== ed) n = n.parentNode; while (n && !(H.test(n.tagName || '') && n !== ed.firstElementChild)) n = n.previousElementSibling; return n ? list.findIndex(x => x.el === n) : -1; };
  const typed = () => { if (undo.length || redo.length) { undo = []; redo = []; refresh(); } };
  ed.addEventListener('input', typed);
  const undoKey = e => {
    if (!ed.isConnected || !(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 'z') return;
    const a = document.activeElement; if (a && a !== document.body && a !== ed && !toc.contains(a)) return;
    const from = e.shiftKey ? redo : undo; if (!from.length) return;
    e.preventDefault(); e.stopPropagation(); restore(from, e.shiftKey ? undo : redo);
  };
  document.addEventListener('keydown', undoKey, true);
  // Ångra från menyn eller genom att skaka telefonen.
  ed.addEventListener('beforeinput', e => { const from = e.inputType === 'historyUndo' ? undo : e.inputType === 'historyRedo' ? redo : null; if (from?.length) { e.preventDefault(); restore(from, from === undo ? redo : undo); } });
  ed.addEventListener('keydown', e => {
    if (!/^Arrow(Up|Down)$/.test(e.key) || !e.ctrlKey || !(e.metaKey || e.altKey) || o.readOnly) return;
    const i = here(); if (i < 0) return; e.preventDefault();
    const s = getSelection(), r = s.rangeCount ? s.getRangeAt(0).cloneRange() : null, c = r && [r.startContainer, r.startOffset];
    step(i, e.key === 'ArrowUp' ? -1 : 1);
    if (c && ed.contains(c[0])) { s.collapse(c[0], c[1]); ed.focus({ preventScroll: true }); list[here()]?.el.scrollIntoView({ block: 'nearest' }); }
  });

  // ---------- dra ----------
  // rows = raderna man drar bland: förteckningens rader, eller rubrikerna i texten (som då fälls ihop till en lista).
  function begin(e, i, inText) {
    const me = list[i]; if (!me || o.readOnly) return;
    const sc = scroller(); drag = { id: e.pointerId, i, ok: slots(list, i), k: null, y: e.clientY, x: e.clientX, sc, inText };
    if (inText) { document.activeElement?.blur?.(); host.classList.add('kne-sorting'); // Texten fälls ihop till rubrikerna. Raden man tog tag i ska ligga kvar under fingret.
      const off = () => { const r = me.el.getBoundingClientRect(); return r.top + r.height / 2 - e.clientY; };
      sc.scrollTop += off(); const d = off(); if (d < 0) ed.style.paddingTop = -d + 'px'; }
    drag.rows = list.map((s, k) => inText ? s.el : toc.querySelector(`li[data-k="${k}"]`));
    for (let k = i; k < i + me.n; k++) drag.rows[k]?.classList.add('kne-drag');
    drag.line = document.createElement('div'); drag.line.className = 'kne-line';
    drag.ghost = document.createElement('div'); drag.ghost.className = 'kne-ghost'; drag.ghost.innerHTML = `<b>${esc(label(me.el)) || 'Rubrik'}</b>${me.n > 1 ? `<small>${me.n - 1} ${me.n === 2 ? 'underrubrik' : 'underrubriker'}</small>` : ''}`;
    document.body.append(drag.line, drag.ghost); document.documentElement.classList.add('kne-dragging'); over(e.clientX, e.clientY); edge();
  }
  function over(x, y) {
    const d = drag; d.x = x; d.y = y;
    const vis = d.rows.map(r => r && r.getBoundingClientRect()), shown = vis.map(r => r && r.height ? r : null);
    const yOf = k => { for (let j = k; j < shown.length; j++) if (shown[j]) return shown[j].top - 2; const last = shown.filter(Boolean).pop(); return last ? last.bottom + 2 : 0; };
    let best = null; d.ok.forEach(k => { const t = yOf(k), q = Math.abs(t - y); if (!best || q < best.q) best = { k, t, q }; });
    d.k = best.k; const me = list[d.i], still = d.k === d.i || d.k === d.i + me.n, r0 = shown[d.i] || shown.find(Boolean);
    const pad = d.inText ? 0 : parseFloat(getComputedStyle(d.rows[d.i]).paddingLeft) || 0;
    Object.assign(d.line.style, { left: r0.left + pad + 'px', width: r0.width - pad + 'px', top: best.t - 1 + 'px', opacity: still ? 0 : 1 });
    d.ghost.style.transform = `translate(${Math.max(8, Math.min(innerWidth - d.ghost.offsetWidth - 8, x - (phone() ? d.ghost.offsetWidth - 20 : d.inText ? -90 : -14)))}px, ${y - (phone() ? 52 : -12)}px)`;
  }
  const edge = () => { if (!drag) return; const d = drag, r = d.sc === document.scrollingElement ? { top: phone() ? 60 : 0, bottom: innerHeight - (phone() ? 70 : 0) } : d.sc.getBoundingClientRect(), v = d.y < r.top + 44 ? d.y - r.top - 44 : d.y > r.bottom - 44 ? d.y - r.bottom + 44 : 0; if (v) { const t = d.sc.scrollTop; d.sc.scrollTop += v / 5; if (d.sc.scrollTop !== t) over(d.x, d.y); } requestAnimationFrame(edge); };
  function end(drop) {
    const d = drag; if (!d) return; drag = null;
    d.line.remove(); d.ghost.remove(); document.documentElement.classList.remove('kne-dragging'); d.rows.forEach(r => { r?.classList.remove('kne-drag'); if (r && !r.classList.length) r.removeAttribute('class'); });
    const el = list[d.i].el, y = d.y; host.classList.remove('kne-sorting'); ed.style.paddingTop = '';
    const ok = drop && move(d.i, d.k); if (!ok) paint();
    [...ov.children].forEach(c => c.classList.remove('on'));
    if (d.inText) { place(); const r = el.getBoundingClientRect(); d.sc.scrollTop += r.top - Math.max(90, Math.min(y, innerHeight * 0.5)); place(); }
    if (ok) o.moved?.();
  }
  /** Tryck eller drag: tap() om man inte rörde sig. slop = hur långt innan det räknas som drag. */
  function press(e, i, inText, tap) {
    if (e.button > 0 || drag) return; const id = e.pointerId, x = e.clientX, y = e.clientY, t = e.currentTarget; let on = false;
    try { t.setPointerCapture(id); } catch {}
    const mv = ev => { if (ev.pointerId !== id) return; if (!on && Math.hypot(ev.clientX - x, ev.clientY - y) > 5) { on = true; begin(ev, i, inText); } if (on && drag) over(ev.clientX, ev.clientY); };
    const fin = ev => { if (ev.type === 'keydown' ? ev.key !== 'Escape' : ev.pointerId !== id) return; if (ev.type === 'keydown') { if (!on) return; ev.preventDefault(); ev.stopPropagation(); }
      removeEventListener('pointermove', mv, true); removeEventListener('pointerup', fin, true); removeEventListener('pointercancel', fin, true); removeEventListener('keydown', fin, true);
      if (on) end(ev.type === 'pointerup'); else if (ev.type === 'pointerup') tap?.(); };
    addEventListener('pointermove', mv, true); addEventListener('pointerup', fin, true); addEventListener('pointercancel', fin, true); addEventListener('keydown', fin, true);
  }
  toc.addEventListener('pointerdown', e => {
    const li = e.target.closest('li'); if (!li) return; const g = e.target.closest('.kne-tg'), i = +li.dataset.k;
    if (!g && e.pointerType !== 'mouse') return;                       // finger på raden rullar sidan
    e.preventDefault(); press({ ...pick(e), currentTarget: toc }, i, false, g ? null : () => jump(list[i].el));
  });
  const pick = e => ({ button: e.button, pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY });
  toc.addEventListener('click', e => {
    if (e.target.closest('[data-tocx]')) { o.setOpen?.(!isOpen()); refresh(); return; }
    if (e.target.closest('[data-tocu]')) { restore(undo, redo); return; }
    const t = e.target.closest('.kne-tl'); if (t && (e.pointerType !== 'mouse' || e.detail === 0)) jump(list[+t.closest('li').dataset.k].el);
  });
  toc.addEventListener('keydown', e => {
    if (!/^Arrow(Up|Down)$/.test(e.key)) return; const li = e.target.closest('li'); if (!li) return; e.preventDefault();
    const d = e.key === 'ArrowUp' ? -1 : 1;
    if (e.altKey && !o.readOnly) { const k = step(+li.dataset.k, d); if (k >= 0) toc.querySelector(`li[data-k="${k}"] .kne-tl`)?.focus(); } else (d < 0 ? li.previousElementSibling : li.nextElementSibling)?.querySelector('.kne-tl').focus();
  });
  ov.addEventListener('pointerdown', e => {
    const c = e.target.closest('.kne-hc'); if (!c) return; e.preventDefault(); const i = +c.dataset.k;
    if (e.target.closest('.kne-hf')) return fold(list[i].el);
    press({ ...pick(e), currentTarget: ov }, i, true, () => phone() && fold(list[i].el));
  });
  // Mac: knapparna syns när muspekaren är vid rubriken.
  const hov = e => { const y = e.clientY, r = host.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right) return; [...ov.children].forEach(c => { const q = c.getBoundingClientRect(); c.classList.toggle('on', y >= q.top - 4 && y <= q.bottom + 4); }); };
  host.addEventListener('mousemove', hov); host.addEventListener('mouseleave', () => [...ov.children].forEach(c => c.classList.remove('on')));
  paint();
  return { refresh, fold, reveal, folds, destroy() { cancelAnimationFrame(raf); if (drag) end(false); ro.disconnect(); document.removeEventListener('keydown', undoKey, true); toc.remove(); ov.remove(); } };
}
