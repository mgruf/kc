// KC: sidan hämtas alltid färsk när nätet finns (så att alla moduler är samma version),
// och sparas så att KC öppnas även utan nät. Data hämtas alltid av appen själv.
const V = 'kc-v176';
// js/vendor/pdfjs-* och pdf-lib-* (2 MB) står inte i listan: de hämtas och sparas första gången en PDF öppnas.
const SHELL = ['./', 'index.html', 'quotes.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-512.png', 'icons/icon-180.png',
  'css/base.css', 'css/views.css', 'css/kalender.css', 'css/produktion.css', 'css/samling.css', 'css/dashboard.css', 'css/uppgifter.css', 'css/manus.css', 'css/mote.css', 'css/vecka.css', 'css/mall.css', 'css/callsheet.css', 'css/plan.css', 'css/plan-app.css', 'css/plan-skin.css', 'css/skin.css', 'css/rum.css', 'css/enhet.css', 'css/inbox.css', 'css/bento.css', 'css/v3.css', 'css/mac.css', 'css/handelse.css', 'css/kalender-mac.css', 'css/anteckningar-mobil.css', 'css/mobil.css', 'css/vader.css', 'plan.html', 'plan2.html', 'css/plan2.css', 'js/plan2/app.js', 'js/plan2/io.js', 'js/plan2/uppgift.js', 'js/plan-engine.js', 'js/plan-new.js', 'js/plan/app.js', 'js/plan/tidy.js', 'js/dpr-pdf.js', 'js/import.js', 'js/plan/jspdf.umd.min.js',
  'js/flera.js', 'js/views/handelse.js', 'js/views/kaldelar.js', 'js/kaltid.js', 'js/nyttprojekt.js', 'js/mob/valj.js', 'js/mob/bas.js', 'js/mac/uppg.js', 'js/mac/palett.js', 'js/mac/idag.js', 'js/mob/ikon.js', 'js/mob/data.js', 'js/mob/tolka.js', 'js/mob/ny.js', 'js/mob/idag.js', 'js/mob/inkorg.js', 'js/mob/uppgifter.js', 'js/mob/listor.js', 'js/mob/kalender.js', 'js/mob/sok.js', 'js/mob/claude.js', 'js/assist.js',
  'js/core.js', 'js/vader.js', 'js/sol.js', 'js/person.js', 'js/meet.js', 'js/beslut.js', 'js/beslut-ui.js', 'js/synk.js', 'js/ui.js', 'js/utseende.js', 'js/installningar.js', 'js/views/mer.js', 'js/drive.js', 'js/notify.js', 'js/paminn.js', 'js/vanor.js', 'js/navet.js', 'js/beeper.js', 'js/main.js', 'js/icons.js', 'js/claude.js', 'js/inline.js', 'js/ritual.js', 'js/capture.js', 'js/meny.js', 'js/search.js', 'js/snabbval.js', 'js/quickparse.js', 'js/recur.js',
  'js/views/idag.js', 'js/views/inkorg.js', 'js/views/las.js', 'js/views/ekonomi.js', 'js/views/hjarnan.js', 'js/views/kalender.js', 'js/views/uppgifter.js', 'js/views/anteckningar.js', 'js/notes/app.js', 'js/notes/editor.js', 'js/notes/draw.js', 'js/notes/annotate.js', 'js/notes/md.js', 'js/notes/lock.js', 'js/notes/tc.js', 'js/notes/pdfnotes.js', 'js/notes/pdftext.js', 'js/notes/outline.js', 'js/notes/para.js', 'js/notes/store.js', 'js/notes/mobil.js', 'js/vendor/readability.js', 'js/views/personer.js',
  'js/views/projekt.js', 'js/views/lage.js', 'js/lage.js', 'js/views/taggar.js', 'js/keys.js', 'js/views/produktion.js', 'js/views/samling.js', 'js/views/horisont.js', 'js/views/manus.js', 'js/views/team.js', 'js/views/mote.js', 'js/kopplat.js', 'js/mejl.js', 'js/triage.js', 'js/tasktriage.js', 'js/plan.js', 'js/views/vecka.js', 'js/views/mall.js', 'js/views/callsheet.js', 'js/views/rek.js', 'js/views/plan.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;   // Apps Script, väder och typsnitt går direkt
  e.respondWith((async () => {
    const c = await caches.open(V);
    try {
      const r = await Promise.race([fetch(e.request, { cache: 'no-cache' }), new Promise((_, rej) => setTimeout(() => rej(new Error('långsamt')), 4000))]);
      if (r.ok) c.put(e.request, r.clone());
      return r;
    } catch {
      return (await c.match(e.request)) || (await c.match('index.html')) || Response.error();
    }
  })());
});
