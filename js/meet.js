/* Videolänken till en händelse: skapa den säkert, visa den och kopiera den. */
const wait = ms => new Promise(r => setTimeout(r, ms));
export const shortUrl = u => String(u || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

/** Ger Meet-länken till en ny händelse. `link` är det addEvent svarade; är den tom läggs Meet till på händelsen i efterhand. */
export async function ensureMeet(api, { calendarId, id, start, src }, link = '', pause = 900) {
  if (link) return link;
  const more = () => api('eventMore', { calendarId, id, start }, false, src);
  let m = await more();
  for (let i = 0; !m?.found && i < 2; i++) { await wait(pause); m = await more(); }
  if (!m?.found) throw new Error('hittar inte händelsen');
  if (m.meet) return m.meet;
  const r = await api('addMeet', { calendarId, eventId: m.eventId }, true, src);
  if (r?.meet) return r.meet;
  for (let i = 0; i < 4; i++) { await wait(pause); m = await more(); if (m?.meet) return m.meet; }
  throw new Error('Google gav ingen länk');
}

/** Kopierar text. Reservvägen behövs när urklippet är spärrat i webbvyn. */
export async function copyText(text, near = document.body) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; near.appendChild(t); t.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch {}
  t.remove(); return ok;
}
