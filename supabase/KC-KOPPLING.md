# KC i Claude (MCP)

Claude kan läsa, skapa, ändra och klarmarkera uppgifterna i KC, även i mobilappen.
Uppgifterna ligger kvar i Google Tasks. Kopplingen går via KC:s Apps Script, så Kod.gs behöver inte ändras.

- Adress: `https://zwinyqcgpbzzkedophzn.supabase.co/functions/v1/kc-mcp`
- Kod: `functions/kc-mcp/index.ts` (en fil, så att den går att klistra in i Supabase-dashboarden)
- Test: `node --test test/kc-mcp.test.mjs`

## Verktyg
`list_tasks`, `get_task`, `get_task_options`, `create_task`, `update_task`, `complete_task`.
Det finns inget verktyg för att radera.

## Inloggning
Funktionen ligger i Lookets Supabase-projekt och använder samma inloggning (`looket/oauth.html`, kod från
Looket-appen). Hela familjen kan logga in där, så `kc-mcp` släpper bara in kontot i `KC_OWNER`. Saknas den släpps ingen in.
En AI som ägaren har kopplat till Looket når med samma inloggning även KC. Inloggningssidan visar det.

## Uppsättning (en gång)
1. Supabase → Edge Functions → Secrets:

   | Namn | Värde |
   |---|---|
   | `KC_OWNER` | Ägarens användar-id (Authentication → Users) |
   | `KC_JOBB_URL`, `KC_JOBB_KEY` | Adress och nyckel för jobbkontot, samma som i KC → Inställningar |
   | `KC_PRIVAT_URL`, `KC_PRIVAT_KEY` | Samma för det privata kontot (valfritt) |

2. Deploya `kc-mcp` med JWT-verifiering avstängd (`supabase functions deploy kc-mcp --no-verify-jwt`).
   Funktionen kontrollerar själv inloggningen.
3. Claude → Inställningar → Connectors → lägg till egen connector med adressen ovan. Den syns sedan även i mobilappen.

Statusar, egenskapsrader och upprepning följer `js/core.js` och `js/recur.js`. Ändras formatet där behöver
`kc-mcp` ändras också.
