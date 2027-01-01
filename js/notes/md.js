/* KC-anteckningar: Markdown ⇄ redigerbar HTML.
   Filerna på Drive är vanlig Markdown så att Claude, Drive och andra appar kan läsa dem. Det KC behöver
   utöver standard: checklistor (- [ ] / - [x]), ritningar (```ritning {json}```), bilder (![](kc-bild:id)),
   understrykning (<u>…</u>) och länkar till andra anteckningar ([[Titel]]). */

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- Markdown → HTML ----------
function inline(s) {
  let t = esc(s);
  const codes = [];
  t = t.replace(/`([^`]+)`/g, (m, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  t = t.replace(/!\[([^\]]*)\]\((kc-bild:[^)\s]+|https?:\/\/[^)\s]+)\)/g, (m, alt, src) => src.startsWith('kc-bild:')
    ? `<img data-kcimg="${src.slice(8)}" alt="${alt}">` : `<img src="${src}" alt="${alt}">`);
  t = t.replace(/\[\[([^\]]+)\]\]/g, '<a class="kc-wl" data-wl="$1" href="#">$1</a>');
  // Bilagor och ljudinspelningar (filer i _bilagor på Drive).
  t = t.replace(/\[([^\]]+)\]\(kc-fil:([\w-]+)\)/g, '<a class="kc-att" data-att="$2" href="https://drive.google.com/file/d/$2/view" target="_blank" rel="noopener" contenteditable="false">$1</a>');
  t = t.replace(/\[([^\]]+)\]\(kc-ljud:([\w-]+)\)/g, '<span class="kc-aud" data-aud="$2" contenteditable="false"><audio controls preload="none"></audio><small>$1</small></span>');
  t = t.replace(/\[([^\]]+)\]\(((?:https?|mailto|mailpro|kc):[^)\s]+)\)/g, '<a href="$2">$1</a>');
  t = t.replace(/(^|[\s(])((?:https?:\/\/)[^\s<]+[^\s<.,;:!?)])/g, '$1<a href="$2">$2</a>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
  t = t.replace(/~~([^~]+)~~/g, '<s>$1</s>').replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/g, '<u>$1</u>');
  // Annoteringar med pennan: överstrykning, färgad understrykning och inringat.
  t = t.replace(/==([^=]+)==/g, '<mark data-k="y">$1</mark>').replace(/&lt;mark k=(\w+)&gt;([\s\S]*?)&lt;\/mark&gt;/g, '<mark data-k="$1">$2</mark>')
    .replace(/&lt;ring k=(\w+)&gt;([\s\S]*?)&lt;\/ring&gt;/g, '<span class="kc-ring" data-k="$1">$2</span>').replace(/&lt;u k=(\w+)&gt;([\s\S]*?)&lt;\/u&gt;/g, '<u data-k="$1">$2</u>');
  // Tidskoder (00:01:30, ~00:06:00, 01:11:11–01:11:45) som brickor. Formen skapas av js/notes/tc.js i klippnotes.
  t = t.replace(/(^|[\s(>])(~?)(\d{2}:\d{2}:\d{2}(?::\d{2})?)(?:–(\d{2}:\d{2}:\d{2}(?::\d{2})?))?(?=[\s,.;!?)<]|$)/g, (m, a, ap, st, en) => `${a}${tcChip(ap, st, en)}`);
  // #taggar som i Apple Notes (måste börja med en bokstav, så att #1 och färgkoder inte blir taggar).
  t = t.replace(/(^|[\s(>])#(?![0-9A-Fa-f]{6}\b|[0-9A-Fa-f]{3}\b)([A-Za-zÅÄÖåäöÉéÜü][\wÅÄÖåäöÉéÜü-]*)/g, '$1<span class="kc-tag">#$2</span>');
  t = t.replace(/\u0000(\d+)\u0000/g, (m, i) => `<code>${codes[i]}</code>`);
  return t;
}
export function tcChip(ap, st, en, lead) {
  return `<span class="kc-tc${ap ? ' ca' : ''}${lead ? ' lead' : ''}" contenteditable="false" data-tc="${st}" title="Klicka för att kopiera tidskoden">${ap ? '<em>~</em>' : ''}<b>${st}</b>${en ? `<i>–${en}</i>` : ''}</span>`;
}
const leadTc = h => /^((?:<mark[^>]*>|<b>)?)<span class="kc-tc/.test(h) ? h.replace(/^((?:<mark[^>]*>|<b>)?)<span class="kc-tc/, '$1<span class="kc-tc lead').replace(/<\/span> /, '</span>') : h;
const listRe = /^(\s*)([-*+]|\d+[.)])\s+(\[( |x|X)\](?:\s+|$))?(.*)$/;
export function mdToHtml(md) {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    // Ritning eller kod
    const fence = /^```(\w*)\s*$/.exec(l);
    if (fence) {
      const buf = []; i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) buf.push(lines[i++]);
      i++;
      if (fence[1] === 'ritning') out.push(`<figure class="kc-draw" contenteditable="false" data-json="${esc(buf.join('\n'))}"></figure>`);
      else if (fence[1] === 'kcpdf') out.push(`<figure class="kc-pdf" contenteditable="false" data-json="${esc(buf.join('\n'))}"></figure>`);
      else out.push(`<pre${fence[1] ? ` data-lang="${fence[1]}"` : ''}>${esc(buf.join('\n'))}</pre>`);
      continue;
    }
    if (!l.trim()) { i++; continue; }
    const h = /^(#{1,3})\s+(.*)$/.exec(l);
    if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue; }
    if (/^(-{3,}|\*{3,})\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (/^>\s?/.test(l)) {
      const buf = []; while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote>${buf.map(inline).join('<br>')}</blockquote>`); continue;
    }
    if (/^\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const row = r => r.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
      const head = row(l); i += 2; const rows = [];
      while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) rows.push(row(lines[i++]));
      out.push(`<table><thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${head.map((_, k) => `<td>${inline(r[k] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if (listRe.test(l)) {
      // Listor, även nästlade (två mellanslag per nivå).
      const items = [];
      while (i < lines.length) {
        const m = listRe.exec(lines[i]);
        if (m) items.push({ ind: Math.floor(m[1].replace(/\t/g, '  ').length / 2), ord: /\d/.test(m[2]), no: parseInt(m[2], 10) || 1, chk: m[4] !== undefined ? (m[4].toLowerCase() === 'x' ? 1 : 0) : null, text: m[5] });
        else if (/^\s{2,}\S/.test(lines[i])) items[items.length - 1].text += ' ' + lines[i].trim();       // punkten fortsätter på nästa rad
        else break;
        i++;
      }
      // Byter listan sort (punkter, sedan checklista) blir det flera listor efter varandra. Inget får falla bort.
      for (let k = 0; k < items.length;) { const r = buildList(items, k, items[k].ind); out.push(r.html); k = r.next; }
      continue;
    }
    // Stycke: rader fram till tom rad eller annat block.
    const buf = [l]; i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|```|>|\|)/.test(lines[i]) && !listRe.test(lines[i]) && !/^(-{3,}|\*{3,})\s*$/.test(lines[i])) buf.push(lines[i++]);
    out.push(`<p>${buf.map(x => leadTc(inline(x))).join('<br>')}</p>`);
  }
  return out.join('') || '<p><br></p>';
}
function buildList(items, start, depth) {
  let i = start, html = '';
  const first = items[i];
  const tag = first.ord ? 'ol' : 'ul', cls = first.chk !== null ? ' class="chk"' : '';
  html += `<${tag}${cls}${first.ord && first.no > 1 ? ` start="${first.no}"` : ''}>`;
  while (i < items.length && items[i].ind >= depth) {
    const it = items[i];
    if (it.ind > depth) { const sub = buildList(items, i, it.ind); html = html.replace(/<\/li>$/, sub.html + '</li>'); i = sub.next; continue; }
    html += `<li${it.chk !== null ? ` data-done="${it.chk}"` : ''}>${inline(it.text) || '<br>'}</li>`;
    i++;
    if (i < items.length && items[i].ind === depth && (items[i].ord !== first.ord || (items[i].chk !== null) !== (first.chk !== null))) break;
  }
  html += `</${tag}>`;
  return { html, next: i };
}

// ---------- HTML → Markdown ----------
function inl(node) {
  let s = '';
  node.childNodes.forEach(n => {
    if (n.nodeType === 3) { s += n.nodeValue.replace(/\u00a0/g, ' ').replace(/\u200b/g, '').replace(/\n/g, ' '); return; }
    if (n.nodeType !== 1) return;
    const t = n.tagName, c = () => inl(n);
    if (t === 'BR') s += '\n';
    else if (t === 'B' || t === 'STRONG') { const x = c(); s += x.trim() ? `**${x}**` : x; }
    else if (t === 'I' || t === 'EM') { const x = c(); s += x.trim() ? `*${x}*` : x; }
    else if (t === 'U') s += n.dataset.k ? `<u k=${n.dataset.k}>${c()}</u>` : `<u>${c()}</u>`;
    else if (t === 'MARK') { const k = n.dataset.k || 'y'; s += k === 'y' ? `==${c()}==` : `<mark k=${k}>${c()}</mark>`; }
    else if (t === 'SPAN' && n.classList.contains('kc-ring')) s += `<ring k=${n.dataset.k || 'red'}>${c()}</ring>`;
    else if (t === 'S' || t === 'STRIKE' || t === 'DEL') s += `~~${c()}~~`;
    else if (t === 'CODE') s += '`' + n.textContent + '`';
    else if (t === 'IMG') s += n.dataset.kcimg ? `![${n.alt || ''}](kc-bild:${n.dataset.kcimg})` : (/^https?:/.test(n.getAttribute('src') || '') ? `![${n.alt || ''}](${n.getAttribute('src')})` : '');
    else if (t === 'A' && n.dataset.att) s += `[${n.textContent.replace(/[\[\]]/g, '')}](kc-fil:${n.dataset.att})`;
    else if (t === 'SPAN' && n.dataset.aud) s += `[${(n.querySelector('small')?.textContent || 'Inspelning').replace(/[\[\]]/g, '')}](kc-ljud:${n.dataset.aud})`;
    else if (t === 'SPAN' && n.classList.contains('kc-tc')) { const nx = n.nextSibling, ns = nx?.nodeType === 3 ? nx.nodeValue.replace(/\u200b/g, '') : null; s += n.textContent + (!nx || (ns !== null && (!ns || /^[\s\u00a0,.;!?)]/.test(ns))) ? '' : ' '); }
    else if (t === 'SPAN' && n.classList.contains('kc-tag')) s += n.textContent;
    else if (t === 'A') { if (n.dataset.wl) s += `[[${n.dataset.wl}]]`; else { const h = n.getAttribute('href') || '', x = c(); s += h && h !== x ? `[${x}](${h})` : x; } }
    else if (t === 'SPAN' && n.classList.contains('kc-chip')) s += n.textContent;
    else s += c();
  });
  return s;
}
function listMd(el, depth) {
  const out = [];
  let n = el.tagName === 'OL' && el.start > 1 ? el.start : 1;
  const chk = el.classList.contains('chk');
  [...el.children].forEach(li => {
    // Webbläsaren lägger ibland en indragen lista direkt i listan i stället för i punkten ovanför.
    if (li.tagName === 'UL' || li.tagName === 'OL') { out.push(listMd(li, depth + 1)); return; }
    if (li.tagName !== 'LI') return;
    const sub = [...li.children].filter(x => x.tagName === 'UL' || x.tagName === 'OL');
    const clone = li.cloneNode(true); clone.querySelectorAll(':scope > ul, :scope > ol').forEach(x => x.remove());
    const pre = '  '.repeat(depth) + (el.tagName === 'OL' ? `${n++}. ` : '- ') + (chk || li.dataset.done !== undefined ? `[${li.dataset.done === '1' ? 'x' : ' '}] ` : '');
    out.push(pre + inl(clone).replace(/\n+/g, ' ').trim());
    sub.forEach(s => out.push(listMd(s, depth + 1)));
  });
  return out.filter(Boolean).join('\n');
}
export function htmlToMd(root) {
  const out = [];
  const BLK = /^(P|H\d|UL|OL|DIV|TABLE|PRE|BLOCKQUOTE|FIGURE|HR)$/;
  const block = n => {
    if (n.nodeType === 3) { if (n.nodeValue.trim()) out.push(n.nodeValue.trim()); return; }
    if (n.nodeType !== 1) return;
    const t = n.tagName;
    // Webbläsaren lägger ibland listor inuti stycken: dela upp i stycke – lista – stycke.
    if (/^(P|H[1-6]|DIV)$/.test(t) && !n.classList.length && [...n.children].some(c => BLK.test(c.tagName))) {
      let run = null;
      const end = () => { if (run) { block(run); run = null; } };
      [...n.childNodes].forEach(c => { if (c.nodeType === 1 && BLK.test(c.tagName)) { end(); block(c); } else { (run ||= document.createElement(t === 'DIV' ? 'P' : t)).appendChild(c.cloneNode(true)); } });
      end(); return;
    }
    if (/^H[1-6]$/.test(t)) out.push('#'.repeat(Math.min(3, +t[1])) + ' ' + inl(n).replace(/\n+/g, ' ').trim());
    else if (t === 'UL' || t === 'OL') out.push(listMd(n, 0));
    else if (t === 'BLOCKQUOTE') out.push(inl(n).split('\n').map(x => '> ' + x).join('\n'));
    else if (t === 'PRE') out.push('```' + (/^\w+$/.test(n.dataset.lang || '') ? n.dataset.lang : '') + '\n' + n.textContent.replace(/\n$/, '') + '\n```');
    else if (t === 'HR') out.push('---');
    else if (t === 'FIGURE' && n.classList.contains('kc-pdf')) { if (n.dataset.json) out.push('```kcpdf\n' + n.dataset.json + '\n```'); }
    else if (t === 'FIGURE' && n.classList.contains('kc-draw')) { const j = n.dataset.json; if (j && j.length > 20) out.push('```ritning\n' + j + '\n```'); }
    else if (t === 'TABLE') {
      const rows = [...n.querySelectorAll('tr')].map(r => [...r.children].map(c => inl(c).replace(/\|/g, '\\|').replace(/\n+/g, ' ').trim()));
      if (rows.length) { const w = Math.max(...rows.map(r => r.length)); const fix = r => '| ' + [...r, ...Array(w - r.length).fill('')].join(' | ') + ' |'; out.push([fix(rows[0]), '| ' + Array(w).fill('---').join(' | ') + ' |', ...rows.slice(1).map(fix)].join('\n')); }
    }
    else { const x = inl(n).replace(/\n{3,}/g, '\n\n').trim(); out.push(x); }
  };
  root.childNodes.forEach(block);
  // Tomma stycken blir luft, men aldrig mer än en tom rad.
  return out.join('\n\n').replace(/\n{3,}/g, '\n\n').replace(/^\s+|\n+$/g, '') + '\n';
}
/** Titeln är första raden, som i Apple Notes. */
export function titleOf(md) {
  const l = String(md || '').split('\n').find(x => x.trim() && !/^```/.test(x)) || '';
  return l.replace(/^#{1,3}\s+|^[-*+]\s+(\[[ xX]\]\s+)?|^>\s*/g, '').replace(/[*_~`]|<\/?u>/g, '').replace(/\[\[([^\]]+)\]\]/g, '$1').trim().slice(0, 100) || 'Ny anteckning';
}
