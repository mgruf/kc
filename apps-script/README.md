# KC – Apps Script-backend

Det här är koden i Apps Script-projektet **KC** (webbappen som KC pratar med via `api(action)` i `js/core.js`).

| Fil | Vad |
|---|---|
| `Kod.gs` | All logik: `doGet`/`doPost`, nyckelkontroll, Tasks, Kalender, Gmail, Drive, anteckningar, produktion, Claude m.m. |
| `Config.example.gs` | Mall för `CONFIG` (kalendrar, projekt, Drive-ID:n). |
| `Config.gs` | Dina riktiga inställningar. **Checkas inte in** (repot är publikt). |
| `appsscript.json` | Manifest: avancerade tjänster, tidszon, webbapp-inställningar. |

Hemligheter (`KC_KEY`, `ANTHROPIC_KEY`, Feedly-token) ligger i skriptegenskaperna, aldrig i koden.

## Synka med clasp

```sh
npm i -g @google/clasp
clasp login
cd apps-script
clasp pull     # hämta senaste från Apps Script (skriver Kod.gs, Config.gs, appsscript.json)
clasp push     # skicka upp lokala ändringar
```

`clasp push` ersätter **alla** filer i projektet med de lokala. Se därför till att `Config.gs` finns lokalt innan du pushar, annars försvinner inställningarna i projektet.
Efter en push måste webbappen distribueras om (Distribuera → Hantera distributioner → Ny version) för att KC ska se ändringen.

Om `clasp pull` lägger tillbaka `CONFIG` i `Kod.gs`: flytta blocket till `Config.gs` igen innan commit.
