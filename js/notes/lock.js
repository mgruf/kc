/* Låsta anteckningar som i Apple Notes: texten krypteras i webbläsaren (AES-GCM, nyckel från lösenordet via PBKDF2)
   innan den sparas, så Drive och KC:s lokala lager bara ser krypterad text. Titeln syns som vanligt.
   Ett lösenord för alla låsta anteckningar. Det hålls bara i minnet och glöms när man låser eller lämnar KC. */
import { pref, setPref } from '../ui.js';

const HEAD = '```kclock\n', TAIL = '\n```\n';
let PW = '';                                   // lösenordet för den här sessionen
let idleT = null;
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export const isLocked = md => String(md || '').startsWith(HEAD);
export const unlocked = () => !!PW;
export const hint = () => pref('kn_lockhint', '');
export const hasPassword = () => !!pref('kn_lockcheck', '');

async function keyFor(pw, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 210000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(text, pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(pw, salt), enc.encode(text)));
  return JSON.stringify({ v: 1, s: b64(salt), i: b64(iv), c: b64(ct) });
}
async function open(box, pw) {
  const o = JSON.parse(box);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.i) }, await keyFor(pw, unb64(o.s)), unb64(o.c));
  return dec.decode(pt);
}
const touch = () => { clearTimeout(idleT); idleT = setTimeout(lockAll, 15 * 60e3); };

/** Krypterar en anteckning med sessionens lösenord. */
export async function lock(md) { if (!PW) throw new Error('Inte upplåst'); touch(); return HEAD + btoa(await seal(md, PW)) + TAIL; }
/** Dekrypterar. Kastar om lösenordet är fel. */
export async function unlock(md, pw = PW) {
  const box = atob(String(md).slice(HEAD.length).replace(/\n```\s*$/, '').trim());
  const txt = await open(box, pw);
  PW = pw; touch();
  return txt;
}
/** Prövar ett lösenord mot kontrollen på den här enheten (finns ingen, godkänns det av anteckningen själv). */
export async function checkPassword(pw) {
  const c = pref('kn_lockcheck', ''); if (!c) return null;
  try { await open(c, pw); PW = pw; touch(); return true; } catch { return false; }
}
/** Första gången: välj lösenord och ledtråd. */
export async function setPassword(pw, h) { setPref('kn_lockcheck', await seal('kc', pw)); setPref('kn_lockhint', h || ''); PW = pw; touch(); }
export function lockAll() { PW = ''; clearTimeout(idleT); document.dispatchEvent(new CustomEvent('kn-locked')); }
addEventListener('pagehide', () => { PW = ''; });
