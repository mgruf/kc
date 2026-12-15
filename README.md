# KC – kommandocentralen

KC är Mathias personliga startsida: kalender, uppgifter, anteckningar, personer, projekt och produktion på ett ställe. Den körs som en installerbar webbapp (PWA) i webbläsaren och inuti KC-appen på Mac och iPhone.

Repot innehåller **bara själva sidan**. Allt innehåll (kalendrar, uppgifter, kontakter, ark, Drive-filer) hämtas när sidan körs, från en Google Apps Script-webbapp som ligger utanför repot.

## Hur det är byggt

- Ren HTML, CSS och JavaScript (ES-moduler). Inget byggsteg, inga paket att installera. Filerna serveras som de är.
- `index.html` laddar `js/main.js`, som sköter navigering (hash-routing, t.ex. `#/kalender`, `#/projekt/<tagg>`) och ritar rätt vy.
- `js/core.js` är kärnan: tillstånd, datakällor, `api()`-anropet till Apps Script, hjälpfunktioner.
- `js/ui.js` har gemensamma rader, dialoger och inställningsrutan ("Koppla KC").
- `css/` har en fil per område (`kalender.css`, `uppgifter.css`, `produktion.css` …) plus `base.css` och `skin.css`.
- `sw.js` är service workern som gör att KC öppnas även utan nät (se regeln längre ned).

Köra lokalt: starta valfri statisk server i repots rot, till exempel `python3 -m http.server`, och öppna `http://localhost:8000`. Första gången frågar KC efter adress och nyckel till Apps Script.

## Vyerna (`js/views/`)

Varje vy är en modul med en `render()`-funktion. Adressen i webbläsaren styr vilken vy som visas.

| Fil | Adress | Vad den gör |
|---|---|---|
| `idag.js` | `#/idag` | Dashboarden. Widgets i ett rutnät som man väljer, flyttar och storleksändrar själv. Layouten sparas i Apps Script och följer med mellan enheter. |
| `inkorg.js` | `#/inkorg` | Navet för allt som landat och behöver en plats: uppgifter, påminnelser, anteckningar i inkorgsmappen, mejl och sparat att läsa. Målet är inkorg noll. |
| `kalender.js` | `#/kalender` | Kalendern: dag, vecka, månad och agenda, kalenderset, ihopslagning av dubbletter, snabbinmatning på svenska, dra-för-att-skapa, hitta tid, detaljpanel med karta. |
| `uppgifter.js` | `#/uppgifter` | Google Tasks med egen sidomeny: inbyggda vyer, listor, etiketter, smarta listor, återkommande, kanban och snabbtillägg. |
| `anteckningar.js` | `#/anteckningar`, `#/anteckning/<titel>` | Apple Notes-liknande anteckningar med mappar, sökning, `[[länkar]]`, bakåtlänkar och en liten graf. Själva skrivytan ligger i `js/notes/`. |
| `las.js` | `#/las` | Läslistan: sparat att läsa, titta, lyssna på eller köpa, plus nyhetsbrev med Gmail-etiketten Läslista. Artiklar läses i ett lugnt läsläge. |
| `personer.js` | `#/personer`, `#/person/<id>` | Google Kontakter som persondatabas, med allt KC vet om varje person. |
| `horisont.js` | `#/horisont` | Överblick: projektens tidslinje och veckokort. Klick på en vecka visar dagarna. |
| `vecka.js` | `#/vecka` | Veckostart och veckoavslut som en stegvis genomgång, ett kort i taget. |
| `hjarnan.js` | `#/hjarnan` | Andra hjärnan enligt PARA: projekt, områden, resurser och arkiv. |
| `projekt.js` | `#/projekt`, `#/projekt/<tagg>` | Alla projekt och projektsidan: översikt, produktion, uppgifter, anteckningar, personer, filer och samlingar. |
| `produktion.js` | inuti projektsidan | Produktion i Yamdu-stil: dagar/stripboard, scener, roller, platser, callsheets, dokument. Data från scenarket och projektmappen. |
| `manus.js` | inuti projektsidan | Läser in Final Draft (`.fdx`), Fountain och PDF, förhandsvisar, jämför med förra versionen scen för scen och sparar som JSON i Drive. Breakdown sparas i samlingen Breakdown. |
| `callsheet.js` | inuti projektsidan | Ett callsheet-utkast per inspelningsdag, byggt ur scenarket, Team och kontakterna. Export till utskrift (A4) och Google-dokument. |
| `team.js` | inuti projektsidan | Koppla crew, skådespelare och leverantörer till projekt. Sparas i samlingen Team och som kontaktetikett `<TAGG> · <roll>` i Google Kontakter. |
| `rek.js` | inuti projektsidan | Platsförslag per behov ur samlingen Platser, med bilder, karta och kontakt. Jämför 2–4 platser och välj. |
| `samling.js` | `#/samling/<namn>` | Notion-lika databaser i arket KC_Databas, med tabell, tavla, lista och kalender. |
| `mote.js` | `#/mote/<id>/<start>` | En sida per möte: deltagare, tidigare möten, uppgifter, anteckningar, beslut och mejl. "Efter mötet" gör sammanfattning, beslut och uppgifter i ett svep. |
| `mall.js` | `#/mall` | Nytt projekt från mall (mappar, team, uppgifter, milstolpar) och dokumentmallar som blir anteckningar. |
| `plan.js` | `#/plan`, `#/plan/<tagg>` | Produktionsplanen: alla projekt (portfölj och krockar) eller ett projekts Gantt. Visar `plan.html` i en iframe, se nedan. |
| `ekonomi.js` | `#/ekonomi` | Privat. Bevakningslista med aktiekurser. Inget sparas på jobbkontot. |

## Produktionsplanen (`plan.html`)

`plan.html` är en egen liten app för produktionsplanering (Gantt, faser, nyckeldatum, krockar mellan projekt). Den visas inuti KC via vyn `#/plan` i en iframe på samma ursprung, men kan också öppnas direkt.

- Logiken ligger i `js/plan/app.js`, regelmotorn (kalendrar, svenska helgdagar, arbetsdagar, schemaläggning) i `js/plan-engine.js` och städning av data i `js/plan/tidy.js`. PDF-export görs med `js/plan/jspdf.umd.min.js`.
- Stilarna är `css/plan-app.css` och `css/plan-skin.css`.
- Sidan läser KC:s källor direkt ur `localStorage` (`kc_sources`), så den fungerar bara i en webbläsare där KC redan är kopplat.
- Den läser och skriver projektets planark via Apps Script med `planRead` och `planWrite`. Bara ändrade celler skrivs, och det kontrolleras mot det som lästes. Ändringar loggas i arkets flik Ändringslogg.
- Adressen styr vad som visas: `plan.html#<tagg>` öppnar ett projekt, `plan.html#pf` (eller ingen tagg) visar alla projekt. `?src=privat` väljer den privata källan.
- Osparade ändringar sparas som utkast i `localStorage` (`kc_plan.*`) och senast lästa ark som `kc_plansnap_*`.

## Koppla KC: Apps Script

All data går genom `api(action, params)` i `js/core.js`, som anropar en Google Apps Script-webbapp med `?action=…&key=…` (GET) eller som JSON i en POST. Svaret är JSON med `ok: true` eller `ok: false` och ett `error`.

**Själva Apps Script-koden ligger inte i det här repot.** Den har actions som `data`, `range`, `addTask`, `addEvent`, `contacts`, `notesList`, `production`, `planRead` och `planWrite`. Lägger du till en ny action i KC måste den också finnas i Apps Script.

Så kopplar du en ny webbläsare:

1. Öppna KC. Saknas koppling visas rutan **Koppla KC** (den öppnas också från inställningarna).
2. Under **Jobb**: klistra in webbappens adress (`https://script.google.com/macros/s/…/exec`) och nyckeln.
3. Under **Privat** (valfritt): adress och nyckel till en andra Apps Script-webbapp på det privata Google-kontot.
4. Spara. Adresser och nycklar sparas bara i den här webbläsarens `localStorage` (`kc_sources`), aldrig i repot.

Data från flera källor slås ihop. Varje källa ritas så fort den svarar, så den snabbaste väntar inte på den långsammaste.

Claude i KC är valfritt. API-nyckeln från console.anthropic.com läggs in i samma ruta och sparas i Apps Script, inte i webbläsaren.

## Koppla Apples kalendrar (KC-appen)

Apple Kalender, Påminnelser och Kontakter nås inte från en vanlig webbläsare. De kommer via **KC-appen på Mac och iPhone**, som visar samma sida i en webbvy och erbjuder en inbyggd brygga, `window.webkit.messageHandlers.kcnative`. Appens källkod ligger inte i det här repot.

- När bryggan finns (`hasApple()` i `core.js`) läggs källan `apple` till automatiskt. Den räknas som privat.
- Anrop till den källan går till `native(action, params)` i stället för Apps Script, till exempel `status`, `access`, `contacts` och `notifyStatus`.
- I rutan **Koppla KC** finns då avsnittet **Apple på den här enheten**: en ruta för att slå på eller av Apple-källan och en rad som visar om KC har tillgång till Kalender, Påminnelser och Kontakter. Ge tillgång i Systeminställningar om något står som nekat.
- Där finns också notiser på enheten: klockslag på uppgifter, deadlines och morgonläget. Notiserna schemaläggs lokalt.
- **Koppla KC-appen**: i webbläsaren finns en knapp som skickar samma källor (adresser och nycklar) till appen via länken `kc://koppla?d=…`. Då slipper du skriva in dem igen.

Bara iCloud-kalendrar och -kontakter visas via Apple. Jobbkalendrarna kommer från Google. Om en iCloud-kalender också är importerad till Google (id med `import.calendar.google.com` eller namn med "(iCloud)") visas den bara en gång, och Apple-påminnelselistor med samma namn som en Google Tasks-lista döljs.

## Regel: nya filer måste in i `sw.js`

Service workern sparar sidans filer så att KC öppnas även utan nät. Den sparar **bara filerna i listan `SHELL`** i `sw.js`. Filer som inte står där finns inte offline, och en modul som saknas där kan få hela sidan att gå sönder utan nät.

När du lägger till, byter namn på eller tar bort en fil (JS, CSS, ikon, HTML):

1. Lägg till (eller ändra) sökvägen i `SHELL` i `sw.js`.
2. Räkna upp versionen i `const V = 'kc-vNN'`, så att gamla cachar rensas och alla enheter hämtar den nya listan.

Räkna gärna upp versionen även när du bara ändrar befintliga filer, så märks det att något är nytt. Anrop till andra ursprung (Apps Script, väder, typsnitt) går förbi service workern och cachas aldrig.

## Övriga filer

- `index.html`, `manifest.webmanifest`, `icons/`: själva PWA:n och dess ikoner.
- `quotes.js`: citat för startsidan.
- `js/` utanför `views/`: delade moduler, till exempel `search.js` (sök), `capture.js` och `quickparse.js` (snabbinmatning på svenska), `recur.js` (återkommande), `notify.js` (notiser), `drive.js`, `mejl.js`, `kopplat.js` (kopplade saker), `claude.js` (Claude i KC), `import.js` och `dpr-pdf.js`.
- `js/vendor/readability.js`: Mozillas Readability för läsläget (licens i `readability-LICENSE.md`).
