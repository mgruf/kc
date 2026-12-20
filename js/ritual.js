/* KC – morgon och kväll, livsområden och läslista.
   Planera dagen: Claude föreslår tidsblock i den lediga tiden (du väljer vilka som läggs in).
   Avsluta dagen: det som blev kvar flyttas med ett klick per rad, eller allt till imorgon. */
import { S, api, $, esc, toast, refresh, emit, ymd, addDays, todayStr, hhmm, dayLabel, tasks, events, evOnDay, cleanTitle, modeCls, isFire, isLate, deadlineOf, sources } from './core.js';
import { ask as askClaude } from './claude.js';
import { toggleDone } from './ui.js';
import { icon } from './icons.js';

/** Ledig tid idag från nu till 18 (minst 30 min), mellan icke-heldagshändelser. */
export function freeSlots(day = todayStr(), from = new Date(), endH = 18) {
  const d0 = new Date(day + 'T00:00:00'), end = new Date(d0); end.setHours(endH, 0, 0, 0);
  let cur = new Date(Math.max(from, new Date(d0.getTime() + 8 * 36e5)));
  cur.setMinutes(Math.ceil(cur.getMinutes() / 15) * 15, 0, 0);
  const evs = events().filter(e => !e.allDay && evOnDay(e, day) && modeCls(e.mode) !== null).map(e => [new Date(e.start), new Date(e.end)]).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [s, e] of evs) { if (s > cur && (s - cur) >= 30 * 6e4) out.push([new Date(cur), s]); if (e > cur) cur = e; }
  if (end > cur && (end - cur) >= 30 * 6e4) out.push([cur, end]);
  return out;
}

export function planDay() {
  const t = todayStr();
  const slots = freeSlots().map(([a, b]) => `${hhmm(a.toISOString())}–${hhmm(b.toISOString())}`).join(', ') || 'ingen ledig tid kvar idag';
  const list = tasks().filter(x => !S.done[x.id] && modeCls(x.mode) !== null && ((x.due && x.due <= t) || isFire(x) || deadlineOf(x)))
    .slice(0, 25).map(x => `- ${cleanTitle(x.title)}${deadlineOf(x) ? ' (deadline ' + deadlineOf(x) + ')' : ''}${x.due ? ' (start ' + x.due + ')' : ''}${/Tid:\s*\S+/i.exec(x.notes || '')?.[0] ? ' ' + /Tid:\s*\S+(\s*\S+)?/i.exec(x.notes)[0] : ''}`).join('\n');
  askClaude(`Planera resten av min dag. Ledig tid: ${slots}.\nUppgifter att välja bland:\n${list || '(inga)'}\n\nVälj högst fyra som är viktigast (deadline först) och lägg dem som tidsblock (type event) i den lediga tiden, med rimlig längd. Lägg inget över möten. Skriv först två–tre rader om varför.`, 'Planera dagen');
}

let END = null;
export function endDay() {
  const t = todayStr(), tm = ymd(addDays(new Date(), 1));
  const nextMon = ymd(addDays(new Date(), ((8 - new Date().getDay()) % 7) || 7));
  const left = () => tasks().filter(x => !S.done[x.id] && x.due && x.due <= t && modeCls(x.mode) !== null);
  const doneToday = () => (S.data?.doneTasks || []).filter(x => String(x.completed || '').slice(0, 10) === t).length + Object.values(S.done).filter(Boolean).length;
  if (!END) {
    document.body.insertAdjacentHTML('beforeend', '<dialog id="endDlg" class="sheet"><div id="endBody"></div></dialog>');
    END = $('#endDlg');
    END.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.close != null) return END.close();
      const move = async (x, due) => { x.pending = true; draw(); try { await api('updateTask', { listId: x.listId, taskId: x.id, due }, true, x._src); x.due = due || null; } catch (err) { toast('Gick inte – ' + err.message); } x.pending = false; };
      if (b.dataset.all != null) { for (const x of left()) await move(x, tm); toast('Allt kvar flyttat till imorgon'); END.close(); return refresh(); }
      const id = b.closest('[data-id]')?.dataset.id, x = tasks().find(y => y.id === id); if (!x) return;
      if (b.dataset.do === 'klar') { await toggleDone(id); draw(); return; }
      await move(x, b.dataset.do === 'imorgon' ? tm : b.dataset.do === 'mandag' ? nextMon : ''); draw(); emit('render');
    });
  }
  const draw = () => {
    const l = left();
    $('#endBody').innerHTML = `<h2 class="end-h">Avsluta dagen</h2>
      <p class="end-s">${doneToday()} klara idag. ${l.length ? `${l.length} kvar – välj vad som händer med dem.` : 'Inget kvar. Bra jobbat – stäng locket.'}</p>
      <div class="end-list">${l.map(x => `<div class="end-r ${x.pending ? 'pending' : ''}" data-id="${esc(x.id)}"><div class="end-t"><b>${esc(cleanTitle(x.title))}</b><small>${esc(x.due < t ? 'sedan ' + dayLabel(x.due).toLowerCase() : 'idag')}${deadlineOf(x) ? ' · deadline ' + esc(dayLabel(deadlineOf(x)).toLowerCase()) : ''}</small></div>
        <div class="end-b"><button data-do="klar" title="Klar">${icon('done', 15)}</button><button data-do="imorgon">Imorgon</button><button data-do="mandag">Måndag</button><button data-do="utan" title="Ta bort datumet">Inget datum</button></div></div>`).join('')}</div>
      <div class="actions">${l.length ? '<button class="ghost" data-all>Flytta allt till imorgon</button>' : ''}<span class="spacer"></span><button class="solid" data-close>Klar</button></div>
      <p class="end-n">Kvällsfråga: vad är det viktigaste imorgon? Skriv det i fångstfältet med "imorgon".</p>`;
  };
  draw(); END.showModal();
}

/** Livsområde = Projekt-rad med Läge privat, sparad på det privata kontot. */
export async function addArea(name) {
  const priv = sources().find(s => s.id === 'privat');
  if (!priv) { toast('Koppla det privata kontot först – livsområden sparas där'); return; }
  name = name || prompt('Nytt livsområde (t.ex. Familj, Hus, Ekonomi, Hälsa, Vänner):'); if (!name) return;
  const tag = '#' + name.trim().toUpperCase().replace(/[^0-9A-ZÅÄÖ]+/g, '-').replace(/^-|-$/g, '');
  try { await api('saveRow', { collection: 'Projekt', values: { 'Tagg': tag, 'Namn': name.trim(), 'Läge': 'privat', 'Fas': 'Utveckling' } }, true, 'privat'); toast(`${name} tillagt – tagga uppgifter med ${tag}`); refresh(); }
  catch (e) { toast('Kunde inte spara – ' + e.message); }
}

/** Läslista: #/las?u=<adress>&t=<titel> (från iPhone-genvägen "Läs senare") sparar i Tasks-listan "Läsa". */
export async function readLater(url, title) {
  const src = sources().find(s => s.id === 'privat') ? 'privat' : 'jobb';
  try { const r = await api('readLater', { url, title: title || '' }, true, src); toast('Sparad i läslistan' + (r.title ? ' · ' + r.title : '')); refresh(); }
  catch (e) { toast('Kunde inte spara i läslistan – ' + e.message); }
}
let prevHash = location.hash;
addEventListener('hashchange', e => { try { prevHash = new URL(e.oldURL).hash; } catch {} });
export function handleShareRoute() {
  // kc://ny (genvägen med + i iPhone-dockan) och #/ny: Snabbval ovanpå sidan man var på.
  if (/^#\/ny\/?(\?|$)/.test(location.hash)) {
    history.replaceState(null, '', prevHash && !/^#\/ny/.test(prevHash) ? prevHash : '#/idag');
    import('./snabbval.js').then(m => m.openQuick()); return true;
  }
  const k = /^#\/koppla\?(.*)$/.exec(location.hash);
  if (k) {
    try { const list = JSON.parse(decodeURIComponent(escape(atob(new URLSearchParams(k[1]).get('d') || '')))); if (Array.isArray(list) && list.length && list.every(x => x.id && x.url)) { localStorage.setItem('kc_sources', JSON.stringify(list)); history.replaceState(null, '', '#/idag'); location.reload(); return true; } } catch {}
    history.replaceState(null, '', '#/idag'); toast('Kunde inte läsa kopplingen'); return true;
  }
  // Från MailPro och andra appar: kc://fanga?typ=uppgift|anteckning|las|titta|lyssna|kopa&titel=…&text=…&lank=…&kalla=…
  const fg = /^#\/fanga\?(.*)$/.exec(location.hash);
  if (fg) { history.replaceState(null, '', '#/inkorg'); captureFrom(new URLSearchParams(fg[1])); return true; }
  const m = /^#\/las\?(.*)$/.exec(location.hash); if (!m) return false;
  const q = new URLSearchParams(m[1]), u = q.get('u') || q.get('url') || '', f = q.get('f') || q.get('fack') || 'lasa';
  history.replaceState(null, '', '#/las/' + (['lasa', 'titta', 'lyssna', 'kopa'].includes(f) ? f : 'lasa'));
  if (/^https?:\/\//i.test(u)) import('./navet.js').then(n => n.saveLink(u, f, null, q.get('t') || '')).catch(e => toast('Kunde inte spara – ' + e.message));
  else toast('Ingen adress att spara');
  return true;
}

/** Sparar det som skickats till KC från en annan app. Länken tillbaka (t.ex. mailpro://thread/…) följer alltid med. */
export async function captureFrom(q) {
  const typ = (q.get('typ') || 'uppgift').toLowerCase(), titel = (q.get('titel') || q.get('title') || '').trim(), text = (q.get('text') || '').trim();
  const lank = (q.get('lank') || q.get('url') || '').trim(), kalla = (q.get('kalla') || '').trim();
  if (!titel && !text && !lank) return toast('Inget att spara');
  const src = (q.get('konto') === 'privat' && sources().some(s => s.id === 'privat')) ? 'privat' : (sources().find(s => !s.native && s.id === S.mode)?.id || sources().find(s => !s.native)?.id || 'jobb');
  const fack = { las: 'lasa', lasa: 'lasa', titta: 'titta', lyssna: 'lyssna', kopa: 'kopa', 'köpa': 'kopa' }[typ];
  try {
    if (fack && /^https?:\/\//i.test(lank)) { const n = await import('./navet.js'); await n.saveLink(lank, fack, src, titel, text); return; }
    const meta = [lank ? 'Länk: ' + lank : '', kalla ? 'Från: ' + kalla : '', typ === 'anteckning' ? 'Typ: anteckning' : ''].filter(Boolean);
    const inbox = (S.data?.taskLists || []).find(l => /INBOX|inkorg/i.test(l.title) && l._src === src);
    await api('addTask', { title: titel || text.split('\n')[0].slice(0, 120) || lank, notes: [text, ...meta].filter(Boolean).join('\n'), listId: inbox?.id || '' }, true, src);
    toast(typ === 'anteckning' ? 'Sparad i inkorgen som anteckning' : 'Sparad i inkorgen'); refresh();
  } catch (e) { toast('Kunde inte spara – ' + e.message); }
}
