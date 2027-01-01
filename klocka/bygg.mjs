// Bygger Klocka.gs av KC:s egen kod. Kör: node klocka/bygg.mjs [ut-fil]   (kräver esbuild: npm i --no-save esbuild)
// Kör om den när js/core.js, js/mob/data.js, js/capture.js, js/quickparse.js eller js/recur.js ändrats så att klockan påverkas.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('.', import.meta.url)), ut = process.argv[2] || dir + 'Klocka.gs';
// Det som ritar på skärmen behövs inte på servern. Bara dagord() tas ur bas.js.
const bas = readFileSync(dir + '../js/mob/bas.js', 'utf8'), a = bas.indexOf('export function dagord('), dagord = bas.slice(a, bas.indexOf('\n}', a) + 2);
if (a < 0) throw new Error('dagord finns inte i js/mob/bas.js');
const r = await build({
  entryPoints: [dir + 'server.js'], bundle: true, write: false, format: 'iife', globalName: 'KLOCKA_', target: 'es2019', charset: 'utf8', legalComments: 'none',
  plugins: [{ name: 'utan-skarm', setup(b) {
    b.onResolve({ filter: /(^|\/)(ui|bas)\.js$/ }, x => ({ path: x.path.endsWith('bas.js') ? 'bas' : 'ui', namespace: 'tom' }));
    b.onLoad({ filter: /.*/, namespace: 'tom' }, x => ({ resolveDir: dir, contents: x.path === 'bas'
      ? `import { todayStr, parseYmd, DAYS, MONTHS } from '../js/core.js';\n${dagord}\nexport const proj = () => '', projNamn = () => '';`
      : 'module.exports = new Proxy({}, { get: () => () => "" });' }));
  } }],
});
// Allt ligger i en funktion som körs först när klockan frågar: resten av KC påverkas inte och startar lika snabbt som förut.
const kod = `/* KLOCKA.gs: KC på Apple Watch. Egen fil i Apps Script-projektet KC, efter Kod.gs.
   Byggd av klocka/bygg.mjs i mgruf/kc. Ändra inte här, ändra där och bygg om. */
let KLOCKA__ = null;
function klocka_() { return KLOCKA__ || (KLOCKA__ = klockaKod_()); }
function klockaKod_() {
  const inget = () => {}, localStorage = { getItem: k => k === 'kc_sources' ? '[{"id":"jobb","label":"Jobb","url":"x","key":"x"}]' : null, setItem: inget, removeItem: inget };
  const document = { addEventListener: inget, querySelector: () => null, querySelectorAll: () => [], body: {}, documentElement: { dataset: {} } }, window = { addEventListener: inget }, navigator = {}, setTimeout = inget, clearTimeout = inget, location = { hash: '' };
${r.outputFiles[0].text}
  return KLOCKA_;
}
` + readFileSync(dir + 'apps-script.js', 'utf8');
writeFileSync(ut, kod);
console.log(ut, Math.round(kod.length / 1024) + ' kB');
