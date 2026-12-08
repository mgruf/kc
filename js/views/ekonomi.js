/* EKONOMI – privat. Första versionen: bevakningslista med aktiekurser (fördröjda, från Yahoo Finance via det
   privata kontot). Konton, budget och räkningar kommer när Mathias gett underlag. Inget sparas på jobbkontot. */
import { S, esc, sources, relTime } from '../core.js';
import { head } from '../ui.js';
import { icon } from '../icons.js';
import { watchlist, setWatchlist, quotes } from '../navet.js';

const fmt = (n, cur) => n == null ? '–' : new Intl.NumberFormat('sv-SE', { minimumFractionDigits: n < 100 ? 2 : 1, maximumFractionDigits: n < 100 ? 2 : 1 }).format(n) + (cur ? ' ' + (cur === 'SEK' ? 'kr' : cur) : '');
function spark(s) {
  if (!s || s.length < 2) return '';
  const lo = Math.min(...s), hi = Math.max(...s), w = 72, h = 24, d = hi - lo || 1;
  const pts = s.map((v, i) => `${(i / (s.length - 1) * w).toFixed(1)},${(h - (v - lo) / d * h).toFixed(1)}`).join(' ');
  return `<svg class="ek-sp" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

export function render(el) {
  const priv = sources().some(s => s.id === 'privat');
  if (!priv) {
    el.innerHTML = `<div class="os mp bento">${head('Ekonomi', 'Privat')}<div class="mp-empty">${icon('chart', 20)}<span>Ekonomin ligger bara på ditt privata konto. Koppla den privata källan under kugghjulet först.</span></div></div>`;
    return;
  }
  const wl = watchlist(), q = quotes();
  const rows = wl.map(sym => {
    const x = q.list.find(r => r.symbol === sym);
    if (!x) return `<div class="ek-row"><div class="ek-n"><b>${esc(sym)}</b><span>${q.loading ? 'Hämtar …' : ''}</span></div><span></span><span></span><button class="qb icon sm" data-rm="${esc(sym)}" aria-label="Ta bort ${esc(sym)}">${icon('x', 13)}</button></div>`;
    if (x.error) return `<div class="ek-row"><div class="ek-n"><b>${esc(sym)}</b><span>${esc(x.error)}</span></div><span></span><span></span><button class="qb icon sm" data-rm="${esc(sym)}" aria-label="Ta bort ${esc(sym)}">${icon('x', 13)}</button></div>`;
    const ch = x.prev ? (x.price - x.prev) / x.prev * 100 : null;
    const dir = ch == null ? '' : ch > 0.05 ? 'up' : ch < -0.05 ? 'down' : '';
    return `<div class="ek-row ${dir}"><div class="ek-n"><b>${esc(x.name)}</b><span>${esc(x.symbol)}${x.time ? ' · ' + esc(relTime(x.time)) : ''}</span></div>
      <span class="ek-spw">${spark(x.series)}</span>
      <div class="ek-p"><b class="num">${fmt(x.price, x.currency)}</b><span class="ek-ch">${ch == null ? '' : (ch > 0 ? '+' : '') + ch.toFixed(2).replace('.', ',') + ' %'}</span></div>
      <button class="qb icon sm" data-rm="${esc(sym)}" aria-label="Ta bort ${esc(x.name)}">${icon('x', 13)}</button></div>`;
  }).join('');
  const err = q.error && q.error !== 'privat' ? (/okänd action/.test(q.error) ? 'Kurserna behöver den nya backend-koden på det privata kontot.' : 'Kunde inte hämta kurserna: ' + q.error) : '';
  el.innerHTML = `<div class="os mp bento ek">${head('Ekonomi', 'Privat, bara på ditt privata konto')}
    <div class="ek-grid">
      <section class="bt ek-watch"><header class="mp-h"><span class="mp-ic">${icon('chart', 15)}</span><h3>Bevakning</h3>${wl.length ? `<span class="mp-n">${wl.length}</span>` : ''}<span class="sp"></span><span class="mp-hint">Fördröjda kurser</span></header>
        <div class="bt-b">${rows || `<div class="mp-empty">${icon('chart', 20)}<span>Lägg till aktier, fonder eller index du vill följa.</span></div>`}
        ${err ? `<p class="ek-err">${esc(err)}</p>` : ''}
        <form class="ek-add" data-add><input name="s" placeholder="Symbol, t.ex. VOLV-B.ST, INVE-B.ST eller AAPL" autocomplete="off" autocapitalize="characters" aria-label="Symbol att bevaka"><button class="btn">Lägg till</button></form>
        <p class="ek-hint">Symbolerna är Yahoo Finance-koder. Svenska aktier slutar på .ST.</p></div></section>
      <section class="bt ek-next"><header class="mp-h"><span class="mp-ic">${icon('folder', 15)}</span><h3>Det här kommer</h3></header>
        <div class="bt-b"><p class="ek-p2">Konton, budget, räkningar och sparande, när du har gett mig underlag. Ekonomifilerna som flyttas till kanon kan kopplas hit.</p></div></section>
    </div></div>`;
  el.querySelector('[data-add]').onsubmit = e => {
    e.preventDefault();
    const s = String(e.target.s.value || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!s || wl.includes(s)) return;
    setWatchlist([...wl, s]);
  };
  el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => setWatchlist(wl.filter(x => x !== b.dataset.rm)));
}
export function context() {
  const q = quotes();
  return `Min ekonomi (privat). Bevakning: ${q.list.map(x => `${x.name} ${x.price} ${x.currency}`).join('; ') || watchlist().join(', ') || 'tom'}.`;
}
