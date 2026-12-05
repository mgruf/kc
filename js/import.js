/* KC – import till Team: crewlistan (Excel) och skådespelare ur callsheets (PDF).
   Filerna läses i webbläsaren; inget sparas förrän man har valt rader och klickat Importera. */
let XLSX = null;
async function xlsxLib() { return XLSX ||= await import(/* @vite-ignore */ 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs'); }
const b64 = s => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, maj: 4, jun: 5, juni: 5, jul: 6, juli: 6, aug: 7, sep: 8, okt: 9, nov: 10, november: 10, dec: 11, oktober: 9, september: 8, augusti: 7 };
/** Bladnamn som "9 november" → sorteringsvärde (senast först). Övriga blad sist. */
function sheetDate(name) { const m = /^(\d{1,2})\s+([a-zåäö]+)/i.exec(String(name).trim()); if (!m) return -1; const mo = MONTHS[m[2].toLowerCase()] ?? MONTHS[m[2].toLowerCase().slice(0, 3)]; return mo == null ? -1 : mo * 40 + Number(m[1]); }

const DEPT = { PRODUCTION: 'Produktion', SCRIPT: 'Manus', 'CASTING DEPARTMENT': 'Casting', 'DIRECTOR & AD DEPARTMENT': 'Regi', 'CAMERA DEPARTMENT': 'Foto', 'SOUND DEPARTMENT': 'Ljud', 'ELECTRICAL DEPARTMENT': 'Ljus', 'HAIR & MAKE-UP DEPARTMENT': 'Mask', 'COSTUME DEPARTMENT': 'Kostym', 'LOCATION DEPARTMENT': 'Plats', 'PRODUCTION DESIGN': 'Scenografi', 'POST-PRODUCTION': 'Post' };
const dept = s => DEPT[s] || (/STUNT|SFX|VFX/.test(s) ? 'Stunt/SFX/VFX' : s.charAt(0) + s.slice(1).toLowerCase());

/** Läser en crewlista: kolumnerna Role, Name, Mobile, E-mail; avdelningar som rubrikrader med versaler. */
export function parseCrewSheet(rows) {
  const out = []; let d = '', started = false;
  rows.forEach(r => {
    const a = String(r[0] ?? '').trim(), b = String(r[1] ?? '').trim();
    if (/^role$/i.test(a) && /^name$/i.test(b)) { started = true; return; }
    if (!a) return;
    if (!b) { if (a === a.toUpperCase() && /[A-ZÅÄÖ]{3}/.test(a)) { d = dept(a); started = true; } return; }
    if (!started) return;
    if (/^(tbd|tba|-|\?)$/i.test(b)) return;
    const email = String(r[3] ?? '').trim().toLowerCase();
    out.push({ roll: a, name: b.replace(/\s+/g, ' '), phone: String(r[2] ?? '').trim(), email: /@/.test(email) ? email : '', avd: d });
  });
  return out;
}
export async function readCrewWorkbook(base64) {
  const X = await xlsxLib();
  const wb = X.read(b64(base64), { type: 'array' });
  const names = wb.SheetNames.slice();
  const sorted = names.slice().sort((x, y) => sheetDate(y) - sheetDate(x));
  const def = sheetDate(sorted[0]) >= 0 ? sorted[0] : names.find(n => /crew/i.test(n)) || names[0];
  const rowsOf = n => X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' });
  return { names, def, read: n => parseCrewSheet(rowsOf(n)) };
}

// ---------- skådespelare ur callsheets ----------
let pdfjs = null;
async function pdfLib() {
  if (pdfjs) return pdfjs;
  const v = '4.10.38';
  pdfjs = await import(/* @vite-ignore */ `https://cdn.jsdelivr.net/npm/pdfjs-dist@${v}/build/pdf.min.mjs`);
  pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${v}/build/pdf.worker.min.mjs`;
  return pdfjs;
}
export async function pdfAllItems(bytes, L0) {
  const L = L0 || await pdfLib();
  const doc = await L.getDocument({ data: bytes }).promise;
  const out = [];
  for (let i = 1; i <= Math.min(doc.numPages, 4); i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    tc.items.filter(t => String(t.str).trim()).forEach(t => out.push({ p: i, x: t.transform[4], y: t.transform[5], w: t.width, s: String(t.str).trim() }));
  }
  return out;
}
/** Castlistan i ett callsheet: rubrikraden KARAKTÄR / NAMN (eller CHARACTER / NAME), rader tills nästa sektion. */
export function parseCastItems(items) {
  const out = [];
  const heads = items.filter(i => /^(karaktär|character|roll)$/i.test(i.s));
  heads.forEach(h => {
    const nm = items.find(i => i.p === h.p && Math.abs(i.y - h.y) < 3 && /^(namn|name|skådespelare|actor)$/i.test(i.s) && i.x > h.x);
    if (!nm) return;
    const right = items.filter(i => i.p === h.p && Math.abs(i.y - h.y) < 3 && i.x > nm.x + 10).map(i => i.x).sort((a, b) => a - b)[0] || nm.x + 120;
    const stop = items.filter(i => i.p === h.p && i.y < h.y - 3 && /^(statister|extras|fordon|vehicles|allmän|crew)/i.test(i.s)).map(i => i.y).sort((a, b) => b - a)[0] ?? -1;
    const body = items.filter(i => i.p === h.p && i.y < h.y - 3 && i.y > stop + 3);
    const ys = [...new Set(body.map(i => Math.round(i.y)))].sort((a, b) => b - a);
    ys.forEach(y => {
      const row = body.filter(i => Math.abs(i.y - y) < 2.5);
      const code = row.find(i => i.x < h.x - 4 && /^[A-ZÅÄÖ0-9]{1,6}$/.test(i.s));
      if (!code) return;
      const ch = row.filter(i => i.x >= h.x - 4 && i.x < nm.x - 4).map(i => i.s).join(' ').trim();
      const an = row.filter(i => i.x >= nm.x - 4 && i.x < right - 4).map(i => i.s).join(' ').trim();
      if (an && !/^(tbd|tba|-)$/i.test(an)) out.push({ code: code.s, role: ch, actor: an });
    });
  });
  return out;
}
export async function castFromPdf(base64, L) { return parseCastItems(await pdfAllItems(b64(base64), L)); }
