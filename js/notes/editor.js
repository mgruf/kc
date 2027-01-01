/* KC-anteckningar: skrivytan. Fungerar som i Apple Notes: första raden är titeln, format via Aa-menyn eller
   kortkommandon, checklistor man bockar av med ett tryck, tabeller, bilder, ritningar med Apple Pencil,
   [[länkar]] till andra anteckningar och rubriker som kan fällas ihop. Texten sparas som Markdown. */
import { mdToHtml, htmlToMd, tcChip } from './md.js';
import * as tcx from './tc.js';
import * as draw from './draw.js';
import * as annot from './annotate.js';
import { createOutline } from './outline.js';

const BLOCK = 'P,DIV,H1,H2,H3,LI,PRE,BLOCKQUOTE,TD,TH';
const isMac = /Mac|iPhone|iPad/.test(navigator.platform) || /Mac OS/.test(navigator.userAgent);

export function createEditor(host, o) {
  const ed = document.createElement('div');
  ed.className = 'kne-doc';
  ed.contentEditable = o.readOnly ? 'false' : 'true';
  ed.spellcheck = true;
  ed.setAttribute('role', 'textbox'); ed.setAttribute('aria-multiline', 'true'); ed.setAttribute('aria-label', 'Anteckning');
  ed.innerHTML = mdToHtml(o.md || '');
  if (!o.md?.trim()) ed.innerHTML = '<h1><br></h1>';
  host.appendChild(ed);
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); document.execCommand('styleWithCSS', false, false); } catch {}

  let sketch = null, lastMd = o.md || '', t = null, outline = null;
  const changed = (now) => {
    clearTimeout(t); outline?.refresh();
    const go = () => { normalize(); const md = htmlToMd(ed); if (md !== lastMd) { lastMd = md; o.onChange?.(md); } };
    now ? go() : (t = setTimeout(go, 500));
  };

  // ---------- visning av bilder och ritningar ----------
  function hydrate(root = ed) {
    root.querySelectorAll('figure.kc-draw').forEach(f => { if (!f.classList.contains('editing')) draw.show(f); });
    root.querySelectorAll('img[data-kcimg]:not([src])').forEach(img => o.image?.(img.dataset.kcimg).then(u => { if (u) img.src = u; }));
    root.querySelectorAll('a.kc-wl').forEach(a => a.setAttribute('contenteditable', 'false'));
    root.querySelectorAll('figure.kc-pdf').forEach(f => {
      let d = {}; try { d = JSON.parse(f.dataset.json || '{}'); } catch {}
      const n = (d.ann || []).length, sc = new Set((d.ann || []).map(a => a.sc).filter(Boolean)).size;
      f.innerHTML = `<button type="button" class="kc-pdfc" data-openpdf><span class="kc-pdfi">PDF</span><span class="kc-pdft"><b>${escH(d.name || 'PDF')}</b><small>${n ? `${n} ${n === 1 ? 'not' : 'noter'}${sc ? ` i ${sc} ${sc === 1 ? 'scen' : 'scener'}` : ''}` : 'Inga noter än'} · Öppna och anteckna</small></span><span class="kc-pdfg">›</span></button>`;
      f.querySelector('[data-openpdf]').onclick = e => { e.preventDefault(); o.openPdf?.(f); };
    });
    root.querySelectorAll('span.kc-aud audio:not([src])').forEach(au => { const id = au.parentNode.dataset.aud; o.image?.(id).then(u => { if (u) au.src = u; }); });
  }
  hydrate();

  // ---------- städning efter webbläsarens egna ändringar ----------
  function normalize() {
    ed.querySelectorAll('ul.chk > li:not([data-done])').forEach(li => li.dataset.done = '0');
    ed.querySelectorAll('ul:not(.chk) > li[data-done], ol > li[data-done]').forEach(li => li.removeAttribute('data-done'));
    ed.querySelectorAll('[style]:not(canvas):not(figure):not(figure *)').forEach(n => n.removeAttribute('style'));
    ed.querySelectorAll('font').forEach(f => f.replaceWith(...f.childNodes));
    ed.querySelectorAll('span:not([class]):not(figure *)').forEach(s => s.replaceWith(...s.childNodes));
    if (!ed.firstElementChild) ed.innerHTML = '<h1><br></h1>';
  }

  // Jämför med texten så som den skrivs ut härifrån. Annars sparas en anteckning om (och hamnar överst) bara för att den öppnats.
  normalize(); lastMd = htmlToMd(ed);

  // ---------- markering ----------
  const sel = () => getSelection();
  const blockAt = (node) => { let n = node?.nodeType === 3 ? node.parentNode : node; while (n && n !== ed) { if (n.matches?.(BLOCK) && n.parentNode) { if (n.tagName === 'DIV' && n.parentNode !== ed) { n = n.parentNode; continue; } return n; } n = n.parentNode; } return null; };
  const curBlock = () => { const s = sel(); return s.rangeCount && ed.contains(s.anchorNode) ? blockAt(s.anchorNode) : null; };
  const inEd = () => { const s = sel(); return s.rangeCount && ed.contains(s.anchorNode); };
  let saved = null;
  const save = () => { const s = sel(); if (s.rangeCount && ed.contains(s.anchorNode)) saved = s.getRangeAt(0).cloneRange(); };
  const restore = () => { if (!inEd() && saved) { const s = sel(); s.removeAllRanges(); s.addRange(saved); } ed.focus({ preventScroll: true }); };
  document.addEventListener('selectionchange', () => { if (inEd()) { save(); o.onSelection?.(state()); } });

  /** Läget vid markören – för att visa vilka format som är på. */
  function state() {
    const b = curBlock(), li = b?.closest?.('li'), list = li?.parentNode;
    let q = (k) => { try { return document.queryCommandState(k); } catch { return false; } };
    return {
      block: b ? (li ? (list.classList.contains('chk') ? 'chk' : list.tagName.toLowerCase()) : b.tagName.toLowerCase()) : 'p',
      bold: q('bold'), italic: q('italic'), underline: q('underline'), strike: q('strikeThrough'),
      table: !!b?.closest?.('table'),
    };
  }

  // ---------- kommandon ----------
  const X = (c, v) => { try { return document.execCommand(c, false, v); } catch { return false; } };
  function setBlock(kind) {
    restore();
    const b = curBlock(), li = b?.closest?.('li'), list = li?.parentNode;
    // Ur en lista först om det ska bli något annat.
    if (list && !['ul', 'ol', 'chk'].includes(kind)) { list.tagName === 'OL' ? X('insertOrderedList') : X('insertUnorderedList'); }
    if (kind === 'chk' || kind === 'ul' || kind === 'ol') {
      const cur = list ? (list.classList.contains('chk') ? 'chk' : list.tagName.toLowerCase()) : null;
      if (cur === kind) { kind === 'ol' ? X('insertOrderedList') : X('insertUnorderedList'); }   // av
      else {
        if (!list || (cur === 'ol') !== (kind === 'ol')) kind === 'ol' ? X('insertOrderedList') : X('insertUnorderedList');
        const nl = curBlock()?.closest?.('ul,ol');
        if (nl) { nl.classList.toggle('chk', kind === 'chk'); if (!nl.classList.length) nl.removeAttribute('class'); }
        if (nl) liftOut(nl);
      }
    } else X('formatBlock', kind === 'quote' ? 'blockquote' : kind);
    changed(true); o.onSelection?.(state());
  }
  function inline(k) { restore(); X(k === 'strike' ? 'strikeThrough' : k); changed(); o.onSelection?.(state()); }
  function indent(dir) {
    restore();
    const li = curBlock()?.closest?.('li');
    if (li) X(dir > 0 ? 'indent' : 'outdent');
    // Nästlade listor ärver checklistan.
    ed.querySelectorAll('ul.chk li > ul:not(.chk)').forEach(u => u.classList.add('chk'));
    ed.querySelectorAll('blockquote > ul, blockquote > ol').forEach(() => {});
    changed();
  }
  /** Flyttar ut ett block som hamnat inuti ett stycke, utan att markören tappas. */
  function liftOut(node) {
    const p = node.parentNode; if (!p || p === ed || !/^(P|H[1-3])$/.test(p.tagName)) return;
    const s = sel(), a = s.anchorNode, o2 = s.anchorOffset;
    const after = document.createElement(p.tagName);
    while (node.nextSibling) after.appendChild(node.nextSibling);
    p.after(node); node.after(after);
    [p, after].forEach(x => { if (!x.textContent.trim() && !x.querySelector('img,a')) x.remove(); });
    if (a && ed.contains(a)) { const r = document.createRange(); r.setStart(a, Math.min(o2, a.nodeType === 3 ? a.length : a.childNodes.length)); r.collapse(true); s.removeAllRanges(); s.addRange(r); }
  }
  function toggleCheck(li) { li.dataset.done = li.dataset.done === '1' ? '0' : '1'; changed(true); }

  function insertHTML(html) { restore(); X('insertHTML', html); hydrate(); changed(true); }
  function afterBlock(node) {
    let b = curBlock() || ed.lastElementChild;
    while (b && b.parentNode !== ed) b = b.parentNode;
    if (b) b.after(node); else ed.appendChild(node);
    if (!node.nextElementSibling) node.after(Object.assign(document.createElement('p'), { innerHTML: '<br>' }));
  }
  function table() {
    const t = document.createElement('table');
    t.innerHTML = `<thead><tr><th><br></th><th><br></th><th><br></th></tr></thead><tbody>${'<tr><td><br></td><td><br></td><td><br></td></tr>'.repeat(2)}</tbody>`;
    restore(); afterBlock(t);
    const r = document.createRange(); r.setStart(t.querySelector('th'), 0); r.collapse(true); sel().removeAllRanges(); sel().addRange(r);
    changed(true);
  }
  function tableOp(op) {
    restore();
    const cell = curBlock()?.closest?.('td,th'); if (!cell) return;
    const tr = cell.parentNode, tbl = tr.closest('table'), ci = [...tr.children].indexOf(cell);
    const blank = tag => Object.assign(document.createElement(tag), { innerHTML: '<br>' });
    if (op === 'row') { const nr = document.createElement('tr'); [...tr.children].forEach(() => nr.appendChild(blank('td'))); (tr.parentNode.tagName === 'THEAD' ? tbl.tBodies[0] || tbl.createTBody() : tr.parentNode).insertBefore(nr, tr.parentNode.tagName === 'THEAD' ? (tbl.tBodies[0]?.firstChild || null) : tr.nextSibling); }
    if (op === 'col') tbl.querySelectorAll('tr').forEach(r => r.children[ci].after(blank(r.parentNode.tagName === 'THEAD' ? 'th' : 'td')));
    if (op === 'delrow') { if (tr.parentNode.tagName !== 'THEAD') tr.remove(); else return; }
    if (op === 'delcol') { if (tr.children.length < 2) return; tbl.querySelectorAll('tr').forEach(r => r.children[ci]?.remove()); }
    if (op === 'deltable') tbl.remove();
    changed(true); o.onSelection?.(state());
  }
  /** Färgmarkering som i Apple Notes. k = '' tar bort markeringen i det markerade. */
  function mark(k) {
    restore(); const s = sel(); if (!s.rangeCount || s.isCollapsed) return;
    const r = s.getRangeAt(0);
    const frag = r.extractContents();
    frag.querySelectorAll?.('mark').forEach(m => m.replaceWith(...m.childNodes));
    let node = frag;
    if (k) { const m = document.createElement('mark'); m.dataset.k = k; m.appendChild(frag); node = m; }
    const last = node.nodeType === 11 ? node.lastChild : node;
    r.insertNode(node);
    if (last) { const c = document.createRange(); c.setStartAfter(last); c.collapse(true); s.removeAllRanges(); s.addRange(c); }
    ed.querySelectorAll('mark:empty').forEach(m => m.remove());
    changed(true);
  }
  /** Checklistor som i Apple Notes: bocka alla, avbocka alla, flytta avbockade nederst. */
  function checks(op) {
    ed.querySelectorAll('ul.chk').forEach(ul => {
      const lis = [...ul.children].filter(x => x.tagName === 'LI');
      if (op === 'all' || op === 'none') lis.forEach(li => li.dataset.done = op === 'all' ? '1' : '0');
      if (op === 'sort') lis.filter(li => li.dataset.done === '1').forEach(li => ul.appendChild(li));
    });
    changed(true);
  }
  /** Länka en annan anteckning: skriver [[ och öppnar förslagen (Apple Notes: >>). */
  function linkNote() { restore(); X('insertText', '[['); wikiPopup(); }
  function link() {
    restore();
    const s = sel(), txt = s.toString();
    const url = prompt('Länk (webbadress) – eller namnet på en anteckning:', /^https?:/.test(txt) ? txt : '');
    if (!url) return;
    if (/^(https?:|mailto:|tel:|kc:|mailpro:)/i.test(url)) { if (txt) X('createLink', url); else X('insertHTML', `<a href="${escA(url)}">${escH(url)}</a>&nbsp;`); }
    else X('insertHTML', `<a class="kc-wl" data-wl="${escA(url)}" href="#" contenteditable="false">${escH(url)}</a>&nbsp;`);
    changed(true);
  }
  async function image(files) {
    for (const f of files) {
      if (!/^image\//.test(f.type)) continue;
      const tmp = document.createElement('img'); tmp.src = URL.createObjectURL(f); tmp.className = 'kne-up';
      restore();
      const b = curBlock(); const p = document.createElement('p'); p.appendChild(tmp);
      if (b && b.parentNode === ed) b.after(p); else afterBlock(p);
      try { const id = await o.upload(f); tmp.dataset.kcimg = id; tmp.classList.remove('kne-up'); changed(true); }
      catch (e) { tmp.closest('p')?.remove(); o.toast?.('Kunde inte ladda upp bilden – ' + e.message); }
    }
  }

  // ---------- bilagor och ljud ----------
  const kb = n => n > 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' kB';
  /** Filer in i anteckningen: bilder som bilder, allt annat som bilaga (sparas i _bilagor på Drive). */
  async function attach(files) {
    const imgs = files.filter(f => /^image\/(png|jpe?g|gif|webp|heic)/.test(f.type)), rest = files.filter(f => !imgs.includes(f));
    if (imgs.length) await image(imgs);
    for (const f of rest) {
      restore();
      const a = document.createElement('a'); a.className = 'kc-att kne-up'; a.contentEditable = 'false'; a.textContent = `📎 ${f.name} · ${kb(f.size)}`;
      const p = document.createElement('p'); p.appendChild(a); p.appendChild(document.createTextNode('\u00a0'));
      const b = curBlock(); if (b && b.parentNode === ed) b.after(p); else afterBlock(p);
      try { const id = await o.uploadFile(f); a.dataset.att = id; a.href = `https://drive.google.com/file/d/${id}/view`; a.target = '_blank'; a.classList.remove('kne-up'); changed(true); }
      catch (e) { p.remove(); o.toast?.('Kunde inte ladda upp ' + f.name + ' – ' + e.message); }
    }
  }
  /** En ljudinspelning in i anteckningen. */
  async function audio(blob, label) {
    restore();
    const sp = document.createElement('span'); sp.className = 'kc-aud kne-up'; sp.contentEditable = 'false';
    sp.innerHTML = `<audio controls preload="metadata"></audio><small>${escH(label)}</small>`;
    sp.querySelector('audio').src = URL.createObjectURL(blob);
    const p = document.createElement('p'); p.appendChild(sp); p.appendChild(document.createTextNode('\u00a0'));
    const b = curBlock(); if (b && b.parentNode === ed) b.after(p); else afterBlock(p);
    const ext = /mp4|m4a|aac/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : 'webm';
    try { const id = await o.uploadFile(new File([blob], label.replace(/[^\wåäöÅÄÖ :.-]/g, '').trim() + '.' + ext, { type: blob.type || 'audio/webm' })); sp.dataset.aud = id; sp.classList.remove('kne-up'); changed(true); }
    catch (e) { p.remove(); o.toast?.('Kunde inte spara inspelningen – ' + e.message); }
  }

  // ---------- ritningar ----------
  function editDrawing(fig, ev) {
    if (o.readOnly) return;
    if (sketch && sketch.fig === fig) return;
    sketch?.close();
    sketch = new draw.Sketch(fig, { onChange: () => changed(), onDone: () => { sketch = null; changed(true); } });
    if (ev) sketch.down(ev);
  }
  function newDrawing(beforeEl, ev) {
    const fig = document.createElement('figure'); fig.className = 'kc-draw'; fig.contentEditable = 'false';
    fig.dataset.json = draw.serialize({ h: 420, s: [] });
    if (beforeEl) beforeEl.before(fig); else { restore(); afterBlock(fig); }
    editDrawing(fig, ev);
    fig.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    return fig;
  }

  // ---------- inmatning ----------
  const SHORT = [
    [/^#$/, 'h1'], [/^##$/, 'h2'], [/^###$/, 'h3'], [/^[-*•]$/, 'ul'], [/^1[.)]$/, 'ol'],
    [/^(-\s?)?\[\s?\]$/, 'chk'], [/^>$/, 'quote'], [/^```$/, 'pre'],
  ];
  // Tidskoder i klippnotes: "06.00 ca " blir en bricka ~00:06:00 direkt när man skriver mellanslag.
  function tcType() {
    const s = sel(), n = s.anchorNode, b = curBlock();
    if (!b || !s.isCollapsed || n?.nodeType !== 3 || b.closest('pre,h1,h2,h3,td,th')) return false;
    const before = n.nodeValue.slice(0, s.anchorOffset).replace(/\u00a0/g, ' ').replace(/\u200b/g, '');
    const r0 = document.createRange(); r0.setStart(b, 0); r0.setEnd(n, 0);
    const atStart = !r0.toString().replace(/[\u200b\s]/g, '') && !r0.cloneContents().querySelector?.('.kc-tc');
    const prev = n.previousSibling;
    const put = (from, html, lead) => {
      const r = document.createRange(); r.setStart(n, from); r.setEnd(n, s.anchorOffset); r.deleteContents();
      const tmp = document.createElement('span'); tmp.innerHTML = html; const chip = tmp.firstChild;
      r.insertNode(chip); const sp = document.createTextNode(lead ? '\u200b' : '\u00a0'); chip.after(sp);
      const rr = document.createRange(); rr.setStart(sp, 1); rr.collapse(true); s.removeAllRanges(); s.addRange(rr); save(); return true;
    };
    // "ca" eller ett bindestreck direkt efter brickan i början av raden.
    if (prev?.classList?.contains('kc-tc') && prev.classList.contains('lead') && prev.nextSibling === n) {
      if (/^\s*ca\.?\s$/i.test(before)) { if (!prev.classList.contains('ca')) { prev.classList.add('ca'); prev.insertAdjacentHTML('afterbegin', '<em>~</em>'); } }
      else if (!/^\s*[-–:]\s$/.test(before)) return false;
      const r = document.createRange(); r.setStart(n, 0); r.setEnd(n, s.anchorOffset); r.deleteContents(); n.nodeValue = '\u200b' + n.nodeValue.replace(/^[\s\u200b]+/, '');
      const rr = document.createRange(); rr.setStart(n, 1); rr.collapse(true); s.removeAllRanges(); s.addRange(rr); return true;
    }
    if (atStart) {
      const h = tcx.head(before.replace(/\s$/, '') + ' x');
      if (h && !h.pre.trim() && before.length - before.trimStart().length < 2) {
        const [st0, en] = h.tc.replace(/^~/, '').split('–');
        return put(0, tcChip(h.tc.startsWith('~'), st0, en, true), true);
      }
    }
    const raw = n.nodeValue.slice(0, s.anchorOffset).replace(/\u00a0/g, ' ');
    const m = /(^|[\s(\u200b])(?:(ca\.?)\s+)?(\d{1,2}(?:[.:]\d{2}){1,3}) $/i.exec(raw);
    if (m) { const t = tcx.parse(m[3]); if (t) return put(m.index + m[1].length, tcChip(!!m[2], tcx.fmt(t))); }
    return false;
  }
  ed.addEventListener('click', e => {
    const c = e.target.closest?.('.kc-tc'); if (!c || !ed.contains(c)) return;
    navigator.clipboard?.writeText(c.dataset.tc).then(() => { c.classList.add('copied'); setTimeout(() => c.classList.remove('copied'), 900); o.toast?.('Kopierade ' + c.dataset.tc); }).catch(() => {});
  });
  ed.addEventListener('input', e => {
    if (e.inputType === 'insertText' && e.data === ' ' && o.tc?.() && tcType()) { changed(); return; }
    if (e.inputType === 'insertText' && e.data === ' ') {
      const b = curBlock(), s = sel();
      if (b && s.isCollapsed && !b.closest('li,pre,td,th')) {
        const r = document.createRange(); r.setStart(b, 0); r.setEnd(s.anchorNode, s.anchorOffset);
        const before = r.toString().replace(/ /g, ' ').trimEnd();
        if (before === '---') { r.deleteContents(); const hr = document.createElement('hr'); b.before(hr); changed(true); return; }
        const hit = SHORT.find(([re]) => re.test(before));
        if (hit) { r.deleteContents(); if (!b.textContent) b.innerHTML = '<br>'; const rr = document.createRange(); rr.setStart(b, 0); rr.collapse(true); s.removeAllRanges(); s.addRange(rr); save(); setBlock(hit[1]); return; }
      }
    }
    if (e.inputType === 'insertText' && (e.data === '*' || e.data === '~')) {
      const s = sel(), n = s.anchorNode;
      if (n?.nodeType === 3 && s.isCollapsed) {
        const before = n.nodeValue.slice(0, s.anchorOffset);
        const m = /(\*\*|~~)([^*~\n]+?)\1$/.exec(before);
        if (m && (m[1] === '**') === (e.data === '*')) {
          const r = document.createRange(); r.setStart(n, s.anchorOffset - m[0].length); r.setEnd(n, s.anchorOffset);
          s.removeAllRanges(); s.addRange(r);
          X('insertHTML', `${m[1] === '**' ? '<b>' : '<s>'}${escH(m[2])}${m[1] === '**' ? '</b>' : '</s>'}\u200b`);
          changed(); return;
        }
      }
    }
    if (e.inputType === 'insertParagraph') {
      // Ny rad efter en ihopfälld rubrik: öppna den, annars skriver man i något som inte syns.
      const b0 = curBlock()?.previousElementSibling; if (b0?.classList.contains('folded')) outline.fold(b0, false);
      const li = curBlock()?.closest?.('li'); if (li && li.dataset.done === '1' && !li.textContent.trim()) li.dataset.done = '0';
    }
    if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') { sanitizePaste(); hydrate(); }
    wikiPopup();
    changed();
  });
  ed.addEventListener('paste', e => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.some(f => /^image\//.test(f.type))) { e.preventDefault(); image(files); return; }
    const txt = e.clipboardData?.getData('text/plain') || '', html = e.clipboardData?.getData('text/html') || '';
    // Markdown in → formaterat. HTML från webben → rensad. Annars vanlig text.
    if (!html && /(^|\n)(#{1,3} |[-*] \[[ x]\] |[-*] |\d+\. |```|> )/.test(txt)) { e.preventDefault(); X('insertHTML', mdToHtml(txt)); hydrate(); changed(true); }
  });
  ed.addEventListener('drop', e => { const files = [...(e.dataTransfer?.files || [])]; if (files.length) { e.preventDefault(); attach(files); } });
  function sanitizePaste() {
    ed.querySelectorAll('script,style,meta,link,iframe,object,embed').forEach(n => n.remove());
    // Det som redan låg i anteckningen ska stå kvar orört: PDF-kortet, ritningar, ljud och ihopfällda rubriker.
    ed.querySelectorAll('*').forEach(n => { if (n.matches('.folded, .kne-hid') || n.closest('figure.kc-pdf, figure.kc-draw, span.kc-aud, span.kc-tc')) return; [...n.attributes].forEach(a => { if (/^on|^style$|^class$|^id$|^width$|^height$/.test(a.name) && !(n.matches('ul.chk,figure.kc-draw,a.kc-wl,img.kne-up,a.kc-att,span.kc-aud,span.kc-tag,span.kc-ring,span.kc-tc') && a.name === 'class')) n.removeAttribute(a.name); }); });
    ed.querySelectorAll('h4,h5,h6').forEach(h => { const n = document.createElement('h3'); n.innerHTML = h.innerHTML; h.replaceWith(n); });
  }

  ed.addEventListener('keydown', e => {
    if (wiki.open && wikiKey(e)) return;
    const mod = isMac ? e.metaKey : e.ctrlKey;
    const k = e.key.toLowerCase();
    if (mod && e.shiftKey) {
      const m = { t: 'h1', h: 'h2', j: 'h3', b: 'p', m: 'pre', l: 'chk', 7: 'ol', 8: 'ul' }[k] || { '&': 'ol', '*': 'ul', '/': 'ol', '(': 'ul' }[e.key];
      if (m) { e.preventDefault(); save(); setBlock(m); return; }
      if (k === 'u') { const li = curBlock()?.closest?.('ul.chk > li'); if (li) { e.preventDefault(); toggleCheck(li); } return; }
      if (k === 'x') { e.preventDefault(); inline('strike'); return; }
    }
    if (mod && !e.shiftKey && (e.key === ']' || e.key === '[')) { e.preventDefault(); indent(e.key === ']' ? 1 : -1); return; }
    if (mod && !e.shiftKey && k === 'k') { e.preventDefault(); save(); link(); return; }
    if (e.key === 'Tab') {
      const b = curBlock();
      const cell = b?.closest?.('td,th');
      if (cell) {
        e.preventDefault();
        const cells = [...cell.closest('table').querySelectorAll('th,td')], i = cells.indexOf(cell);
        let next = cells[i + (e.shiftKey ? -1 : 1)];
        if (!next && !e.shiftKey) { tableOp('row'); next = cell.closest('table').querySelector('tbody tr:last-child td'); }
        if (next) { const r = document.createRange(); r.selectNodeContents(next); r.collapse(false); sel().removeAllRanges(); sel().addRange(r); }
        return;
      }
      if (b?.closest?.('li')) { e.preventDefault(); indent(e.shiftKey ? -1 : 1); return; }
      e.preventDefault(); X('insertText', '\t'); return;
    }
    if (e.key === 'Backspace') {
      // Backsteg först i ett listobjekt eller en rubrik: gör om till brödtext, som i Notes.
      const b = curBlock(), s = sel();
      if (b && s.isCollapsed) {
        const r = document.createRange(); r.setStart(b, 0); r.setEnd(s.anchorNode, s.anchorOffset);
        if (!r.toString() && !r.cloneContents().querySelector?.('img')) {
          if (b.closest('li') && !b.closest('li').previousElementSibling && !b.closest('li').parentNode.closest('li')) { e.preventDefault(); save(); setBlock('p'); return; }
          if (/^(H2|H3|PRE|BLOCKQUOTE)$/.test(b.tagName)) { e.preventDefault(); save(); setBlock('p'); return; }
        }
      }
    }
  });

  // ---------- tryck: checklistor, länkar, ritningar, ihopfällning ----------
  let tapFig = null;
  ed.addEventListener('pointerdown', e => {
    tapFig = null;
    const fig = e.target.closest?.('figure.kc-draw');
    if (fig) {
      if (fig.classList.contains('editing')) return;
      // Finger: öppna först vid ett riktigt tryck, annars fastnar man i ritningen när man rullar förbi.
      if (e.pointerType === 'touch') { tapFig = fig; return; }
      if (e.pointerType === 'pen' || !o.readOnly) { e.preventDefault(); editDrawing(fig, e.pointerType === 'pen' ? e : null); }
      return;
    }
    // Annoteringsläge: pennan (eller musen) stryker över, stryker under och ringar in texten.
    if (o.pencil?.() === 'annotate' && (e.pointerType === 'pen' || e.pointerType === 'mouse') && !o.readOnly) {
      e.preventDefault();
      annot.startStroke(ed, e, o.annot?.() || { tool: 'marker', k: 'y' }, ch => { if (ch) changed(true); });
      return;
    }
    // Apple Pencil på text: en ny ritning där pennan landar (går att stänga av för Scribble).
    if (e.pointerType === 'pen' && !o.readOnly && o.pencil?.() !== 'text') {
      window.__kcPen = true;
      let b = blockAt(document.elementFromPoint(e.clientX, e.clientY)); while (b && b.parentNode !== ed) b = b.parentNode;
      const last = ed.lastElementChild;
      const below = !b && last && e.clientY > last.getBoundingClientRect().bottom;
      e.preventDefault();
      newDrawing(below ? null : b, e);
      return;
    }
    const li = e.target.closest?.('ul.chk > li');
    if (li && e.target === li) {
      const r = li.getBoundingClientRect();
      if (e.clientX < r.left + 26) { e.preventDefault(); toggleCheck(li); return; }
    }
  });
  ed.addEventListener('click', e => {
    const fig = tapFig; tapFig = null;
    if (fig && !o.readOnly && e.target.closest?.('figure.kc-draw') === fig) { e.preventDefault(); return editDrawing(fig, null); }
    const a = e.target.closest?.('a'); if (!a) return;
    if (a.classList.contains('kc-wl')) { e.preventDefault(); o.onLink?.(a.dataset.wl); return; }
    const href = a.getAttribute('href'); if (!href || href === '#') return;
    e.preventDefault();
    if (/^(kc|mailpro):/.test(href)) location.href = href; else window.open(href, '_blank', 'noopener');
  });
  // ---------- [[länk]]-förslag ----------
  const wiki = { open: false, el: null, i: 0, items: [], q: '' };
  function wikiPopup() {
    const s = sel(); if (!s.rangeCount || !s.isCollapsed) return wikiClose();
    const n = s.anchorNode; if (n?.nodeType !== 3) return wikiClose();
    const m = /(?:\[\[|>>)([^\]\n]{0,40})$/.exec(n.nodeValue.slice(0, s.anchorOffset));
    if (!m) return wikiClose();
    wiki.q = m[1];
    const all = o.titles?.() || [];
    const ql = m[1].toLowerCase();
    wiki.items = all.filter(x => x.toLowerCase().includes(ql)).sort((a, b) => a.toLowerCase().indexOf(ql) - b.toLowerCase().indexOf(ql)).slice(0, 7);
    if (m[1] && !all.some(x => x.toLowerCase() === ql)) wiki.items.push(m[1]);
    if (!wiki.items.length) return wikiClose();
    if (!wiki.el) { wiki.el = document.createElement('div'); wiki.el.className = 'kne-wiki'; document.body.appendChild(wiki.el); wiki.el.addEventListener('pointerdown', ev => { const b = ev.target.closest('[data-i]'); if (b) { ev.preventDefault(); wikiPick(+b.dataset.i); } }); }
    wiki.i = Math.min(wiki.i, wiki.items.length - 1);
    wiki.el.innerHTML = wiki.items.map((x, i) => `<button type="button" data-i="${i}" class="${i === wiki.i ? 'on' : ''}">${i === wiki.items.length - 1 && !all.includes(x) ? 'Ny länk: ' : ''}${escH(x)}</button>`).join('');
    const r = s.getRangeAt(0).getBoundingClientRect();
    wiki.el.style.left = Math.min(innerWidth - 270, Math.max(8, r.left)) + 'px'; wiki.el.style.top = (r.bottom + 6) + 'px';
    wiki.open = true;
  }
  function wikiClose() { wiki.open = false; wiki.i = 0; if (wiki.el) { wiki.el.remove(); wiki.el = null; } }
  function wikiKey(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); wiki.i = (wiki.i + (e.key === 'ArrowDown' ? 1 : -1) + wiki.items.length) % wiki.items.length; wikiPopup(); return true; }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); wikiPick(wiki.i); return true; }
    if (e.key === 'Escape') { e.preventDefault(); wikiClose(); return true; }
    return false;
  }
  function wikiPick(i) {
    const title = wiki.items[i]; const s = sel(); const n = s.anchorNode, off = s.anchorOffset;
    const pre = n.nodeValue.slice(0, off), start = Math.max(pre.lastIndexOf('[['), pre.lastIndexOf('>>'));
    let end = off; if (n.nodeValue.slice(off, off + 2) === ']]') end += 2;
    const r = document.createRange(); r.setStart(n, start); r.setEnd(n, end); s.removeAllRanges(); s.addRange(r);
    r.deleteContents();
    const a = document.createElement('a'); a.className = 'kc-wl'; a.dataset.wl = title; a.href = '#'; a.contentEditable = 'false'; a.textContent = title;
    const sp = document.createTextNode('\u00a0');
    r.insertNode(sp); r.insertNode(a);
    const c = document.createRange(); c.setStart(sp, 1); c.collapse(true); s.removeAllRanges(); s.addRange(c);
    wikiClose(); changed(true);
  }
  ed.addEventListener('blur', () => setTimeout(wikiClose, 150));
  outline = createOutline(host, ed, { readOnly: o.readOnly, changed: () => changed(true), open: o.tocOpen, setOpen: o.setTocOpen, moved: o.onMoved });

  return {
    el: ed, state, setBlock, inline, indent, table, tableOp, link, linkNote, mark, checks, image, attach, audio, save,
    drawing: () => newDrawing(null),
    getMd: () => { normalize(); return htmlToMd(ed); },
    flush: (force) => { if (force) lastMd = null; changed(true); },
    focusEnd() { ed.focus(); const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); sel().removeAllRanges(); sel().addRange(r); },
    focusStart() { ed.focus(); const r = document.createRange(); r.setStart(ed.firstElementChild || ed, 0); r.collapse(true); sel().removeAllRanges(); sel().addRange(r); },
    /** Ingen markör än: lägg den på en tom rad sist. */
    ensureCaret() {
      if (inEd() || (saved && ed.contains(saved.startContainer))) return;
      const l = ed.lastElementChild;
      if (!l || l.tagName !== 'P' || l.textContent.trim() || l.querySelector('img,figure,a')) ed.appendChild(Object.assign(document.createElement('p'), { innerHTML: '<br>' }));
      const r = document.createRange(); r.setStart(ed.lastElementChild, 0); r.collapse(true); ed.focus({ preventScroll: true }); sel().removeAllRanges(); sel().addRange(r); save();
    },
    destroy() { clearTimeout(t); outline.destroy(); sketch?.close(); wikiClose(); },
  };
}
const escH = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const escA = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** HTML för utskrift/PDF: bilder och ritningar bäddas in så att de följer med. */
export async function printableHtml(ed, title) {
  const c = ed.cloneNode(true);
  c.removeAttribute('style');
  c.querySelectorAll('.kne-hid').forEach(n => n.classList.remove('kne-hid'));
  const figs = ed.querySelectorAll('figure.kc-draw'), cf = c.querySelectorAll('figure.kc-draw');
  figs.forEach((f, i) => { const cv = f.querySelector('canvas'); cf[i].innerHTML = cv ? `<img src="${cv.toDataURL('image/png')}" style="width:100%">` : ''; });
  const imgs = ed.querySelectorAll('img'), ci = c.querySelectorAll('img:not(figure img)');
  await Promise.all([...imgs].map(async (im, i) => {
    try { if (!im.src.startsWith('blob:')) return; const b = await (await fetch(im.src)).blob(); ci[i].src = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); }); } catch {}
  }));
  c.querySelectorAll('[contenteditable]').forEach(n => n.removeAttribute('contenteditable'));
  return `<!doctype html><html lang="sv"><head><meta charset="utf-8"><title>${escH(title)}</title><style>
    @page{margin:18mm 18mm 20mm}body{font:11.5pt/1.55 -apple-system,"SF Pro Text","Helvetica Neue",Arial,sans-serif;color:#1c1c1e;margin:0}
    h1{font-size:22pt;line-height:1.2;margin:0 0 10pt}h2{font-size:15pt;margin:16pt 0 6pt}h3{font-size:12.5pt;margin:12pt 0 4pt}
    p{margin:0 0 6pt}ul,ol{margin:0 0 6pt;padding-left:20pt}ul.chk{list-style:none;padding-left:4pt}ul.chk li{position:relative;padding-left:20pt}
    ul.chk li::before{content:"";position:absolute;left:0;top:3pt;width:10pt;height:10pt;border:1.2pt solid #8e8e93;border-radius:50%}
    ul.chk li[data-done="1"]::before{background:#E8B10E;border-color:#E8B10E}ul.chk li[data-done="1"]{color:#8e8e93}
    pre{font:10pt/1.45 ui-monospace,Menlo,monospace;background:#f2f2f7;padding:8pt;border-radius:6pt;white-space:pre-wrap}
    blockquote{margin:0 0 6pt;padding-left:10pt;border-left:2.5pt solid #d1d1d6;color:#3a3a3c}
    table{border-collapse:collapse;margin:6pt 0;width:100%}td,th{border:.6pt solid #c7c7cc;padding:4pt 6pt;text-align:left;vertical-align:top}
    img{max-width:100%;border-radius:6pt}figure{margin:6pt 0}a{color:#2F6FDE;text-decoration:none}hr{border:0;border-top:.6pt solid #c7c7cc}
  </style></head><body>${c.innerHTML}</body></html>`;
}
