/* KC – Beeper: meddelanden från WhatsApp, Messenger, Instagram, iMessage/SMS, Google Chat m.fl.
   Läses från Beeper Desktops lokala API (http://localhost:23373) på Macen där Beeper körs.
   Token skapas i Beeper → Settings → Integrations → Approved connections och sparas bara i den här webbläsaren.
   Bara olästa chattar i primära inkorgen räknas: det är meddelanden, inte notiser. */
import { S, api, store, emit, toast, refresh } from './core.js';

const BASE = () => store.get('beeper_url', 'http://localhost:23373');
export const beeperToken = () => store.get('beeper_token', '');
export const setBeeperToken = t => { store.set('beeper_token', String(t || '').trim()); state.t = 0; state.error = ''; emit('render'); };
/** Bara på Mac (där Beeper Desktop kan köras), eller om en token redan finns. */
export const beeperPossible = () => !!beeperToken() || /Mac/i.test(navigator.platform || navigator.userAgent) && !/iPhone|iPad/i.test(navigator.userAgent) && navigator.maxTouchPoints < 2;

const NET = {
  whatsapp: { label: 'WhatsApp', c: '#25D366' }, instagram: { label: 'Instagram', c: '#E1306C' },
  facebook: { label: 'Messenger', c: '#0A7CFF' }, messenger: { label: 'Messenger', c: '#0A7CFF' },
  imessage: { label: 'iMessage', c: '#34C759' }, googlechat: { label: 'Google Chat', c: '#1A73E8' },
  gchat: { label: 'Google Chat', c: '#1A73E8' }, signal: { label: 'Signal', c: '#3A76F0' },
  telegram: { label: 'Telegram', c: '#2AABEE' }, slack: { label: 'Slack', c: '#611F69' },
  linkedin: { label: 'LinkedIn', c: '#0A66C2' }, discord: { label: 'Discord', c: '#5865F2' },
  googlemessages: { label: 'SMS', c: '#1A73E8' }, sms: { label: 'SMS', c: '#34C759' },
};
/** Nätverk ur kontots id, t.ex. "whatsapp.4670…", "instagramgo.1140…", "imessage_a0fd…". */
export function netOf(c) {
  const raw = String(c.network || c.accountID || '').toLowerCase();
  const k = Object.keys(NET).find(x => raw.replace(/[^a-z]/g, '').startsWith(x)) || '';
  return NET[k] || { label: c.network || 'Beeper', c: '#8E8E93' };
}

const LS = 'kc_beeper';
const state = { t: 0, loading: false, error: '', chats: (() => { try { return JSON.parse(localStorage.getItem(LS) || '[]'); } catch { return []; } })() };
const TTL = 60e3;

async function call(path, opt = {}) {
  const tok = beeperToken(); if (!tok) throw new Error('token');
  const r = await fetch(BASE() + path, { ...opt, headers: { Authorization: 'Bearer ' + tok, ...(opt.body ? { 'Content-Type': 'application/json' } : {}) } });
  if (r.status === 401) throw new Error('token');
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.status === 204 ? {} : r.json();
}
const clean = s => String(s || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
function snippetOf(m) {
  if (!m) return '';
  const t = clean(m.text);
  if (t) return t;
  const a = (m.attachments || [])[0];
  return a ? ({ img: 'Bild', video: 'Video', audio: 'Röstmeddelande' }[a.type] || 'Bilaga') : '';
}

/** Olästa chattar (primär inkorg, ej tystade). Returnerar cachat direkt och ritar om när färskt finns. */
export function beeperChats() {
  if (beeperToken() && !state.loading && Date.now() - state.t > TTL) load();
  return state.chats;
}
export const beeperState = () => ({ loading: state.loading && !state.chats.length, error: state.error, connected: !!beeperToken() });

async function load() {
  state.loading = true;
  try {
    const r = await call('/v1/chats/search?unreadOnly=true&inbox=primary&includeMuted=false&limit=50');
    const chats = (r.items || []).filter(c => (c.unreadCount || 0) > 0 || c.isMarkedUnread);
    // Senaste olästa meddelandet per chatt (avsändare, text, id) – parallellt men bara för de 25 nyaste.
    const out = await Promise.all(chats.slice(0, 25).map(async c => {
      let last = null;
      try { const m = await call(`/v1/chats/${encodeURIComponent(c.id)}/messages`); last = (m.items || []).filter(x => !x.isSender && !x.isHidden && !x.isDeleted).sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)))[0]; } catch {}
      const n = netOf(c);
      return { id: c.id, local: c.localChatID || '', title: c.title || last?.senderName || 'Okänd', type: c.type, net: n.label, color: n.c,
        unread: c.unreadCount || 1, date: last?.timestamp || c.lastActivity, from: c.type === 'group' ? (last?.senderName || '') : '',
        text: snippetOf(last).slice(0, 220), msgId: last?.id || '', accountID: c.accountID };
    }));
    state.chats = out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    state.error = '';
    try { localStorage.setItem(LS, JSON.stringify(state.chats)); } catch {}
  } catch (e) {
    state.error = e.message === 'token' ? 'token' : /Failed to fetch|NetworkError|Load failed/i.test(e.message) ? 'offline' : e.message;
  } finally { state.loading = false; state.t = Date.now(); emit('render'); }
}
export function reloadBeeper() { state.t = 0; beeperChats(); }

/** Markera chatten som läst (avsändaren kan se det). */
export async function beeperRead(id) {
  const i = state.chats.findIndex(c => c.id === id); const c = state.chats[i];
  if (i >= 0) { state.chats.splice(i, 1); emit('render'); }
  try { await call(`/v1/chats/${encodeURIComponent(id)}/read`, { method: 'POST', body: JSON.stringify(c?.msgId ? { messageID: c.msgId } : {}) }); toast('Markerad som läst'); }
  catch (e) { if (c) state.chats.splice(i, 0, c); emit('render'); toast('Gick inte – ' + (e.message === 'token' ? 'kontrollera Beeper-token' : e.message)); }
}
/** Öppna Beeper på chatten (och meddelandet). */
export async function beeperOpen(id) {
  const c = state.chats.find(x => x.id === id);
  try { await call('/v1/focus', { method: 'POST', body: JSON.stringify({ chatID: id, ...(c?.msgId ? { messageID: c.msgId } : {}) }) }); }
  catch (e) { toast('Kunde inte öppna Beeper – ' + e.message); }
}

/** Inkorgslistan att lägga nya uppgifter i: privat konto för meddelanden, jobb för jobbmejl. */
export function inboxListFor(src) {
  const lists = (S.data?.taskLists || []);
  const pick = s => lists.filter(l => l._src === s).find(l => /INBOX|inkorg/i.test(l.title)) || null;
  const l = pick(src) || pick('jobb') || pick('privat') || lists.find(l => l._src === src) || lists[0];
  return l ? { list: l, src: l._src || src } : null;
}
export async function addInboxTask(title, notes, src) {
  const t = inboxListFor(src); if (!t) { toast('Hittar ingen inkorgslista'); return false; }
  try { await api('addTask', { title: title.slice(0, 200), notes, due: '', listId: t.list.id }, true, t.src); toast('Uppgift skapad i inkorgen'); refresh(); return true; }
  catch (e) { toast('Gick inte – ' + e.message); return false; }
}
/** Gör en uppgift av en chatt. Länken tillbaka öppnar Beeper på rätt chatt via KC. */
export function beeperTask(id) {
  const c = state.chats.find(x => x.id === id); if (!c) return;
  const who = c.type === 'group' && c.from ? `${c.from} i ${c.title}` : c.title;
  const notes = [`${c.net} från ${who}:`, c.text ? `"${c.text}"` : '', `Beeper: ${c.id}`].filter(Boolean).join('\n');
  return addInboxTask(`Svara ${c.title}${c.text ? ': ' + c.text.slice(0, 60) : ''}`, notes, S.raw?.privat ? 'privat' : 'jobb');
}
