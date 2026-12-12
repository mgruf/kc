# KC – Apps Script-backend

Det här är koden i Apps Script-projektet **KC** (webbappen som KC pratar med via `api(action)` i `js/core.js`).

| Fil | Vad |
|---|---|
| `Kod.gs` | All logik: `doGet`/`doPost`, nyckelkontroll, Tasks, Kalender, Gmail, Drive, anteckningar, produktion, Claude m.m. |
| `Config.example.gs` | Mall för `CONFIG` (kalendrar, projekt, Drive-ID:n). |
| (CONFIG) | Dina riktiga inställningar ligger bara i Apps Script, överst i Kod.gs. De är borttagna ur repots Kod.gs eftersom repot är publikt. |
| `appsscript.json` | Manifest: avancerade tjänster, tidszon, webbapp-inställningar. |

Hemligheter (`KC_KEY`, `ANTHROPIC_KEY`, Feedly-token) ligger i skriptegenskaperna, aldrig i koden.

## Uppdatera repot

När koden i Apps Script har ändrats: kopiera hela Kod.gs från redigeraren, ta bort CONFIG-blocket (`const CONFIG = { … };` överst) och ersätt `apps-script/Kod.gs` här. Inget behöver ändras i Apps Script.
